import express from 'express';
import { getDb } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

router.use(authenticate);

/**
 * GET /api/notifications
 * Returns latest notifications and unread count for the authenticated user.
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, item_code, type, title, message, is_read, created_at
         FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 40`
      )
      .all(req.user.id);

    const unreadRow = db
      .prepare(
        'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0'
      )
      .get(req.user.id);

    return res.json({
      notifications: rows.map((row) => ({
        id: row.id,
        itemCode: row.item_code || '',
        type: row.type,
        title: row.title,
        message: row.message,
        isRead: Boolean(row.is_read),
        createdAt: row.created_at,
      })),
      unreadCount: unreadRow?.count || 0,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/notifications/read-all
 * Marks all notifications as read for the signed-in user.
 */
router.patch('/read-all', (req, res, next) => {
  try {
    const db = getDb();
    db.prepare(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0'
    ).run(req.user.id);

    return res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification owned by the user as read.
 */
router.patch('/:id/read', (req, res, next) => {
  try {
    const notifId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(notifId) || notifId <= 0) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    const db = getDb();
    const result = db
      .prepare(
        'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?'
      )
      .run(notifId, req.user.id);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Notification not found.' });
    }

    return res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    return next(err);
  }
});

export default router;
