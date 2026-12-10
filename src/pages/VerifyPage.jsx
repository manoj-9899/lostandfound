import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  AlertTriangle,
  Blocks,
  HelpCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../config/motion';
import {
  DetailRecordSkeleton,
  StatusBanner,
} from '../components/common/MotionPrimitives';
import { api } from '../services/api';
import { truncateAddress, truncateHash } from '../services/blockchainClient';
import QrScannerPanel from '../components/verification/QrScannerPanel';
import ItemQrCard from '../components/verification/ItemQrCard';

const STATUS_STYLE = {
  ACTIVE: 'text-emerald-700',
  CLAIM_UNDER_REVIEW: 'text-blue-700',
  CLAIM_APPROVED: 'text-blue-800',
  HANDED_OVER: 'text-emerald-800',
  CLOSED: 'text-slate-600',
};

const ACTION_LABEL = {
  REGISTER: 'Item Registered',
  CLAIM_APPROVED: 'Claim Approved',
  CLAIM_REJECTED: 'Claim Rejected',
  HANDED_OVER: 'Handover Confirmed',
  CLOSED: 'Item Closed',
  ItemRegistered: 'Item Registered',
  ClaimApproved: 'Claim Approved',
  ClaimRejected: 'Claim Rejected',
  ItemHandedOver: 'Handover Confirmed',
  ItemClosed: 'Item Closed',
};

function formatUnixTimestamp(seconds) {
  if (!seconds || Number(seconds) <= 0) return '—';
  const date = new Date(Number(seconds) * 1000);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
}

function getUnavailableHeading(reason) {
  switch (reason) {
    case 'NOT_FOUND':
      return 'Record Not Found';
    case 'NOT_REGISTERED_ON_CHAIN':
      return 'Not Yet Anchored On-Chain';
    case 'BLOCKCHAIN_UNAVAILABLE':
      return 'Blockchain Verification Temporarily Unavailable';
    case 'NOT_ON_CHAIN':
      return 'Not Found on Active Smart Contract';
    case 'INVALID_CODE':
      return 'Invalid Item Code';
    default:
      return 'Verification Unavailable';
  }
}

export default function VerifyPage() {
  const { itemCode } = useParams();
  const navigate = useNavigate();

  const [inputCode, setInputCode] = useState(itemCode || '');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    setInputCode(itemCode || '');
  }, [itemCode]);

  const runVerification = useCallback(async (codeToCheck) => {
    if (!codeToCheck) {
      setResult(null);
      setNetworkError('');
      return;
    }

    setLoading(true);
    setNetworkError('');
    try {
      const data = await api.verify.check(codeToCheck);
      setResult(data);
    } catch (err) {
      setResult(null);
      setNetworkError(
        err.message || 'Unable to contact the campus verification service.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (itemCode) {
      runVerification(itemCode);
    } else {
      setResult(null);
      setNetworkError('');
    }
  }, [itemCode, runVerification]);

  const handleLookup = (event) => {
    event.preventDefault();
    const cleaned = inputCode.trim().toUpperCase();
    if (!cleaned) return;
    setScannerOpen(false);
    if (cleaned === (itemCode || '').toUpperCase()) {
      runVerification(cleaned);
    } else {
      navigate(`/verify/${encodeURIComponent(cleaned)}`);
    }
  };

  const handleQrDetected = (detectedCode) => {
    setScannerOpen(false);
    setInputCode(detectedCode);
    navigate(`/verify/${encodeURIComponent(detectedCode)}`);
  };

  const verificationState = result?.verificationState || null;
  const item = result?.item || null;
  const fingerprints = result?.fingerprints || null;
  const blockchain = result?.blockchain || null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12 space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-blue-700">
          Public Verification · No Login or MetaMask Required
        </p>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Verify Campus Item Record
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
          Scan a CampusLedger QR code or enter an Item Code to check permitted
          public item details and compare its live SHA-256 fingerprint against
          the campus blockchain.
        </p>
      </div>

      {/* Lookup + QR scan toolbar */}
      <form
        onSubmit={handleLookup}
        className="ll-card flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:p-5"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            placeholder="Enter Item Code (e.g., LL-2026-0001)"
            aria-label="Campus item code"
            className="ll-input block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 py-2 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="submit"
            disabled={loading}
            className="ll-btn inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white whitespace-nowrap hover:bg-blue-800 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
          >
            {loading ? 'Verifying...' : 'Verify Record'}
          </button>

          <button
            type="button"
            onClick={() => setScannerOpen((prev) => !prev)}
            className={`ll-btn ll-icon inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium whitespace-nowrap ${
              scannerOpen
                ? 'border-blue-300 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            <ScanLine className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{scannerOpen ? 'Close Scanner' : 'Scan QR'}</span>
          </button>
        </div>
      </form>

      {/* Mobile & desktop QR scanner */}
      <AnimatePresence>
        {scannerOpen && (
          <m.div
            variants={LL_VARIANTS.dropdown}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.fast}
            className="origin-top"
          >
            <QrScannerPanel
              onDetected={handleQrDetected}
              onClose={() => setScannerOpen(false)}
            />
          </m.div>
        )}
      </AnimatePresence>

      {/* Network failure state */}
      <StatusBanner
        show={Boolean(networkError)}
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900 flex items-start gap-3"
      >
        <ShieldAlert className="h-5 w-5 shrink-0 text-red-700 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">Verification Service Unreachable</p>
          <p className="text-xs text-red-800">{networkError}</p>
        </div>
      </StatusBanner>

      {/* Loading skeleton */}
      {loading && <DetailRecordSkeleton />}

      {/* Empty landing state before any lookup */}
      {!loading && !itemCode && !networkError && (
        <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-700 shrink-0">
              <QrCode className="h-6 w-6" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Ready for Public QR Verification
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Tap <strong className="font-medium text-slate-900">Scan QR</strong>{' '}
                using your phone camera, upload a QR code photo, or enter a
                campus item code such as{' '}
                <span className="font-mono text-xs text-slate-800">
                  LL-2026-0001
                </span>
                .
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 text-xs text-slate-600 sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-blue-700 mt-0.5"
                aria-hidden="true"
              />
              <p>
                <strong className="font-semibold text-slate-900">
                  Live Tamper Detection:
                </strong>{' '}
                Recomputes the canonical SHA-256 fingerprint of public item
                details and verifies it directly against the immutable{' '}
                <span className="font-mono">CampusLedgerRegistry</span> contract.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-blue-700 mt-0.5"
                aria-hidden="true"
              />
              <p>
                <strong className="font-semibold text-slate-900">
                  Privacy Strictly Preserved:
                </strong>{' '}
                Reporter names, student/faculty emails, campus IDs, claimant
                details, and private ownership proof never appear on this page.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Verification outcome banner (VERIFIED / MISMATCHED / UNAVAILABLE) */}
      {!loading && result && (
        <div className="ll-fade-in space-y-6">
          {verificationState === 'VERIFIED' && (
            <div
              role="status"
              className="ll-card rounded-xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <ShieldCheck
                    className="h-6 w-6 shrink-0 text-emerald-700 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-mono font-semibold text-emerald-800">
                      STATE: VERIFIED
                    </p>
                    <h2 className="font-display text-lg font-bold text-emerald-950">
                      Authentic On-Chain Campus Record
                    </h2>
                    <p className="text-sm leading-relaxed text-emerald-900">
                      {result.message}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => runVerification(itemCode)}
                  className="ll-btn ll-icon inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3.5 py-2 text-xs font-medium text-emerald-900 whitespace-nowrap shrink-0 hover:bg-emerald-100/60"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Re-Verify</span>
                </button>
              </div>
            </div>
          )}

          {verificationState === 'MISMATCHED' && (
            <div
              role="alert"
              className="ll-card rounded-xl border border-red-200 bg-red-50 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <ShieldAlert
                    className="h-6 w-6 shrink-0 text-red-700 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="text-xs font-mono font-semibold text-red-800">
                      STATE: MISMATCHED
                    </p>
                    <h2 className="font-display text-lg font-bold text-red-950">
                      Fingerprint Mismatch Detected
                    </h2>
                    <p className="text-sm leading-relaxed text-red-900">
                      {result.message}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => runVerification(itemCode)}
                  className="ll-btn ll-icon inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-900 whitespace-nowrap shrink-0 hover:bg-red-100/60"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Re-Check</span>
                </button>
              </div>
            </div>
          )}

          {verificationState === 'UNAVAILABLE' && (
            <div
              role="status"
              className="ll-card rounded-xl border border-amber-200 bg-amber-50 p-5 sm:p-6"
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  {result.reason === 'NOT_FOUND' || result.reason === 'INVALID_CODE' ? (
                    <HelpCircle
                      className="h-6 w-6 shrink-0 text-amber-700 mt-0.5"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertTriangle
                      className="h-6 w-6 shrink-0 text-amber-700 mt-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1">
                    <p className="text-xs font-mono font-semibold text-amber-800">
                      STATE: UNAVAILABLE
                    </p>
                    <h2 className="font-display text-lg font-bold text-amber-950">
                      {getUnavailableHeading(result.reason)}
                    </h2>
                    <p className="text-sm leading-relaxed text-amber-900">
                      {result.message}
                    </p>
                  </div>
                </div>

                {itemCode && (
                  <button
                    type="button"
                    onClick={() => runVerification(itemCode)}
                    className="ll-btn ll-icon inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-medium text-amber-900 whitespace-nowrap shrink-0 hover:bg-amber-100/60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Permitted Public Item Details (strictly non-personal) */}
          {item && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <div className="ll-card overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="aspect-[4/3] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[4/3] w-full items-center justify-center bg-slate-100 text-sm text-slate-500">
                      No public item photo attached
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-5">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">
                        {item.itemCode}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.reportType}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{item.category}</span>
                      <span aria-hidden="true"> · </span>
                      <span
                        className={`font-mono font-medium ${
                          STATUS_STYLE[item.status] || 'text-slate-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </p>
                    <h2 className="mt-2 font-display text-xl font-bold tracking-tight text-slate-900">
                      {item.title}
                    </h2>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
                    {item.description}
                  </p>

                  <dl className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-500">Campus Location</dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {item.location}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">
                        Date {item.reportType === 'FOUND' ? 'Found' : 'Lost'}
                      </dt>
                      <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                        {item.dateOccurred}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Registration Status</dt>
                      <dd
                        className={`mt-1 font-medium ${
                          item.onChainRegistered
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.onChainRegistered
                          ? `Registered On-Chain (${blockchain?.onChainStatus || 'Anchored'})`
                          : 'Off-Chain Directory Only'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Handover Status</dt>
                      <dd className="mt-1 font-mono text-slate-800 tabular-nums">
                        {item.handoverConfirmedAt
                          ? `Confirmed · ${item.handoverConfirmedAt}`
                          : item.status === 'CLAIM_APPROVED'
                            ? 'Approved · Awaiting Desk Handover'
                            : 'Not Handed Over'}
                      </dd>
                    </div>
                  </dl>

                  {item.reportType === 'FOUND' &&
                    (item.status === 'ACTIVE' ||
                      item.status === 'CLAIM_UNDER_REVIEW') && (
                      <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-slate-600">
                          Think this belongs to you? Sign in to submit a private
                          ownership claim.
                        </p>
                        <Link
                          to={`/items/${encodeURIComponent(item.itemCode)}`}
                          className="ll-btn inline-flex min-h-[40px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-800"
                        >
                          Open Item to Claim
                        </Link>
                      </div>
                    )}
                </div>
              </div>
            </div>
          )}

          {/* Cryptographic Fingerprint Comparison & Blockchain Reference */}
          {fingerprints && blockchain && (
            <div className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <Blocks
                      className="h-4 w-4 text-blue-700 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Blockchain Fingerprint &amp; Transaction Proof</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Canonical SHA-256 comparison against{' '}
                    <span className="font-mono text-slate-700">
                      {blockchain.contractName}
                    </span>
                    {blockchain.contractAddress
                      ? ` (${truncateAddress(blockchain.contractAddress)})`
                      : ''}
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  Chain ID {blockchain.chainId || 31337}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">
                    Live Recomputed Database Fingerprint (SHA-256)
                  </dt>
                  <dd className="mt-1 font-mono text-[11px] text-slate-900 break-all">
                    {fingerprints.recomputedHash}
                  </dd>
                </div>

                <div className="sm:col-span-2">
                  <dt className="text-slate-500">
                    Immutable On-Chain Record Hash (CampusLedgerRegistry)
                  </dt>
                  <dd
                    className={`mt-1 font-mono text-[11px] break-all ${
                      verificationState === 'VERIFIED'
                        ? 'text-emerald-800 font-medium'
                        : verificationState === 'MISMATCHED'
                          ? 'text-red-700 font-semibold'
                          : 'text-slate-500'
                    }`}
                  >
                    {fingerprints.onChainHash ||
                      'Unavailable (item not found on active smart contract)'}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Registration Transaction Hash</dt>
                  <dd
                    className="mt-1 font-mono text-[11px] text-slate-800 break-all"
                    title={item?.blockchainTxHash || ''}
                  >
                    {item?.blockchainTxHash || 'Not recorded'}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500">Registration Block &amp; Registrar</dt>
                  <dd className="mt-1 font-mono text-[11px] text-slate-800 tabular-nums">
                    {item?.registrationBlockNumber
                      ? `Block #${item.registrationBlockNumber}`
                      : 'Block —'}
                    {blockchain.registeredBy
                      ? ` · ${truncateAddress(blockchain.registeredBy)}`
                      : ''}
                  </dd>
                </div>

                {item?.handoverTxHash && (
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">
                      Confirmed Handover Transaction Hash
                    </dt>
                    <dd className="mt-1 font-mono text-[11px] text-emerald-800 break-all">
                      {item.handoverTxHash}
                    </dd>
                  </div>
                )}
              </dl>

              {/* On-Chain Lifecycle History */}
              {(blockchain.history.length > 0 ||
                blockchain.transactions.length > 0) && (
                <div className="border-t border-slate-200 pt-5 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-900">
                    Tamper-Evident On-Chain Lifecycle History
                  </h4>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                          <th className="px-4 py-2.5">Event</th>
                          <th className="px-4 py-2.5">Status / Block</th>
                          <th className="px-4 py-2.5">Hash Reference</th>
                          <th className="px-4 py-2.5">Registrar Wallet</th>
                          <th className="px-4 py-2.5 text-right">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {blockchain.transactions.length > 0
                          ? blockchain.transactions.map((tx, idx) => (
                              <tr key={`${tx.txHash}-${idx}`}>
                                <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                                  {ACTION_LABEL[tx.action] || tx.action}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                                  Block #{tx.blockNumber}
                                </td>
                                <td
                                  className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap"
                                  title={tx.txHash}
                                >
                                  {truncateHash(tx.txHash)}
                                </td>
                                <td
                                  className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap"
                                  title={tx.actorWallet}
                                >
                                  {truncateAddress(tx.actorWallet)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                                  {tx.verifiedAt}
                                </td>
                              </tr>
                            ))
                          : blockchain.history.map((entry, idx) => (
                              <tr key={`${entry.payloadHash}-${idx}`}>
                                <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                                  {ACTION_LABEL[entry.action] || entry.action}
                                </td>
                                <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                                  {entry.resultingStatus}
                                </td>
                                <td
                                  className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap"
                                  title={entry.payloadHash}
                                >
                                  {truncateHash(entry.payloadHash)}
                                </td>
                                <td
                                  className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap"
                                  title={entry.actor}
                                >
                                  {truncateAddress(entry.actor)}
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                                  {formatUnixTimestamp(entry.timestamp)}
                                </td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <p className="border-t border-slate-100 pt-4 text-[11px] text-slate-500">
                Privacy notice: Reporter identities, claimant accounts, emails,
                campus IDs, and private ownership evidence are strictly excluded
                from public verification and blockchain records.
              </p>
            </div>
          )}

          {/* Unique QR Tag for Registered Found Items */}
          {item?.qrEligible && (
            <ItemQrCard itemCode={item.itemCode} title={item.title} />
          )}
        </div>
      )}
    </div>
  );
}
