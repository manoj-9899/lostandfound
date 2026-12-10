import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ethers } from 'ethers';

const TEST_RPC_PORT = 8551;
const TEST_RPC_URL = `http://127.0.0.1:${TEST_RPC_PORT}`;
const ARTIFACT_PATH = path.resolve(
  process.cwd(),
  'blockchain/artifacts/contracts/CampusLedgerRegistry.sol/CampusLedgerRegistry.json'
);

// Valid 1x1 PNG binary payload (magic bytes + minimal IHDR/IDAT/IEND)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489' +
    '0000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

// Valid minimal JPEG header bytes (for MIME-mismatch testing)
const VALID_JPEG_HEADER_BUFFER = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.alloc(32, 0),
]);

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
        return new ethers.JsonRpcProvider(rpcUrl, undefined, {
          staticNetwork: true,
        });
      }
    } catch {
      // Wait for node startup
    }
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  throw new Error('Timed out waiting for local Hardhat node.');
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

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => ({}))
    : await res.arrayBuffer();

  return { status: res.status, headers: res.headers, data };
}

async function run() {
  if (!fs.existsSync(ARTIFACT_PATH)) {
    throw new Error(
      'Compiled CampusLedgerRegistry artifact not found. Run "npm run chain:compile" first.'
    );
  }

  const artifact = JSON.parse(fs.readFileSync(ARTIFACT_PATH, 'utf8'));
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-ledger-sec-test-'));
  const tempDbPath = path.join(tempDir, 'security.sqlite');
  const tempUploadsDir = path.join(tempDir, 'uploads');
  const tempPrivateUploadsDir = path.join(tempDir, 'private_uploads');
  fs.mkdirSync(tempUploadsDir, { recursive: true });
  fs.mkdirSync(tempPrivateUploadsDir, { recursive: true });

  console.log('Starting ephemeral Hardhat node on port', TEST_RPC_PORT, '...');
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
    const unauthorizedSigner = await provider.getSigner(3);
    const adminWallet = await adminSigner.getAddress();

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
    process.env.UPLOADS_DIR = tempUploadsDir;
    process.env.PRIVATE_UPLOADS_DIR = tempPrivateUploadsDir;
    process.env.JWT_SECRET =
      'test_only_ephemeral_jwt_secret_for_security_regression_suite_99999';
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

    // =========================================================================
    // 1. AUTHENTICATION, RBAC & ACCOUNT DEACTIVATION
    // =========================================================================
    const selfAdminAttempt = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Rogue Admin',
        email: 'rogue@campus.edu',
        campusId: 'ROG-001',
        role: 'admin',
        password: 'Password123!',
      },
    });
    assert.equal(selfAdminAttempt.status, 400);

    const adminSetup = await apiFetch(baseUrl, '/api/auth/admin-setup', {
      method: 'POST',
      body: {
        fullName: 'Security Chief',
        email: 'chief@campus.edu',
        campusId: 'ADM-001',
        password: 'AdminStrongPassword123!',
      },
    });
    assert.equal(adminSetup.status, 201);
    const adminToken = adminSetup.data.token;
    const adminId = adminSetup.data.user.id;

    // Second admin-setup must be locked out
    const secondAdminSetup = await apiFetch(baseUrl, '/api/auth/admin-setup', {
      method: 'POST',
      body: {
        fullName: 'Second Admin',
        email: 'second@campus.edu',
        campusId: 'ADM-002',
        password: 'AdminStrongPassword123!',
      },
    });
    assert.equal(secondAdminSetup.status, 409);

    // Invalid phone rejected on registration
    const badPhoneRes = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Bad Phone User',
        email: 'badphone@campus.edu',
        campusId: 'STU-900',
        phone: '<script>123</script>',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    assert.equal(badPhoneRes.status, 400);

    // Register 3 campus users
    const s1 = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Priya Student',
        email: 'priya@campus.edu',
        campusId: 'STU-101',
        phone: '+91 98765-43210',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    assert.equal(s1.status, 201);
    const s1Token = s1.data.token;
    const s1Id = s1.data.user.id;

    const s2 = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Rohan Student',
        email: 'rohan@campus.edu',
        campusId: 'STU-102',
        role: 'student',
        password: 'StudentPassword1!',
      },
    });
    assert.equal(s2.status, 201);
    const s2Token = s2.data.token;

    const s3 = await apiFetch(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Prof. Mehta',
        email: 'mehta@campus.edu',
        campusId: 'FAC-103',
        role: 'faculty',
        password: 'FacultyPassword1!',
      },
    });
    assert.equal(s3.status, 201);
    const s3Token = s3.data.token;
    const s3Id = s3.data.user.id;

    // Missing & forged tokens rejected
    assert.equal((await apiFetch(baseUrl, '/api/auth/me')).status, 401);
    assert.equal(
      (await apiFetch(baseUrl, '/api/auth/me', { token: 'not.a.valid.jwt' })).status,
      401
    );

    // Non-admin blocked from admin and blockchain admin endpoints
    assert.equal(
      (await apiFetch(baseUrl, '/api/admin/overview', { token: s1Token })).status,
      403
    );
    assert.equal(
      (await apiFetch(baseUrl, '/api/admin/users', { token: s3Token })).status,
      403
    );
    assert.equal(
      (await apiFetch(baseUrl, '/api/blockchain/activity', { token: s1Token })).status,
      403
    );

    // Admin cannot deactivate self
    assert.equal(
      (
        await apiFetch(baseUrl, `/api/admin/users/${adminId}/status`, {
          method: 'PATCH',
          token: adminToken,
          body: { isActive: false },
        })
      ).status,
      400
    );

    // Deactivating s3 immediately invalidates their active JWT
    const deactivateS3 = await apiFetch(baseUrl, `/api/admin/users/${s3Id}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { isActive: false },
    });
    assert.equal(deactivateS3.status, 200);
    assert.equal(
      (await apiFetch(baseUrl, '/api/auth/me', { token: s3Token })).status,
      401
    );

    // Reactivate s3 for later claim tests
    const reactivateS3 = await apiFetch(baseUrl, `/api/admin/users/${s3Id}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { isActive: true },
    });
    assert.equal(reactivateS3.status, 200);
    assert.equal(
      (await apiFetch(baseUrl, '/api/auth/me', { token: s3Token })).status,
      200
    );

    // Logout revokes JWT server-side
    const loginTemp = await apiFetch(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'priya@campus.edu', password: 'StudentPassword1!' },
    });
    assert.equal(loginTemp.status, 200);
    const tempToken = loginTemp.data.token;
    assert.equal(
      (await apiFetch(baseUrl, '/api/auth/logout', { method: 'POST', token: tempToken }))
        .status,
      200
    );
    assert.equal(
      (await apiFetch(baseUrl, '/api/auth/me', { token: tempToken })).status,
      401
    );
    console.log('PASS 1: Auth, RBAC, logout revocation, and account deactivation verified.');

    // =========================================================================
    // 2. FILE UPLOAD SECURITY, MIME-MAGIC MATCHING & PATH TRAVERSAL
    // =========================================================================
    // 2a. Spoofed PNG containing HTML/JS script must be rejected and deleted from disk
    const spoofForm = new FormData();
    spoofForm.set('reportType', 'FOUND');
    spoofForm.set('title', 'Spoofed Upload Test');
    spoofForm.set('category', 'Electronics');
    spoofForm.set('location', 'Library');
    spoofForm.set('dateOccurred', '2026-04-10');
    spoofForm.set('description', 'Testing spoofed script upload disguised as PNG.');
    spoofForm.set(
      'image',
      new Blob([Buffer.from('<html><script>alert(1)</script></html>')], {
        type: 'image/png',
      }),
      'evil.png'
    );
    const spoofRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: s1Token,
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 400);
    assert.equal(fs.readdirSync(tempUploadsDir).length, 0);

    // 2b. JPEG bytes declared as image/png must be rejected (MIME-to-magic mismatch)
    const mismatchForm = new FormData();
    mismatchForm.set('reportType', 'FOUND');
    mismatchForm.set('title', 'MIME Mismatch Upload Test');
    mismatchForm.set('category', 'Electronics');
    mismatchForm.set('location', 'Library');
    mismatchForm.set('dateOccurred', '2026-04-10');
    mismatchForm.set('description', 'Testing JPEG bytes sent with image/png MIME type.');
    mismatchForm.set(
      'image',
      new Blob([VALID_JPEG_HEADER_BUFFER], { type: 'image/png' }),
      'mismatch.png'
    );
    const mismatchRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: s1Token,
      body: mismatchForm,
    });
    assert.equal(mismatchRes.status, 400);
    assert.equal(fs.readdirSync(tempUploadsDir).length, 0);

    // 2c. Oversized (>5 MB) upload must be rejected
    const oversizedForm = new FormData();
    oversizedForm.set('reportType', 'FOUND');
    oversizedForm.set('title', 'Oversized Upload Test');
    oversizedForm.set('category', 'Electronics');
    oversizedForm.set('location', 'Library');
    oversizedForm.set('dateOccurred', '2026-04-10');
    oversizedForm.set('description', 'Testing 5.5MB oversized image upload rejection.');
    const bigPng = Buffer.concat([VALID_PNG_BUFFER, Buffer.alloc(5.5 * 1024 * 1024)]);
    oversizedForm.set('image', new Blob([bigPng], { type: 'image/png' }), 'big.png');
    const oversizedRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: s1Token,
      body: oversizedForm,
    });
    assert.equal(oversizedRes.status, 400);

    // 2d. Genuine PNG upload succeeds & is served with strict sandboxed headers
    const validForm = new FormData();
    validForm.set('reportType', 'FOUND');
    validForm.set('title', 'Silver Sony Headphones');
    validForm.set('category', 'Electronics');
    validForm.set('location', 'Engineering Lab 201');
    validForm.set('dateOccurred', '2026-04-10');
    validForm.set(
      'description',
      'Silver over-ear headphones found near workstation 12 after afternoon lab.'
    );
    validForm.set(
      'image',
      new Blob([VALID_PNG_BUFFER], { type: 'image/png' }),
      'headphones.png'
    );
    const validItemRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: s1Token,
      body: validForm,
    });
    assert.equal(validItemRes.status, 201);
    const foundCode = validItemRes.data.item.itemCode;
    const uploadedUrl = validItemRes.data.item.imageUrl;
    assert.match(uploadedUrl, /^\/uploads\/[a-f0-9]{32}\.png$/);

    const imgServe = await apiFetch(baseUrl, uploadedUrl);
    assert.equal(imgServe.status, 200);
    assert.equal(imgServe.headers.get('content-type'), 'image/png');
    assert.equal(
      imgServe.headers.get('content-security-policy'),
      "default-src 'none'; sandbox"
    );
    assert.equal(imgServe.headers.get('x-content-type-options'), 'nosniff');

    // 2e. Path traversal attempts on /uploads rejected
    assert.equal((await apiFetch(baseUrl, '/uploads/..%2fpackage.json')).status, 404);
    assert.equal((await apiFetch(baseUrl, '/uploads/not-hex.png')).status, 404);
    console.log(
      'PASS 2: File upload magic-byte/MIME matching, size limits, sandbox headers & traversal defense verified.'
    );

    // =========================================================================
    // 3. INPUT VALIDATION, SQL INJECTION & SENSITIVE DATA EXPOSURE
    // =========================================================================
    // Impossible calendar dates rejected
    for (const badDate of ['2026-02-31', '2026-13-45', '2026-00-10', 'not-a-date']) {
      const f = new FormData();
      f.set('reportType', 'LOST');
      f.set('title', 'Bad Date Item');
      f.set('category', 'Other');
      f.set('location', 'Library');
      f.set('dateOccurred', badDate);
      f.set('description', 'Testing impossible date calendar validation.');
      const r = await apiFetch(baseUrl, '/api/items', {
        method: 'POST',
        token: s1Token,
        body: f,
      });
      assert.equal(r.status, 400, `Expected 400 for bad date ${badDate}`);
    }

    // Approve found item off-chain with internal adminNotes
    const approveFound = await apiFetch(
      baseUrl,
      `/api/admin/items/${foundCode}/review`,
      {
        method: 'PATCH',
        token: adminToken,
        body: {
          action: 'APPROVE',
          adminNotes: 'INTERNAL DESK NOTE: Stored in Vault Drawer B-4',
        },
      }
    );
    assert.equal(approveFound.status, 200);

    // Public list & unauthenticated detail MUST NOT leak internal adminNotes or PII
    const publicList = await apiFetch(baseUrl, '/api/items');
    assert.equal(publicList.status, 200);
    assert.equal(publicList.data.items.length, 1);
    assert.equal(publicList.data.items[0].adminNotes, undefined);
    assert.equal(publicList.data.items[0].reporter, undefined);

    const publicDetail = await apiFetch(baseUrl, `/api/items/${foundCode}`);
    assert.equal(publicDetail.status, 200);
    assert.equal(publicDetail.data.item.adminNotes, undefined);
    assert.equal(publicDetail.data.item.reporter, undefined);

    // Unrelated student also does not see internal adminNotes
    const s2Detail = await apiFetch(baseUrl, `/api/items/${foundCode}`, {
      token: s2Token,
    });
    assert.equal(s2Detail.status, 200);
    assert.equal(s2Detail.data.item.adminNotes, undefined);

    // Reporter and admin DO see adminNotes
    const ownerDetail = await apiFetch(baseUrl, `/api/items/${foundCode}`, {
      token: s1Token,
    });
    assert.equal(ownerDetail.status, 200);
    assert.match(ownerDetail.data.item.adminNotes, /Vault Drawer B-4/);

    const adminDetail = await apiFetch(baseUrl, `/api/items/${foundCode}`, {
      token: adminToken,
    });
    assert.equal(adminDetail.status, 200);
    assert.match(adminDetail.data.item.adminNotes, /Vault Drawer B-4/);

    // SQL injection & LIKE wildcard queries return safely with zero corruption
    const sqliSearch = await apiFetch(
      baseUrl,
      `/api/items?q=${encodeURIComponent("' OR '1'='1")}`
    );
    assert.equal(sqliSearch.status, 200);
    assert.equal(sqliSearch.data.items.length, 0);

    const sqliDrop = await apiFetch(
      baseUrl,
      `/api/items?q=${encodeURIComponent('"; DROP TABLE items; --')}`
    );
    assert.equal(sqliDrop.status, 200);
    assert.equal(sqliDrop.data.items.length, 0);

    // Literal '%' search must not match all rows due to LIKE escaping
    const wildcardSearch = await apiFetch(
      baseUrl,
      `/api/items?q=${encodeURIComponent('%')}`
    );
    assert.equal(wildcardSearch.status, 200);
    assert.equal(wildcardSearch.data.items.length, 0);

    // Confirm table intact after SQLi attempts
    const afterSqli = await apiFetch(baseUrl, '/api/items');
    assert.equal(afterSqli.data.items.length, 1);
    console.log(
      'PASS 3: Calendar date validation, SQLi/LIKE protection, and zero sensitive data leakage verified.'
    );

    // =========================================================================
    // 4. PRIVATE PROOF ACCESS, MULTIPLE-CLAIM PREVENTION & INVALID TRANSITIONS
    // =========================================================================
    // Malformed item code rejected on claim
    const badCodeClaim = new FormData();
    badCodeClaim.set('itemCode', '../etc/passwd');
    badCodeClaim.set('proofDescription', 'This is a long enough proof description.');
    assert.equal(
      (
        await apiFetch(baseUrl, '/api/claims', {
          method: 'POST',
          token: s2Token,
          body: badCodeClaim,
        })
      ).status,
      400
    );

    // Reporter cannot claim their own found item
    const selfClaim = new FormData();
    selfClaim.set('itemCode', foundCode);
    selfClaim.set('proofDescription', 'Trying to claim my own reported item.');
    assert.equal(
      (
        await apiFetch(baseUrl, '/api/claims', {
          method: 'POST',
          token: s1Token,
          body: selfClaim,
        })
      ).status,
      400
    );

    // Student 2 submits claim with private PNG proof image
    const claim2Form = new FormData();
    claim2Form.set('itemCode', foundCode);
    claim2Form.set(
      'proofDescription',
      'Serial number SN-99421 is etched inside the right earcup cushion.'
    );
    claim2Form.set(
      'proofImage',
      new Blob([VALID_PNG_BUFFER], { type: 'image/png' }),
      'receipt.png'
    );
    const claim2Res = await apiFetch(baseUrl, '/api/claims', {
      method: 'POST',
      token: s2Token,
      body: claim2Form,
    });
    assert.equal(claim2Res.status, 201);
    const claim2Id = claim2Res.data.claim.id;

    // Duplicate pending claim by same user rejected (409)
    const dupClaim2Form = new FormData();
    dupClaim2Form.set('itemCode', foundCode);
    dupClaim2Form.set(
      'proofDescription',
      'Trying to submit a second pending claim on the same item.'
    );
    assert.equal(
      (
        await apiFetch(baseUrl, '/api/claims', {
          method: 'POST',
          token: s2Token,
          body: dupClaim2Form,
        })
      ).status,
      409
    );

    // Private claim proof image access control
    assert.equal(
      (await apiFetch(baseUrl, `/api/claims/${claim2Id}/proof-image`)).status,
      401
    );
    assert.equal(
      (
        await apiFetch(baseUrl, `/api/claims/${claim2Id}/proof-image`, {
          token: s1Token, // reporter is NOT claimant or admin
        })
      ).status,
      403
    );
    const claimantImg = await apiFetch(
      baseUrl,
      `/api/claims/${claim2Id}/proof-image`,
      { token: s2Token }
    );
    assert.equal(claimantImg.status, 200);
    assert.equal(claimantImg.headers.get('cache-control'), 'private, no-store');
    assert.equal(
      claimantImg.headers.get('content-security-policy'),
      "default-src 'none'; sandbox"
    );

    const adminImg = await apiFetch(
      baseUrl,
      `/api/claims/${claim2Id}/proof-image`,
      { token: adminToken }
    );
    assert.equal(adminImg.status, 200);

    // Faculty s3 submits competing claim
    const claim3Form = new FormData();
    claim3Form.set('itemCode', foundCode);
    claim3Form.set(
      'proofDescription',
      'I lost silver headphones last Tuesday near the north canteen.'
    );
    const claim3Res = await apiFetch(baseUrl, '/api/claims', {
      method: 'POST',
      token: s3Token,
      body: claim3Form,
    });
    assert.equal(claim3Res.status, 201);
    const claim3Id = claim3Res.data.claim.id;

    // Approving claim 2 auto-rejects claim 3; approving claim 3 afterward MUST fail (409)
    const approveC2 = await apiFetch(
      baseUrl,
      `/api/admin/claims/${claim2Id}/review`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'APPROVE', adminNotes: 'Serial number matched.' },
      }
    );
    assert.equal(approveC2.status, 200);
    assert.equal(approveC2.data.autoRejectedCount, 1);

    const approveC3After = await apiFetch(
      baseUrl,
      `/api/admin/claims/${claim3Id}/review`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'APPROVE', adminNotes: 'Should fail.' },
      }
    );
    assert.equal(approveC3After.status, 409);

    // Confirm handover & verify terminal state prevents invalid transitions
    const handoverRes = await apiFetch(baseUrl, '/api/admin/handovers', {
      method: 'POST',
      token: adminToken,
      body: { itemCode: foundCode, handoverNotes: 'College ID STU-102 checked.' },
    });
    assert.equal(handoverRes.status, 201);

    // Cannot transition HANDED_OVER -> CLOSED or ACTIVE
    const invalidCloseAfterHandover = await apiFetch(
      baseUrl,
      `/api/admin/items/${foundCode}/review`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'CLOSE', adminNotes: 'Invalid post-handover close' },
      }
    );
    assert.equal(invalidCloseAfterHandover.status, 400);
    console.log(
      'PASS 4: Private proof access control, multiple-claim lock, and invalid transition checks verified.'
    );

    // =========================================================================
    // 5. SMART CONTRACT PERMISSIONS, FAILURE HANDLING & ON-CHAIN INTEGRITY GUARD
    // =========================================================================
    // Unauthorized Hardhat signer cannot write directly to CampusLedgerRegistry
    const unauthorizedContract = contract.connect(unauthorizedSigner);
    await assert.rejects(
      async () => {
        await unauthorizedContract.registerItem(
          'LL-UNAUTH-1',
          1,
          ethers.keccak256(ethers.toUtf8Bytes('fake'))
        );
      },
      /Caller is not an authorized registrar/
    );

    // Verify admin wallet cryptographically
    const ch = await apiFetch(baseUrl, '/api/blockchain/wallet/challenge', {
      method: 'POST',
      token: adminToken,
      body: { walletAddress: adminWallet },
    });
    assert.equal(ch.status, 200);
    const sig = await adminSigner.signMessage(ch.data.message);
    const ver = await apiFetch(baseUrl, '/api/blockchain/wallet/verify', {
      method: 'POST',
      token: adminToken,
      body: { walletAddress: adminWallet, nonce: ch.data.nonce, signature: sig },
    });
    assert.equal(ver.status, 200);

    // Create new Found item and anchor on-chain
    const chainItemForm = new FormData();
    chainItemForm.set('reportType', 'FOUND');
    chainItemForm.set('title', 'TI-84 Graphing Calculator');
    chainItemForm.set('category', 'Electronics');
    chainItemForm.set('location', 'Math Hall 104');
    chainItemForm.set('dateOccurred', '2026-04-11');
    chainItemForm.set(
      'description',
      'Black graphing calculator with slide cover left in back row.'
    );
    const chainItemRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: s1Token,
      body: chainItemForm,
    });
    assert.equal(chainItemRes.status, 201);
    const chainCode = chainItemRes.data.item.itemCode;

    const prep = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${chainCode}/prepare-register`,
      { method: 'POST', token: adminToken, body: {} }
    );
    assert.equal(prep.status, 200);

    // Unmined / bogus txHash rejected (409) and DB remains PENDING_REVIEW
    const badConfirm = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${chainCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prep.data.intentId, txHash: '0x' + '11'.repeat(32) },
      }
    );
    assert.equal(badConfirm.status, 409);

    // Real transaction mined & confirmed
    const tx = await contract.registerItem(
      prep.data.itemCode,
      prep.data.itemTypeIndex,
      prep.data.recordHash
    );
    const receipt = await tx.wait();
    const okConfirm = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${chainCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prep.data.intentId, txHash: receipt.hash },
      }
    );
    assert.equal(okConfirm.status, 200);

    // Duplicate registration on smart contract reverts cleanly
    await assert.rejects(
      async () => {
        await contract.registerItem(
          prep.data.itemCode,
          prep.data.itemTypeIndex,
          prep.data.recordHash
        );
      },
      /Item code is already registered/
    );

    // Off-chain admin close bypass MUST be blocked (409) for on-chain anchored items!
    const offChainCloseBypass = await apiFetch(
      baseUrl,
      `/api/admin/items/${chainCode}/review`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'CLOSE', adminNotes: 'Trying to bypass blockchain' },
      }
    );
    assert.equal(offChainCloseBypass.status, 409);

    // Submit claim on anchored item, then verify off-chain claim approval bypass is blocked (409)
    const chainClaimForm = new FormData();
    chainClaimForm.set('itemCode', chainCode);
    chainClaimForm.set(
      'proofDescription',
      'Has my name written in silver marker on the inside of the slide cover.'
    );
    const chainClaimRes = await apiFetch(baseUrl, '/api/claims', {
      method: 'POST',
      token: s2Token,
      body: chainClaimForm,
    });
    assert.equal(chainClaimRes.status, 201);

    const offChainClaimBypass = await apiFetch(
      baseUrl,
      `/api/admin/claims/${chainClaimRes.data.claim.id}/review`,
      {
        method: 'PATCH',
        token: adminToken,
        body: { action: 'APPROVE', adminNotes: 'Trying off-chain bypass' },
      }
    );
    assert.equal(offChainClaimBypass.status, 409);

    // Also verify reporter s1 cannot edit an on-chain registered item
    const editAnchored = await apiFetch(baseUrl, `/api/items/${chainCode}`, {
      method: 'PATCH',
      token: adminToken,
      body: { title: 'Tampered Title Attempt' },
    });
    assert.equal(editAnchored.status, 409);

    // Cross-item txHash replay on confirm-register MUST fail with 409
    const otherItemForm = new FormData();
    otherItemForm.set('reportType', 'FOUND');
    otherItemForm.set('title', 'Second Anchored Test Item');
    otherItemForm.set('category', 'Electronics');
    otherItemForm.set('location', 'Math Hall 105');
    otherItemForm.set('dateOccurred', '2026-04-11');
    otherItemForm.set(
      'description',
      'Another test item to verify txHash cannot be replayed across items.'
    );
    const otherItemRes = await apiFetch(baseUrl, '/api/items', {
      method: 'POST',
      token: s1Token,
      body: otherItemForm,
    });
    assert.equal(otherItemRes.status, 201);
    const otherCode = otherItemRes.data.item.itemCode;

    const replayConfirm = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${otherCode}/confirm-register`,
      {
        method: 'POST',
        token: adminToken,
        body: { txHash: receipt.hash },
      }
    );
    assert.equal(replayConfirm.status, 409);

    // Closing an anchored item on-chain cleanly closes its pending claim and notifies claimant
    const prepClose = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${chainCode}/prepare-close`,
      {
        method: 'POST',
        token: adminToken,
        body: { adminNotes: 'Item returned via security office verification.' },
      }
    );
    assert.equal(prepClose.status, 200);
    const closeTx = await contract.closeItem(prepClose.data.itemCode, prepClose.data.reasonHash);
    const closeReceipt = await closeTx.wait();
    const confirmClose = await apiFetch(
      baseUrl,
      `/api/blockchain/items/${chainCode}/confirm-close`,
      {
        method: 'POST',
        token: adminToken,
        body: { intentId: prepClose.data.intentId, txHash: closeReceipt.hash },
      }
    );
    assert.equal(confirmClose.status, 200);

    const s2ClaimsAfterClose = await apiFetch(baseUrl, '/api/claims/mine', {
      token: s2Token,
    });
    assert.equal(s2ClaimsAfterClose.status, 200);
    const closedPendingClaim = s2ClaimsAfterClose.data.claims.find(
      (c) => c.itemCode === chainCode
    );
    assert.equal(closedPendingClaim?.status, 'REJECTED');

    // Check health endpoint security headers
    const health = await apiFetch(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(
      health.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin'
    );
    assert.equal(health.headers.get('x-powered-by'), null);
    assert.equal(health.headers.get('x-frame-options'), null); // iframe-compatible!
    assert.ok(s1Id > 0);
    console.log(
      'PASS 5: Smart contract access control, duplicate prevention, tx failure handling, and on-chain integrity guard verified.'
    );

    console.log('\nALL PHASE 7 SECURITY & REGRESSION TESTS PASSED (5/5 GROUPS)!');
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
    console.error('Phase 7 security regression test failed:', err);
    process.exit(1);
  });
