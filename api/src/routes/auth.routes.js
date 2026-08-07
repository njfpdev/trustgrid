const express = require('express');
const { z } = require('zod');
const { hashPassword, verifyPassword } = require('../utils/password');
const { signToken } = require('../utils/jwt');
const { authenticate, requireRole } = require('../middleware/auth');

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['household', 'agent', 'operator', 'regulator', 'investor', 'admin']),
  siteId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  agentId: z.string().optional().nullable(),
});

function authRoutes({ usersModel }) {
  const router = express.Router();

  router.post('/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid login payload', details: parsed.error.issues });
      }
      const { email, password } = parsed.data;
      const user = await usersModel.findByEmail(email);
      if (!user) return res.status(401).json({ error: 'Invalid credentials' });
      const ok = await verifyPassword(password, user.password_hash);
      if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
      const token = signToken(user);
      return res.json({ token, role: user.role });
    } catch (err) {
      return next(err);
    }
  });

  // Admin-only: create new accounts. In production this would likely be
  // invite-based rather than open self-registration.
  router.post('/auth/register', authenticate, requireRole('admin'), async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid registration payload', details: parsed.error.issues });
      }
      const { email, password, role, siteId, customerId, agentId } = parsed.data;
      const existing = await usersModel.findByEmail(email);
      if (existing) return res.status(409).json({ error: 'Email already registered' });
      const passwordHash = await hashPassword(password);
      const user = await usersModel.create({ email, passwordHash, role, siteId, customerId, agentId });
      return res.status(201).json({ userId: user.user_id, email: user.email, role: user.role });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = authRoutes;
