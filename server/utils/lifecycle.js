export const ALLOWED_ITEM_TRANSITIONS = {
  PENDING_REVIEW: ['ACTIVE', 'REJECTED_REPORT'],
  REJECTED_REPORT: [],
  ACTIVE: ['CLAIM_UNDER_REVIEW', 'CLOSED'],
  CLAIM_UNDER_REVIEW: ['ACTIVE', 'CLAIM_APPROVED', 'CLOSED'],
  CLAIM_APPROVED: ['HANDED_OVER', 'CLOSED'],
  HANDED_OVER: [],
  CLOSED: [],
};

export const ALLOWED_CLAIM_TRANSITIONS = {
  PENDING: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: [],
};

export function assertValidItemTransition(currentStatus, nextStatus) {
  const allowed = ALLOWED_ITEM_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    const err = new Error(
      `Invalid item status transition from ${currentStatus} to ${nextStatus}.`
    );
    err.statusCode = 400;
    throw err;
  }
}

export function assertValidClaimTransition(currentStatus, nextStatus) {
  const allowed = ALLOWED_CLAIM_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    const err = new Error(
      `Invalid claim status transition from ${currentStatus} to ${nextStatus}.`
    );
    err.statusCode = 409;
    throw err;
  }
}
