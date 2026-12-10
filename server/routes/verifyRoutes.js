import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import QRCode from 'qrcode';
import { getDb } from '../config/db.js';
import { env } from '../config/env.js';
import {
  getBlockchainStatus,
  getReadOnlyContract,
  readOnChainItem,
} from '../services/blockchainService.js';
import {
  computeFileSha256,
  computePublicItemHash,
} from '../utils/hashHelper.js';

const router = express.Router();

const SAFE_ITEM_CODE_REGEX = /^[A-Za-z0-9-]{3,32}$/;
const PUBLIC_VISIBLE_STATUSES = [
  'ACTIVE',
  'CLAIM_UNDER_REVIEW',
  'CLAIM_APPROVED',
  'HANDED_OVER',
  'CLOSED',
];

const DB_TO_CHAIN_STATUS = {
  ACTIVE: 'Registered',
  CLAIM_UNDER_REVIEW: 'Registered',
  CLAIM_APPROVED: 'ClaimApproved',
  HANDED_OVER: 'HandedOver',
  CLOSED: 'Closed',
};

const SAFE_HOST_HEADER_REGEX = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

function resolvePublicBaseUrl(req) {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\/[^/\s]+/i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured;
  }
  const host = String(req.get('host') || '').trim();
  if (host && SAFE_HOST_HEADER_REGEX.test(host)) {
    const protocol = req.protocol === 'https' ? 'https' : 'http';
    return `${protocol}://${host}`;
  }
  return `http://localhost:${env.port}`;
}

function computeLiveImageSha256(imagePath, fallbackSha256) {
  if (!imagePath) {
    return '';
  }

  const filename = path.basename(imagePath);
  const baseDir = path.resolve(env.uploadsDir);
  const resolved = path.resolve(baseDir, filename);

  if (!resolved.startsWith(baseDir + path.sep)) {
    return 'INVALID_IMAGE_PATH';
  }

  if (!fs.existsSync(resolved)) {
    // Preserve mismatch detection if an anchored image was removed after registration
    return fallbackSha256 ? 'MISSING_IMAGE_FILE' : '';
  }

  return computeFileSha256(resolved);
}

/**
 * GET /api/verify/:itemCode/qr
 * Generates a unique QR code pointing to the public CampusLedger verification page
 * for a registered Found item.
 * Supports ?format=png for direct PNG image response, or default JSON with data URL.
 */
router.get('/:itemCode/qr', async (req, res, next) => {
  try {
    const rawCode = String(req.params.itemCode || '').trim().toUpperCase();
    if (!SAFE_ITEM_CODE_REGEX.test(rawCode)) {
      return res.status(400).json({ error: 'Invalid item code format.' });
    }

    const db = getDb();
    const item = db
      .prepare(
        `SELECT item_code, report_type, status, on_chain_registered
         FROM items
         WHERE item_code = ? COLLATE NOCASE`
      )
      .get(rawCode);

    if (!item || !PUBLIC_VISIBLE_STATUSES.includes(item.status)) {
      return res.status(404).json({
        error: 'No published campus item matches this item code.',
      });
    }

    if (item.report_type !== 'FOUND' || item.on_chain_registered !== 1) {
      return res.status(409).json({
        error:
          'Verification QR codes are generated exclusively for blockchain-registered Found items.',
      });
    }

    const baseUrl = resolvePublicBaseUrl(req);
    const verifyUrl = `${baseUrl}/verify/${encodeURIComponent(item.item_code)}`;
    const qrOptions = {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    };

    if (String(req.query.format || '').toLowerCase() === 'png') {
      const pngBuffer = await QRCode.toBuffer(verifyUrl, {
        ...qrOptions,
        type: 'png',
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="CampusLedger-${item.item_code}-QR.png"`
      );
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(pngBuffer);
    }

    const qrDataUrl = await QRCode.toDataURL(verifyUrl, qrOptions);
    return res.json({
      itemCode: item.item_code,
      verifyUrl,
      qrDataUrl,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/verify/:itemCode
 * Public, no-login, no-MetaMask verification endpoint.
 * Strictly returns ONLY permitted non-personal item details and compares
 * the live recomputed SHA-256 fingerprint against the actual smart contract record.
 */
router.get('/:itemCode', async (req, res, next) => {
  try {
    const rawCode = String(req.params.itemCode || '').trim().toUpperCase();
    if (!SAFE_ITEM_CODE_REGEX.test(rawCode)) {
      return res.status(400).json({
        verificationState: 'UNAVAILABLE',
        reason: 'INVALID_CODE',
        message: 'Enter a valid campus item code (e.g., LL-2026-0001).',
      });
    }

    const db = getDb();

    // Strict allowlist query: NEVER joins users, claims, or private handover notes.
    const item = db
      .prepare(
        `SELECT item_code, report_type, title, category, description,
                location, date_occurred, image_path, image_sha256, status,
                record_hash, on_chain_registered, blockchain_tx_hash,
                created_at, updated_at
         FROM items
         WHERE item_code = ? COLLATE NOCASE`
      )
      .get(rawCode);

    if (!item || !PUBLIC_VISIBLE_STATUSES.includes(item.status)) {
      return res.status(404).json({
        verificationState: 'UNAVAILABLE',
        reason: 'NOT_FOUND',
        itemCode: rawCode,
        message:
          'No published campus item record was found for this code. Unreviewed or rejected reports are never publicly verifiable.',
      });
    }

    // Recompute live SHA-256 fingerprint from current off-chain fields and disk image
    const liveImageSha256 = computeLiveImageSha256(
      item.image_path,
      item.image_sha256
    );
    const recomputedHash = computePublicItemHash({
      itemCode: item.item_code,
      reportType: item.report_type,
      title: item.title,
      category: item.category,
      description: item.description,
      location: item.location,
      dateOccurred: item.date_occurred,
      imageSha256: liveImageSha256,
    });

    // Sanitized public blockchain transaction references (no admin user IDs or names)
    const txRows = db
      .prepare(
        `SELECT action, payload_hash, tx_hash, block_number, actor_wallet, verified_at
         FROM blockchain_transactions
         WHERE item_code = ? COLLATE NOCASE
         ORDER BY block_number ASC, id ASC`
      )
      .all(item.item_code);

    const registrationTx = txRows.find((row) => row.action === 'REGISTER') || null;
    const handoverRow = db
      .prepare(
        `SELECT handed_over_at, handover_hash, blockchain_tx_hash
         FROM handovers
         WHERE item_id = (SELECT id FROM items WHERE item_code = ? COLLATE NOCASE)`
      )
      .get(item.item_code);

    const publicItem = {
      itemCode: item.item_code,
      reportType: item.report_type,
      title: item.title,
      category: item.category,
      description: item.description,
      location: item.location,
      dateOccurred: item.date_occurred,
      imageUrl: item.image_path || null,
      status: item.status,
      onChainRegistered: Boolean(item.on_chain_registered),
      blockchainTxHash: item.blockchain_tx_hash || registrationTx?.tx_hash || '',
      registrationBlockNumber: registrationTx?.block_number || null,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      handoverConfirmedAt: handoverRow?.handed_over_at || null,
      handoverTxHash: handoverRow?.blockchain_tx_hash || '',
      qrEligible:
        item.report_type === 'FOUND' && Boolean(item.on_chain_registered),
    };

    const chainStatus = await getBlockchainStatus();
    const blockchainSummary = {
      contractName: chainStatus.contractName,
      contractAddress: chainStatus.contractAddress,
      chainId: chainStatus.chainId,
      nodeConnected: chainStatus.nodeConnected,
      contractDeployed: chainStatus.contractDeployed,
      currentBlockNumber: chainStatus.blockNumber,
      onChainExists: false,
      onChainStatus: null,
      registeredAt: null,
      updatedAt: null,
      handedOverAt: null,
      registeredBy: '',
      transactions: txRows.map((row) => ({
        action: row.action,
        payloadHash: row.payload_hash,
        txHash: row.tx_hash,
        blockNumber: row.block_number,
        actorWallet: row.actor_wallet,
        verifiedAt: row.verified_at,
      })),
      history: [],
    };

    const fingerprints = {
      recomputedHash,
      storedDatabaseHash: item.record_hash,
      onChainHash: null,
      hashMatchesOnChain: false,
      databaseHashConsistent:
        recomputedHash.toLowerCase() === String(item.record_hash || '').toLowerCase(),
    };

    // Case 1: Item has not been anchored on-chain yet
    if (item.on_chain_registered !== 1) {
      return res.json({
        verificationState: 'UNAVAILABLE',
        reason: 'NOT_REGISTERED_ON_CHAIN',
        message:
          'This campus item exists in the off-chain directory, but has not been anchored on the blockchain yet.',
        statusConsistent: null,
        item: publicItem,
        fingerprints,
        blockchain: blockchainSummary,
      });
    }

    // Case 2: Local Hardhat node or smart contract is offline/unreachable
    if (!chainStatus.nodeConnected || !chainStatus.contractDeployed) {
      return res.json({
        verificationState: 'UNAVAILABLE',
        reason: 'BLOCKCHAIN_UNAVAILABLE',
        message:
          'The local campus blockchain node is currently offline or unreachable, so live on-chain fingerprint verification cannot be completed right now.',
        statusConsistent: null,
        item: publicItem,
        fingerprints,
        blockchain: blockchainSummary,
      });
    }

    // Case 3: Read live record from CampusLedgerRegistry smart contract & verify hash on-chain
    const onChain = await readOnChainItem(item.item_code);
    if (!onChain.exists) {
      return res.json({
        verificationState: 'UNAVAILABLE',
        reason: 'NOT_ON_CHAIN',
        message:
          'No matching record was found on the active smart contract instance. If the local Hardhat network was reset, re-deploy and re-register campus records.',
        statusConsistent: false,
        item: publicItem,
        fingerprints,
        blockchain: blockchainSummary,
      });
    }

    const { contract } = getReadOnlyContract();
    const verifyResult = await contract.verifyItemHash(
      item.item_code,
      recomputedHash
    );
    const contractHashMatch = Boolean(verifyResult?.exists && verifyResult?.hashMatches);
    const directHashMatch =
      recomputedHash.toLowerCase() ===
      String(onChain.item.recordHash || '').toLowerCase();
    const hashMatchesOnChain = contractHashMatch && directHashMatch;

    fingerprints.onChainHash = onChain.item.recordHash;
    fingerprints.hashMatchesOnChain = hashMatchesOnChain;

    blockchainSummary.onChainExists = true;
    blockchainSummary.onChainStatus = onChain.item.status;
    blockchainSummary.registeredAt = onChain.item.registeredAt;
    blockchainSummary.updatedAt = onChain.item.updatedAt;
    blockchainSummary.handedOverAt = onChain.item.handedOverAt;
    blockchainSummary.registeredBy = onChain.item.registeredBy;
    blockchainSummary.history = onChain.history;

    const expectedChainStatus = DB_TO_CHAIN_STATUS[item.status] || null;
    const statusConsistent = expectedChainStatus === onChain.item.status;

    if (hashMatchesOnChain) {
      return res.json({
        verificationState: 'VERIFIED',
        reason: 'MATCH',
        message: statusConsistent
          ? 'Verified against the campus blockchain. The live SHA-256 fingerprint of this public record matches the immutable smart contract record.'
          : 'The item fingerprint matches the blockchain record, though the off-chain database status differs from the on-chain lifecycle status and should be synchronized by an administrator.',
        statusConsistent,
        item: publicItem,
        fingerprints,
        blockchain: blockchainSummary,
      });
    }

    return res.json({
      verificationState: 'MISMATCHED',
      reason: 'FINGERPRINT_MISMATCH',
      message:
        'Tamper alert: The recomputed SHA-256 fingerprint of the current database record does not match the immutable fingerprint stored on the campus blockchain.',
      statusConsistent,
      item: publicItem,
      fingerprints,
      blockchain: blockchainSummary,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
