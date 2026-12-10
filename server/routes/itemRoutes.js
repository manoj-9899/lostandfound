import path from 'node:path';
import express from 'express';
import { getDb } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticate, optionalAuthenticate } from '../middleware/auth.js';
import {
  hasValidImageSignature,
  removeUploadedFile,
  uploadItemImage,
} from '../middleware/upload.js';
import { generateNextItemCode } from '../utils/codeGenerator.js';
import { computeFileSha256, computePublicItemHash } from '../utils/hashHelper.js';
import { notifyActiveAdmins } from '../utils/notificationHelper.js';
import {
  ALLOWED_CATEGORIES,
  escapeLikePattern,
  isValidIsoDate,
  validateItemInput,
} from '../utils/validators.js';

const router = express.Router();

const PUBLIC_VISIBLE_STATUSES = [
  'ACTIVE',
  'CLAIM_UNDER_REVIEW',
  'CLAIM_APPROVED',
  'HANDED_OVER',
  'CLOSED',
];

function formatPublicItem(row, { includeAdminNotes = false } = {}) {
  const item = {
    id: row.id,
    itemCode: row.item_code,
    reportType: row.report_type,
    title: row.title,
    category: row.category,
    description: row.description,
    location: row.location,
    dateOccurred: row.date_occurred,
    imageUrl: row.image_path || null,
    imageSha256: row.image_sha256 || '',
    status: row.status,
    recordHash: row.record_hash,
    onChainRegistered: Boolean(row.on_chain_registered),
    blockchainTxHash: row.blockchain_tx_hash || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeAdminNotes) {
    item.adminNotes = row.admin_notes || '';
  }
  return item;
}

function findItemByIdentifier(db, rawIdentifier) {
  const rawId = String(rawIdentifier || '').trim();
  const isNumeric = /^\d+$/.test(rawId);

  return isNumeric
    ? db.prepare('SELECT * FROM items WHERE id = ?').get(Number(rawId))
    : db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(rawId);
}

/**
 * GET /api/items/categories
 * Returns supported campus item categories.
 */
router.get('/categories', (_req, res) => {
  return res.json({ categories: ALLOWED_CATEGORIES });
});

/**
 * GET /api/items/my/reports
 * Authenticated users view all of their own reports, including PENDING_REVIEW.
 */
router.get('/my/reports', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, item_code, report_type, title, category, description,
                location, date_occurred, image_path, image_sha256, status,
                admin_notes, record_hash, on_chain_registered,
                blockchain_tx_hash, created_at, updated_at
         FROM items
         WHERE reporter_id = ?
         ORDER BY created_at DESC, id DESC`
      )
      .all(req.user.id);

    return res.json({
      items: rows.map((row) => formatPublicItem(row, { includeAdminNotes: true })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/items
 * Public listing & filtering of verified campus items.
 * Supports q, reportType, category, location, dateFrom, dateTo, status.
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const conditions = [
      `status IN (${PUBLIC_VISIBLE_STATUSES.map(() => '?').join(', ')})`,
    ];
    const params = [...PUBLIC_VISIBLE_STATUSES];

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const pattern = `%${escapeLikePattern(q)}%`;
      conditions.push(
        "(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' OR item_code LIKE ? ESCAPE '\\')"
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const reportType =
      typeof req.query.reportType === 'string'
        ? req.query.reportType.trim().toUpperCase()
        : '';
    if (reportType === 'LOST' || reportType === 'FOUND') {
      conditions.push('report_type = ?');
      params.push(reportType);
    }

    const category =
      typeof req.query.category === 'string' ? req.query.category.trim() : '';
    if (category && category !== 'all') {
      conditions.push('category = ?');
      params.push(category);
    }

    const location =
      typeof req.query.location === 'string' ? req.query.location.trim() : '';
    if (location) {
      conditions.push("location LIKE ? ESCAPE '\\'");
      params.push(`%${escapeLikePattern(location)}%`);
    }

    const dateFrom =
      typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
    if (dateFrom && isValidIsoDate(dateFrom)) {
      conditions.push('date_occurred >= ?');
      params.push(dateFrom);
    }

    const dateTo =
      typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
    if (dateTo && isValidIsoDate(dateTo)) {
      conditions.push('date_occurred <= ?');
      params.push(dateTo);
    }

    const status =
      typeof req.query.status === 'string'
        ? req.query.status.trim().toUpperCase()
        : '';
    if (status && PUBLIC_VISIBLE_STATUSES.includes(status)) {
      conditions.push('status = ?');
      params.push(status);
    }

    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);

    const rows = db
      .prepare(
        `SELECT id, item_code, report_type, title, category, description,
                location, date_occurred, image_path, image_sha256, status,
                admin_notes, record_hash, on_chain_registered,
                blockchain_tx_hash, created_at, updated_at
         FROM items
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    return res.json({
      items: rows.map(formatPublicItem),
      count: rows.length,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/items/:identifier
 * Fetches one item by numeric ID or item code (e.g. LL-2026-0001).
 */
router.get('/:identifier', optionalAuthenticate, (req, res, next) => {
  try {
    const db = getDb();
    const row = findItemByIdentifier(db, req.params.identifier);

    if (!row) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const isPublic = PUBLIC_VISIBLE_STATUSES.includes(row.status);
    const isOwner = Boolean(req.user && req.user.id === row.reporter_id);
    const isAdmin = Boolean(req.user && req.user.role === 'admin');

    if (!isPublic && !isOwner && !isAdmin) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const item = formatPublicItem(row, { includeAdminNotes: isOwner || isAdmin });
    item.isReporter = isOwner;
    item.canEdit =
      (isOwner && row.status === 'PENDING_REVIEW') ||
      (isAdmin &&
        !row.on_chain_registered &&
        (row.status === 'PENDING_REVIEW' || row.status === 'ACTIVE'));

    const pendingClaimsRow = db
      .prepare("SELECT COUNT(*) AS count FROM claims WHERE item_id = ? AND status = 'PENDING'")
      .get(row.id);
    item.pendingClaimsCount = pendingClaimsRow?.count || 0;

    if (req.user) {
      const myClaimRow = db
        .prepare(
          `SELECT id, status, proof_description, proof_image_path, admin_notes,
                  created_at, reviewed_at
           FROM claims
           WHERE item_id = ? AND claimant_id = ?
           ORDER BY created_at DESC, id DESC
           LIMIT 1`
        )
        .get(row.id, req.user.id);

      if (myClaimRow) {
        item.myClaim = {
          id: myClaimRow.id,
          status: myClaimRow.status,
          proofDescription: myClaimRow.proof_description,
          hasProofImage: Boolean(myClaimRow.proof_image_path),
          adminNotes: myClaimRow.admin_notes || '',
          createdAt: myClaimRow.created_at,
          reviewedAt: myClaimRow.reviewed_at || null,
        };
      }
    }

    const handoverRow = db
      .prepare(
        `SELECT handed_over_at, handover_notes, handover_hash, blockchain_tx_hash
         FROM handovers
         WHERE item_id = ?`
      )
      .get(row.id);

    if (handoverRow) {
      item.handover = {
        handedOverAt: handoverRow.handed_over_at,
        handoverNotes: isAdmin || isOwner ? handoverRow.handover_notes : '',
        handoverHash: handoverRow.handover_hash,
        blockchainTxHash: handoverRow.blockchain_tx_hash || '',
      };
    }

    if (isAdmin) {
      const reporter = db
        .prepare('SELECT id, full_name, campus_id, role, department FROM users WHERE id = ?')
        .get(row.reporter_id);

      if (reporter) {
        item.reporter = {
          id: reporter.id,
          fullName: reporter.full_name,
          campusId: reporter.campus_id,
          role: reporter.role,
          department: reporter.department || '',
        };
      }
    }

    return res.json({ item });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/items
 * Authenticated campus users submit a Lost or Found item.
 */
router.post(
  '/',
  authenticate,
  uploadItemImage.single('image'),
  (req, res, next) => {
    const uploadedPath = req.file?.path || '';

    try {
      const validation = validateItemInput(req.body);
      if (!validation.valid) {
        removeUploadedFile(uploadedPath);
        return res.status(400).json({
          error: validation.errors[0],
          details: validation.errors,
        });
      }

      let imagePath = '';
      let imageSha256 = '';

      if (req.file) {
        if (!hasValidImageSignature(req.file.path, req.file.mimetype)) {
          removeUploadedFile(uploadedPath);
          return res.status(400).json({
            error:
              'Uploaded file failed image validation. Use a genuine JPEG, PNG, or WebP image matching its file type.',
          });
        }
        imagePath = `/uploads/${req.file.filename}`;
        imageSha256 = computeFileSha256(req.file.path);
      }

      const db = getDb();
      const { reportType, title, category, description, location, dateOccurred } =
        validation.data;

      const createItemTx = db.transaction(() => {
        const itemCode = generateNextItemCode(db);
        const recordHash = computePublicItemHash({
          itemCode,
          reportType,
          title,
          category,
          description,
          location,
          dateOccurred,
          imageSha256,
        });

        const info = db
          .prepare(
            `INSERT INTO items (
               item_code, reporter_id, report_type, title, category,
               description, location, date_occurred, image_path,
               image_sha256, status, record_hash
             )
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', ?)`
          )
          .run(
            itemCode,
            req.user.id,
            reportType,
            title,
            category,
            description,
            location,
            dateOccurred,
            imagePath,
            imageSha256,
            recordHash
          );

        notifyActiveAdmins(db, {
          itemCode,
          type: 'REPORT_STATUS',
          title: `New ${reportType} report awaiting review`,
          message: `${req.user.fullName} submitted "${title}" (${itemCode}) for campus office review.`,
        });

        return db
          .prepare('SELECT * FROM items WHERE id = ?')
          .get(info.lastInsertRowid);
      });

      const created = createItemTx();

      return res.status(201).json({
        message: 'Item report submitted and queued for campus office review.',
        item: formatPublicItem(created),
      });
    } catch (err) {
      removeUploadedFile(uploadedPath);
      return next(err);
    }
  }
);

/**
 * PATCH /api/items/:identifier
 * Allows reporter to edit while PENDING_REVIEW, or admin to sanitize before on-chain lock.
 */
router.patch(
  '/:identifier',
  authenticate,
  uploadItemImage.single('image'),
  (req, res, next) => {
    const uploadedPath = req.file?.path || '';

    try {
      const db = getDb();
      const existing = findItemByIdentifier(db, req.params.identifier);

      if (!existing) {
        removeUploadedFile(uploadedPath);
        return res.status(404).json({ error: 'Item not found.' });
      }

      const isOwner = req.user.id === existing.reporter_id;
      const isAdmin = req.user.role === 'admin';

      if (!isOwner && !isAdmin) {
        removeUploadedFile(uploadedPath);
        return res.status(403).json({
          error: 'You do not have permission to edit this item report.',
        });
      }

      if (existing.on_chain_registered === 1) {
        removeUploadedFile(uploadedPath);
        return res.status(409).json({
          error: 'Items registered on-chain cannot be edited.',
        });
      }

      if (isOwner && !isAdmin && existing.status !== 'PENDING_REVIEW') {
        removeUploadedFile(uploadedPath);
        return res.status(409).json({
          error:
            'You can only edit a report while it is still pending campus office review.',
        });
      }

      if (
        isAdmin &&
        existing.status !== 'PENDING_REVIEW' &&
        existing.status !== 'ACTIVE'
      ) {
        removeUploadedFile(uploadedPath);
        return res.status(409).json({
          error: 'This item can no longer be edited in its current status.',
        });
      }

      const body = req.body || {};
      const mergedBody = {
        reportType: body.reportType || existing.report_type,
        title: body.title ?? existing.title,
        category: body.category ?? existing.category,
        description: body.description ?? existing.description,
        location: body.location ?? existing.location,
        dateOccurred: body.dateOccurred ?? existing.date_occurred,
      };

      const validation = validateItemInput(mergedBody);
      if (!validation.valid) {
        removeUploadedFile(uploadedPath);
        return res.status(400).json({
          error: validation.errors[0],
          details: validation.errors,
        });
      }

      let imagePath = existing.image_path || '';
      let imageSha256 = existing.image_sha256 || '';
      let oldFileToDelete = '';

      if (req.file) {
        if (!hasValidImageSignature(req.file.path, req.file.mimetype)) {
          removeUploadedFile(uploadedPath);
          return res.status(400).json({
            error:
              'Uploaded file failed image validation. Use a genuine JPEG, PNG, or WebP image matching its file type.',
          });
        }
        imagePath = `/uploads/${req.file.filename}`;
        imageSha256 = computeFileSha256(req.file.path);
        if (existing.image_path) {
          oldFileToDelete = path.join(
            env.uploadsDir,
            path.basename(existing.image_path)
          );
        }
      }

      const { reportType, title, category, description, location, dateOccurred } =
        validation.data;

      const updatedHash = computePublicItemHash({
        itemCode: existing.item_code,
        reportType,
        title,
        category,
        description,
        location,
        dateOccurred,
        imageSha256,
      });

      db.prepare(
        `UPDATE items
         SET report_type = ?, title = ?, category = ?, description = ?,
             location = ?, date_occurred = ?, image_path = ?, image_sha256 = ?,
             record_hash = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        reportType,
        title,
        category,
        description,
        location,
        dateOccurred,
        imagePath,
        imageSha256,
        updatedHash,
        existing.id
      );

      if (oldFileToDelete) {
        removeUploadedFile(oldFileToDelete);
      }

      const updated = db
        .prepare('SELECT * FROM items WHERE id = ?')
        .get(existing.id);

      return res.json({
        message: 'Item report updated successfully.',
        item: formatPublicItem(updated),
      });
    } catch (err) {
      removeUploadedFile(uploadedPath);
      return next(err);
    }
  }
);

export default router;
