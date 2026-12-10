import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Use an isolated temporary SQLite database so tests never touch local app data
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'campus-ledger-api-test-'));
process.env.SQLITE_DB_PATH = path.join(tempDir, 'test-campus-ledger.db');
process.env.JWT_SECRET = 'campus-ledger-phase3-automated-test-secret-key';

const { createApp } = await import('../index.js');
const { closeDatabase } = await import('../config/db.js');
const { env } = await import('../config/env.js');

// Valid 1x1 transparent PNG binary for genuine upload testing
const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

const app = createApp();
const server = await new Promise((resolve) => {
  const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
});

const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;
const filesToClean = [];

async function apiFetch(route, options = {}) {
  const res = await fetch(`${baseUrl}${route}`, options);
  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json')
    ? await res.json()
    : await res.text();
  return { status: res.status, body, headers: res.headers };
}

try {
  // 1. Health & Admin setup
  const health = await apiFetch('/api/health');
  assert.equal(health.status, 200);
  assert.ok(health.body.phase >= 3);

  const adminSetup = await apiFetch('/api/auth/admin-setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Campus Registrar',
      email: 'admin@college.edu',
      campusId: 'ADMIN-001',
      password: 'AdminPassword!2026',
    }),
  });
  assert.equal(adminSetup.status, 201);
  const adminToken = adminSetup.body.token;
  const adminUserId = adminSetup.body.user.id;

  // Duplicate admin setup blocked
  const adminSetupRetry = await apiFetch('/api/auth/admin-setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Second Admin',
      email: 'second@college.edu',
      campusId: 'ADMIN-002',
      password: 'AnotherPassword!2026',
    }),
  });
  assert.equal(adminSetupRetry.status, 409);

  // 2. Register Student A (reporter), Student B (claimant 1), Faculty C (claimant 2)
  const studentAReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Aarav Patel',
      email: 'aarav@college.edu',
      campusId: 'CS2026-101',
      department: 'Computer Science',
      password: 'StudentPass123!',
      role: 'student',
    }),
  });
  assert.equal(studentAReg.status, 201);
  const studentAToken = studentAReg.body.token;

  const studentBReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Riya Verma',
      email: 'riya@college.edu',
      campusId: 'CS2026-102',
      department: 'Computer Science',
      password: 'StudentPass123!',
      role: 'student',
    }),
  });
  assert.equal(studentBReg.status, 201);
  const studentBToken = studentBReg.body.token;
  const studentBId = studentBReg.body.user.id;

  const facultyReg = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Dr. Meera Nair',
      email: 'meera@college.edu',
      campusId: 'FAC-204',
      department: 'Electronics',
      password: 'FacultyPass123!',
      role: 'faculty',
    }),
  });
  assert.equal(facultyReg.status, 201);
  const facultyToken = facultyReg.body.token;

  // 3. Student A submits a FOUND item with PNG photo
  const foundForm = new FormData();
  foundForm.append('reportType', 'FOUND');
  foundForm.append('title', 'Casio fx-991EX Calculator');
  foundForm.append('category', 'Electronics');
  foundForm.append('location', 'Central Library 2nd Floor');
  foundForm.append('dateOccurred', '2026-12-08');
  foundForm.append(
    'description',
    'Black scientific calculator found on study table near window.'
  );
  foundForm.append(
    'image',
    new Blob([VALID_PNG_BYTES], { type: 'image/png' }),
    'calc.png'
  );

  const createRes = await apiFetch('/api/items', {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentAToken}` },
    body: foundForm,
  });
  assert.equal(createRes.status, 201);
  const itemCode = createRes.body.item.itemCode;
  const initialHash = createRes.body.item.recordHash;
  filesToClean.push(path.join(env.uploadsDir, path.basename(createRes.body.item.imageUrl)));

  // 4. Student A edits their report while still PENDING_REVIEW -> recordHash updates
  const editRes = await apiFetch(`/api/items/${itemCode}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${studentAToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      location: 'Central Library Quiet Wing',
      description:
        'Black Casio scientific calculator found on quiet wing study table.',
    }),
  });
  assert.equal(editRes.status, 200);
  assert.notEqual(editRes.body.item.recordHash, initialHash);
  assert.equal(editRes.body.item.location, 'Central Library Quiet Wing');

  // Student B cannot edit Student A's item
  const unauthorizedEdit = await apiFetch(`/api/items/${itemCode}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${studentBToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: 'Hijacked Title' }),
  });
  assert.equal(unauthorizedEdit.status, 403);

  // 5. Invalid lifecycle jump blocked (cannot confirm handover on PENDING_REVIEW)
  const illegalHandover = await apiFetch('/api/admin/handovers', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemCode,
      handoverNotes: 'Trying premature handover',
    }),
  });
  assert.equal(illegalHandover.status, 400);

  // 6. Admin approves & publishes report (PENDING_REVIEW -> ACTIVE)
  const approveReport = await apiFetch(`/api/admin/items/${itemCode}/review`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      action: 'APPROVE',
      adminNotes: 'Verified description contains no PII.',
    }),
  });
  assert.equal(approveReport.status, 200);
  assert.equal(approveReport.body.item.status, 'ACTIVE');

  // Student A can no longer edit once published
  const postPublishEdit = await apiFetch(`/api/items/${itemCode}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${studentAToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: 'Post Publish Edit' }),
  });
  assert.equal(postPublishEdit.status, 409);

  // 7. Public search, location, category & date filters work accurately
  const filteredMatch = await apiFetch(
    '/api/items?q=Casio&category=Electronics&location=Quiet&dateFrom=2026-12-01&dateTo=2026-12-10'
  );
  assert.equal(filteredMatch.status, 200);
  assert.equal(filteredMatch.body.items.length, 1);

  const filteredMiss = await apiFetch(
    '/api/items?location=Cafeteria&dateFrom=2026-12-01'
  );
  assert.equal(filteredMiss.status, 200);
  assert.equal(filteredMiss.body.items.length, 0);

  // 8. Reporter cannot claim their own found item
  const selfClaim = await apiFetch('/api/claims', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${studentAToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemCode,
      proofDescription: 'Trying to claim my own found report should fail.',
    }),
  });
  assert.equal(selfClaim.status, 400);

  // 9. Competing claims: Student B (with private proof image) + Faculty C
  const claimBForm = new FormData();
  claimBForm.append('itemCode', itemCode);
  claimBForm.append(
    'proofDescription',
    'Has my initials R.V. scratched inside the battery cover and a blue sticker.'
  );
  claimBForm.append(
    'proofImage',
    new Blob([VALID_PNG_BYTES], { type: 'image/png' }),
    'receipt.png'
  );

  const claimBRes = await apiFetch('/api/claims', {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentBToken}` },
    body: claimBForm,
  });
  assert.equal(claimBRes.status, 201);
  const claimBId = claimBRes.body.claim.id;

  // Duplicate pending claim by Student B blocked
  const dupClaimB = await apiFetch('/api/claims', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${studentBToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemCode,
      proofDescription: 'Submitting a duplicate pending claim on same item.',
    }),
  });
  assert.equal(dupClaimB.status, 409);

  // Faculty C submits competing claim
  const claimCRes = await apiFetch('/api/claims', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${facultyToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemCode,
      proofDescription: 'I misplaced a similar black Casio calculator in the library.',
    }),
  });
  assert.equal(claimCRes.status, 201);
  const claimCId = claimCRes.body.claim.id;

  // Private proof image protection: Student B and Admin can fetch it; Faculty C gets 403
  const proofOwnerRes = await apiFetch(`/api/claims/${claimBId}/proof-image`, {
    headers: { Authorization: `Bearer ${studentBToken}` },
  });
  assert.equal(proofOwnerRes.status, 200);

  const proofAdminRes = await apiFetch(`/api/claims/${claimBId}/proof-image`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(proofAdminRes.status, 200);

  const proofOtherRes = await apiFetch(`/api/claims/${claimBId}/proof-image`, {
    headers: { Authorization: `Bearer ${facultyToken}` },
  });
  assert.equal(proofOtherRes.status, 403);

  // Item should now be CLAIM_UNDER_REVIEW
  const itemUnderReview = await apiFetch(`/api/items/${itemCode}`);
  assert.equal(itemUnderReview.body.item.status, 'CLAIM_UNDER_REVIEW');

  // 10. Multi-claim safety: Admin approves Student B's claim -> Faculty C's claim auto-rejected!
  const approveClaimB = await apiFetch(`/api/admin/claims/${claimBId}/review`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      action: 'APPROVE',
      adminNotes: 'Initials inside battery cover matched exactly.',
    }),
  });
  assert.equal(approveClaimB.status, 200);
  assert.equal(approveClaimB.body.claimStatus, 'APPROVED');
  assert.equal(approveClaimB.body.itemStatus, 'CLAIM_APPROVED');
  assert.equal(approveClaimB.body.autoRejectedCount, 1);

  // Attempting to approve Faculty C's competing claim MUST fail
  const approveClaimC = await apiFetch(`/api/admin/claims/${claimCId}/review`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'APPROVE' }),
  });
  assert.equal(approveClaimC.status, 409);

  // Verify Faculty C sees their claim as REJECTED
  const facultyClaims = await apiFetch('/api/claims/mine', {
    headers: { Authorization: `Bearer ${facultyToken}` },
  });
  assert.equal(facultyClaims.status, 200);
  assert.equal(facultyClaims.body.claims[0].status, 'REJECTED');

  // 11. Admin confirms physical desk handover (CLAIM_APPROVED -> HANDED_OVER)
  const handoverRes = await apiFetch('/api/admin/handovers', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      itemCode,
      handoverNotes: 'Verified CS2026-102 student ID card at Security Desk.',
    }),
  });
  assert.equal(handoverRes.status, 201);
  assert.match(handoverRes.body.handover.handoverHash, /^0x[a-f0-9]{64}$/);

  // Terminal state check: cannot close or re-handover a HANDED_OVER item
  const closeAfterHandover = await apiFetch(`/api/admin/items/${itemCode}/review`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'CLOSE' }),
  });
  assert.equal(closeAfterHandover.status, 400);

  // 12. Notifications verification & mark-all-read
  const studentBNotifs = await apiFetch('/api/notifications', {
    headers: { Authorization: `Bearer ${studentBToken}` },
  });
  assert.equal(studentBNotifs.status, 200);
  assert.ok(studentBNotifs.body.unreadCount >= 3);

  const readAllRes = await apiFetch('/api/notifications/read-all', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${studentBToken}` },
  });
  assert.equal(readAllRes.status, 200);

  const studentBNotifsAfter = await apiFetch('/api/notifications', {
    headers: { Authorization: `Bearer ${studentBToken}` },
  });
  assert.equal(studentBNotifsAfter.body.unreadCount, 0);

  // 13. Admin user status toggle (blocks self-deactivation; blocks deactivated user's token)
  const selfDeactivate = await apiFetch(`/api/admin/users/${adminUserId}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(selfDeactivate.status, 400);

  const deactivateStudentB = await apiFetch(`/api/admin/users/${studentBId}/status`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ isActive: false }),
  });
  assert.equal(deactivateStudentB.status, 200);

  const blockedMe = await apiFetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${studentBToken}` },
  });
  assert.equal(blockedMe.status, 401);

  // Clean up private proof image created during test
  const privateFiles = fs.readdirSync(env.privateUploadsDir);
  for (const file of privateFiles) {
    if (file !== '.gitkeep') {
      filesToClean.push(path.join(env.privateUploadsDir, file));
    }
  }

  console.log('ALL PHASE 2 & PHASE 3 WORKFLOW TESTS PASSED (13/13 scenarios verified).');
} finally {
  server.close();
  closeDatabase();
  for (const filePath of filesToClean) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
}
