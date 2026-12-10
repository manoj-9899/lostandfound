import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { ethers } from 'ethers';
import jsQR from 'jsqr';
import { extractItemCodeFromQrPayload } from '../../src/utils/qrHelper.js';

const TEST_RPC_PORT = 8550;
const TEST_RPC_URL = `http://127.0.0.1:${TEST_RPC_PORT}`;
const ARTIFACT_PATH = path.resolve(
  process.cwd(),
  'blockchain/artifacts/contracts/CampusLedgerRegistry.sol/CampusLedgerRegistry.json'
);

/**
 * Minimal pure-Node PNG decoder supporting standard 8-bit PNGs emitted by `qrcode`
 * (color types 0 grayscale, 2 RGB, 3 indexed palette, 6 RGBA) so we can run real
 * jsQR decoding directly on the PNG bytes returned by /api/verify/:itemCode/qr?format=png.
 */
function decodePngToRgba(pngBuffer) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(pngBuffer.subarray(0, 8).equals(sig), 'Response is not a valid PNG');

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette = null;
  const idatChunks = [];

  let offset = 8;
  while (offset < pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = pngBuffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'PLTE') {
      palette = data;
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  assert.equal(bitDepth, 8, `Unsupported PNG bit depth: ${bitDepth}`);
  const bppMap = { 0: 1, 2: 3, 3: 1, 6: 4 };
  const bpp = bppMap[colorType];
  assert.ok(bpp, `Unsupported PNG color type: ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const recon = Buffer.alloc(height * stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filterType = raw[inPos++];
    const rowStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const byte = raw[inPos++];
      const left = x >= bpp ? recon[rowStart + x - bpp] : 0;
      const up = y > 0 ? recon[rowStart - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? recon[rowStart - stride + x - bpp] : 0;

      let val = byte;
      if (filterType === 1) val = (byte + left) & 0xff;
      else if (filterType === 2) val = (byte + up) & 0xff;
      else if (filterType === 3) val = (byte + ((left + up) >> 1)) & 0xff;
      else if (filterType === 4) val = (byte + paeth(left, up, upLeft)) & 0xff;

      recon[rowStart + x] = val;
    }
  }

  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const src = y * stride + x * bpp;
      const dst = (y * width + x) * 4;
      if (colorType === 6) {
        rgba[dst] = recon[src];
        rgba[dst + 1] = recon[src + 1];
        rgba[dst + 2] = recon[src + 2];
        rgba[dst + 3] = recon[src + 3];
      } else if (colorType === 2) {
        rgba[dst] = recon[src];
        rgba[dst + 1] = recon[src + 1];
        rgba[dst + 2] = recon[src + 2];
        rgba[dst + 3] = 255;
      } else if (colorType === 0) {
        rgba[dst] = recon[src];
        rgba[dst + 1] = recon[src];
        rgba[dst + 2] = recon[src];
        rgba[dst + 3] = 255;
      } else if (colorType === 3 && palette) {
        const idx = recon[src] * 3;
        rgba[dst] = palette[idx];
        rgba[dst + 1] = palette[idx + 1];
        rgba[dst + 2] = palette[idx + 2];
        rgba[dst + 3] = 255;
      }
    }
  }

  return { width, height, data: rgba };
}

async function waitForHardhatNode(rpcUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_blockNumber',
          params: [],
        }),
      });
      if (res.ok) {
        return new ethers.JsonRpcProvider(rpcUrl);
      }
    } catch {
      // Wait for startup
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error('Timed out waiting for Hardhat node.');
}

async function apiFetch(baseUrl, route, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body:
      options.body && !(options.body instanceof FormData)
        ? JSON.stringify(options.body)
        : options.body,
  });

  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function run() {
  if (!fs.existsSync(ARTIFACT_PATH)) {
    throw new Error(
      'Compiled CampusLedgerRegistry artifact not found. Run "npm run chain:compile" first.'
    );
  }

  const artifact = JSON.parse(fs.readFileSync(ARTIFACT_PATH, 'utf8'));
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-ledger-qr-test-'));
  const tempDbPath = path.join(tempDir, 'test.sqlite');

  console.log('Starting ephemeral local Hardhat node on port', TEST_RPC_PORT, '...');
  const hardhatNode = spawn(
    'npx',
    [
      'hardhat',
      'node',
      '--port',
      String(TEST_RPC_PORT),
      '--config',
      'blockchain/hardhat.config.cjs',
    ],
    {
      cwd: process.cwd(),
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  const stopHardhatGroup = () => {
    try {
      if (hardhatNode.pid) {
        process.kill(-hardhatNode.pid, 'SIGKILL');
      }
    } catch {
      // Process group already stopped
    }
  };

  let server;
  let closeDbFn;
  let getDbFn;
  let provider;

  try {
    provider = await waitForHardhatNode(TEST_RPC_URL);
    const adminSigner = await provider.getSigner(0);
    const adminWalletAddress = await adminSigner.getAddress();

    const factory = new ethers.ContractFactory(
      artifact.abi,
      artifact.bytecode,
      adminSigner
    );
    const contract = await factory.deploy();
    await contract.waitForDeployment();
    const contractAddress = await contract.getAddress();

    process.env.NODE_ENV = 'test';
    process.env.SQLITE_DB_PATH = tempDbPath;
    process.env.JWT_SECRET = 'test_only_ephemeral_jwt_secret_for_qr_suite_67890';
    process.env.HARDHAT_RPC_URL = TEST_RPC_URL;
    process.env.BLOCKCHAIN_CHAIN_ID = '31337';
    process.env.CONTRACT_ADDRESS = contractAddress;
    delete process.env.APP_URL;

    const [{ createApp }, { closeDatabase, getDb }] = await Promise.all([
      import('../index.js'),
      import('../config/db.js'),
    ]);
    closeDbFn = closeDatabase;
    getDbFn = getDb;

    const app = await createApp({ withVite: false });
    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Setup Admin + Verified Registrar Wallet + Students
    const adminRes = await apiFetch(baseUrl, '/api/auth/admin-setup', {
      method: 'POST',
      body: {
        fullName: 'Secret Admin Name',
        email: 'secret-admin@campus.edu',
        campusId: 'ADM-999',
        password: 'AdminPassword123!',
      },
    });
    assert.equal(adminRes.status, 201);
    const adminToken = adminRes.data.token;

    const challenge = await apiFetch(baseUrl, '/api/blockchain/wallet/challenge', {
      method: 'POST',
      token: adminToken,
      body: { walletAddress: adminWalletAddress },
    });
    const signature = await adminSigner.signMessage(challenge.data.message);
    const verifyWallet = await apiFetch(baseUrl, '/api/blockchain/wallet/verify', {
      method: 'POST',
      token: adminToken,
      body: {
        walletAddress: adminWalletAddress,
        nonce: challenge.data.nonce,
        signature,
      },
    });
    assert.equal(verifyWallet.status, 200);

    const studentARes = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Private Reporter Name',
        email: 'private-reporter@campus.edu',
        campusId: 'STU-777',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    const studentAToken = studentARes.data.token;

    const studentBRes = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Private Claimant Name',
        email: 'private-claimant@campus.edu',
        campusId: 'STU-888',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    const studentBToken = studentBRes.data.token;

    // 2. Submit a Found item + a Lost item
    const foundForm = new FormData();
    foundForm.set('reportType', 'FOUND');
    foundForm.set('title', 'Silver Sony WH-1000XM5 Headphones');
    foundForm.set('category', 'Electronics');
    foundForm.set('location', 'Central Library Reading Hall');
    foundForm.set('dateOccurred', '2026-04-15');
    foundForm.set(
      'description',
      'Silver over-ear wireless headphones inside a grey fabric carry case.'
    );
    const foundRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: studentAToken,
      body: foundForm,
    });
    assert.equal(foundRes.status, 201);
    const foundCode = foundRes.data.item.itemCode;

    const lostForm = new FormData();
    lostForm.set('reportType', 'LOST');
    lostForm.set('title', 'Red Water Flask');
    lostForm.set('category', 'Clothing & Bottles');
    lostForm.set('location', 'Campus Gym');
    lostForm.set('dateOccurred', '2026-04-15');
    lostForm.set('description', 'Matte red insulated steel water bottle near locker 12.');
    const lostRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: studentAToken,
      body: lostForm,
    });
    const lostCode = lostRes.data.item.itemCode;

    // 3. Unreviewed item & unregistered item verification/QR guards
    const pendingVerify = await apiFetch(baseUrl, `/api/verify/${foundCode}`);
    assert.equal(pendingVerify.status, 404);
    assert.equal(pendingVerify.data.verificationState, 'UNAVAILABLE');

    const pendingQr = await apiFetch(baseUrl, `/api/verify/${foundCode}/qr`);
    assert.equal(pendingQr.status, 404);

    // Approve lost item off-chain only -> UNAVAILABLE (NOT_REGISTERED_ON_CHAIN) and QR blocked (409)
    await apiFetch(baseUrl, `/api/admin/items/${lostCode}/review`, {
      method: 'PATCH',
      token: adminToken,
      body: { action: 'APPROVE', adminNotes: 'Internal off-chain note' },
    });

    const offChainVerify = await apiFetch(baseUrl, `/api/verify/${lostCode}`);
    assert.equal(offChainVerify.status, 200);
    assert.equal(offChainVerify.data.verificationState, 'UNAVAILABLE');
    assert.equal(offChainVerify.data.reason, 'NOT_REGISTERED_ON_CHAIN');

    const offChainQr = await apiFetch(baseUrl, `/api/verify/${lostCode}/qr`);
    assert.equal(offChainQr.status, 409);
    console.log('PASS 1: Unreviewed and unregistered items safely return UNAVAILABLE and block QR generation.');

    // 4. Register the Found item on-chain
    const prepReg = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${foundCode}/prepare-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { adminNotes: 'Confidential internal admin desk note XYZ' },
      }
    );
    const regTx = await contract.registerItem(
      prepReg.data.itemCode,
      prepReg.data.itemTypeIndex,
      prepReg.data.recordHash
    );
    const regReceipt = await regTx.wait();
    const confirmReg = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${foundCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prepReg.data.intentId, txHash: regReceipt.hash },
      }
    );
    assert.equal(confirmReg.status, 200);

    // Student B submits a private claim with sensitive evidence
    const claimForm = new FormData();
    claimForm.set('itemCode', foundCode);
    claimForm.set(
      'proofDescription',
      'Serial number SN-PRIVATE-998877 inside the left earcup and receipt in my email.'
    );
    const claimRes = await apiFetch(baseUrl, '/api/claims', {
      method: 'POST',
      token: studentBToken,
      body: claimForm,
    });
    assert.equal(claimRes.status, 201);

    // 5. Generate QR JSON + PNG and perform REAL jsQR scan round-trip!
    const qrJson = await apiFetch(baseUrl, `/api/verify/${foundCode}/qr`);
    assert.equal(qrJson.status, 200);
    assert.equal(qrJson.data.itemCode, foundCode);
    assert.ok(qrJson.data.verifyUrl.endsWith(`/verify/${foundCode}`));
    assert.ok(qrJson.data.qrDataUrl.startsWith('data:image/png;base64,'));

    const pngResp = await fetch(`${baseUrl}/api/verify/${foundCode}/qr?format=png`);
    assert.equal(pngResp.status, 200);
    assert.equal(pngResp.headers.get('content-type'), 'image/png');
    const pngBuffer = Buffer.from(await pngResp.arrayBuffer());
    const rgba = decodePngToRgba(pngBuffer);
    const decodedQr = jsQR(rgba.data, rgba.width, rgba.height);
    assert.ok(decodedQr && decodedQr.data, 'jsQR failed to decode generated PNG QR code');
    assert.equal(decodedQr.data, qrJson.data.verifyUrl);

    const extractedCode = extractItemCodeFromQrPayload(decodedQr.data);
    assert.equal(extractedCode, foundCode);

    // Unsafe QR payloads rejected
    assert.equal(extractItemCodeFromQrPayload('javascript:alert(1)'), null);
    assert.equal(extractItemCodeFromQrPayload('https://evil.example/not-verify'), null);
    console.log('PASS 2: QR PNG generated, decoded via jsQR, and parsed safely to item code', foundCode);

    // 6. Public verification (NO auth token) -> VERIFIED + strict privacy audit
    const verifiedRes = await apiFetch(baseUrl, `/api/verify/${foundCode}`);
    assert.equal(verifiedRes.status, 200);
    assert.equal(verifiedRes.data.verificationState, 'VERIFIED');
    assert.equal(verifiedRes.data.reason, 'MATCH');
    assert.equal(verifiedRes.data.fingerprints.hashMatchesOnChain, true);
    assert.equal(
      verifiedRes.data.fingerprints.recomputedHash,
      verifiedRes.data.fingerprints.onChainHash
    );
    assert.equal(verifiedRes.data.item.blockchainTxHash, regReceipt.hash);
    assert.equal(verifiedRes.data.blockchain.onChainStatus, 'Registered');
    assert.ok(verifiedRes.data.blockchain.history.length >= 1);

    const serialized = JSON.stringify(verifiedRes.data);
    for (const forbidden of [
      'Private Reporter Name',
      'private-reporter@campus.edu',
      'STU-777',
      'Private Claimant Name',
      'private-claimant@campus.edu',
      'STU-888',
      'Secret Admin Name',
      'secret-admin@campus.edu',
      'Confidential internal admin desk note XYZ',
      'SN-PRIVATE-998877',
    ]) {
      assert.equal(
        serialized.includes(forbidden),
        false,
        `Privacy violation: public verification response leaked "${forbidden}"`
      );
    }
    console.log('PASS 3: Valid registered Found item returned VERIFIED with zero personal or private evidence exposed.');

    // 7. Tamper Detection Test (alter item title directly in SQLite after blockchain anchoring)
    const db = getDbFn();
    const originalTitle = verifiedRes.data.item.title;
    db.prepare('UPDATE items SET title = ? WHERE item_code = ?').run(
      'Altered Fake Headphones Listing',
      foundCode
    );

    const tamperedRes = await apiFetch(baseUrl, `/api/verify/${foundCode}`);
    assert.equal(tamperedRes.status, 200);
    assert.equal(tamperedRes.data.verificationState, 'MISMATCHED');
    assert.equal(tamperedRes.data.reason, 'FINGERPRINT_MISMATCH');
    assert.equal(tamperedRes.data.fingerprints.hashMatchesOnChain, false);
    assert.notEqual(
      tamperedRes.data.fingerprints.recomputedHash,
      tamperedRes.data.fingerprints.onChainHash
    );

    // Restore original title -> verifies cleanly again
    db.prepare('UPDATE items SET title = ? WHERE item_code = ?').run(
      originalTitle,
      foundCode
    );
    const restoredRes = await apiFetch(baseUrl, `/api/verify/${foundCode}`);
    assert.equal(restoredRes.data.verificationState, 'VERIFIED');
    console.log('PASS 4: Off-chain database tampering immediately detected as MISMATCHED and restored cleanly.');

    // 8. Unknown item code & Offline Hardhat node -> UNAVAILABLE states
    const unknownRes = await apiFetch(baseUrl, '/api/verify/LL-2026-9999');
    assert.equal(unknownRes.status, 404);
    assert.equal(unknownRes.data.verificationState, 'UNAVAILABLE');
    assert.equal(unknownRes.data.reason, 'NOT_FOUND');

    // Stop local Hardhat node process group and confirm honest BLOCKCHAIN_UNAVAILABLE response
    provider.destroy();
    provider = null;
    stopHardhatGroup();
    await new Promise((resolve) => setTimeout(resolve, 600));

    const offlineRes = await apiFetch(baseUrl, `/api/verify/${foundCode}`);
    assert.equal(offlineRes.status, 200);
    assert.equal(offlineRes.data.verificationState, 'UNAVAILABLE');
    assert.equal(offlineRes.data.reason, 'BLOCKCHAIN_UNAVAILABLE');
    console.log('PASS 5: Missing item codes and offline blockchain node return explicit UNAVAILABLE states.');

    console.log('\nALL PHASE 6 QR GENERATION, SCANNING & VERIFICATION TESTS PASSED!');
  } finally {
    if (provider) {
      provider.destroy();
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (closeDbFn) {
      closeDbFn();
    }
    stopHardhatGroup();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Phase 6 QR verification test failed:', err);
    process.exit(1);
  });
