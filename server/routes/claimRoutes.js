import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { getDb } from '../config/db.js';
import { env } from '../config/env.js';
import { authenticate } from '../middleware/auth.js';
import {
  hasValidImageSignature,
  removeUploadedFile,
  uploadPrivateProofImage,
} from '../middleware/upload.js';
import { assertValidItemTransition } from '../utils/lifecycle.js';
import {
  createNotification,
  notifyActiveAdmins,
} from '../utils/notificationHelper.js';
import { validateClaimInput } from '../utils/validators.js';

const router = express.Router();
const SAFE_PROOF_FILENAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
const PROOF_EXT_TO_CONTENT_TYPE = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

/**
 * GET /api/claims/mine
 * Returns all ownership claims submitted by the signed-in user.
 */
router.get('/mine', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT
           c.id, c.item_id, c.proof_description, c.proof_image_path,
           c.status, c.admin_notes, c.created_at, c.reviewed_at,
           i.item_code, i.title AS item_title, i.category AS item_category,
           i.location AS item_location, i.status AS item_status,
           i.image_path AS item_image_path,
           h.handed_over_at
         FROM claims c
         JOIN items i ON i.id = c.item_id
         LEFT JOIN handovers h ON h.claim_id = c.id
         WHERE c.claimant_id = ?
         ORDER BY c.created_at DESC, c.id DESC`
      )
      .all(req.user.id);

    const claims = rows.map((row) => ({
      id: row.id,
      itemId: row.item_id,
      itemCode: row.item_code,
      itemTitle: row.item_title,
      itemCategory: row.item_category,
      itemLocation: row.item_location,
      itemStatus: row.item_status,
      itemImageUrl: row.item_image_path || null,
      proofDescription: row.proof_description,
      hasProofImage: Boolean(row.proof_image_path),
      status: row.status,
      adminNotes: row.admin_notes || '',
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at || null,
      handedOverAt: row.handed_over_at || null,
    }));

    return res.json({ claims });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/claims
 * Authenticated student/faculty/admin submits a private ownership claim on a FOUND item.
 */
router.post(
  '/',
  authenticate,
  uploadPrivateProofImage.single('proofImage'),
  (req, res, next) => {
    const uploadedPath = req.file?.path || '';

    try {
      const validation = validateClaimInput(req.body);
      if (!validation.valid) {
        removeUploadedFile(uploadedPath);
        return res.status(400).json({
          error: validation.errors[0],
          details: validation.errors,
        });
      }

      let proofFilename = '';
      if (req.file) {
        if (!hasValidImageSignature(req.file.path, req.file.mimetype)) {
          removeUploadedFile(uploadedPath);
          return res.status(400).json({
            error:
              'Proof file failed image validation. Use a genuine JPEG, PNG, or WebP image matching its file type.',
          });
        }
        proofFilename = req.file.filename;
      }

      const db = getDb();
      const { itemCode, proofDescription } = validation.data;

      const submitClaimTx = db.transaction(() => {
        const item = db
          .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
          .get(itemCode);

        if (!item) {
          const err = new Error('Item not found.');
          err.statusCode = 404;
          throw err;
        }

        if (item.report_type !== 'FOUND') {
          const err = new Error(
            'Ownership claims can only be submitted for FOUND item reports.'
          );
          err.statusCode = 400;
          throw err;
        }

        if (item.reporter_id === req.user.id) {
          const err = new Error(
            'You cannot submit an ownership claim for an item you reported.'
          );
          err.statusCode = 400;
          throw err;
        }

        if (item.status !== 'ACTIVE' && item.status !== 'CLAIM_UNDER_REVIEW') {
          const err = new Error(
            `This item is currently ${item.status} and is not accepting new claims.`
          );
          err.statusCode = 409;
          throw err;
        }

        const alreadyApproved = db
          .prepare(
            "SELECT id FROM claims WHERE item_id = ? AND status = 'APPROVED'"
          )
          .get(item.id);
        if (alreadyApproved) {
          const err = new Error(
            'An ownership claim for this item has already been approved.'
          );
          err.statusCode = 409;
          throw err;
        }

        const existingPending = db
          .prepare(
            "SELECT id FROM claims WHERE item_id = ? AND claimant_id = ? AND status = 'PENDING'"
          )
          .get(item.id, req.user.id);
        if (existingPending) {
          const err = new Error(
            'You already have a pending ownership claim for this item.'
          );
          err.statusCode = 409;
          throw err;
        }

        const insertInfo = db
          .prepare(
            `INSERT INTO claims (item_id, claimant_id, proof_description, proof_image_path, status)
             VALUES (?, ?, ?, ?, 'PENDING')`
          )
          .run(item.id, req.user.id, proofDescription, proofFilename);

        if (item.status === 'ACTIVE') {
          assertValidItemTransition(item.status, 'CLAIM_UNDER_REVIEW');
          db.prepare(
            `UPDATE items
             SET status = 'CLAIM_UNDER_REVIEW', updated_at = datetime('now')
             WHERE id = ?`
          ).run(item.id);
        }

        notifyActiveAdmins(db, {
          itemCode: item.item_code,
          type: 'CLAIM_SUBMITTED',
          title: `New ownership claim for ${item.item_code}`,
          message: `${req.user.fullName} (${req.user.campusId}) submitted a claim for "${item.title}".`,
        });

        createNotification(db, {
          userId: req.user.id,
          itemCode: item.item_code,
          type: 'CLAIM_SUBMITTED',
          title: `Claim submitted for ${item.item_code}`,
          message: `Your private ownership proof for "${item.title}" has been sent to the campus office for review.`,
        });

        return db
          .prepare('SELECT * FROM claims WHERE id = ?')
          .get(insertInfo.lastInsertRowid);
      });

      const createdClaim = submitClaimTx();

      return res.status(201).json({
        message: 'Ownership claim submitted for campus office review.',
        claim: {
          id: createdClaim.id,
          itemId: createdClaim.item_id,
          itemCode,
          proofDescription: createdClaim.proof_description,
          hasProofImage: Boolean(createdClaim.proof_image_path),
          status: createdClaim.status,
          createdAt: createdClaim.created_at,
        },
      });
    } catch (err) {
      removeUploadedFile(uploadedPath);
      return next(err);
    }
  }
);

/**
 * GET /api/claims/:id/proof-image
 * Serves a private claim proof image ONLY to the claimant or an authorized admin.
 */
router.get('/:id/proof-image', authenticate, (req, res, next) => {
  try {
    const claimId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(claimId) || claimId <= 0) {
      return res.status(404).json({ error: 'Proof image not found.' });
    }

    const db = getDb();
    const claim = db
      .prepare('SELECT id, claimant_id, proof_image_path FROM claims WHERE id = ?')
      .get(claimId);

    if (!claim || !claim.proof_image_path) {
      return res.status(404).json({ error: 'Proof image not found.' });
    }

    const isOwner = req.user.id === claim.claimant_id;
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: 'You do not have permission to view this private claim evidence.',
      });
    }

    const filename = path.basename(claim.proof_image_path);
    if (!SAFE_PROOF_FILENAME.test(filename)) {
      return res.status(404).json({ error: 'Proof image not found.' });
    }

    const baseDir = path.resolve(env.privateUploadsDir);
    const resolvedPath = path.resolve(baseDir, filename);
    if (!resolvedPath.startsWith(baseDir + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Proof image not found.' });
    }

    const ext = path.extname(filename).toLowerCase();
    res.setHeader(
      'Content-Type',
      PROOF_EXT_TO_CONTENT_TYPE[ext] || 'application/octet-stream'
    );
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(resolvedPath);
  } catch (err) {
    return next(err);
  }
});

export default router;
