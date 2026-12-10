import bcrypt from 'bcryptjs';
import { closeDatabase, initializeDatabase } from '../config/db.js';
import { env } from '../config/env.js';
import { computePublicItemHash } from '../utils/hashHelper.js';
import { createNotification } from '../utils/notificationHelper.js';

const DEMO_ACCOUNTS = [
  {
    fullName: 'Campus Registrar (Demo Admin)',
    email: 'admin@dbatu.ac.in',
    campusId: 'ADMIN-001',
    department: 'Campus Security & Student Affairs',
    phone: '',
    role: 'admin',
    password: '12345678',
  },
  {
    fullName: 'Aarav Patel',
    email: 'aarav@dbatu.ac.in',
    campusId: 'CS2026-101',
    department: 'Computer Science',
    phone: '+91 98765-43210',
    role: 'student',
    password: '12345678',
  },
  {
    fullName: 'Maya Nair',
    email: 'maya@dbatu.ac.in',
    campusId: 'EC2026-204',
    department: 'Electronics & Communication',
    phone: '+91 98765-43211',
    role: 'student',
    password: '12345678',
  },
  {
    fullName: 'Dr. Meera Iyer',
    email: 'meera@dbatu.ac.in',
    campusId: 'FAC-305',
    department: 'Physics',
    phone: '+91 98765-43212',
    role: 'faculty',
    password: '12345678',
  },
];

function seedDemo() {
  const db = initializeDatabase();

  const existingAdmin = db
    .prepare("SELECT id, email, campus_id FROM users WHERE role = 'admin' LIMIT 1")
    .get();

  const userIdsByEmail = {};

  const insertUser = db.prepare(
    `INSERT INTO users (full_name, email, campus_id, department, phone, password_hash, role)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const updateDemoUser = db.prepare(
    `UPDATE users
     SET full_name = ?, email = ?, department = ?, phone = ?, password_hash = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  );

  for (const account of DEMO_ACCOUNTS) {
    const existing = db
      .prepare('SELECT id, email, campus_id FROM users WHERE email = ? OR campus_id = ?')
      .get(account.email, account.campusId);

    const passwordHash = bcrypt.hashSync(account.password, 12);

    if (existing) {
      const isSeededDemoAccount =
        String(existing.campus_id).toUpperCase() === account.campusId ||
        String(existing.email).toLowerCase().endsWith('@lostlink.campus.edu') ||
        String(existing.email).toLowerCase().endsWith('@dbatu.ac.in');

      if (isSeededDemoAccount) {
        updateDemoUser.run(
          account.fullName,
          account.email,
          account.department,
          account.phone,
          passwordHash,
          existing.id
        );
      }
      userIdsByEmail[account.email] = existing.id;
      continue;
    }

    if (account.role === 'admin' && existingAdmin) {
      userIdsByEmail[account.email] = existingAdmin.id;
      continue;
    }

    const info = insertUser.run(
      account.fullName,
      account.email,
      account.campusId,
      account.department,
      account.phone,
      passwordHash,
      account.role
    );
    userIdsByEmail[account.email] = Number(info.lastInsertRowid);
  }

  const itemCount = db.prepare('SELECT COUNT(*) AS count FROM items').get().count;

  if (itemCount === 0) {
    const year = new Date().getFullYear();
    const aaravId = userIdsByEmail['aarav@dbatu.ac.in'];
    const mayaId = userIdsByEmail['maya@dbatu.ac.in'];
    const meeraId = userIdsByEmail['meera@dbatu.ac.in'];
    const adminId =
      existingAdmin?.id || userIdsByEmail['admin@dbatu.ac.in'];

    const sampleItems = [
      {
        itemCode: `LL-${year}-0001`,
        reporterId: aaravId,
        reportType: 'FOUND',
        title: 'Black Casio fx-991EX Scientific Calculator',
        category: 'Electronics',
        description:
          'Black scientific calculator found on the 2nd-floor reading desk near the east window. Protective slide cover attached.',
        location: 'Central Library, 2nd Floor',
        dateOccurred: `${year}-12-08`,
        status: 'PENDING_REVIEW',
        adminNotes: '',
      },
      {
        itemCode: `LL-${year}-0002`,
        reporterId: meeraId,
        reportType: 'FOUND',
        title: 'Silver Sony WH-1000XM5 Wireless Headphones',
        category: 'Electronics',
        description:
          'Silver over-ear wireless headphones inside a grey fabric carry case left at Lecture Hall B front row.',
        location: 'Academic Block B, Room 102',
        dateOccurred: `${year}-12-07`,
        status: 'ACTIVE',
        adminNotes: 'Stored safely at Campus Security Desk Drawer A-2.',
      },
      {
        itemCode: `LL-${year}-0003`,
        reporterId: mayaId,
        reportType: 'LOST',
        title: 'Blue Spiral Thermodynamics Lab Notebook',
        category: 'Books & Notes',
        description:
          'A4 blue spiral-bound lab notebook with graph sheets and printed thermodynamics handouts.',
        location: 'Physics Block Corridor',
        dateOccurred: `${year}-12-06`,
        status: 'ACTIVE',
        adminNotes: 'Published to campus directory.',
      },
      {
        itemCode: `LL-${year}-0004`,
        reporterId: aaravId,
        reportType: 'FOUND',
        title: 'Matte Black Insulated Steel Water Bottle',
        category: 'Clothing & Bottles',
        description:
          '750ml matte black stainless steel flask found outside the main auditorium entrance.',
        location: 'Main Auditorium Lobby',
        dateOccurred: `${year}-12-09`,
        status: 'PENDING_REVIEW',
        adminNotes: '',
      },
    ];

    const insertItem = db.prepare(
      `INSERT INTO items (
         item_code, reporter_id, report_type, title, category,
         description, location, date_occurred, image_path,
         image_sha256, status, admin_notes, record_hash
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?)`
    );

    const insertedItemIds = {};

    for (const item of sampleItems) {
      const recordHash = computePublicItemHash({
        itemCode: item.itemCode,
        reportType: item.reportType,
        title: item.title,
        category: item.category,
        description: item.description,
        location: item.location,
        dateOccurred: item.dateOccurred,
        imageSha256: '',
      });

      const info = insertItem.run(
        item.itemCode,
        item.reporterId,
        item.reportType,
        item.title,
        item.category,
        item.description,
        item.location,
        item.dateOccurred,
        item.status,
        item.adminNotes,
        recordHash
      );
      insertedItemIds[item.itemCode] = Number(info.lastInsertRowid);
    }

    // Create a sample PENDING claim on LL-YYYY-0002 for admin claim-review demonstration
    const headphonesCode = `LL-${year}-0002`;
    const headphonesId = insertedItemIds[headphonesCode];
    db.prepare(
      `INSERT INTO claims (item_id, claimant_id, proof_description, proof_image_path, status)
       VALUES (?, ?, ?, '', 'PENDING')`
    ).run(
      headphonesId,
      mayaId,
      'My initials M.N. are written inside the zippered mesh pocket of the grey fabric case, and a yellow sticky note with formulas is tucked behind the headband.'
    );
    db.prepare(
      "UPDATE items SET status = 'CLAIM_UNDER_REVIEW' WHERE id = ?"
    ).run(headphonesId);

    createNotification(db, {
      userId: adminId,
      itemCode: `LL-${year}-0001`,
      type: 'REPORT_STATUS',
      title: `New FOUND report awaiting review · LL-${year}-0001`,
      message: 'Aarav Patel submitted "Black Casio fx-991EX Scientific Calculator" for review.',
    });

    createNotification(db, {
      userId: adminId,
      itemCode: headphonesCode,
      type: 'CLAIM_SUBMITTED',
      title: `New ownership claim for ${headphonesCode}`,
      message: 'Maya Nair (EC2026-204) submitted private proof for "Silver Sony WH-1000XM5 Wireless Headphones".',
    });

    createNotification(db, {
      userId: mayaId,
      itemCode: headphonesCode,
      type: 'CLAIM_SUBMITTED',
      title: `Claim submitted for ${headphonesCode}`,
      message: 'Your private ownership proof has been queued for Campus Security Desk verification.',
    });

    console.log('Seeded 4 sample campus items and 1 pending ownership claim.');
  } else {
    console.log(`Skipped item seeding (${itemCount} items already exist in database).`);
  }

  console.log(`\nCampusLedger demo database ready at: ${env.dbPath}`);
  console.log('Demo Accounts (local development & demonstration only):');
  console.log('  Admin   : admin@dbatu.ac.in   / 12345678');
  console.log('  Student1: aarav@dbatu.ac.in   / 12345678');
  console.log('  Student2: maya@dbatu.ac.in    / 12345678');
  console.log('  Faculty : meera@dbatu.ac.in   / 12345678');

  closeDatabase();
}

seedDemo();
