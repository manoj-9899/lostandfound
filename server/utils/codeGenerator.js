/**
 * Generates readable, unique campus item codes like LL-2026-0001.
 */
export function generateNextItemCode(db) {
  const year = new Date().getFullYear();
  const prefix = `LL-${year}-`;

  const row = db
    .prepare(
      `SELECT item_code FROM items
       WHERE item_code LIKE ?
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(`${prefix}%`);

  let nextNumber = 1;
  if (row && typeof row.item_code === 'string') {
    const parts = row.item_code.split('-');
    const parsed = Number.parseInt(parts[2], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      nextNumber = parsed + 1;
    }
  }

  return `${prefix}${String(nextNumber).padStart(4, '0')}`;
}
