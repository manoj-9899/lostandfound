import express from 'express';
import { getDb } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';
import { requireRoles } from '../middleware/roleGuard.js';
import {
  computeClaimDecisionHash,
  computeHandoverHash,
  generateSaltHex,
} from '../utils/hashHelper.js';
import {
  assertValidClaimTransition,
  assertValidItemTransition,
} from '../utils/lifecycle.js';
import { createNotification } from '../utils/notificationHelper.js';
import {
  cleanString,
  escapeLikePattern,
  validateHandoverInput,
} from '../utils/validators.js';

const router = express.Router();

// Every route under /api/admin requires a valid JWT and admin role.
router.use(authenticate, requireRoles('admin'));

/**
 * GET /api/admin/overview
 * Returns live campus statistics directly from SQLite.
 */
router.get('/overview', (_req, res, next) => {
  try {
    const db = getDb();

    const stats = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM items WHERE status = 'PENDING_REVIEW') AS pendingReview,
           (SELECT COUNT(*) FROM claims WHERE status = 'PENDING') AS claimsToReview,
           (SELECT COUNT(*) FROM items WHERE status IN ('ACTIVE', 'CLAIM_UNDER_REVIEW')) AS activeItems,
           (SELECT COUNT(*) FROM items WHERE status = 'CLAIM_APPROVED') AS readyForHandover,
           (SELECT COUNT(*) FROM items WHERE on_chain_registered = 1) AS onChainRegistered,
           (SELECT COUNT(*) FROM items WHERE status = 'HANDED_OVER') AS confirmedHandovers,
           (SELECT COUNT(*) FROM items) AS totalItems,
           (SELECT COUNT(*) FROM users) AS totalUsers`
      )
      .get();

    return res.json({ stats });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/items
 * Lists all items across all statuses (including PENDING_REVIEW) with reporter summary.
 */
router.get('/items', (req, res, next) => {
  try {
    const db = getDb();
    const conditions = [];
    const params = [];

    const status =
      typeof req.query.status === 'string'
        ? req.query.status.trim().toUpperCase()
        : '';
    if (status && status !== 'ALL') {
      conditions.push('i.status = ?');
      params.push(status);
    }

    const reportType =
      typeof req.query.reportType === 'string'
        ? req.query.reportType.trim().toUpperCase()
        : '';
    if (reportType === 'LOST' || reportType === 'FOUND') {
      conditions.push('i.report_type = ?');
      params.push(reportType);
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const pattern = `%${escapeLikePattern(q)}%`;
      conditions.push(
        "(i.title LIKE ? ESCAPE '\\' OR i.item_code LIKE ? ESCAPE '\\' OR i.location LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\')"
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT
           i.id, i.item_code, i.report_type, i.title, i.category, i.description,
           i.location, i.date_occurred, i.image_path, i.image_sha256, i.status,
           i.admin_notes, i.record_hash, i.on_chain_registered, i.blockchain_tx_hash,
           i.created_at, i.updated_at,
           u.id AS reporter_id, u.full_name AS reporter_name,
           u.campus_id AS reporter_campus_id, u.role AS reporter_role,
           (SELECT COUNT(*) FROM claims c WHERE c.item_id = i.id AND c.status = 'PENDING') AS pending_claims_count
         FROM items i
         JOIN users u ON u.id = i.reporter_id
         ${whereClause}
         ORDER BY i.created_at DESC, i.id DESC`
      )
      .all(...params);

    const items = rows.map((row) => ({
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
      adminNotes: row.admin_notes || '',
      recordHash: row.record_hash,
      onChainRegistered: Boolean(row.on_chain_registered),
      blockchainTxHash: row.blockchain_tx_hash || '',
      pendingClaimsCount: row.pending_claims_count || 0,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      reporter: {
        id: row.reporter_id,
        fullName: row.reporter_name,
        campusId: row.reporter_campus_id,
        role: row.reporter_role,
      },
    }));

    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/items/:identifier/review
 * Admin transitions a report: APPROVE (PENDING_REVIEW -> ACTIVE),
 * REJECT (PENDING_REVIEW -> REJECTED_REPORT), or CLOSE (-> CLOSED).
 */
router.patch('/items/:identifier/review', (req, res, next) => {
  try {
    const db = getDb();
    const rawId = String(req.params.identifier || '').trim();
    const action = cleanString(req.body?.action, 20).toUpperCase();
    const adminNotes = cleanString(req.body?.adminNotes, 500);

    const actionToStatus = {
      APPROVE: 'ACTIVE',
      REJECT: 'REJECTED_REPORT',
      CLOSE: 'CLOSED',
    };

    const nextStatus = actionToStatus[action];
    if (!nextStatus) {
      return res.status(400).json({
        error: 'Action must be APPROVE, REJECT, or CLOSE.',
      });
    }

    const reviewTx = db.transaction(() => {
      const item = /^\d+$/.test(rawId)
        ? db.prepare('SELECT * FROM items WHERE id = ?').get(Number(rawId))
        : db
            .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
            .get(rawId);

      if (!item) {
        const err = new Error('Item not found.');
        err.statusCode = 404;
        throw err;
      }

      if (item.on_chain_registered === 1) {
        const err = new Error(
          'This item is anchored on the blockchain. Use the MetaMask-verified blockchain workflow to update its status.'
        );
        err.statusCode = 409;
        throw err;
      }

      assertValidItemTransition(item.status, nextStatus);

      db.prepare(
        `UPDATE items
         SET status = ?, admin_notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, adminNotes, item.id);

      // If closing an item that had pending claims, reject those pending claims cleanly
      if (nextStatus === 'CLOSED') {
        const pendingClaims = db
          .prepare(
            "SELECT id, claimant_id FROM claims WHERE item_id = ? AND status = 'PENDING'"
          )
          .all(item.id);

        const decidedAtIso = new Date().toISOString();
        for (const claim of pendingClaims) {
          const salt = generateSaltHex();
          const decisionHash = computeClaimDecisionHash({
            itemCode: item.item_code,
            claimId: claim.id,
            outcome: 'REJECTED',
            adminUserId: req.user.id,
            decidedAtIso,
            decisionSalt: salt,
          });
          db.prepare(
            `UPDATE claims
             SET status = 'REJECTED', reviewed_by = ?, admin_notes = ?,
                 decision_salt = ?, decision_hash = ?, reviewed_at = datetime('now')
             WHERE id = ?`
          ).run(
            req.user.id,
            adminNotes || 'Item report was closed by campus administration.',
            salt,
            decisionHash,
            claim.id
          );

          createNotification(db, {
            userId: claim.claimant_id,
            itemCode: item.item_code,
            type: 'CLAIM_DECISION',
            title: `Claim closed for ${item.item_code}`,
            message: `Item "${item.title}" was closed by campus administration.`,
          });
        }
      }

      const notificationCopy = {
        ACTIVE: {
          title: `Report approved · ${item.item_code}`,
          message: `Your ${item.report_type.toLowerCase()} report "${item.title}" is now published in the campus directory.`,
        },
        REJECTED_REPORT: {
          title: `Report not published · ${item.item_code}`,
          message: adminNotes
            ? `Your report "${item.title}" was rejected: ${adminNotes}`
            : `Your report "${item.title}" was rejected by campus administration.`,
        },
        CLOSED: {
          title: `Item closed · ${item.item_code}`,
          message: adminNotes
            ? `Item "${item.title}" has been closed: ${adminNotes}`
            : `Item "${item.title}" has been closed by campus administration.`,
        },
      }[nextStatus];

      createNotification(db, {
        userId: item.reporter_id,
        itemCode: item.item_code,
        type: 'REPORT_STATUS',
        title: notificationCopy.title,
        message: notificationCopy.message,
      });

      return db.prepare('SELECT * FROM items WHERE id = ?').get(item.id);
    });

    const updated = reviewTx();

    return res.json({
      message: `Item ${updated.item_code} transitioned to ${updated.status}.`,
      item: {
        id: updated.id,
        itemCode: updated.item_code,
        status: updated.status,
        adminNotes: updated.admin_notes || '',
        updatedAt: updated.updated_at,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/claims
 * Lists ownership claims with item details, claimant identity, private proof, and handover status.
 */
router.get('/claims', (req, res, next) => {
  try {
    const db = getDb();
    const conditions = [];
    const params = [];

    const status =
      typeof req.query.status === 'string'
        ? req.query.status.trim().toUpperCase()
        : '';
    if (status && status !== 'ALL') {
      conditions.push('c.status = ?');
      params.push(status);
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const pattern = `%${escapeLikePattern(q)}%`;
      conditions.push(
        "(i.item_code LIKE ? ESCAPE '\\' OR i.title LIKE ? ESCAPE '\\' OR u.full_name LIKE ? ESCAPE '\\' OR u.campus_id LIKE ? ESCAPE '\\')"
      );
      params.push(pattern, pattern, pattern, pattern);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT
           c.id, c.item_id, c.proof_description, c.proof_image_path, c.status,
           c.admin_notes, c.decision_hash, c.blockchain_tx_hash,
           c.created_at, c.reviewed_at,
           i.item_code, i.title AS item_title, i.category AS item_category,
           i.location AS item_location, i.status AS item_status,
           i.image_path AS item_image_path,
           i.on_chain_registered AS item_on_chain_registered,
           i.blockchain_tx_hash AS item_blockchain_tx_hash,
           u.id AS claimant_id, u.full_name AS claimant_name,
           u.campus_id AS claimant_campus_id, u.email AS claimant_email,
           u.department AS claimant_department, u.role AS claimant_role,
           h.id AS handover_id, h.handed_over_at, h.handover_notes,
           h.handover_hash, h.blockchain_tx_hash AS handover_tx_hash
         FROM claims c
         JOIN items i ON i.id = c.item_id
         JOIN users u ON u.id = c.claimant_id
         LEFT JOIN handovers h ON h.claim_id = c.id
         ${whereClause}
         ORDER BY
           CASE c.status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END,
           c.created_at DESC, c.id DESC`
      )
      .all(...params);

    const claims = rows.map((row) => ({
      id: row.id,
      itemId: row.item_id,
      itemCode: row.item_code,
      itemTitle: row.item_title,
      itemCategory: row.item_category,
      itemLocation: row.item_location,
      itemStatus: row.item_status,
      itemImageUrl: row.item_image_path || null,
      itemOnChainRegistered: Boolean(row.item_on_chain_registered),
      itemBlockchainTxHash: row.item_blockchain_tx_hash || '',
      proofDescription: row.proof_description,
      hasProofImage: Boolean(row.proof_image_path),
      status: row.status,
      adminNotes: row.admin_notes || '',
      decisionHash: row.decision_hash || '',
      blockchainTxHash: row.blockchain_tx_hash || '',
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at || null,
      claimant: {
        id: row.claimant_id,
        fullName: row.claimant_name,
        campusId: row.claimant_campus_id,
        email: row.claimant_email,
        department: row.claimant_department || '',
        role: row.claimant_role,
      },
      handover: row.handover_id
        ? {
            id: row.handover_id,
            handedOverAt: row.handed_over_at,
            handoverNotes: row.handover_notes || '',
            handoverHash: row.handover_hash || '',
            blockchainTxHash: row.handover_tx_hash || '',
          }
        : null,
    }));

    return res.json({ claims });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/claims/:id/review
 * Atomically approves or rejects a claim.
 * Approving one claim automatically rejects all other pending claims for the same item.
 */
router.patch('/claims/:id/review', (req, res, next) => {
  try {
    const claimId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(claimId) || claimId <= 0) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    const action = cleanString(req.body?.action, 20).toUpperCase();
    const adminNotes = cleanString(req.body?.adminNotes, 500);

    if (action !== 'APPROVE' && action !== 'REJECT') {
      return res.status(400).json({ error: 'Action must be APPROVE or REJECT.' });
    }

    const targetClaimStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const db = getDb();

    const reviewClaimTx = db.transaction(() => {
      const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(claimId);
      if (!claim) {
        const err = new Error('Claim not found.');
        err.statusCode = 404;
        throw err;
      }

      assertValidClaimTransition(claim.status, targetClaimStatus);

      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
      if (!item) {
        const err = new Error('Associated item not found.');
        err.statusCode = 404;
        throw err;
      }

      if (item.on_chain_registered === 1) {
        const err = new Error(
          'This item is anchored on the blockchain. Record the claim decision via the MetaMask-verified blockchain workflow.'
        );
        err.statusCode = 409;
        throw err;
      }

      const decidedAtIso = new Date().toISOString();
      const decisionSalt = generateSaltHex();
      const decisionHash = computeClaimDecisionHash({
        itemCode: item.item_code,
        claimId: claim.id,
        outcome: targetClaimStatus,
        adminUserId: req.user.id,
        decidedAtIso,
        decisionSalt,
      });

      if (targetClaimStatus === 'APPROVED') {
        const existingApproved = db
          .prepare(
            "SELECT id FROM claims WHERE item_id = ? AND status = 'APPROVED'"
          )
          .get(item.id);
        if (existingApproved) {
          const err = new Error(
            'Another ownership claim has already been approved for this item.'
          );
          err.statusCode = 409;
          throw err;
        }

        assertValidItemTransition(item.status, 'CLAIM_APPROVED');

        db.prepare(
          `UPDATE claims
           SET status = 'APPROVED', reviewed_by = ?, admin_notes = ?,
               decision_salt = ?, decision_hash = ?, reviewed_at = datetime('now')
           WHERE id = ?`
        ).run(req.user.id, adminNotes, decisionSalt, decisionHash, claim.id);

        // Automatically reject every other pending claim for the same item
        const competingClaims = db
          .prepare(
            "SELECT id, claimant_id FROM claims WHERE item_id = ? AND id != ? AND status = 'PENDING'"
          )
          .all(item.id, claim.id);

        const autoRejectReason =
          'Another ownership claim for this item was verified and approved.';

        for (const other of competingClaims) {
          const otherSalt = generateSaltHex();
          const otherHash = computeClaimDecisionHash({
            itemCode: item.item_code,
            claimId: other.id,
            outcome: 'REJECTED',
            adminUserId: req.user.id,
            decidedAtIso,
            decisionSalt: otherSalt,
          });

          db.prepare(
            `UPDATE claims
             SET status = 'REJECTED', reviewed_by = ?, admin_notes = ?,
                 decision_salt = ?, decision_hash = ?, reviewed_at = datetime('now')
             WHERE id = ?`
          ).run(req.user.id, autoRejectReason, otherSalt, otherHash, other.id);

          createNotification(db, {
            userId: other.claimant_id,
            itemCode: item.item_code,
            type: 'CLAIM_DECISION',
            title: `Claim not approved · ${item.item_code}`,
            message: `Your claim for "${item.title}" was closed because another ownership claim was verified.`,
          });
        }

        db.prepare(
          `UPDATE items
           SET status = 'CLAIM_APPROVED', updated_at = datetime('now')
           WHERE id = ?`
        ).run(item.id);

        createNotification(db, {
          userId: claim.claimant_id,
          itemCode: item.item_code,
          type: 'CLAIM_DECISION',
          title: `Ownership claim approved · ${item.item_code}`,
          message: `Your claim for "${item.title}" was approved. Please visit the Campus Lost & Found desk with your college ID for handover.`,
        });

        createNotification(db, {
          userId: item.reporter_id,
          itemCode: item.item_code,
          type: 'CLAIM_DECISION',
          title: `Owner verified for ${item.item_code}`,
          message: `An ownership claim for "${item.title}" has been approved and is awaiting desk handover.`,
        });

        return {
          claimId: claim.id,
          claimStatus: 'APPROVED',
          itemStatus: 'CLAIM_APPROVED',
          autoRejectedCount: competingClaims.length,
          decisionHash,
        };
      }

      // REJECT flow
      db.prepare(
        `UPDATE claims
         SET status = 'REJECTED', reviewed_by = ?, admin_notes = ?,
             decision_salt = ?, decision_hash = ?, reviewed_at = datetime('now')
         WHERE id = ?`
      ).run(req.user.id, adminNotes, decisionSalt, decisionHash, claim.id);

      const remainingPending = db
        .prepare(
          "SELECT COUNT(*) AS count FROM claims WHERE item_id = ? AND status = 'PENDING'"
        )
        .get(item.id);

      let resultingItemStatus = item.status;
      if (remainingPending.count === 0 && item.status === 'CLAIM_UNDER_REVIEW') {
        assertValidItemTransition(item.status, 'ACTIVE');
        db.prepare(
          `UPDATE items
           SET status = 'ACTIVE', updated_at = datetime('now')
           WHERE id = ?`
        ).run(item.id);
        resultingItemStatus = 'ACTIVE';
      }

      createNotification(db, {
        userId: claim.claimant_id,
        itemCode: item.item_code,
        type: 'CLAIM_DECISION',
        title: `Claim not approved · ${item.item_code}`,
        message: adminNotes
          ? `Your ownership claim for "${item.title}" was not approved: ${adminNotes}`
          : `Your ownership claim for "${item.title}" was not approved by the campus office.`,
      });

      return {
        claimId: claim.id,
        claimStatus: 'REJECTED',
        itemStatus: resultingItemStatus,
        autoRejectedCount: 0,
        decisionHash,
      };
    });

    const outcome = reviewClaimTx();

    return res.json({
      message:
        outcome.claimStatus === 'APPROVED'
          ? 'Ownership claim approved. Other pending claims for this item were automatically rejected.'
          : 'Ownership claim rejected.',
      ...outcome,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/admin/handovers
 * Confirms physical desk return for an item in CLAIM_APPROVED status.
 */
router.post('/handovers', (req, res, next) => {
  try {
    const validation = validateHandoverInput(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.errors[0],
        details: validation.errors,
      });
    }

    const db = getDb();
    const { itemCode, handoverNotes } = validation.data;

    const confirmHandoverTx = db.transaction(() => {
      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(itemCode);

      if (!item) {
        const err = new Error('Item not found.');
        err.statusCode = 404;
        throw err;
      }

      if (item.on_chain_registered === 1) {
        const err = new Error(
          'This item is anchored on the blockchain. Confirm physical handover via the MetaMask-verified blockchain workflow.'
        );
        err.statusCode = 409;
        throw err;
      }

      assertValidItemTransition(item.status, 'HANDED_OVER');

      const approvedClaim = db
        .prepare(
          "SELECT * FROM claims WHERE item_id = ? AND status = 'APPROVED'"
        )
        .get(item.id);

      if (!approvedClaim) {
        const err = new Error(
          'An approved ownership claim is required before confirming handover.'
        );
        err.statusCode = 409;
        throw err;
      }

      const existingHandover = db
        .prepare('SELECT id FROM handovers WHERE item_id = ?')
        .get(item.id);
      if (existingHandover) {
        const err = new Error('Handover has already been recorded for this item.');
        err.statusCode = 409;
        throw err;
      }

      const handedOverAtIso = new Date().toISOString();
      const handoverSalt = generateSaltHex();
      const handoverHash = computeHandoverHash({
        itemCode: item.item_code,
        claimId: approvedClaim.id,
        adminUserId: req.user.id,
        handedOverAtIso,
        handoverSalt,
      });

      const info = db
        .prepare(
          `INSERT INTO handovers (
             item_id, claim_id, verified_by_admin_id, recipient_id,
             handover_notes, handover_salt, handover_hash
           )
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          item.id,
          approvedClaim.id,
          req.user.id,
          approvedClaim.claimant_id,
          handoverNotes,
          handoverSalt,
          handoverHash
        );

      db.prepare(
        `UPDATE items
         SET status = 'HANDED_OVER', updated_at = datetime('now')
         WHERE id = ?`
      ).run(item.id);

      createNotification(db, {
        userId: approvedClaim.claimant_id,
        itemCode: item.item_code,
        type: 'HANDOVER_CONFIRMED',
        title: `Handover confirmed · ${item.item_code}`,
        message: `Physical handover of "${item.title}" has been confirmed by the Campus Lost & Found office.`,
      });

      if (item.reporter_id !== approvedClaim.claimant_id) {
        createNotification(db, {
          userId: item.reporter_id,
          itemCode: item.item_code,
          type: 'HANDOVER_CONFIRMED',
          title: `Item returned to owner · ${item.item_code}`,
          message: `The item "${item.title}" you reported has been verified and returned to its owner.`,
        });
      }

      return db
        .prepare('SELECT * FROM handovers WHERE id = ?')
        .get(info.lastInsertRowid);
    });

    const handover = confirmHandoverTx();

    return res.status(201).json({
      message: 'Physical handover confirmed and item marked as HANDED_OVER.',
      handover: {
        id: handover.id,
        itemId: handover.item_id,
        claimId: handover.claim_id,
        recipientId: handover.recipient_id,
        handoverNotes: handover.handover_notes,
        handoverHash: handover.handover_hash,
        handedOverAt: handover.handed_over_at,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/handovers
 * Lists all confirmed handovers.
 */
router.get('/handovers', (_req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT
           h.id, h.handover_notes, h.handover_hash, h.handed_over_at,
           i.item_code, i.title AS item_title,
           r.full_name AS recipient_name, r.campus_id AS recipient_campus_id,
           a.full_name AS admin_name
         FROM handovers h
         JOIN items i ON i.id = h.item_id
         JOIN users r ON r.id = h.recipient_id
         JOIN users a ON a.id = h.verified_by_admin_id
         ORDER BY h.handed_over_at DESC, h.id DESC`
      )
      .all();

    return res.json({
      handovers: rows.map((row) => ({
        id: row.id,
        itemCode: row.item_code,
        itemTitle: row.item_title,
        recipientName: row.recipient_name,
        recipientCampusId: row.recipient_campus_id,
        verifiedByAdmin: row.admin_name,
        handoverNotes: row.handover_notes,
        handoverHash: row.handover_hash,
        handedOverAt: row.handed_over_at,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/admin/users
 * Lists registered campus users without exposing password hashes.
 */
router.get('/users', (_req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, full_name, email, campus_id, department, phone, role,
                wallet_address, wallet_verified, is_active, created_at
         FROM users
         ORDER BY created_at DESC, id DESC`
      )
      .all();

    const users = rows.map((row) => ({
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
    }));

    return res.json({ users });
  } catch (err) {
    return next(err);
  }
});

/**
 * PATCH /api/admin/users/:id/status
 * Activates or deactivates a campus account (cannot deactivate self).
 */
router.patch('/users/:id/status', (req, res, next) => {
  try {
    const userId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (userId === req.user.id) {
      return res.status(400).json({
        error: 'You cannot deactivate your own administrator account.',
      });
    }

    if (typeof req.body?.isActive !== 'boolean') {
      return res.status(400).json({ error: 'isActive boolean value is required.' });
    }

    const db = getDb();
    const result = db
      .prepare(
        `UPDATE users
         SET is_active = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(req.body.isActive ? 1 : 0, userId);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({
      message: req.body.isActive
        ? 'Campus account reactivated.'
        : 'Campus account deactivated.',
      userId,
      isActive: req.body.isActive,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
