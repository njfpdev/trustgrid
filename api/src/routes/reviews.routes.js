const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');

/**
 * Pending-review queue for LLM-generated executive briefs and fraud
 * narratives. Nothing in this queue has ever been shown to a household,
 * regulator, or investor - only operator/admin can see or act on it, and
 * approval is a distinct, logged action (never automatic).
 */
function reviewsRoutes({ pendingReviewsModel }) {
  const router = express.Router();

  router.get('/reviews', authenticate, requireRole('operator', 'admin'), async (req, res, next) => {
    try {
      const status = req.query.status || 'draft_pending_human_review';
      const items = await pendingReviewsModel.list(status);
      return res.json(items);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reviews/:reviewId/approve', authenticate, requireRole('operator', 'admin'), async (req, res, next) => {
    try {
      const updated = await pendingReviewsModel.review(req.params.reviewId, {
        status: 'approved',
        reviewedBy: req.user.sub,
      });
      if (!updated) return res.status(404).json({ error: 'Review item not found' });
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reviews/:reviewId/reject', authenticate, requireRole('operator', 'admin'), async (req, res, next) => {
    try {
      const updated = await pendingReviewsModel.review(req.params.reviewId, {
        status: 'rejected',
        reviewedBy: req.user.sub,
      });
      if (!updated) return res.status(404).json({ error: 'Review item not found' });
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = reviewsRoutes;
