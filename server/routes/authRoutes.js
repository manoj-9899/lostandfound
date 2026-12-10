import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../config/db.js';
import { authenticate, signAuthToken } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import {
  validateAdminSetupInput,
  validateLoginInput,
  validateRegistrationInput,
} from '../utils/validators.js';

const router = express.Router();

function formatPublicUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    campusId: row.campus_id,
    department: row.department || '',
    phone: row.phone || '',
    role: row.role,
    walletAddress: row.wallet_address || null,
    walletVerified: Boolean(row.wallet_verified),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

/**
 * GET /api/auth/setup-status
 * Lets the UI know if an initial Campus Administrator account still needs to be claimed.
 */
router.get('/setup-status', (_req, res) => {
  const db = getDb();
  const row = db
    .prepare("SELECT COUNT(*) AS adminCount FROM users WHERE role = 'admin'")
    .get();

  return res.json({
    needsAdminSetup: row.adminCount === 0,
  });
});

/**
 * POST /api/auth/admin-setup
 * One-time atomic first-run administrator creation (locked forever once an admin exists).
 */
router.post('/admin-setup', authLimiter, (req, res, next) => {
  try {
    const validation = validateAdminSetupInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.errors[0],
        details: validation.errors,
      });
    }

    const db = getDb();
    const { fullName, email, campusId, department, password } = validation.data;
    const passwordHash = bcrypt.hashSync(password, 12);

    const createFirstAdmin = db.transaction(() => {
      const existingAdmins = db
        .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'")
        .get();

      if (existingAdmins.count > 0) {
        const conflictErr = new Error(
          'Initial administrator account has already been configured.'
        );
        conflictErr.statusCode = 409;
        throw conflictErr;
      }

      const duplicate = db
        .prepare('SELECT id FROM users WHERE email = ? OR campus_id = ?')
        .get(email, campusId);

      if (duplicate) {
        const dupErr = new Error(
          'An account with this email or campus ID already exists.'
        );
        dupErr.statusCode = 409;
        throw dupErr;
      }

      const info = db
        .prepare(
          `INSERT INTO users (full_name, email, campus_id, department, password_hash, role)
           VALUES (?, ?, ?, ?, ?, 'admin')`
        )
        .run(fullName, email, campusId, department, passwordHash);

      return db
        .prepare(
          `SELECT id, full_name, email, campus_id, department, phone, role,
                  wallet_address, wallet_verified, is_active, created_at
           FROM users
           WHERE id = ?`
        )
        .get(info.lastInsertRowid);
    });

    const userRow = createFirstAdmin();
    const user = formatPublicUser(userRow);
    const { token } = signAuthToken(user);

    return res.status(201).json({
      message: 'Initial Campus Administrator account created.',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/register
 * Registers a student or faculty account. Admin self-registration is strictly forbidden.
 */
router.post('/register', authLimiter, (req, res, next) => {
  try {
    const validation = validateRegistrationInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.errors[0],
        details: validation.errors,
      });
    }

    const db = getDb();
    const { fullName, email, campusId, department, phone, password, role } =
      validation.data;

    const existing = db
      .prepare('SELECT id, email, campus_id FROM users WHERE email = ? OR campus_id = ?')
      .get(email, campusId);

    if (existing) {
      return res.status(409).json({
        error: 'An account with this college email or campus ID already exists.',
      });
    }

    const passwordHash = bcrypt.hashSync(password, 12);

    const info = db
      .prepare(
        `INSERT INTO users (full_name, email, campus_id, department, phone, password_hash, role)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(fullName, email, campusId, department, phone, passwordHash, role);

    const userRow = db
      .prepare(
        `SELECT id, full_name, email, campus_id, department, phone, role,
                wallet_address, wallet_verified, is_active, created_at
         FROM users
         WHERE id = ?`
      )
      .get(info.lastInsertRowid);

    const user = formatPublicUser(userRow);
    const { token } = signAuthToken(user);

    return res.status(201).json({
      message: 'Campus account registered successfully.',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/login
 * Authenticates student, faculty, or admin using bcrypt and issues a signed JWT.
 */
router.post('/login', authLimiter, (req, res, next) => {
  try {
    const validation = validateLoginInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.errors[0],
        details: validation.errors,
      });
    }

    const db = getDb();
    const { email, password } = validation.data;

    const userRow = db
      .prepare(
        `SELECT id, full_name, email, campus_id, department, phone, password_hash,
                role, wallet_address, wallet_verified, is_active, created_at
         FROM users
         WHERE email = ?`
      )
      .get(email);

    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({
        error: 'Invalid email or password.',
      });
    }

    if (userRow.is_active !== 1) {
      return res.status(403).json({
        error: 'This campus account is currently deactivated. Contact the Lost & Found office.',
      });
    }

    const user = formatPublicUser(userRow);
    const { token } = signAuthToken(user);

    return res.json({
      message: 'Signed in successfully.',
      token,
      user,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/auth/logout
 * Revokes the current JWT token ID server-side in SQLite.
 */
router.post('/logout', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const nowUnix = Math.floor(Date.now() / 1000);

    // Clean up old expired entries to keep revoked_tokens lightweight
    db.prepare('DELETE FROM revoked_tokens WHERE expires_at < ?').run(nowUnix);

    if (req.auth?.jti) {
      db.prepare(
        `INSERT OR IGNORE INTO revoked_tokens (jti, user_id, expires_at)
         VALUES (?, ?, ?)`
      ).run(req.auth.jti, req.user.id, req.auth.exp || nowUnix + 86400);
    }

    return res.json({ message: 'Signed out successfully.' });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 */
router.get('/me', authenticate, (req, res) => {
  return res.json({ user: req.user });
});

export default router;
