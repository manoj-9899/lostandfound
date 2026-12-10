/**
 * Inserts an in-app notification for a single user.
 */
export function createNotification(db, { userId, itemCode = '', type, title, message }) {
  db.prepare(
    `INSERT INTO notifications (user_id, item_code, type, title, message)
     VALUES (?, ?, ?, ?, ?)`
  ).run(userId, itemCode, type, title, message);
}

/**
 * Notifies all active Campus Administrators (e.g., when a new claim is submitted).
 */
export function notifyActiveAdmins(db, { itemCode = '', type, title, message }) {
  const admins = db
    .prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")
    .all();

  const insert = db.prepare(
    `INSERT INTO notifications (user_id, item_code, type, title, message)
     VALUES (?, ?, ?, ?, ?)`
  );

  for (const admin of admins) {
    insert.run(admin.id, itemCode, type, title, message);
  }
}
