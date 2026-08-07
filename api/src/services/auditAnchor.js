const crypto = require('crypto');
const env = require('../config/env');

/**
 * Ledger-agnostic anchoring. Every provider exposes the same shape:
 * async anchor(rootHash) -> { chainTxRef: string|null }
 *
 * Swapping targets (a real chain, a notarisation service, etc.) means adding
 * a case here and setting ANCHOR_PROVIDER - nothing above this file (routes,
 * the Merkle builder, the audit_anchors table) needs to change.
 */
const providers = {
  'db-only': async () => ({ chainTxRef: null }),

  'mock-chain': async (root) => ({
    chainTxRef: `mockchain:0x${crypto.createHash('sha256').update(root + Date.now()).digest('hex').slice(0, 40)}`,
  }),

  // Placeholder for a real ledger integration, e.g. an Ethereum/Polygon
  // contract call or a Hyperledger Fabric transaction. Implement and select
  // via ANCHOR_PROVIDER=chain without touching callers.
  chain: async () => {
    throw new Error('ANCHOR_PROVIDER=chain is not configured. Provide a real ledger client.');
  },
};

async function anchorToLedger(rootHash) {
  const provider = providers[env.anchorProvider] || providers['db-only'];
  return provider(rootHash);
}

module.exports = { anchorToLedger };
