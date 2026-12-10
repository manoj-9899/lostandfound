import crypto from 'node:crypto';
import express from 'express';
import { ethers } from 'ethers';
import { getDb } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';
import { requireRoles } from '../middleware/roleGuard.js';
import {
  buildWalletChallengeMessage,
  getBlockchainStatus,
  getContractConfig,
  isAuthorizedRegistrarOnChain,
  readOnChainItem,
  recoverSignerAddress,
  verifyContractTransactionReceipt,
} from '../services/blockchainService.js';
import {
  computeClaimDecisionHash,
  computeCloseReasonHash,
  computeHandoverHash,
  computePublicItemHash,
  generateSaltHex,
} from '../utils/hashHelper.js';
import {
  assertValidClaimTransition,
  assertValidItemTransition,
} from '../utils/lifecycle.js';
import { createNotification } from '../utils/notificationHelper.js';
import { cleanString, validateHandoverInput } from '../utils/validators.js';

const router = express.Router();

function requireVerifiedAdminWallet(req, res, next) {
  if (!req.user?.walletVerified || !req.user?.walletAddress) {
    return res.status(403).json({
      error:
        'Connect and cryptographically verify your authorized registrar wallet in MetaMask before performing blockchain writes.',
    });
  }
  return next();
}

/**
 * GET /api/blockchain/config
 * Public read-only contract address, ABI, chainId, and live local Hardhat status.
 */
router.get('/config', async (_req, res, next) => {
  try {
    const status = await getBlockchainStatus();
    return res.json(status);
  } catch (err) {
    return next(err);
  }
});

// All remaining routes under /api/blockchain are strictly for authorized administrators.
router.use(authenticate, requireRoles('admin'));

/**
 * GET /api/blockchain/activity
 * Live Hardhat node status + real verified blockchain transaction log from SQLite.
 */
router.get('/activity', async (_req, res, next) => {
  try {
    const [status] = await Promise.all([getBlockchainStatus()]);
    const db = getDb();

    const rows = db
      .prepare(
        `SELECT
           bt.id, bt.item_code, bt.action, bt.payload_hash, bt.tx_hash,
           bt.block_number, bt.actor_wallet, bt.verified_at,
           u.full_name AS admin_name,
           i.title AS item_title, i.status AS item_status
         FROM blockchain_transactions bt
         JOIN users u ON u.id = bt.admin_user_id
         LEFT JOIN items i ON i.item_code = bt.item_code
         ORDER BY bt.verified_at DESC, bt.id DESC
         LIMIT 50`
      )
      .all();

    return res.json({
      status: {
        contractName: status.contractName,
        contractAddress: status.contractAddress,
        chainId: status.chainId,
        nodeConnected: status.nodeConnected,
        contractDeployed: status.contractDeployed,
        blockNumber: status.blockNumber,
        totalRegisteredItems: status.totalRegisteredItems,
      },
      transactions: rows.map((row) => ({
        id: row.id,
        itemCode: row.item_code,
        itemTitle: row.item_title || '',
        itemStatus: row.item_status || '',
        action: row.action,
        payloadHash: row.payload_hash,
        txHash: row.tx_hash,
        blockNumber: row.block_number,
        actorWallet: row.actor_wallet,
        adminName: row.admin_name,
        verifiedAt: row.verified_at,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/blockchain/wallet/challenge
 * Issues a single-use 5-minute nonce challenge for MetaMask personal_sign.
 */
router.post('/wallet/challenge', async (req, res, next) => {
  try {
    const rawWallet = cleanString(req.body?.walletAddress, 64);
    if (!ethers.isAddress(rawWallet)) {
      return res.status(400).json({ error: 'Valid Ethereum wallet address is required.' });
    }

    const walletAddress = ethers.getAddress(rawWallet);
    const config = getContractConfig();

    const isRegistrar = await isAuthorizedRegistrarOnChain(walletAddress);
    if (!isRegistrar) {
      return res.status(403).json({
        error:
          'This MetaMask wallet is NOT an authorized registrar in CampusLedgerRegistry. Connect an authorized registrar account.',
      });
    }

    const db = getDb();
    const boundToOther = db
      .prepare(
        'SELECT id FROM users WHERE wallet_address = ? COLLATE NOCASE AND id != ?'
      )
      .get(walletAddress, req.user.id);

    if (boundToOther) {
      return res.status(409).json({
        error: 'This registrar wallet is already linked to another administrator account.',
      });
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

    // Clean expired nonces & insert new challenge
    db.prepare('DELETE FROM wallet_nonces WHERE expires_at < ? OR used = 1').run(
      new Date().toISOString()
    );
    db.prepare(
      `INSERT INTO wallet_nonces (user_id, wallet_address, nonce, expires_at)
       VALUES (?, ?, ?, ?)`
    ).run(req.user.id, walletAddress, nonce, expiresAt);

    const message = buildWalletChallengeMessage({
      userId: req.user.id,
      walletAddress,
      nonce,
      chainId: config.chainId,
    });

    return res.json({
      walletAddress,
      nonce,
      expiresAt,
      chainId: config.chainId,
      message,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/blockchain/wallet/verify
 * Verifies the cryptographic MetaMask signature and binds the registrar wallet to the admin account.
 */
router.post('/wallet/verify', async (req, res, next) => {
  try {
    const rawWallet = cleanString(req.body?.walletAddress, 64);
    const nonce = cleanString(req.body?.nonce, 80);
    const signature = cleanString(req.body?.signature, 300);

    if (!ethers.isAddress(rawWallet) || !nonce || !signature) {
      return res.status(400).json({
        error: 'walletAddress, nonce, and cryptographic signature are required.',
      });
    }

    const walletAddress = ethers.getAddress(rawWallet);
    const db = getDb();

    const nonceRow = db
      .prepare(
        `SELECT * FROM wallet_nonces
         WHERE user_id = ? AND wallet_address = ? COLLATE NOCASE AND nonce = ? AND used = 0`
      )
      .get(req.user.id, walletAddress, nonce);

    if (!nonceRow) {
      return res.status(400).json({
        error: 'Wallet verification challenge is invalid or has already been used.',
      });
    }

    if (new Date(nonceRow.expires_at).getTime() < Date.now()) {
      db.prepare('UPDATE wallet_nonces SET used = 1 WHERE id = ?').run(nonceRow.id);
      return res.status(400).json({
        error: 'Wallet verification challenge expired. Request a new challenge.',
      });
    }

    const config = getContractConfig();
    const expectedMessage = buildWalletChallengeMessage({
      userId: req.user.id,
      walletAddress,
      nonce,
      chainId: config.chainId,
    });

    const recoveredAddress = recoverSignerAddress(expectedMessage, signature);
    if (!recoveredAddress || recoveredAddress !== walletAddress) {
      return res.status(401).json({
        error: 'Cryptographic signature verification failed. Wallet ownership not proven.',
      });
    }

    const isRegistrar = await isAuthorizedRegistrarOnChain(walletAddress);
    if (!isRegistrar) {
      return res.status(403).json({
        error: 'This wallet is no longer authorized as a registrar on CampusLedgerRegistry.',
      });
    }

    const bindWalletTx = db.transaction(() => {
      const boundToOther = db
        .prepare(
          'SELECT id FROM users WHERE wallet_address = ? COLLATE NOCASE AND id != ?'
        )
        .get(walletAddress, req.user.id);

      if (boundToOther) {
        const err = new Error(
          'This registrar wallet is already linked to another administrator account.'
        );
        err.statusCode = 409;
        throw err;
      }

      db.prepare('UPDATE wallet_nonces SET used = 1 WHERE id = ?').run(nonceRow.id);
      db.prepare(
        `UPDATE users
         SET wallet_address = ?, wallet_verified = 1,
             wallet_verified_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(walletAddress, req.user.id);
    });

    bindWalletTx();

    return res.json({
      message: 'Administrator registrar wallet verified and linked successfully.',
      walletAddress,
      walletVerified: true,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * DELETE /api/blockchain/wallet
 * Unlinks the administrator's verified wallet from their account.
 */
router.delete('/wallet', (req, res, next) => {
  try {
    const db = getDb();
    db.prepare(
      `UPDATE users
       SET wallet_address = NULL, wallet_verified = 0,
           wallet_verified_at = NULL, updated_at = datetime('now')
       WHERE id = ?`
    ).run(req.user.id);

    return res.json({ message: 'Admin registrar wallet unlinked.' });
  } catch (err) {
    return next(err);
  }
});

// -----------------------------------------------------------------------------
// 1. Item Registration On-Chain (Prepare -> MetaMask Sign -> Confirm Receipt)
// -----------------------------------------------------------------------------

router.post(
  '/items/:itemCode/prepare-register',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const db = getDb();
      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(cleanString(req.params.itemCode, 40));

      if (!item) {
        return res.status(404).json({ error: 'Item not found.' });
      }

      if (item.on_chain_registered === 1) {
        return res.status(409).json({
          error: 'This item is already registered on the blockchain.',
        });
      }

      if (item.status !== 'PENDING_REVIEW' && item.status !== 'ACTIVE') {
        return res.status(400).json({
          error: `Items in status ${item.status} cannot be registered on-chain.`,
        });
      }

      // Check live smart contract to avoid wasting gas on a duplicate code
      const onChain = await readOnChainItem(item.item_code);
      if (onChain.exists) {
        return res.status(409).json({
          error:
            'This item code already exists on-chain. Use "Sync with Blockchain" to reconcile SQLite.',
        });
      }

      const canonicalHash = computePublicItemHash({
        itemCode: item.item_code,
        reportType: item.report_type,
        title: item.title,
        category: item.category,
        description: item.description,
        location: item.location,
        dateOccurred: item.date_occurred,
        imageSha256: item.image_sha256,
      });

      const adminNotes = cleanString(req.body?.adminNotes, 500);
      const metadataJson = JSON.stringify({ adminNotes });

      // Replace any previous stale REGISTER intent by this admin for the same item
      db.prepare(
        "DELETE FROM blockchain_intents WHERE item_code = ? AND action = 'REGISTER' AND admin_user_id = ?"
      ).run(item.item_code, req.user.id);

      const intentInfo = db
        .prepare(
          `INSERT INTO blockchain_intents (item_code, action, payload_hash, metadata_json, admin_user_id)
           VALUES (?, 'REGISTER', ?, ?, ?)`
        )
        .run(item.item_code, canonicalHash, metadataJson, req.user.id);

      return res.json({
        intentId: intentInfo.lastInsertRowid,
        itemCode: item.item_code,
        itemTypeIndex: item.report_type === 'LOST' ? 0 : 1,
        recordHash: canonicalHash,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/items/:itemCode/confirm-register',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const db = getDb();
      const itemCode = cleanString(req.params.itemCode, 40).toUpperCase();
      const txHash = cleanString(req.body?.txHash, 100);
      const intentId = Number.parseInt(req.body?.intentId, 10);

      // Idempotent handling for repeated submissions of an already verified transaction
      const alreadyLogged = db
        .prepare(
          "SELECT * FROM blockchain_transactions WHERE tx_hash = ? AND action = 'REGISTER'"
        )
        .get(txHash);
      if (alreadyLogged) {
        if (String(alreadyLogged.item_code || '').toUpperCase() !== itemCode) {
          return res.status(409).json({
            error: 'This transaction hash is already recorded for a different item.',
          });
        }
        return res.json({
          message: 'Registration transaction was already verified and recorded.',
          idempotent: true,
          txHash: alreadyLogged.tx_hash,
          blockNumber: alreadyLogged.block_number,
        });
      }

      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(itemCode);
      if (!item) {
        return res.status(404).json({ error: 'Item not found.' });
      }

      const intent = Number.isInteger(intentId)
        ? db
            .prepare(
              "SELECT * FROM blockchain_intents WHERE id = ? AND item_code = ? AND action = 'REGISTER'"
            )
            .get(intentId, item.item_code)
        : db
            .prepare(
              "SELECT * FROM blockchain_intents WHERE item_code = ? AND action = 'REGISTER' AND admin_user_id = ? ORDER BY id DESC LIMIT 1"
            )
            .get(item.item_code, req.user.id);

      const expectedHash =
        intent?.payload_hash ||
        computePublicItemHash({
          itemCode: item.item_code,
          reportType: item.report_type,
          title: item.title,
          category: item.category,
          description: item.description,
          location: item.location,
          dateOccurred: item.date_occurred,
          imageSha256: item.image_sha256,
        });

      const verified = await verifyContractTransactionReceipt({
        txHash,
        expectedFrom: req.user.walletAddress,
        expectedEventName: 'ItemRegistered',
        expectedItemCode: item.item_code,
        expectedHashField: 'recordHash',
        expectedHashValue: expectedHash,
      });

      const metadata = intent ? JSON.parse(intent.metadata_json || '{}') : {};
      const adminNotes = cleanString(
        req.body?.adminNotes ?? metadata.adminNotes ?? item.admin_notes,
        500
      );

      const commitTx = db.transaction(() => {
        const freshItem = db
          .prepare('SELECT * FROM items WHERE id = ?')
          .get(item.id);

        if (freshItem.on_chain_registered === 1) {
          const err = new Error('This item is already registered on the blockchain.');
          err.statusCode = 409;
          throw err;
        }

        if (freshItem.status === 'PENDING_REVIEW') {
          assertValidItemTransition(freshItem.status, 'ACTIVE');
        } else if (freshItem.status !== 'ACTIVE') {
          const err = new Error(
            `Items in status ${freshItem.status} cannot be registered on-chain.`
          );
          err.statusCode = 409;
          throw err;
        }

        db.prepare(
          `UPDATE items
           SET status = 'ACTIVE', admin_notes = ?, record_hash = ?,
               blockchain_tx_hash = ?, on_chain_registered = 1,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(adminNotes, expectedHash, verified.txHash, freshItem.id);

        db.prepare(
          `INSERT INTO blockchain_transactions (
             item_code, action, payload_hash, tx_hash, block_number,
             admin_user_id, actor_wallet
           )
           VALUES (?, 'REGISTER', ?, ?, ?, ?, ?)`
        ).run(
          freshItem.item_code,
          expectedHash,
          verified.txHash,
          verified.blockNumber,
          req.user.id,
          verified.actorWallet
        );

        db.prepare(
          "DELETE FROM blockchain_intents WHERE item_code = ? AND action = 'REGISTER'"
        ).run(freshItem.item_code);

        createNotification(db, {
          userId: freshItem.reporter_id,
          itemCode: freshItem.item_code,
          type: 'REPORT_STATUS',
          title: `Report registered on-chain · ${freshItem.item_code}`,
          message: `Your ${freshItem.report_type.toLowerCase()} report "${freshItem.title}" is now published and anchored on the campus blockchain (Block #${verified.blockNumber}).`,
        });
      });

      commitTx();

      return res.json({
        message: `Item ${item.item_code} registered on-chain (Block #${verified.blockNumber}).`,
        txHash: verified.txHash,
        blockNumber: verified.blockNumber,
        recordHash: expectedHash,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 2. Claim Resolution On-Chain (Approve or Reject)
// -----------------------------------------------------------------------------

router.post(
  '/claims/:claimId/prepare-decision',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const claimId = Number.parseInt(req.params.claimId, 10);
      const action = cleanString(req.body?.action, 20).toUpperCase();
      const adminNotes = cleanString(req.body?.adminNotes, 500);

      if (!Number.isInteger(claimId) || claimId <= 0) {
        return res.status(404).json({ error: 'Claim not found.' });
      }
      if (action !== 'APPROVE' && action !== 'REJECT') {
        return res.status(400).json({ error: 'Action must be APPROVE or REJECT.' });
      }

      const db = getDb();
      const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(claimId);
      if (!claim) {
        return res.status(404).json({ error: 'Claim not found.' });
      }

      const targetClaimStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      assertValidClaimTransition(claim.status, targetClaimStatus);

      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
      if (!item || item.on_chain_registered !== 1) {
        return res.status(409).json({
          error:
            'Register this item on-chain first before recording claim decisions on the blockchain.',
        });
      }

      if (action === 'APPROVE') {
        const existingApproved = db
          .prepare(
            "SELECT id FROM claims WHERE item_id = ? AND status = 'APPROVED'"
          )
          .get(item.id);
        if (existingApproved) {
          return res.status(409).json({
            error: 'Another ownership claim has already been approved for this item.',
          });
        }
        assertValidItemTransition(item.status, 'CLAIM_APPROVED');
      }

      const onChain = await readOnChainItem(item.item_code);
      if (!onChain.exists || onChain.item.status !== 'Registered') {
        return res.status(409).json({
          error: `On-chain item status is "${onChain.item?.status || 'Not Found'}". Expected "Registered".`,
        });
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

      const intentAction =
        action === 'APPROVE' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED';

      db.prepare(
        'DELETE FROM blockchain_intents WHERE item_code = ? AND claim_id = ? AND action = ?'
      ).run(item.item_code, claim.id, intentAction);

      const intentInfo = db
        .prepare(
          `INSERT INTO blockchain_intents (
             item_code, claim_id, action, payload_hash, salt, metadata_json, admin_user_id
           )
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          item.item_code,
          claim.id,
          intentAction,
          decisionHash,
          decisionSalt,
          JSON.stringify({ adminNotes, decidedAtIso }),
          req.user.id
        );

      return res.json({
        intentId: intentInfo.lastInsertRowid,
        claimId: claim.id,
        itemCode: item.item_code,
        action,
        contractMethod: action === 'APPROVE' ? 'approveClaim' : 'recordClaimRejection',
        decisionHash,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/claims/:claimId/confirm-decision',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const claimId = Number.parseInt(req.params.claimId, 10);
      const intentId = Number.parseInt(req.body?.intentId, 10);
      const action = cleanString(req.body?.action, 20).toUpperCase();
      const txHash = cleanString(req.body?.txHash, 100);

      if (!Number.isInteger(claimId) || claimId <= 0) {
        return res.status(404).json({ error: 'Claim not found.' });
      }
      if (action !== 'APPROVE' && action !== 'REJECT') {
        return res.status(400).json({ error: 'Action must be APPROVE or REJECT.' });
      }

      const db = getDb();
      const intentAction =
        action === 'APPROVE' ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED';

      // Idempotency check
      const alreadyLogged = db
        .prepare(
          'SELECT * FROM blockchain_transactions WHERE tx_hash = ? AND action = ?'
        )
        .get(txHash, intentAction);
      if (alreadyLogged) {
        const claimRow = db.prepare('SELECT item_id FROM claims WHERE id = ?').get(claimId);
        const itemRow = claimRow
          ? db.prepare('SELECT item_code FROM items WHERE id = ?').get(claimRow.item_id)
          : null;
        if (
          itemRow &&
          String(alreadyLogged.item_code || '').toUpperCase() !==
            String(itemRow.item_code || '').toUpperCase()
        ) {
          return res.status(409).json({
            error: 'This transaction hash is already recorded for a different item.',
          });
        }
        return res.json({
          message: 'Claim decision transaction was already verified and recorded.',
          idempotent: true,
          txHash: alreadyLogged.tx_hash,
          blockNumber: alreadyLogged.block_number,
        });
      }

      const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(claimId);
      if (!claim) {
        return res.status(404).json({ error: 'Claim not found.' });
      }

      const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
      if (!item) {
        return res.status(404).json({ error: 'Associated item not found.' });
      }

      const intent = Number.isInteger(intentId)
        ? db
            .prepare(
              'SELECT * FROM blockchain_intents WHERE id = ? AND claim_id = ? AND action = ?'
            )
            .get(intentId, claim.id, intentAction)
        : db
            .prepare(
              'SELECT * FROM blockchain_intents WHERE claim_id = ? AND action = ? AND admin_user_id = ? ORDER BY id DESC LIMIT 1'
            )
            .get(claim.id, intentAction, req.user.id);

      if (!intent) {
        return res.status(400).json({
          error:
            'Prepared claim decision intent not found. Please prepare the decision again.',
        });
      }

      const verified = await verifyContractTransactionReceipt({
        txHash,
        expectedFrom: req.user.walletAddress,
        expectedEventName: action === 'APPROVE' ? 'ClaimApproved' : 'ClaimRejected',
        expectedItemCode: item.item_code,
        expectedHashField: 'decisionHash',
        expectedHashValue: intent.payload_hash,
      });

      const metadata = JSON.parse(intent.metadata_json || '{}');
      const adminNotes = cleanString(
        req.body?.adminNotes ?? metadata.adminNotes,
        500
      );
      const decidedAtIso = metadata.decidedAtIso || new Date().toISOString();

      const commitDecisionTx = db.transaction(() => {
        const freshClaim = db.prepare('SELECT * FROM claims WHERE id = ?').get(claim.id);
        const freshItem = db.prepare('SELECT * FROM items WHERE id = ?').get(item.id);
        const targetClaimStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';

        assertValidClaimTransition(freshClaim.status, targetClaimStatus);

        if (action === 'APPROVE') {
          const existingApproved = db
            .prepare(
              "SELECT id FROM claims WHERE item_id = ? AND status = 'APPROVED'"
            )
            .get(freshItem.id);
          if (existingApproved) {
            const err = new Error(
              'Another claim has already been approved for this item.'
            );
            err.statusCode = 409;
            throw err;
          }

          assertValidItemTransition(freshItem.status, 'CLAIM_APPROVED');

          db.prepare(
            `UPDATE claims
             SET status = 'APPROVED', reviewed_by = ?, admin_notes = ?,
                 decision_salt = ?, decision_hash = ?, blockchain_tx_hash = ?,
                 reviewed_at = datetime('now')
             WHERE id = ?`
          ).run(
            req.user.id,
            adminNotes,
            intent.salt,
            intent.payload_hash,
            verified.txHash,
            freshClaim.id
          );

          // Auto-reject competing pending claims off-chain
          const competingClaims = db
            .prepare(
              "SELECT id, claimant_id FROM claims WHERE item_id = ? AND id != ? AND status = 'PENDING'"
            )
            .all(freshItem.id, freshClaim.id);

          for (const other of competingClaims) {
            const otherSalt = generateSaltHex();
            const otherHash = computeClaimDecisionHash({
              itemCode: freshItem.item_code,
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
            ).run(
              req.user.id,
              'Another ownership claim for this item was verified and approved on-chain.',
              otherSalt,
              otherHash,
              other.id
            );

            createNotification(db, {
              userId: other.claimant_id,
              itemCode: freshItem.item_code,
              type: 'CLAIM_DECISION',
              title: `Claim not approved · ${freshItem.item_code}`,
              message: `Your claim for "${freshItem.title}" was closed because another claim was verified.`,
            });
          }

          db.prepare(
            `UPDATE items
             SET status = 'CLAIM_APPROVED', updated_at = datetime('now')
             WHERE id = ?`
          ).run(freshItem.id);

          createNotification(db, {
            userId: freshClaim.claimant_id,
            itemCode: freshItem.item_code,
            type: 'CLAIM_DECISION',
            title: `Claim approved on-chain · ${freshItem.item_code}`,
            message: `Your ownership claim for "${freshItem.title}" was approved (Block #${verified.blockNumber}). Bring your college ID to the campus desk for handover.`,
          });

          createNotification(db, {
            userId: freshItem.reporter_id,
            itemCode: freshItem.item_code,
            type: 'CLAIM_DECISION',
            title: `Owner verified · ${freshItem.item_code}`,
            message: `An ownership claim for "${freshItem.title}" was approved on-chain and awaits physical handover.`,
          });
        } else {
          db.prepare(
            `UPDATE claims
             SET status = 'REJECTED', reviewed_by = ?, admin_notes = ?,
                 decision_salt = ?, decision_hash = ?, blockchain_tx_hash = ?,
                 reviewed_at = datetime('now')
             WHERE id = ?`
          ).run(
            req.user.id,
            adminNotes,
            intent.salt,
            intent.payload_hash,
            verified.txHash,
            freshClaim.id
          );

          const remainingPending = db
            .prepare(
              "SELECT COUNT(*) AS count FROM claims WHERE item_id = ? AND status = 'PENDING'"
            )
            .get(freshItem.id);

          if (remainingPending.count === 0 && freshItem.status === 'CLAIM_UNDER_REVIEW') {
            assertValidItemTransition(freshItem.status, 'ACTIVE');
            db.prepare(
              `UPDATE items SET status = 'ACTIVE', updated_at = datetime('now') WHERE id = ?`
            ).run(freshItem.id);
          }

          createNotification(db, {
            userId: freshClaim.claimant_id,
            itemCode: freshItem.item_code,
            type: 'CLAIM_DECISION',
            title: `Claim not approved · ${freshItem.item_code}`,
            message: adminNotes
              ? `Your claim for "${freshItem.title}" was rejected: ${adminNotes}`
              : `Your claim for "${freshItem.title}" was rejected by the campus office.`,
          });
        }

        db.prepare(
          `INSERT INTO blockchain_transactions (
             item_code, action, payload_hash, tx_hash, block_number,
             admin_user_id, actor_wallet
           )
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          freshItem.item_code,
          intentAction,
          intent.payload_hash,
          verified.txHash,
          verified.blockNumber,
          req.user.id,
          verified.actorWallet
        );

        db.prepare('DELETE FROM blockchain_intents WHERE id = ?').run(intent.id);
      });

      commitDecisionTx();

      return res.json({
        message:
          action === 'APPROVE'
            ? `Claim approved and verified on-chain (Block #${verified.blockNumber}).`
            : `Claim rejection logged on-chain (Block #${verified.blockNumber}).`,
        txHash: verified.txHash,
        blockNumber: verified.blockNumber,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 3. Physical Handover On-Chain (Prepare -> MetaMask Sign -> Confirm Receipt)
// -----------------------------------------------------------------------------

router.post(
  '/handovers/prepare',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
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

      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(itemCode);
      if (!item) {
        return res.status(404).json({ error: 'Item not found.' });
      }
      if (item.on_chain_registered !== 1) {
        return res.status(409).json({
          error: 'Item must be registered on-chain before recording an on-chain handover.',
        });
      }

      assertValidItemTransition(item.status, 'HANDED_OVER');

      const approvedClaim = db
        .prepare("SELECT * FROM claims WHERE item_id = ? AND status = 'APPROVED'")
        .get(item.id);
      if (!approvedClaim) {
        return res.status(409).json({
          error: 'An approved ownership claim is required before confirming handover.',
        });
      }

      const onChain = await readOnChainItem(item.item_code);
      if (!onChain.exists || onChain.item.status !== 'ClaimApproved') {
        return res.status(409).json({
          error: `On-chain item status is "${onChain.item?.status || 'Not Found'}". Expected "ClaimApproved".`,
        });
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

      db.prepare(
        "DELETE FROM blockchain_intents WHERE item_code = ? AND action = 'HANDED_OVER' AND admin_user_id = ?"
      ).run(item.item_code, req.user.id);

      const intentInfo = db
        .prepare(
          `INSERT INTO blockchain_intents (
             item_code, claim_id, action, payload_hash, salt, metadata_json, admin_user_id
           )
           VALUES (?, ?, 'HANDED_OVER', ?, ?, ?, ?)`
        )
        .run(
          item.item_code,
          approvedClaim.id,
          handoverHash,
          handoverSalt,
          JSON.stringify({ handoverNotes, handedOverAtIso }),
          req.user.id
        );

      return res.json({
        intentId: intentInfo.lastInsertRowid,
        itemCode: item.item_code,
        claimId: approvedClaim.id,
        handoverHash,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/handovers/confirm',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const db = getDb();
      const itemCode = cleanString(req.body?.itemCode, 40).toUpperCase();
      const txHash = cleanString(req.body?.txHash, 100);
      const intentId = Number.parseInt(req.body?.intentId, 10);

      // Idempotency check
      const alreadyLogged = db
        .prepare(
          "SELECT * FROM blockchain_transactions WHERE tx_hash = ? AND action = 'HANDED_OVER'"
        )
        .get(txHash);
      if (alreadyLogged) {
        if (String(alreadyLogged.item_code || '').toUpperCase() !== itemCode) {
          return res.status(409).json({
            error: 'This transaction hash is already recorded for a different item.',
          });
        }
        return res.json({
          message: 'Handover transaction was already verified and recorded.',
          idempotent: true,
          txHash: alreadyLogged.tx_hash,
          blockNumber: alreadyLogged.block_number,
        });
      }

      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(itemCode);
      if (!item) {
        return res.status(404).json({ error: 'Item not found.' });
      }

      const intent = Number.isInteger(intentId)
        ? db
            .prepare(
              "SELECT * FROM blockchain_intents WHERE id = ? AND item_code = ? AND action = 'HANDED_OVER'"
            )
            .get(intentId, item.item_code)
        : db
            .prepare(
              "SELECT * FROM blockchain_intents WHERE item_code = ? AND action = 'HANDED_OVER' AND admin_user_id = ? ORDER BY id DESC LIMIT 1"
            )
            .get(item.item_code, req.user.id);

      if (!intent) {
        return res.status(400).json({
          error: 'Prepared handover intent not found. Please prepare handover again.',
        });
      }

      const verified = await verifyContractTransactionReceipt({
        txHash,
        expectedFrom: req.user.walletAddress,
        expectedEventName: 'ItemHandedOver',
        expectedItemCode: item.item_code,
        expectedHashField: 'handoverHash',
        expectedHashValue: intent.payload_hash,
      });

      const metadata = JSON.parse(intent.metadata_json || '{}');
      const handoverNotes = cleanString(metadata.handoverNotes, 500);

      const commitHandoverTx = db.transaction(() => {
        const freshItem = db.prepare('SELECT * FROM items WHERE id = ?').get(item.id);
        assertValidItemTransition(freshItem.status, 'HANDED_OVER');

        const approvedClaim = db
          .prepare("SELECT * FROM claims WHERE item_id = ? AND status = 'APPROVED'")
          .get(freshItem.id);
        if (!approvedClaim) {
          const err = new Error('Approved claim not found.');
          err.statusCode = 409;
          throw err;
        }

        db.prepare(
          `INSERT INTO handovers (
             item_id, claim_id, verified_by_admin_id, recipient_id,
             handover_notes, handover_salt, handover_hash, blockchain_tx_hash
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          freshItem.id,
          approvedClaim.id,
          req.user.id,
          approvedClaim.claimant_id,
          handoverNotes,
          intent.salt,
          intent.payload_hash,
          verified.txHash
        );

        db.prepare(
          `UPDATE items
           SET status = 'HANDED_OVER', updated_at = datetime('now')
           WHERE id = ?`
        ).run(freshItem.id);

        db.prepare(
          `INSERT INTO blockchain_transactions (
             item_code, action, payload_hash, tx_hash, block_number,
             admin_user_id, actor_wallet
           )
           VALUES (?, 'HANDED_OVER', ?, ?, ?, ?, ?)`
        ).run(
          freshItem.item_code,
          intent.payload_hash,
          verified.txHash,
          verified.blockNumber,
          req.user.id,
          verified.actorWallet
        );

        db.prepare('DELETE FROM blockchain_intents WHERE id = ?').run(intent.id);

        createNotification(db, {
          userId: approvedClaim.claimant_id,
          itemCode: freshItem.item_code,
          type: 'HANDOVER_CONFIRMED',
          title: `Handover confirmed on-chain · ${freshItem.item_code}`,
          message: `Physical handover of "${freshItem.title}" has been permanently verified on-chain (Block #${verified.blockNumber}).`,
        });

        if (freshItem.reporter_id !== approvedClaim.claimant_id) {
          createNotification(db, {
            userId: freshItem.reporter_id,
            itemCode: freshItem.item_code,
            type: 'HANDOVER_CONFIRMED',
            title: `Item returned · ${freshItem.item_code}`,
            message: `The item "${freshItem.title}" you reported was handed over to its verified owner (Block #${verified.blockNumber}).`,
          });
        }
      });

      commitHandoverTx();

      return res.status(201).json({
        message: `Handover confirmed and locked on-chain (Block #${verified.blockNumber}).`,
        txHash: verified.txHash,
        blockNumber: verified.blockNumber,
        handoverHash: intent.payload_hash,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 4. Close Registered Item On-Chain
// -----------------------------------------------------------------------------

router.post(
  '/items/:itemCode/prepare-close',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const db = getDb();
      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(cleanString(req.params.itemCode, 40));

      if (!item) {
        return res.status(404).json({ error: 'Item not found.' });
      }
      if (item.on_chain_registered !== 1) {
        return res.status(409).json({
          error: 'Item is not registered on-chain. Close it via standard moderation.',
        });
      }

      assertValidItemTransition(item.status, 'CLOSED');

      const adminNotes = cleanString(req.body?.adminNotes, 500);
      const closedAtIso = new Date().toISOString();
      const closeSalt = generateSaltHex();
      const reasonHash = computeCloseReasonHash({
        itemCode: item.item_code,
        adminUserId: req.user.id,
        closedAtIso,
        closeSalt,
      });

      db.prepare(
        "DELETE FROM blockchain_intents WHERE item_code = ? AND action = 'CLOSED' AND admin_user_id = ?"
      ).run(item.item_code, req.user.id);

      const intentInfo = db
        .prepare(
          `INSERT INTO blockchain_intents (
             item_code, action, payload_hash, salt, metadata_json, admin_user_id
           )
           VALUES (?, 'CLOSED', ?, ?, ?, ?)`
        )
        .run(
          item.item_code,
          reasonHash,
          closeSalt,
          JSON.stringify({ adminNotes, closedAtIso }),
          req.user.id
        );

      return res.json({
        intentId: intentInfo.lastInsertRowid,
        itemCode: item.item_code,
        reasonHash,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/items/:itemCode/confirm-close',
  requireVerifiedAdminWallet,
  async (req, res, next) => {
    try {
      const db = getDb();
      const itemCode = cleanString(req.params.itemCode, 40).toUpperCase();
      const txHash = cleanString(req.body?.txHash, 100);
      const intentId = Number.parseInt(req.body?.intentId, 10);

      const alreadyLogged = db
        .prepare(
          "SELECT * FROM blockchain_transactions WHERE tx_hash = ? AND action = 'CLOSED'"
        )
        .get(txHash);
      if (alreadyLogged) {
        if (String(alreadyLogged.item_code || '').toUpperCase() !== itemCode) {
          return res.status(409).json({
            error: 'This transaction hash is already recorded for a different item.',
          });
        }
        return res.json({
          message: 'Close transaction was already verified and recorded.',
          idempotent: true,
          txHash: alreadyLogged.tx_hash,
          blockNumber: alreadyLogged.block_number,
        });
      }

      const item = db
        .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
        .get(itemCode);
      if (!item) {
        return res.status(404).json({ error: 'Item not found.' });
      }

      const intent = Number.isInteger(intentId)
        ? db
            .prepare(
              "SELECT * FROM blockchain_intents WHERE id = ? AND item_code = ? AND action = 'CLOSED'"
            )
            .get(intentId, item.item_code)
        : db
            .prepare(
              "SELECT * FROM blockchain_intents WHERE item_code = ? AND action = 'CLOSED' AND admin_user_id = ? ORDER BY id DESC LIMIT 1"
            )
            .get(item.item_code, req.user.id);

      if (!intent) {
        return res.status(400).json({ error: 'Prepared close intent not found.' });
      }

      const verified = await verifyContractTransactionReceipt({
        txHash,
        expectedFrom: req.user.walletAddress,
        expectedEventName: 'ItemClosed',
        expectedItemCode: item.item_code,
        expectedHashField: 'reasonHash',
        expectedHashValue: intent.payload_hash,
      });

      const metadata = JSON.parse(intent.metadata_json || '{}');
      const adminNotes = cleanString(metadata.adminNotes, 500);

      const commitCloseTx = db.transaction(() => {
        const freshItem = db.prepare('SELECT * FROM items WHERE id = ?').get(item.id);
        assertValidItemTransition(freshItem.status, 'CLOSED');

        db.prepare(
          `UPDATE items
           SET status = 'CLOSED', admin_notes = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(adminNotes, freshItem.id);

        const pendingClaims = db
          .prepare(
            "SELECT id, claimant_id FROM claims WHERE item_id = ? AND status = 'PENDING'"
          )
          .all(freshItem.id);

        const closedAtIso = metadata.closedAtIso || new Date().toISOString();
        for (const pending of pendingClaims) {
          const salt = generateSaltHex();
          const decisionHash = computeClaimDecisionHash({
            itemCode: freshItem.item_code,
            claimId: pending.id,
            outcome: 'REJECTED',
            adminUserId: req.user.id,
            decidedAtIso: closedAtIso,
            decisionSalt: salt,
          });
          db.prepare(
            `UPDATE claims
             SET status = 'REJECTED', reviewed_by = ?,
                 admin_notes = 'Item was closed on-chain by campus administration.',
                 decision_salt = ?, decision_hash = ?, reviewed_at = datetime('now')
             WHERE id = ?`
          ).run(req.user.id, salt, decisionHash, pending.id);

          createNotification(db, {
            userId: pending.claimant_id,
            itemCode: freshItem.item_code,
            type: 'CLAIM_DECISION',
            title: `Claim closed · ${freshItem.item_code}`,
            message: `Item "${freshItem.title}" was closed on the campus blockchain by administration.`,
          });
        }

        db.prepare(
          `INSERT INTO blockchain_transactions (
             item_code, action, payload_hash, tx_hash, block_number,
             admin_user_id, actor_wallet
           )
           VALUES (?, 'CLOSED', ?, ?, ?, ?, ?)`
        ).run(
          freshItem.item_code,
          intent.payload_hash,
          verified.txHash,
          verified.blockNumber,
          req.user.id,
          verified.actorWallet
        );

        db.prepare('DELETE FROM blockchain_intents WHERE id = ?').run(intent.id);

        createNotification(db, {
          userId: freshItem.reporter_id,
          itemCode: freshItem.item_code,
          type: 'REPORT_STATUS',
          title: `Item closed on-chain · ${freshItem.item_code}`,
          message: `Item "${freshItem.title}" has been permanently closed on the campus blockchain (Block #${verified.blockNumber}).`,
        });
      });

      commitCloseTx();

      return res.json({
        message: `Item ${item.item_code} closed on-chain (Block #${verified.blockNumber}).`,
        txHash: verified.txHash,
        blockNumber: verified.blockNumber,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 5. Partial-Failure Reconciliation (Sync SQLite from Live Blockchain State)
// -----------------------------------------------------------------------------

router.post('/items/:itemCode/sync', async (req, res, next) => {
  try {
    const db = getDb();
    const item = db
      .prepare('SELECT * FROM items WHERE item_code = ? COLLATE NOCASE')
      .get(cleanString(req.params.itemCode, 40));

    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const onChain = await readOnChainItem(item.item_code);
    if (!onChain.exists) {
      return res.json({
        synced: false,
        message: 'Item is not registered on the local blockchain yet.',
        onChainExists: false,
      });
    }

    const chainToDbStatus = {
      Registered:
        item.status === 'CLAIM_UNDER_REVIEW' ? 'CLAIM_UNDER_REVIEW' : 'ACTIVE',
      ClaimApproved: 'CLAIM_APPROVED',
      HandedOver: 'HANDED_OVER',
      Closed: 'CLOSED',
    };

    const reconciledStatus = chainToDbStatus[onChain.item.status] || item.status;

    db.prepare(
      `UPDATE items
       SET status = ?, on_chain_registered = 1, updated_at = datetime('now')
       WHERE id = ?`
    ).run(reconciledStatus, item.id);

    const hashMatches =
      String(item.record_hash || '').toLowerCase() ===
      String(onChain.item.recordHash || '').toLowerCase();

    return res.json({
      synced: true,
      message: hashMatches
        ? `Synchronized ${item.item_code} with live blockchain status (${onChain.item.status}).`
        : `Synchronized ${item.item_code} status (${onChain.item.status}), but off-chain recordHash differs from on-chain hash.`,
      databaseStatus: reconciledStatus,
      hashMatches,
      onChain: onChain.item,
      history: onChain.history,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
