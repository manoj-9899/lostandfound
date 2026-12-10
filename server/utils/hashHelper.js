import crypto from 'node:crypto';
import fs from 'node:fs';

function normalizeWhitespace(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizeDescription(value) {
  return String(value || '')
    .trim()
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
}

export function generateSaltHex() {
  return crypto.randomBytes(16).toString('hex');
}

/**
 * Computes a SHA-256 hex digest of an uploaded image file on disk.
 */
export function computeFileSha256(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return '';
  }
  const buffer = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Canonical public item SHA-256 fingerprint ("campus-ledger-v1").
 * Only non-personal public item fields are hashed so QR verification
 * can recompute and match the exact bytes32 value stored on-chain later.
 */
export function computePublicItemHash({
  itemCode,
  reportType,
  title,
  category,
  description,
  location,
  dateOccurred,
  imageSha256 = '',
}) {
  const canonicalPayload = [
    'campus-ledger-v1',
    String(itemCode || '').trim().toUpperCase(),
    String(reportType || '').trim().toUpperCase(),
    normalizeWhitespace(title),
    normalizeWhitespace(category),
    normalizeDescription(description),
    normalizeWhitespace(location),
    String(dateOccurred || '').trim(),
    String(imageSha256 || '').trim().toLowerCase(),
  ];

  const serialized = JSON.stringify(canonicalPayload);
  const digest = crypto.createHash('sha256').update(serialized, 'utf8').digest('hex');
  return `0x${digest}`;
}

/**
 * Salted SHA-256 commitment for claim approval/rejection decisions.
 * Never includes private proof descriptions, claimant names, or roll numbers.
 */
export function computeClaimDecisionHash({
  itemCode,
  claimId,
  outcome,
  adminUserId,
  decidedAtIso,
  decisionSalt,
}) {
  const canonicalPayload = [
    'campus-ledger-claim-v1',
    String(itemCode || '').trim().toUpperCase(),
    String(claimId),
    String(outcome || '').trim().toUpperCase(),
    String(adminUserId),
    String(decidedAtIso || '').trim(),
    String(decisionSalt || '').trim(),
  ];

  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload), 'utf8')
    .digest('hex');
  return `0x${digest}`;
}

/**
 * Salted SHA-256 commitment for confirmed physical item handovers.
 */
export function computeHandoverHash({
  itemCode,
  claimId,
  adminUserId,
  handedOverAtIso,
  handoverSalt,
}) {
  const canonicalPayload = [
    'campus-ledger-handover-v1',
    String(itemCode || '').trim().toUpperCase(),
    String(claimId),
    String(adminUserId),
    String(handedOverAtIso || '').trim(),
    String(handoverSalt || '').trim(),
  ];

  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload), 'utf8')
    .digest('hex');
  return `0x${digest}`;
}

/**
 * Salted SHA-256 commitment for on-chain item closure decisions.
 */
export function computeCloseReasonHash({
  itemCode,
  adminUserId,
  closedAtIso,
  closeSalt,
}) {
  const canonicalPayload = [
    'campus-ledger-close-v1',
    String(itemCode || '').trim().toUpperCase(),
    String(adminUserId),
    String(closedAtIso || '').trim(),
    String(closeSalt || '').trim(),
  ];

  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(canonicalPayload), 'utf8')
    .digest('hex');
  return `0x${digest}`;
}
