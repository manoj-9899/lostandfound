export const ALLOWED_CATEGORIES = [
  'Electronics',
  'ID Cards & Documents',
  'Books & Notes',
  'Bags & Accessories',
  'Keys & Wallets',
  'Clothing & Bottles',
  'Other',
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CAMPUS_ID_REGEX = /^[A-Za-z0-9_-]{3,32}$/;
const SAFE_ITEM_CODE_REGEX = /^[A-Za-z0-9-]{3,32}$/;
const PHONE_REGEX = /^[0-9+\-().\s]{7,25}$/;

export function cleanString(value, maxLength = 500) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/**
 * Escapes SQLite LIKE wildcards (% and _) and the escape character (\)
 * for use with parameterized `LIKE ? ESCAPE '\'` clauses.
 */
export function escapeLikePattern(value) {
  return String(value || '').replace(/[\\%_]/g, '\\$&');
}

/**
 * Verifies YYYY-MM-DD syntax AND confirms the date is a real calendar date
 * (rejecting impossible values like 2026-02-31 or 2026-13-45).
 */
export function isValidIsoDate(dateStr) {
  if (!DATE_REGEX.test(String(dateStr || ''))) return false;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function validateRegistrationInput(body = {}) {
  const errors = [];

  const fullName = cleanString(body.fullName, 100);
  const email = cleanString(body.email, 160).toLowerCase();
  const campusId = cleanString(body.campusId, 32).toUpperCase();
  const department = cleanString(body.department, 100);
  const phone = cleanString(body.phone, 25);
  const password = typeof body.password === 'string' ? body.password : '';
  const role = cleanString(body.role, 20).toLowerCase();

  if (fullName.length < 2) {
    errors.push('Full name must be at least 2 characters.');
  }
  if (!EMAIL_REGEX.test(email)) {
    errors.push('Please enter a valid college email address.');
  }
  if (!CAMPUS_ID_REGEX.test(campusId)) {
    errors.push('Campus ID must be 3 to 32 letters, numbers, hyphens, or underscores.');
  }
  if (phone && !PHONE_REGEX.test(phone)) {
    errors.push('Phone number may only contain digits, spaces, +, -, and parentheses.');
  }
  if (password.length < 8 || password.length > 128) {
    errors.push('Password must be between 8 and 128 characters.');
  }
  if (role !== 'student' && role !== 'faculty') {
    errors.push('Role must be either student or faculty.');
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { fullName, email, campusId, department, phone, password, role },
  };
}

export function validateAdminSetupInput(body = {}) {
  const errors = [];

  const fullName = cleanString(body.fullName, 100);
  const email = cleanString(body.email, 160).toLowerCase();
  const campusId = cleanString(body.campusId || 'ADMIN-001', 32).toUpperCase();
  const department = cleanString(
    body.department || 'Campus Security & Student Affairs',
    100
  );
  const password = typeof body.password === 'string' ? body.password : '';

  if (fullName.length < 2) {
    errors.push('Administrator name must be at least 2 characters.');
  }
  if (!EMAIL_REGEX.test(email)) {
    errors.push('Please enter a valid administrator email address.');
  }
  if (!CAMPUS_ID_REGEX.test(campusId)) {
    errors.push('Campus ID must be 3 to 32 letters, numbers, hyphens, or underscores.');
  }
  if (password.length < 10 || password.length > 128) {
    errors.push('Administrator password must be at least 10 characters.');
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { fullName, email, campusId, department, password },
  };
}

export function validateLoginInput(body = {}) {
  const errors = [];
  const email = cleanString(body.email, 160).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';

  if (!EMAIL_REGEX.test(email)) {
    errors.push('Please enter a valid email address.');
  }
  if (!password) {
    errors.push('Password is required.');
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { email, password },
  };
}

export function validateItemInput(body = {}) {
  const errors = [];

  const reportType = cleanString(body.reportType, 10).toUpperCase();
  const title = cleanString(body.title, 120);
  const category = cleanString(body.category, 60);
  const description = cleanString(body.description, 1500);
  const location = cleanString(body.location, 140);
  const dateOccurred = cleanString(body.dateOccurred, 20);

  if (reportType !== 'LOST' && reportType !== 'FOUND') {
    errors.push('Report type must be LOST or FOUND.');
  }
  if (title.length < 3) {
    errors.push('Item title must be at least 3 characters.');
  }
  if (!ALLOWED_CATEGORIES.includes(category)) {
    errors.push(`Category must be one of: ${ALLOWED_CATEGORIES.join(', ')}.`);
  }
  if (description.length < 10) {
    errors.push('Description must be at least 10 characters.');
  }
  if (location.length < 2) {
    errors.push('Campus location is required.');
  }
  if (!isValidIsoDate(dateOccurred)) {
    errors.push('Date must be a valid calendar date in YYYY-MM-DD format.');
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { reportType, title, category, description, location, dateOccurred },
  };
}

export function validateClaimInput(body = {}) {
  const errors = [];
  const itemCode = cleanString(body.itemCode, 40).toUpperCase();
  const proofDescription = cleanString(body.proofDescription, 1500);

  if (!itemCode || !SAFE_ITEM_CODE_REGEX.test(itemCode)) {
    errors.push('A valid item code (e.g. LL-2026-0001) is required to submit a claim.');
  }
  if (proofDescription.length < 15) {
    errors.push(
      'Please provide at least 15 characters of private identifying proof.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { itemCode, proofDescription },
  };
}

export function validateHandoverInput(body = {}) {
  const errors = [];
  const itemCode = cleanString(body.itemCode, 40).toUpperCase();
  const handoverNotes = cleanString(body.handoverNotes, 500);

  if (!itemCode || !SAFE_ITEM_CODE_REGEX.test(itemCode)) {
    errors.push('A valid item code (e.g. LL-2026-0001) is required to confirm handover.');
  }
  if (handoverNotes.length < 5) {
    errors.push(
      'Please include brief desk verification notes (e.g., college ID verified).'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    data: { itemCode, handoverNotes },
  };
}

