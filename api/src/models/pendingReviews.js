function pendingReviewsModel(pool) {
  return {
    async create({ kind, siteId = null, payload }) {
      const { rows } = await pool.query(
        `INSERT INTO pending_reviews (kind, site_id, payload) VALUES ($1,$2,$3) RETURNING *`,
        [kind, siteId, JSON.stringify(payload)]
      );
      return rows[0];
    },
    async list(status = 'draft_pending_human_review') {
      const { rows } = await pool.query(
        'SELECT * FROM pending_reviews WHERE status = $1 ORDER BY created_at DESC',
        [status]
      );
      return rows;
    },
    async review(reviewId, { status, reviewedBy }) {
      const { rows } = await pool.query(
        `UPDATE pending_reviews SET status = $2, reviewed_by = $3, reviewed_at = now()
         WHERE review_id = $1 RETURNING *`,
        [reviewId, status, reviewedBy]
      );
      return rows[0] || null;
    },
  };
}

module.exports = pendingReviewsModel;
