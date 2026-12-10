import { closeDatabase, initializeDatabase } from '../config/db.js';
import { env } from '../config/env.js';

const db = initializeDatabase();

const tables = db
  .prepare(
    `SELECT name FROM sqlite_master
     WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
     ORDER BY name ASC`
  )
  .all();

console.log(`CampusLedger SQLite database initialized at: ${env.dbPath}`);
console.log(`Tables ready (${tables.length}): ${tables.map((t) => t.name).join(', ')}`);

closeDatabase();
