import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, Download, ExternalLink, QrCode } from 'lucide-react';
import { api } from '../../services/api';
import { buildPublicVerifyUrl } from '../../utils/qrHelper';

/**
 * Generates and displays the unique CampusLedger verification QR code
 * for a blockchain-registered Found item.
 */
export default function ItemQrCard({ itemCode, title, compact = false }) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [verifyUrl, setVerifyUrl] = useState(() => buildPublicVerifyUrl(itemCode));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api.verify
      .getQr(itemCode)
      .then((data) => {
        if (cancelled) return;
        setQrDataUrl(data.qrDataUrl || '');
        setVerifyUrl(data.verifyUrl || buildPublicVerifyUrl(itemCode));
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Could not generate verification QR code.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [itemCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  return (
    <div
      className={
        compact
          ? 'border-t border-slate-200 pt-4'
          : 'll-card rounded-xl border border-slate-200 bg-white p-6'
      }
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        {/* Scannable QR frame */}
        <div className="flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-3 w-[164px] h-[164px]">
          {loading ? (
            <div
              role="status"
              aria-label="Generating verification QR code"
              className="ll-skeleton h-36 w-36 rounded-md"
            />
          ) : error ? (
            <span className="text-center text-xs text-red-600">{error}</span>
          ) : (
            <img
              src={qrDataUrl}
              alt={`CampusLedger verification QR code for ${itemCode}`}
              referrerPolicy="no-referrer"
              className="ll-fade-in h-36 w-36 object-contain"
            />
          )}
        </div>

        {/* Tag info & actions */}
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
              <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Campus Verification QR Tag</span>
            </p>
            <h3 className="mt-1 font-display text-base font-semibold text-slate-900">
              {title ? `${title} · ` : ''}
              <span className="font-mono">{itemCode}</span>
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Attach this tag to the physical found item at the campus desk.
              Scanning opens the public verification page with no login or
              MetaMask required and checks the item fingerprint against the
              campus blockchain.
            </p>
          </div>

          <p className="font-mono text-[11px] text-slate-500 break-all">
            {verifyUrl}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <a
              href={api.verify.getQrPngUrl(itemCode)}
              download={`CampusLedger-${itemCode}-QR.png`}
              className="ll-btn ll-icon inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-800"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Download QR PNG</span>
            </a>

            <button
              type="button"
              onClick={handleCopy}
              className="ll-btn ll-icon inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Copy Verify Link</span>
                </>
              )}
            </button>

            <Link
              to={`/verify/${encodeURIComponent(itemCode)}`}
              className="ll-btn ll-icon inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Open Verification Page</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
