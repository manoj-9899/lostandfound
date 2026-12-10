import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Pencil,
  Upload,
} from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../config/motion';
import {
  DetailRecordSkeleton,
  StatusBanner,
} from '../components/common/MotionPrimitives';
import { useLayoutRole } from '../context/LayoutRoleContext';
import { api } from '../services/api';
import ProtectedProofImage from '../components/common/ProtectedProofImage';
import ItemQrCard from '../components/verification/ItemQrCard';

const CATEGORIES = [
  'Electronics',
  'ID Cards & Documents',
  'Books & Notes',
  'Bags & Accessories',
  'Keys & Wallets',
  'Clothing & Bottles',
  'Other',
];

const STATUS_STYLE = {
  PENDING_REVIEW: 'text-amber-700',
  REJECTED_REPORT: 'text-red-700',
  ACTIVE: 'text-emerald-700',
  CLAIM_UNDER_REVIEW: 'text-blue-700',
  CLAIM_APPROVED: 'text-blue-800',
  HANDED_OVER: 'text-emerald-800',
  CLOSED: 'text-slate-600',
};

export default function ItemDetailPage() {
  const { itemCode } = useParams();
  const { isAuthenticated, isAdmin } = useLayoutRole();

  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Edit mode state
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    reportType: 'LOST',
    title: '',
    category: CATEGORIES[0],
    location: '',
    dateOccurred: '',
    description: '',
  });
  const [editImage, setEditImage] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editFeedback, setEditFeedback] = useState({ type: '', message: '' });

  // Ownership claim form state
  const [proofDescription, setProofDescription] = useState('');
  const [proofImage, setProofImage] = useState(null);
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState({ type: '', message: '' });

  const loadItem = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.items.getOne(itemCode);
      setItem(data.item);
      setEditForm({
        reportType: data.item.reportType,
        title: data.item.title,
        category: data.item.category,
        location: data.item.location,
        dateOccurred: data.item.dateOccurred,
        description: data.item.description,
      });
    } catch (err) {
      setError(err.message || 'Could not load item details.');
      setItem(null);
    } finally {
      setLoading(false);
    }
  }, [itemCode]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  const handleSaveEdit = async (event) => {
    event.preventDefault();
    setEditSaving(true);
    setEditFeedback({ type: '', message: '' });

    try {
      const formData = new FormData();
      formData.append('reportType', editForm.reportType);
      formData.append('title', editForm.title);
      formData.append('category', editForm.category);
      formData.append('location', editForm.location);
      formData.append('dateOccurred', editForm.dateOccurred);
      formData.append('description', editForm.description);
      if (editImage) {
        formData.append('image', editImage);
      }

      await api.items.update(item.itemCode, formData);
      setEditImage(null);
      setEditing(false);
      setEditFeedback({
        type: 'success',
        message: 'Report updated and SHA-256 record hash recalculated.',
      });
      await loadItem();
    } catch (err) {
      setEditFeedback({
        type: 'error',
        message: err.message || 'Could not update item report.',
      });
    } finally {
      setEditSaving(false);
    }
  };

  const handleSubmitClaim = async (event) => {
    event.preventDefault();
    setClaimSubmitting(true);
    setClaimFeedback({ type: '', message: '' });

    try {
      const formData = new FormData();
      formData.append('itemCode', item.itemCode);
      formData.append('proofDescription', proofDescription);
      if (proofImage) {
        formData.append('proofImage', proofImage);
      }

      await api.claims.submit(formData);
      setProofDescription('');
      setProofImage(null);
      setClaimFeedback({
        type: 'success',
        message:
          'Your private ownership claim has been submitted to the campus office for review.',
      });
      await loadItem();
    } catch (err) {
      setClaimFeedback({
        type: 'error',
        message: err.message || 'Could not submit ownership claim.',
      });
    } finally {
      setClaimSubmitting(false);
    }
  };

  if (loading) {
    return <DetailRecordSkeleton />;
  }

  if (error || !item) {
    return (
      <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white p-6 sm:p-8 space-y-4">
        <h1 className="font-display text-lg font-semibold text-slate-900">
          Item Unavailable
        </h1>
        <p className="text-sm text-slate-600">
          {error || 'This campus item could not be found.'}
        </p>
        <Link
          to="/items"
          className="ll-btn ll-icon inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Browse Items</span>
        </Link>
      </div>
    );
  }

  const canSubmitClaim =
    isAuthenticated &&
    item.reportType === 'FOUND' &&
    !item.isReporter &&
    (item.status === 'ACTIVE' || item.status === 'CLAIM_UNDER_REVIEW') &&
    (!item.myClaim || item.myClaim.status !== 'PENDING');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={isAdmin ? '/admin/items' : '/items'}
          className="ll-btn ll-icon inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isAdmin ? 'Back to Review Reports' : 'Back to Browse Items'}</span>
        </Link>

        {item.canEdit && !editing && (
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setEditFeedback({ type: '', message: '' });
            }}
            className="ll-btn ll-icon inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit Report</span>
          </button>
        )}
      </div>

      <StatusBanner
        show={Boolean(editFeedback.message)}
        role={editFeedback.type === 'error' ? 'alert' : 'status'}
        className={`rounded-lg border px-4 py-3 text-xs font-medium ${
          editFeedback.type === 'error'
            ? 'border-red-200 bg-red-50 text-red-800'
            : 'border-emerald-200 bg-emerald-50 text-emerald-900'
        }`}
      >
        {editFeedback.message}
      </StatusBanner>

      {/* Main item detail card */}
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
                No photo attached
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <p className="text-xs text-slate-500">
                <span className="font-mono font-semibold text-slate-800">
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

              <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900">
                {item.title}
              </h1>
            </div>

            <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">
              {item.description}
            </p>

            <dl className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Campus Location</dt>
                <dd className="mt-1 font-medium text-slate-900">{item.location}</dd>
              </div>
              <div>
                <dt className="text-slate-500">
                  Date {item.reportType === 'LOST' ? 'Lost' : 'Found'}
                </dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {item.dateOccurred}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Active Pending Claims</dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 tabular-nums">
                  {item.pendingClaimsCount || 0}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Submitted On</dt>
                <dd className="mt-1 font-mono text-slate-700 tabular-nums">
                  {item.createdAt}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">
                  Canonical SHA-256 Record Fingerprint
                </dt>
                <dd className="mt-1 font-mono text-[11px] text-slate-700 break-all">
                  {item.recordHash}
                </dd>
              </div>
              {item.onChainRegistered && item.blockchainTxHash && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">
                    Blockchain Registration Transaction
                  </dt>
                  <dd className="mt-1 font-mono text-[11px] text-emerald-800 break-all">
                    {item.blockchainTxHash}
                  </dd>
                </div>
              )}
              {item.adminNotes && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Campus Office Note</dt>
                  <dd className="mt-1 text-slate-800">{item.adminNotes}</dd>
                </div>
              )}
              {item.reporter && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">Reported By (Admin View)</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {item.reporter.fullName} ·{' '}
                    <span className="font-mono">{item.reporter.campusId}</span> ·{' '}
                    <span className="capitalize">{item.reporter.role}</span>
                  </dd>
                </div>
              )}
            </dl>

            {item.handover && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-1">
                <p className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Physical Handover Confirmed</span>
                </p>
                <p className="font-mono text-emerald-800">
                  Confirmed at: {item.handover.handedOverAt}
                </p>
                {item.handover.handoverNotes && (
                  <p>Desk Notes: {item.handover.handoverNotes}</p>
                )}
                {item.handover.blockchainTxHash && (
                  <p className="font-mono text-[11px] text-emerald-800 break-all">
                    Handover Tx: {item.handover.blockchainTxHash}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Unique Verification QR Code for Blockchain-Registered Found Items */}
      {item.reportType === 'FOUND' && item.onChainRegistered && (
        <ItemQrCard itemCode={item.itemCode} title={item.title} />
      )}

      {/* Direct public verification link for registered Lost items */}
      {item.reportType === 'LOST' && item.onChainRegistered && (
        <div className="ll-card flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
          <p className="text-xs text-slate-600">
            This item is anchored on the campus blockchain and can be verified publicly without signing in.
          </p>
          <Link
            to={`/verify/${encodeURIComponent(item.itemCode)}`}
            className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-blue-700 whitespace-nowrap hover:bg-blue-50"
          >
            Open Public Verification
          </Link>
        </div>
      )}

      {/* Inline edit form when allowed */}
      <AnimatePresence>
        {editing && item.canEdit && (
          <m.form
            variants={LL_VARIANTS.dropdown}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.fast}
            onSubmit={handleSaveEdit}
            className="ll-card origin-top rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Edit Item Report
            </h2>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Report Type
              </label>
              <select
                value={editForm.reportType}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, reportType: e.target.value }))
                }
                className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                <option value="LOST">LOST</option>
                <option value="FOUND">FOUND</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Category
              </label>
              <select
                value={editForm.category}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, category: e.target.value }))
                }
                className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Item Title
            </label>
            <input
              type="text"
              value={editForm.title}
              onChange={(e) =>
                setEditForm((prev) => ({ ...prev, title: e.target.value }))
              }
              required
              className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Campus Location
              </label>
              <input
                type="text"
                value={editForm.location}
                onChange={(e) =>
                  setEditForm((prev) => ({ ...prev, location: e.target.value }))
                }
                required
                className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Date Lost / Found
              </label>
              <input
                type="date"
                value={editForm.dateOccurred}
                onChange={(e) =>
                  setEditForm((prev) => ({
                    ...prev,
                    dateOccurred: e.target.value,
                  }))
                }
                required
                className="ll-input mt-1.5 block min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Public Description
            </label>
            <textarea
              rows={4}
              value={editForm.description}
              onChange={(e) =>
                setEditForm((prev) => ({ ...prev, description: e.target.value }))
              }
              required
              className="ll-input mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <div>
            <label
              htmlFor="edit-item-image"
              className="block text-xs font-medium text-slate-700"
            >
              Replace Photo (Optional)
            </label>
            <div className="mt-1.5 flex items-center gap-3">
              <label
                htmlFor="edit-item-image"
                className="ll-btn ll-icon inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{editImage ? 'Change Photo' : 'Upload New Photo'}</span>
              </label>
              <input
                id="edit-item-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setEditImage(e.target.files?.[0] || null)}
                className="sr-only"
              />
              <span className="truncate text-xs text-slate-500">
                {editImage ? editImage.name : 'Keeping existing photo'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={editSaving}
              className="ll-btn inline-flex min-h-[42px] items-center justify-center rounded-lg bg-blue-700 px-5 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              {editSaving ? 'Saving...' : 'Save Changes'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="ll-btn inline-flex min-h-[42px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
          </m.form>
        )}
      </AnimatePresence>

      {/* Existing personal claim summary */}
      {item.myClaim && (
        <div className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Your Ownership Claim</span>
            </h2>
            <span className="font-mono text-xs font-semibold text-blue-700">
              {item.myClaim.status}
            </span>
          </div>
          <p className="text-sm text-slate-700">{item.myClaim.proofDescription}</p>
          {item.myClaim.hasProofImage && (
            <div className="pt-1">
              <ProtectedProofImage claimId={item.myClaim.id} />
            </div>
          )}
          {item.myClaim.adminNotes && (
            <p className="text-xs text-slate-600 border-t border-slate-100 pt-3">
              Office Note: {item.myClaim.adminNotes}
            </p>
          )}
        </div>
      )}

      {/* Private ownership claim submission form */}
      {item.reportType === 'FOUND' &&
        (item.status === 'ACTIVE' || item.status === 'CLAIM_UNDER_REVIEW') && (
          <div className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Submit Ownership Claim
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Share private identifying details (scratches, serial number,
                stickers, contents, or purchase receipt). Claim evidence stays
                strictly off-chain and visible only to campus administrators.
              </p>
            </div>

            <StatusBanner
              show={Boolean(claimFeedback.message)}
              role={claimFeedback.type === 'error' ? 'alert' : 'status'}
              className={`rounded-lg border px-4 py-3 text-xs font-medium ${
                claimFeedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-900'
              }`}
            >
              {claimFeedback.message}
            </StatusBanner>

            {!isAuthenticated ? (
              <div className="pt-1">
                <Link
                  to="/login"
                  className="ll-btn inline-flex min-h-[42px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
                >
                  Sign In to Submit a Claim
                </Link>
              </div>
            ) : item.isReporter ? (
              <p className="text-xs text-slate-500">
                You submitted this found report, so you cannot submit an
                ownership claim on it.
              </p>
            ) : !canSubmitClaim ? (
              <p className="text-xs text-slate-500">
                You already have a pending ownership claim under campus review
                for this item.
              </p>
            ) : (
              <form onSubmit={handleSubmitClaim} className="space-y-4">
                <div>
                  <label
                    htmlFor="claim-proof-text"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Private Proof of Ownership
                  </label>
                  <textarea
                    id="claim-proof-text"
                    rows={4}
                    value={proofDescription}
                    onChange={(e) => setProofDescription(e.target.value)}
                    placeholder="Describe unique identifying features only the owner would know (minimum 15 characters)..."
                    minLength={15}
                    required
                    className="ll-input mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="claim-proof-image"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Optional Proof Image (Receipt or Previous Photo · Max 5 MB)
                  </label>
                  <div className="mt-1.5 flex items-center gap-3">
                    <label
                      htmlFor="claim-proof-image"
                      className="ll-btn ll-icon inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {proofImage ? 'Change Proof Image' : 'Attach Proof Image'}
                      </span>
                    </label>
                    <input
                      id="claim-proof-image"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => setProofImage(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                    <span className="truncate text-xs text-slate-500">
                      {proofImage ? proofImage.name : 'No file selected'}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={claimSubmitting}
                  className="ll-btn inline-flex min-h-[44px] items-center justify-center rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {claimSubmitting ? 'Submitting Claim...' : 'Submit Ownership Claim'}
                </button>
              </form>
            )}
          </div>
        )}
    </div>
  );
}
