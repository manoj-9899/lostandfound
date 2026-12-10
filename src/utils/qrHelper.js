const SAFE_ITEM_CODE = /^[A-Z]{2,6}-\d{4}-\d{3,8}$/i;
const GENERIC_CODE = /^[A-Za-z0-9-]{3,32}$/;

/**
 * Safely extracts a CampusLedger item code from a scanned QR payload.
 * Accepts full http(s) URLs pointing to /verify/:itemCode, relative /verify/:itemCode
 * paths, or a direct item code string. Rejects unsafe schemes (e.g., javascript:).
 */
export function extractItemCodeFromQrPayload(rawValue) {
  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.length > 512) return null;

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return null;
  }

  // Direct item code
  if (SAFE_ITEM_CODE.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  // Full URL containing /verify/<itemCode>
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const match = parsed.pathname.match(/\/verify\/([^/?#]+)/i);
      if (match && match[1]) {
        const decoded = decodeURIComponent(match[1]).trim();
        if (GENERIC_CODE.test(decoded)) {
          return decoded.toUpperCase();
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  // Relative path /verify/<itemCode>
  const relMatch = trimmed.match(/^\/?verify\/([^/?#]+)/i);
  if (relMatch && relMatch[1]) {
    const decoded = decodeURIComponent(relMatch[1]).trim();
    if (GENERIC_CODE.test(decoded)) {
      return decoded.toUpperCase();
    }
  }

  return null;
}

export function buildPublicVerifyUrl(itemCode) {
  if (typeof window === 'undefined') {
    return `/verify/${encodeURIComponent(itemCode)}`;
  }
  return `${window.location.origin}/verify/${encodeURIComponent(itemCode)}`;
}
