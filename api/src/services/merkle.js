const crypto = require('crypto');

function sha256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Builds a Merkle tree from an array of finalised record objects for a
 * period. Each record is canonicalised (stable key order) before hashing so
 * the root is reproducible regardless of object key insertion order.
 */
function buildMerkleTree(records) {
  if (records.length === 0) {
    return { root: sha256('EMPTY'), leaves: [] };
  }
  let layer = records.map((r) => sha256(canonicalize(r)));
  const leaves = [...layer];
  while (layer.length > 1) {
    const next = [];
    for (let i = 0; i < layer.length; i += 2) {
      const left = layer[i];
      const right = layer[i + 1] || layer[i]; // duplicate last if odd
      next.push(sha256(left + right));
    }
    layer = next;
  }
  return { root: layer[0], leaves };
}

function canonicalize(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort());
}

module.exports = { buildMerkleTree, sha256 };
