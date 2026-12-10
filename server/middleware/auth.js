import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getDb } from '../config/db.js';

export function signAuthToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      jti,
    },
    env.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwtExpiresIn,
    }
  );
  return { token, jti };
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token.trim();
}

function loadUserFromToken(token) {
  const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  const db = getDb();

  if (payload.jti) {
    const revoked = db
      .prepare('SELECT jti FROM revoked_tokens WHERE jti = ?')
      .get(payload.jti);
    if (revoked) {
      return { error: 'Session has been logged out. Please sign in again.' };
    }
  }

  const user = db
    .prepare(
      `SELECT id, full_name, email, campus_id, department, phone, role,
              wallet_address, wallet_verified, is_active, created_at
       FROM users
       WHERE id = ?`
    )
    .get(Number(payload.sub));

  if (!user || user.is_active !== 1) {
    return { error: 'Account is inactive or no longer exists.' };
  }

  return {
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      campusId: user.campus_id,
      department: user.department,
      phone: user.phone,
      role: user.role,
      walletAddress: user.wallet_address,
      walletVerified: Boolean(user.wallet_verified),
      isActive: Boolean(user.is_active),
      createdAt: user.created_at,
    },
    auth: {
      jti: payload.jti,
      exp: payload.exp,
    },
  };
}

export function authenticate(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const result = loadUserFromToken(token);
    if (result.error) {
      return res.status(401).json({ error: result.error });
    }
    req.user = result.user;
    req.auth = result.auth;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

export function optionalAuthenticate(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const result = loadUserFromToken(token);
    if (!result.error) {
      req.user = result.user;
      req.auth = result.auth;
    } else {
      req.user = null;
    }
  } catch {
    req.user = null;
  }

  return next();
}
