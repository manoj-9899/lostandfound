import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ethers } from 'ethers';

const TEST_RPC_PORT = 8549;
const TEST_RPC_URL = `http://127.0.0.1:${TEST_RPC_PORT}`;
const ARTIFACT_PATH = path.resolve(
  process.cwd(),
  'blockchain/artifacts/contracts/CampusLedgerRegistry.sol/CampusLedgerRegistry.json'
);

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
      // Wait for node startup
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  throw new Error('Timed out waiting for local Hardhat JSON-RPC node to start.');
}

async function apiFetch(baseUrl, route, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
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
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-ledger-chain-test-'));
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

  let server;
  let closeDbFn;
  let provider;

  try {
    provider = await waitForHardhatNode(TEST_RPC_URL);
    const adminSigner = await provider.getSigner(0);
    const unauthorizedSigner = await provider.getSigner(2);

    const adminWalletAddress = await adminSigner.getAddress();
    const unauthorizedWalletAddress = await unauthorizedSigner.getAddress();

    // Deploy genuine CampusLedgerRegistry contract onto live Hardhat node
    const factory = new ethers.ContractFactory(
      artifact.abi,
      artifact.bytecode,
      adminSigner
    );
    const contract = await factory.deploy();
    await contract.waitForDeployment();
    const contractAddress = await contract.getAddress();
    console.log('Deployed CampusLedgerRegistry at', contractAddress);

    const tempUploadsDir = path.join(tempDir, 'uploads');
    const tempPrivateUploadsDir = path.join(tempDir, 'private_uploads');
    fs.mkdirSync(tempUploadsDir, { recursive: true });
    fs.mkdirSync(tempPrivateUploadsDir, { recursive: true });

    // Configure isolated environment BEFORE importing Express/SQLite modules
    process.env.NODE_ENV = 'test';
    process.env.SQLITE_DB_PATH = tempDbPath;
    process.env.UPLOADS_DIR = tempUploadsDir;
    process.env.PRIVATE_UPLOADS_DIR = tempPrivateUploadsDir;
    process.env.JWT_SECRET = 'test_only_ephemeral_jwt_secret_for_blockchain_suite_12345';
    process.env.HARDHAT_RPC_URL = TEST_RPC_URL;
    process.env.BLOCKCHAIN_CHAIN_ID = '31337';
    process.env.CONTRACT_ADDRESS = contractAddress;

    const [{ createApp }, { closeDatabase }] = await Promise.all([
      import('../index.js'),
      import('../config/db.js'),
    ]);
    closeDbFn = closeDatabase;

    const app = await createApp({ withVite: false });
    server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // 1. Public blockchain config reflects live Hardhat node & contract
    const cfg = await apiFetch(baseUrl, '/api/blockchain/config');
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.nodeConnected, true);
    assert.equal(cfg.data.contractDeployed, true);
    assert.equal(cfg.data.contractAddress, contractAddress);
    console.log('PASS 1: Public /api/blockchain/config verified live Hardhat contract.');

    // 2. Create Admin, Student A (reporter), Student B (claimant 1), Faculty C (claimant 2)
    const adminRes = await apiFetch(baseUrl, '/api/auth/admin-setup', {
      method: 'POST',
      body: {
        fullName: 'Campus Registrar',
        email: 'registrar@campus.edu',
        campusId: 'ADM-100',
        department: 'Security Office',
        password: 'AdminPassword123!',
      },
    });
    assert.equal(adminRes.status, 201);
    const adminToken = adminRes.data.token;

    const studentARes = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Aarav Student',
        email: 'aarav@campus.edu',
        campusId: 'STU-101',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    assert.equal(studentARes.status, 201);
    const studentAToken = studentARes.data.token;

    const studentBRes = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Maya Student',
        email: 'maya@campus.edu',
        campusId: 'STU-102',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    assert.equal(studentBRes.status, 201);
    const studentBToken = studentBRes.data.token;

    const facultyCRes = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Dr. Nair Faculty',
        email: 'nair@campus.edu',
        campusId: 'FAC-201',
        role: 'faculty',
        password: 'FacultyPassword1!',
      },
    });
    assert.equal(facultyCRes.status, 201);
    const facultyCToken = facultyCRes.data.token;

    // 3. Verify students/faculty cannot access admin blockchain endpoints
    const studentBlocked = await apiFetch(baseUrl, '/api/blockchain/activity', {
      token: studentAToken,
    });
    assert.equal(studentBlocked.status, 403);
    console.log('PASS 2: Students and faculty use API without MetaMask and are blocked from admin blockchain routes.');

    // 4. Unauthorized wallet rejected on challenge
    const badWalletChallenge = await apiFetch(
      baseUrl,
      '/api/blockchain/wallet/challenge',
      {
        method: 'POST',
        token: adminToken,
        body: { walletAddress: unauthorizedWalletAddress },
      }
    );
    assert.equal(badWalletChallenge.status, 403);

    // 5. Authorized registrar wallet cryptographic challenge-response verification
    const challengeRes = await apiFetch(
      baseUrl,
      '/api/blockchain/wallet/challenge',
      {
        method: 'POST',
        token: adminToken,
        body: { walletAddress: adminWalletAddress },
      }
    );
    assert.equal(challengeRes.status, 200);
    assert.ok(challengeRes.data.nonce);
    assert.ok(challengeRes.data.message);

    // Tampered signature signed by wrong account must fail with 401
    const wrongSig = await unauthorizedSigner.signMessage(challengeRes.data.message);
    const badVerify = await apiFetch(baseUrl, '/api/blockchain/wallet/verify', {
      method: 'POST',
      token: adminToken,
      body: {
        walletAddress: adminWalletAddress,
        nonce: challengeRes.data.nonce,
        signature: wrongSig,
      },
    });
    assert.equal(badVerify.status, 401);

    // Genuine signature binds registrar wallet
    const validSig = await adminSigner.signMessage(challengeRes.data.message);
    const goodVerify = await apiFetch(baseUrl, '/api/blockchain/wallet/verify', {
      method: 'POST',
      token: adminToken,
      body: {
        walletAddress: adminWalletAddress,
        nonce: challengeRes.data.nonce,
        signature: validSig,
      },
    });
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.data.walletVerified, true);
    console.log('PASS 3: Admin registrar wallet ownership cryptographically verified (unauthorized & tampered rejected).');

    // 6. Student A reports a Found item via standard REST API (no MetaMask)
    const itemForm = new FormData();
    itemForm.set('reportType', 'FOUND');
    itemForm.set('title', 'Casio fx-991EX Scientific Calculator');
    itemForm.set('category', 'Electronics');
    itemForm.set('location', 'Engineering Block Room 304');
    itemForm.set('dateOccurred', '2026-04-12');
    itemForm.set(
      'description',
      'Black scientific calculator left on the front lecture desk after Calculus lab.'
    );

    const createItemRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: studentAToken,
      body: itemForm,
    });
    assert.equal(createItemRes.status, 201);
    const itemCode = createItemRes.data.item.itemCode;

    // 7. Prepare on-chain registration -> reject fake txHash -> execute real tx -> confirm -> idempotent retry
    const prepReg = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode}/prepare-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { adminNotes: 'Verified at Security Desk' },
      }
    );
    assert.equal(prepReg.status, 200);

    const fakeTxHash = '0x' + 'ab'.repeat(32);
    const fakeConfirm = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prepReg.data.intentId, txHash: fakeTxHash },
      }
    );
    assert.equal(fakeConfirm.status, 409);

    // Ensure SQLite was NOT updated after failed/unmined tx check
    const unchangedItem = await apiFetch(baseUrl, `/api/items/${itemCode}`, {
      token: adminToken,
    });
    assert.equal(unchangedItem.data.item.status, 'PENDING_REVIEW');
    assert.equal(unchangedItem.data.item.onChainRegistered, false);

    // Send real Hardhat transaction
    const regTx = await contract.registerItem(
      prepReg.data.itemCode,
      prepReg.data.itemTypeIndex,
      prepReg.data.recordHash
    );
    const regReceipt = await regTx.wait();
    assert.equal(regReceipt.status, 1);

    const confirmReg = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prepReg.data.intentId, txHash: regReceipt.hash },
      }
    );
    assert.equal(confirmReg.status, 200);
    assert.equal(confirmReg.data.txHash, regReceipt.hash);

    // Idempotent repeat of same txHash
    const repeatReg = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prepReg.data.intentId, txHash: regReceipt.hash },
      }
    );
    assert.equal(repeatReg.status, 200);
    assert.equal(repeatReg.data.idempotent, true);
    console.log('PASS 4: Real item registration verified before SQLite update (fake tx rejected, retry idempotent).');

    // 8. Student B & Faculty C submit competing ownership claims (no MetaMask)
    const claimBForm = new FormData();
    claimBForm.set('itemCode', itemCode);
    claimBForm.set(
      'proofDescription',
      'Has my initials M.S. engraved inside the battery cover and a faded blue sticker on the slide case.'
    );
    const claimBRes = await apiFetch(baseUrl, '/api/claims', {
      method: 'POST',
      token: studentBToken,
      body: claimBForm,
    });
    assert.equal(claimBRes.status, 201);
    const claimBId = claimBRes.data.claim.id;

    const claimCForm = new FormData();
    claimCForm.set('itemCode', itemCode);
    claimCForm.set(
      'proofDescription',
      'I misplaced a calculator last month in the physics corridor with no case.'
    );
    const claimCRes = await apiFetch(baseUrl, '/api/claims', {
      method: 'POST',
      token: facultyCToken,
      body: claimCForm,
    });
    assert.equal(claimCRes.status, 201);
    const claimCId = claimCRes.data.claim.id;

    // 9. Admin records Claim Rejection on-chain for Faculty C
    const prepReject = await apiFetch(
      baseUrl,
      `/api/blockchain/claims/${claimCId}/prepare-decision`,
      {
        method: 'POST',
        token: adminToken,
        body: { action: 'REJECT', adminNotes: 'Description did not match case markings.' },
      }
    );
    assert.equal(prepReject.status, 200);
    assert.equal(prepReject.data.contractMethod, 'recordClaimRejection');

    const rejectTx = await contract.recordClaimRejection(
      prepReject.data.itemCode,
      prepReject.data.decisionHash
    );
    const rejectReceipt = await rejectTx.wait();

    const confirmReject = await apiFetch(
      baseUrl,
      `/api/blockchain/claims/${claimCId}/confirm-decision`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          intentId: prepReject.data.intentId,
          action: 'REJECT',
          txHash: rejectReceipt.hash,
        },
      }
    );
    assert.equal(confirmReject.status, 200);

    // 10. Admin approves Student B's claim on-chain
    const prepApprove = await apiFetch(
      baseUrl,
      `/api/blockchain/claims/${claimBId}/prepare-decision`,
      {
        method: 'POST',
        token: adminToken,
        body: { action: 'APPROVE', adminNotes: 'Matched engraved initials inside cover.' },
      }
    );
    assert.equal(prepApprove.status, 200);
    assert.equal(prepApprove.data.contractMethod, 'approveClaim');

    const approveTx = await contract.approveClaim(
      prepApprove.data.itemCode,
      prepApprove.data.decisionHash
    );
    const approveReceipt = await approveTx.wait();

    const confirmApprove = await apiFetch(
      baseUrl,
      `/api/blockchain/claims/${claimBId}/confirm-decision`,
      {
        method: 'POST',
        token: adminToken,
        body: {
          intentId: prepApprove.data.intentId,
          action: 'APPROVE',
          txHash: approveReceipt.hash,
        },
      }
    );
    assert.equal(confirmApprove.status, 200);
    console.log('PASS 5: On-chain claim rejection & approval verified and persisted.');

    // 11. Admin confirms physical desk handover on-chain
    const prepHandover = await apiFetch(
      baseUrl,
      '/api/blockchain/handovers/prepare',
      {
        method: 'POST',
        token: adminToken,
        body: {
          itemCode,
          handoverNotes: 'Verified Student ID STU-102 in person at Security Desk.',
        },
      }
    );
    assert.equal(prepHandover.status, 200);

    const handoverTx = await contract.confirmHandover(
      prepHandover.data.itemCode,
      prepHandover.data.handoverHash
    );
    const handoverReceipt = await handoverTx.wait();

    const confirmHandover = await apiFetch(
      baseUrl,
      '/api/blockchain/handovers/confirm',
      {
        method: 'POST',
        token: adminToken,
        body: {
          itemCode,
          intentId: prepHandover.data.intentId,
          txHash: handoverReceipt.hash,
        },
      }
    );
    assert.equal(confirmHandover.status, 201);

    const finalItem = await apiFetch(baseUrl, `/api/items/${itemCode}`, {
      token: adminToken,
    });
    assert.equal(finalItem.data.item.status, 'HANDED_OVER');
    assert.equal(finalItem.data.item.handover.blockchainTxHash, handoverReceipt.hash);
    console.log('PASS 6: Physical handover confirmed on-chain and locked as HANDED_OVER.');

    // 12. Crash-recovery sync + On-chain closeItem flow
    const item2Form = new FormData();
    item2Form.set('reportType', 'LOST');
    item2Form.set('title', 'Blue Spiral Physics Notebook');
    item2Form.set('category', 'Books & Notes');
    item2Form.set('location', 'Central Library 2nd Floor');
    item2Form.set('dateOccurred', '2026-04-13');
    item2Form.set(
      'description',
      'Blue spiral notebook with Thermodynamics lecture notes and lab sheets.'
    );
    const item2Res = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: studentAToken,
      body: item2Form,
    });
    assert.equal(item2Res.status, 201);
    const itemCode2 = item2Res.data.item.itemCode;

    // Simulate browser crash after tx mined on-chain (confirm-register never called)
    const prepReg2 = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode2}/prepare-register`,
      { method: 'POST', token: adminToken, body: {} }
    );
    const regTx2 = await contract.registerItem(
      prepReg2.data.itemCode,
      prepReg2.data.itemTypeIndex,
      prepReg2.data.recordHash
    );
    await regTx2.wait();

    // Reconcile SQLite from live blockchain state
    const syncRes = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode2}/sync`,
      { method: 'POST', token: adminToken }
    );
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.data.synced, true);
    assert.equal(syncRes.data.databaseStatus, 'ACTIVE');

    // Close item 2 on-chain
    const prepClose = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode2}/prepare-close`,
      {
        method: 'POST',
        token: adminToken,
        body: { adminNotes: 'Student found notebook in dorm.' },
      }
    );
    assert.equal(prepClose.status, 200);

    const closeTx = await contract.closeItem(
      prepClose.data.itemCode,
      prepClose.data.reasonHash
    );
    const closeReceipt = await closeTx.wait();

    const confirmClose = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${itemCode2}/confirm-close`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prepClose.data.intentId, txHash: closeReceipt.hash },
      }
    );
    assert.equal(confirmClose.status, 200);
    console.log('PASS 7: Partial-failure sync recovery and on-chain closeItem verified.');

    // 13. Admin blockchain activity feed contains all real verified tx hashes & block numbers
    const activityRes = await apiFetch(baseUrl, '/api/blockchain/activity', {
      token: adminToken,
    });
    assert.equal(activityRes.status, 200);
    assert.equal(activityRes.data.status.nodeConnected, true);
    assert.equal(activityRes.data.status.totalRegisteredItems, 2);
    assert.equal(activityRes.data.transactions.length, 5);
    for (const tx of activityRes.data.transactions) {
      assert.match(tx.txHash, /^0x[a-fA-F0-9]{64}$/);
      assert.ok(tx.blockNumber > 0);
      assert.equal(tx.actorWallet, adminWalletAddress);
    }
    console.log('PASS 8: Admin blockchain activity feed verified (5 real mined transactions).');

    console.log('\nALL PHASE 5 DATABASE-TO-BLOCKCHAIN INTEGRATION TESTS PASSED!');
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
    try {
      process.kill(-hardhatNode.pid, 'SIGKILL');
    } catch {
      hardhatNode.kill('SIGKILL');
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Phase 5 blockchain integration test failed:', err);
    process.exit(1);
  });
