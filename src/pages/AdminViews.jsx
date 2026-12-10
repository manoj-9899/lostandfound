import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import {
  Blocks,
  CheckCircle2,
  FileCheck2,
  QrCode,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../config/motion';
import {
  ListCardsSkeleton,
  SkeletonLine,
  StatusBanner,
  TableRowsSkeleton,
} from '../components/common/MotionPrimitives';
import { useLayoutRole } from '../context/LayoutRoleContext';
import { useAdminWallet } from '../context/WalletContext';
import { api } from '../services/api';
import { truncateAddress, truncateHash } from '../services/blockchainClient';
import ProtectedProofImage from '../components/common/ProtectedProofImage';
import ItemQrCard from '../components/verification/ItemQrCard';

const STATUS_STYLE = {
  PENDING_REVIEW: 'text-amber-700',
  REJECTED_REPORT: 'text-red-700',
  ACTIVE: 'text-emerald-700',
  CLAIM_UNDER_REVIEW: 'text-blue-700',
  CLAIM_APPROVED: 'text-blue-800',
  HANDED_OVER: 'text-emerald-800',
  CLOSED: 'text-slate-600',
  PENDING: 'text-amber-700',
  APPROVED: 'text-emerald-700',
  REJECTED: 'text-red-700',
};

const ACTION_LABEL = {
  REGISTER: 'Item Registered',
  CLAIM_APPROVED: 'Claim Approved',
  CLAIM_REJECTED: 'Claim Rejected',
  HANDED_OVER: 'Handover Confirmed',
  CLOSED: 'Item Closed',
};

function AdminRoleGate({ children }) {
  const { isAdmin, isAuthenticated } = useLayoutRole();

  if (!isAdmin) {
    return (
      <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex items-start gap-3.5">
          <ShieldAlert
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
            aria-hidden="true"
          />
          <div className="space-y-3">
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-900">
                Administrator Access Required
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                {isAuthenticated
                  ? 'Your current campus account does not have administrator permissions.'
                  : 'Sign in with an authorized Campus Administrator account to view this console.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/login"
                className="ll-btn inline-flex min-h-[40px] items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                Sign In as Admin
              </Link>
              <Link
                to="/dashboard"
                className="ll-btn inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Return to Dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return children;
}

function AdminWalletPromptBar() {
  const { setWalletModalOpen } = useLayoutRole();
  const { isWalletVerified, verifiedWalletAddress, contractConfig } =
    useAdminWallet();

  const nodeReady = Boolean(
    contractConfig?.nodeConnected && contractConfig?.contractDeployed
  );

  if (isWalletVerified && nodeReady) {
    return null;
  }

  return (
    <div className="ll-card flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-xs text-slate-700 space-y-0.5">
        <p className="font-semibold text-slate-900">
          {!nodeReady
            ? 'Local Hardhat Blockchain Offline or Not Deployed'
            : 'Verify Your Admin Registrar Wallet for Blockchain Writes'}
        </p>
        <p>
          {!nodeReady
            ? 'Start "npm run chain:node" and "npm run chain:deploy" to sign real on-chain registrations, claim decisions, and handovers.'
            : 'Connect your authorized MetaMask account and sign a one-time challenge to enable on-chain actions.'}
          {verifiedWalletAddress
            ? ` Linked wallet: ${truncateAddress(verifiedWalletAddress)}.`
            : ''}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setWalletModalOpen(true)}
        className="ll-btn ll-icon inline-flex min-h-[38px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 whitespace-nowrap shrink-0 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
      >
        <Wallet className="h-3.5 w-3.5 text-blue-700 shrink-0" aria-hidden="true" />
        <span>
          {isWalletVerified ? 'Check Blockchain Status' : 'Verify MetaMask Wallet'}
        </span>
      </button>
    </div>
  );
}

export function AdminOverviewPage() {
  const { isAdmin, setWalletModalOpen } = useLayoutRole();
  const { isWalletVerified, verifiedWalletAddress } = useAdminWallet();

  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState({ status: null, transactions: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const [overviewRes, activityRes] = await Promise.all([
        api.admin.overview(),
        api.blockchain.activity(),
      ]);
      setStats(overviewRes.stats);
      setActivity({
        status: activityRes.status || null,
        transactions: activityRes.transactions || [],
      });
    } catch (err) {
      setError(err.message || 'Could not load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const chainReady = Boolean(
    activity.status?.nodeConnected && activity.status?.contractDeployed
  );

  return (
    <AdminRoleGate>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Admin Overview
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Review submitted reports, verify private ownership claims, confirm
              physical desk handovers, and monitor verified blockchain activity.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className="ll-btn ll-icon inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 whitespace-nowrap shrink-0 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800"
          >
            <Wallet className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>
              {isWalletVerified
                ? `Registrar ${truncateAddress(verifiedWalletAddress)}`
                : 'Admin Registrar Wallet'}
            </span>
          </button>
        </div>

        <StatusBanner
          show={Boolean(error)}
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {error}
        </StatusBanner>

        {/* Queue metrics */}
        <div className="ll-card grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white md:grid-cols-4 md:divide-x md:divide-y-0">
          <div className="flex items-center justify-between gap-4 p-4 md:block md:p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-700 md:font-medium md:text-slate-500">
                Pending Review
              </p>
              <p className="mt-0.5 text-xs text-slate-500 md:hidden">
                Off-chain intake queue
              </p>
            </div>
            <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 md:mt-2">
              {loading || !stats ? <SkeletonLine className="h-7 w-10" /> : stats.pendingReview}
            </div>
            <p className="mt-1 hidden text-xs text-slate-500 md:block">
              Off-chain intake queue
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 p-4 md:block md:p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-700 md:font-medium md:text-slate-500">
                Claims to Review
              </p>
              <p className="mt-0.5 text-xs text-slate-500 md:hidden">
                Private proof checks
              </p>
            </div>
            <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 md:mt-2">
              {loading || !stats ? <SkeletonLine className="h-7 w-10" /> : stats.claimsToReview}
            </div>
            <p className="mt-1 hidden text-xs text-slate-500 md:block">
              Private proof checks
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 p-4 md:block md:p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-700 md:font-medium md:text-slate-500">
                On-Chain Anchored
              </p>
              <p className="mt-0.5 text-xs text-slate-500 md:hidden">
                {stats ? `${stats.readyForHandover} ready for handover` : 'Verified items'}
              </p>
            </div>
            <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 md:mt-2">
              {loading || !stats ? <SkeletonLine className="h-7 w-10" /> : stats.onChainRegistered}
            </div>
            <p className="mt-1 hidden text-xs text-slate-500 md:block">
              {stats ? `${stats.readyForHandover} ready for handover` : 'Verified items'}
            </p>
          </div>
          <div className="flex items-center justify-between gap-4 p-4 md:block md:p-5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-700 md:font-medium md:text-slate-500">
                Confirmed Handovers
              </p>
              <p className="mt-0.5 text-xs text-slate-500 md:hidden">
                Completed returns
              </p>
            </div>
            <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums shrink-0 md:mt-2">
              {loading || !stats ? <SkeletonLine className="h-7 w-10" /> : stats.confirmedHandovers}
            </div>
            <p className="mt-1 hidden text-xs text-slate-500 md:block">
              Completed returns
            </p>
          </div>
        </div>

        {/* Admin section shortcuts */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Link
            to="/admin/items"
            className="ll-card-interactive ll-icon group rounded-xl border border-slate-200 bg-white p-5 hover:border-blue-300"
          >
            <FileCheck2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              Review &amp; Register Reports
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Sanitize descriptions, anchor verified reports on-chain via
              MetaMask, or reject spam off-chain.
            </p>
          </Link>

          <Link
            to="/admin/claims"
            className="ll-card-interactive ll-icon group rounded-xl border border-slate-200 bg-white p-5 hover:border-blue-300"
          >
            <Scale className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              Ownership Claims &amp; Handovers
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Inspect private claim evidence off-chain, record decisions and
              confirmed desk handovers on-chain.
            </p>
          </Link>

          <Link
            to="/admin/users"
            className="ll-card-interactive ll-icon group rounded-xl border border-slate-200 bg-white p-5 hover:border-blue-300"
          >
            <Users className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              Manage Campus Users
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Manage student, faculty, and registrar accounts (
              {stats ? stats.totalUsers : 0} registered).
            </p>
          </Link>
        </div>

        {/* Real Verified Blockchain Registry Activity */}
        <div className="ll-card overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Blocks className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                <span>Verified Blockchain Activity</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {chainReady ? (
                  <>
                    <span className="font-medium text-emerald-700">
                      Hardhat Local Connected
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono tabular-nums">
                      Block #{activity.status.blockNumber}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-mono">
                      Contract {truncateAddress(activity.status.contractAddress)}
                    </span>
                  </>
                ) : (
                  <span>
                    Local Hardhat node offline or contract not deployed · Showing
                    verified SQLite ledger log
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="ll-btn ll-icon inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh Activity</span>
            </button>
          </div>

          {loading && activity.transactions.length === 0 ? (
            <div className="p-6">
              <TableRowsSkeleton rows={3} />
            </div>
          ) : activity.transactions.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500">
              No verified blockchain transactions recorded yet. Register an
              approved report on-chain from Review Reports to see real
              transaction hashes and block numbers here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                    <th className="px-6 py-3">Item Code</th>
                    <th className="px-6 py-3">Action</th>
                    <th className="px-6 py-3">Transaction Hash</th>
                    <th className="px-6 py-3">Block</th>
                    <th className="px-6 py-3">Registrar Wallet</th>
                    <th className="px-6 py-3 text-right">Verified At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {activity.transactions.map((tx) => (
                    <tr key={tx.id} className="transition-colors duration-150 hover:bg-slate-50/70">
                      <td className="px-6 py-3 whitespace-nowrap">
                        <Link
                          to={`/items/${tx.itemCode}`}
                          className="font-mono font-semibold text-blue-700 hover:underline"
                        >
                          {tx.itemCode}
                        </Link>
                      </td>
                      <td className="px-6 py-3 font-medium text-slate-900 whitespace-nowrap">
                        {ACTION_LABEL[tx.action] || tx.action}
                      </td>
                      <td
                        className="px-6 py-3 font-mono text-slate-700 whitespace-nowrap"
                        title={tx.txHash}
                      >
                        {truncateHash(tx.txHash)}
                      </td>
                      <td className="px-6 py-3 font-mono text-slate-800 tabular-nums whitespace-nowrap">
                        #{tx.blockNumber}
                      </td>
                      <td
                        className="px-6 py-3 font-mono text-slate-600 whitespace-nowrap"
                        title={tx.actorWallet}
                      >
                        {truncateAddress(tx.actorWallet)}
                      </td>
                      <td className="px-6 py-3 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {tx.verifiedAt}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminRoleGate>
  );
}

export function AdminItemsPage() {
  const { isAdmin, setWalletModalOpen } = useLayoutRole();
  const { isWalletVerified, executeAdminTx } = useAdminWallet();

  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [notesByItem, setNotesByItem] = useState({});
  const [expandedQrId, setExpandedQrId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const loadItems = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const data = await api.admin.items({ status: statusFilter, q: query });
      setItems(data.items || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not load campus reports.',
      });
    } finally {
      setLoading(false);
    }
  }, [isAdmin, statusFilter, query]);

  useEffect(() => {
    const timer = setTimeout(loadItems, 150);
    return () => clearTimeout(timer);
  }, [loadItems]);

  const handleReview = async (item, action) => {
    setBusyKey(`review-${item.id}`);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.admin.reviewItem(item.itemCode, {
        action,
        adminNotes: notesByItem[item.id] || '',
      });
      setFeedback({ type: 'success', message: res.message });
      await loadItems();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not update item status.',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleRegisterOnChain = async (item) => {
    if (!isWalletVerified) {
      setWalletModalOpen(true);
      setFeedback({
        type: 'error',
        message:
          'Connect and verify your authorized MetaMask registrar wallet first.',
      });
      return;
    }

    setBusyKey(`chain-reg-${item.id}`);
    setFeedback({ type: '', message: '' });

    try {
      const adminNotes = notesByItem[item.id] || '';

      // 1. Prepare canonical fingerprint intent on backend (SQLite stays unchanged)
      const prep = await api.blockchain.prepareRegister(item.itemCode, {
        adminNotes,
      });

      // 2. Sign & mine real registerItem transaction in MetaMask
      const receipt = await executeAdminTx({
        method: 'registerItem',
        args: [prep.itemCode, prep.itemTypeIndex, prep.recordHash],
      });

      // 3. Backend verifies real Hardhat receipt before updating SQLite
      const confirmed = await api.blockchain.confirmRegister(item.itemCode, {
        intentId: prep.intentId,
        txHash: receipt.txHash,
        adminNotes,
      });

      setFeedback({
        type: 'success',
        message: `${confirmed.message} Tx: ${truncateHash(confirmed.txHash)}`,
      });
      await loadItems();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'On-chain registration failed.',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleCloseOnChain = async (item) => {
    if (!isWalletVerified) {
      setWalletModalOpen(true);
      setFeedback({
        type: 'error',
        message:
          'Connect and verify your authorized MetaMask registrar wallet first.',
      });
      return;
    }

    setBusyKey(`chain-close-${item.id}`);
    setFeedback({ type: '', message: '' });

    try {
      const adminNotes = notesByItem[item.id] || '';
      const prep = await api.blockchain.prepareClose(item.itemCode, {
        adminNotes,
      });

      const receipt = await executeAdminTx({
        method: 'closeItem',
        args: [prep.itemCode, prep.reasonHash],
      });

      const confirmed = await api.blockchain.confirmClose(item.itemCode, {
        intentId: prep.intentId,
        txHash: receipt.txHash,
      });

      setFeedback({
        type: 'success',
        message: `${confirmed.message} Tx: ${truncateHash(confirmed.txHash)}`,
      });
      await loadItems();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'On-chain closure failed.',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleSyncItem = async (item) => {
    setBusyKey(`sync-${item.id}`);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.blockchain.syncItem(item.itemCode);
      setFeedback({ type: 'success', message: res.message });
      await loadItems();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not synchronize with local blockchain.',
      });
    } finally {
      setBusyKey('');
    }
  };

  return (
    <AdminRoleGate>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Review &amp; Register Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Anchor valid reports onto the local Hardhat blockchain via MetaMask,
            reject invalid reports off-chain, or synchronize state if a
            transaction was interrupted.
          </p>
        </div>

        <AdminWalletPromptBar />

        {/* Filter bar */}
        <div className="ll-card flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by code, title, location, or reporter..."
              aria-label="Search reports"
              className="ll-input block min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter reports by status"
            className="ll-input min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_REVIEW">PENDING_REVIEW</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="CLAIM_UNDER_REVIEW">CLAIM_UNDER_REVIEW</option>
            <option value="CLAIM_APPROVED">CLAIM_APPROVED</option>
            <option value="HANDED_OVER">HANDED_OVER</option>
            <option value="REJECTED_REPORT">REJECTED_REPORT</option>
            <option value="CLOSED">CLOSED</option>
          </select>
        </div>

        <StatusBanner
          show={Boolean(feedback.message)}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.message}
        </StatusBanner>

        {loading ? (
          <ListCardsSkeleton count={3} />
        ) : items.length === 0 ? (
          <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
            <FileCheck2 className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              No Reports Match Your Filter
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
              Submitted lost and found reports will appear here for campus
              office review and blockchain registration.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((item) => {
              const isBusy = busyKey.endsWith(`-${item.id}`);
              const canRegisterOnChain =
                !item.onChainRegistered &&
                (item.status === 'PENDING_REVIEW' || item.status === 'ACTIVE');
              const canClose =
                item.status === 'ACTIVE' ||
                item.status === 'CLAIM_UNDER_REVIEW' ||
                item.status === 'CLAIM_APPROVED';

              return (
                <div
                  key={item.id}
                  className="ll-card rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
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
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            item.onChainRegistered
                              ? 'font-medium text-emerald-700'
                              : 'text-slate-500'
                          }
                        >
                          {item.onChainRegistered ? 'On-Chain' : 'Off-Chain Only'}
                        </span>
                      </p>
                      <h2 className="font-display text-base font-semibold text-slate-900">
                        {item.title}
                      </h2>
                      <p className="text-xs text-slate-600">
                        {item.location} ·{' '}
                        <span className="font-mono">{item.dateOccurred}</span> ·
                        Reported by {item.reporter?.fullName} (
                        <span className="font-mono">
                          {item.reporter?.campusId}
                        </span>
                        )
                      </p>
                      {item.onChainRegistered && item.blockchainTxHash && (
                        <p className="font-mono text-[11px] text-emerald-800 break-all">
                          Registration Tx: {item.blockchainTxHash}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.reportType === 'FOUND' && item.onChainRegistered && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedQrId((prev) =>
                              prev === item.id ? null : item.id
                            )
                          }
                          className={`ll-btn ll-icon inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                            expandedQrId === item.id
                              ? 'border-blue-300 bg-blue-50 text-blue-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{expandedQrId === item.id ? 'Hide QR' : 'QR Tag'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleSyncItem(item)}
                        className="ll-btn ll-icon inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        title="Reconcile SQLite status with live smart contract state"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sync</span>
                      </button>
                      <Link
                        to={`/items/${item.itemCode}`}
                        className="ll-btn inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap hover:bg-slate-50"
                      >
                        View Details
                      </Link>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700">{item.description}</p>

                  <AnimatePresence>
                    {expandedQrId === item.id &&
                      item.reportType === 'FOUND' &&
                      item.onChainRegistered && (
                        <m.div
                          variants={LL_VARIANTS.dropdown}
                          initial="initial"
                          animate="animate"
                          exit="exit"
                          transition={LL_TRANSITION.fast}
                          className="origin-top"
                        >
                          <ItemQrCard
                            itemCode={item.itemCode}
                            title={item.title}
                            compact
                          />
                        </m.div>
                      )}
                  </AnimatePresence>

                  {(item.status === 'PENDING_REVIEW' || canClose) && (
                    <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={notesByItem[item.id] || ''}
                        onChange={(e) =>
                          setNotesByItem((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional office review note..."
                        aria-label={`Review note for ${item.itemCode}`}
                        className="ll-input min-h-[38px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canRegisterOnChain && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRegisterOnChain(item)}
                            className="ll-btn ll-icon inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                          >
                            <Blocks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {busyKey === `chain-reg-${item.id}`
                                ? 'Signing in MetaMask...'
                                : 'Register On-Chain'}
                            </span>
                          </button>
                        )}

                        {item.status === 'PENDING_REVIEW' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReview(item, 'APPROVE')}
                              className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                            >
                              Approve Off-Chain
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReview(item, 'REJECT')}
                              className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                            >
                              Reject Report
                            </button>
                          </>
                        )}

                        {canClose && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              item.onChainRegistered
                                ? handleCloseOnChain(item)
                                : handleReview(item, 'CLOSE')
                            }
                            className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            {busyKey === `chain-close-${item.id}`
                              ? 'Closing On-Chain...'
                              : item.onChainRegistered
                                ? 'Close On-Chain'
                                : 'Close Item'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdminRoleGate>
  );
}

export function AdminClaimsPage() {
  const { isAdmin, setWalletModalOpen } = useLayoutRole();
  const { isWalletVerified, executeAdminTx } = useAdminWallet();

  const [claims, setClaims] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});
  const [handoverNotes, setHandoverNotes] = useState({});
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const loadClaims = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const data = await api.admin.claims({ status: statusFilter, q: query });
      setClaims(data.claims || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not load ownership claims.',
      });
    } finally {
      setLoading(false);
    }
  }, [isAdmin, statusFilter, query]);

  useEffect(() => {
    const timer = setTimeout(loadClaims, 150);
    return () => clearTimeout(timer);
  }, [loadClaims]);

  const handleClaimDecision = async (claim, action) => {
    const adminNotes = reviewNotes[claim.id] || '';

    // If the item is registered on-chain, enforce real blockchain claim resolution via MetaMask
    if (claim.itemOnChainRegistered) {
      if (!isWalletVerified) {
        setWalletModalOpen(true);
        setFeedback({
          type: 'error',
          message:
            'Connect and verify your authorized MetaMask registrar wallet before recording on-chain claim decisions.',
        });
        return;
      }

      setBusyKey(`claim-${claim.id}`);
      setFeedback({ type: '', message: '' });
      try {
        const prep = await api.blockchain.prepareClaimDecision(claim.id, {
          action,
          adminNotes,
        });

        const receipt = await executeAdminTx({
          method: prep.contractMethod,
          args: [prep.itemCode, prep.decisionHash],
        });

        const confirmed = await api.blockchain.confirmClaimDecision(claim.id, {
          intentId: prep.intentId,
          action,
          txHash: receipt.txHash,
          adminNotes,
        });

        setFeedback({
          type: 'success',
          message: `${confirmed.message} Tx: ${truncateHash(confirmed.txHash)}`,
        });
        await loadClaims();
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err.message || 'On-chain claim decision failed.',
        });
      } finally {
        setBusyKey('');
      }
      return;
    }

    // Off-chain-only item fallback
    setBusyKey(`claim-${claim.id}`);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.admin.reviewClaim(claim.id, {
        action,
        adminNotes,
      });
      setFeedback({ type: 'success', message: res.message });
      await loadClaims();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not update claim status.',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleConfirmHandover = async (claim) => {
    const note = (handoverNotes[claim.id] || '').trim();
    if (note.length < 5) {
      setFeedback({
        type: 'error',
        message:
          'Enter brief desk verification notes (at least 5 characters, e.g., college ID verified).',
      });
      return;
    }

    if (claim.itemOnChainRegistered) {
      if (!isWalletVerified) {
        setWalletModalOpen(true);
        setFeedback({
          type: 'error',
          message:
            'Connect and verify your authorized MetaMask registrar wallet before confirming on-chain handovers.',
        });
        return;
      }

      setBusyKey(`handover-${claim.id}`);
      setFeedback({ type: '', message: '' });
      try {
        const prep = await api.blockchain.prepareHandover({
          itemCode: claim.itemCode,
          handoverNotes: note,
        });

        const receipt = await executeAdminTx({
          method: 'confirmHandover',
          args: [prep.itemCode, prep.handoverHash],
        });

        const confirmed = await api.blockchain.confirmHandover({
          itemCode: claim.itemCode,
          intentId: prep.intentId,
          txHash: receipt.txHash,
        });

        setFeedback({
          type: 'success',
          message: `${confirmed.message} Tx: ${truncateHash(confirmed.txHash)}`,
        });
        await loadClaims();
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err.message || 'On-chain handover confirmation failed.',
        });
      } finally {
        setBusyKey('');
      }
      return;
    }

    setBusyKey(`handover-${claim.id}`);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.admin.confirmHandover({
        itemCode: claim.itemCode,
        handoverNotes: note,
      });
      setFeedback({ type: 'success', message: res.message });
      await loadClaims();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not confirm physical handover.',
      });
    } finally {
      setBusyKey('');
    }
  };

  return (
    <AdminRoleGate>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Ownership Claims &amp; Handovers
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review private ownership evidence strictly off-chain. For items
            registered on-chain, approvals, rejections, and physical handovers
            are signed via MetaMask and verified before updating SQLite.
          </p>
        </div>

        <AdminWalletPromptBar />

        {/* Filter bar */}
        <div className="ll-card flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by item code, title, claimant name, or campus ID..."
              aria-label="Search ownership claims"
              className="ll-input block min-h-[40px] w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter claims by status"
            className="ll-input min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
          >
            <option value="ALL">All Claims</option>
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
            <option value="REJECTED">REJECTED</option>
          </select>
        </div>

        <StatusBanner
          show={Boolean(feedback.message)}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.message}
        </StatusBanner>

        {loading ? (
          <ListCardsSkeleton count={3} />
        ) : claims.length === 0 ? (
          <div className="ll-card ll-fade-in rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
            <Scale className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
              No Ownership Claims Found
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600">
              Claims submitted by students and faculty for published Found items
              will appear here for verification and handover confirmation.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {claims.map((claim) => {
              const claimBusy = busyKey === `claim-${claim.id}`;
              const handoverBusy = busyKey === `handover-${claim.id}`;

              return (
                <div
                  key={claim.id}
                  className="ll-card rounded-xl border border-slate-200 bg-white p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-800">
                          {claim.itemCode}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{claim.itemCategory}</span>
                        <span aria-hidden="true"> · </span>
                        <span>Item: {claim.itemStatus}</span>
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            claim.itemOnChainRegistered
                              ? 'font-medium text-emerald-700'
                              : 'text-slate-500'
                          }
                        >
                          {claim.itemOnChainRegistered ? 'On-Chain' : 'Off-Chain Only'}
                        </span>
                      </p>
                      <Link
                        to={`/items/${claim.itemCode}`}
                        className="inline-block font-display text-base font-semibold text-slate-900 hover:text-blue-700"
                      >
                        {claim.itemTitle}
                      </Link>
                      <p className="text-xs text-slate-600">
                        Claimant:{' '}
                        <strong className="font-medium text-slate-900">
                          {claim.claimant.fullName}
                        </strong>{' '}
                        (<span className="font-mono">{claim.claimant.campusId}</span> ·{' '}
                        {claim.claimant.email} ·{' '}
                        <span className="capitalize">{claim.claimant.role}</span>)
                      </p>
                    </div>

                    <div className="text-right">
                      <p
                        className={`font-mono text-xs font-semibold ${
                          STATUS_STYLE[claim.status] || 'text-slate-700'
                        }`}
                      >
                        {claim.status}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                        Claim #{claim.id}
                      </p>
                    </div>
                  </div>

                  {/* Private evidence */}
                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <p className="text-xs font-medium text-slate-500">
                      Private Proof of Ownership (Off-Chain Only)
                    </p>
                    <p className="text-sm leading-relaxed text-slate-800">
                      {claim.proofDescription}
                    </p>
                    {claim.hasProofImage && (
                      <div className="pt-1">
                        <ProtectedProofImage claimId={claim.id} />
                      </div>
                    )}
                  </div>

                  {/* Pending claim decision controls */}
                  {claim.status === 'PENDING' && (
                    <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={reviewNotes[claim.id] || ''}
                        onChange={(e) =>
                          setReviewNotes((prev) => ({
                            ...prev,
                            [claim.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional decision note for claimant..."
                        aria-label={`Decision note for claim ${claim.id}`}
                        className="ll-input min-h-[38px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={claimBusy}
                          onClick={() => handleClaimDecision(claim, 'APPROVE')}
                          className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                        >
                          {claimBusy
                            ? claim.itemOnChainRegistered
                              ? 'Signing in MetaMask...'
                              : 'Processing...'
                            : claim.itemOnChainRegistered
                              ? 'Approve On-Chain'
                              : 'Approve Claim'}
                        </button>
                        <button
                          type="button"
                          disabled={claimBusy}
                          onClick={() => handleClaimDecision(claim, 'REJECT')}
                          className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg border border-red-200 bg-white px-3.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                        >
                          {claim.itemOnChainRegistered
                            ? 'Reject On-Chain'
                            : 'Reject Claim'}
                        </button>
                      </div>
                    </div>
                  )}

                  {claim.blockchainTxHash && (
                    <p className="font-mono text-[11px] text-emerald-800 break-all">
                      Claim Decision Tx: {claim.blockchainTxHash}
                    </p>
                  )}

                  {/* Handover confirmation form for approved claims */}
                  {claim.status === 'APPROVED' &&
                    claim.itemStatus === 'CLAIM_APPROVED' &&
                    !claim.handover && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 space-y-3">
                        <p className="text-xs font-semibold text-blue-900">
                          Ready for Physical Desk Handover
                          {claim.itemOnChainRegistered
                            ? ' · Locks Terminal On-Chain Record'
                            : ''}
                        </p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <input
                            type="text"
                            value={handoverNotes[claim.id] || ''}
                            onChange={(e) =>
                              setHandoverNotes((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            placeholder="e.g., Verified college ID card at Security Desk"
                            aria-label={`Handover verification note for ${claim.itemCode}`}
                            className="ll-input min-h-[38px] flex-1 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          />
                          <button
                            type="button"
                            disabled={handoverBusy}
                            onClick={() => handleConfirmHandover(claim)}
                            className="ll-btn inline-flex min-h-[38px] items-center justify-center rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-medium text-white whitespace-nowrap hover:bg-blue-800 disabled:opacity-60"
                          >
                            {handoverBusy
                              ? claim.itemOnChainRegistered
                                ? 'Signing in MetaMask...'
                                : 'Confirming...'
                              : claim.itemOnChainRegistered
                                ? 'Confirm Handover On-Chain'
                                : 'Confirm Handover'}
                          </button>
                        </div>
                      </div>
                    )}

                  {/* Completed handover confirmation */}
                  {claim.handover && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900 space-y-1">
                      <p className="flex items-center gap-1.5 font-semibold">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Physical Handover Confirmed ({claim.handover.handedOverAt})
                        </span>
                      </p>
                      <p>Desk Notes: {claim.handover.handoverNotes}</p>
                      <p className="font-mono text-[11px] text-emerald-800 break-all">
                        Handover Hash: {claim.handover.handoverHash}
                      </p>
                      {claim.handover.blockchainTxHash && (
                        <p className="font-mono text-[11px] text-emerald-800 break-all">
                          Handover Tx: {claim.handover.blockchainTxHash}
                        </p>
                      )}
                    </div>
                  )}

                  {claim.adminNotes && (
                    <p className="text-xs text-slate-600 border-t border-slate-100 pt-2">
                      Decision Note: {claim.adminNotes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AdminRoleGate>
  );
}

export function AdminUsersPage() {
  const { user: currentUser, isAdmin } = useLayoutRole();
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const data = await api.admin.users();
      setUsers(data.users || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not load user directory.',
      });
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleToggleStatus = async (targetUser) => {
    setBusyId(targetUser.id);
    setFeedback({ type: '', message: '' });
    try {
      const res = await api.admin.updateUserStatus(
        targetUser.id,
        !targetUser.isActive
      );
      setFeedback({ type: 'success', message: res.message });
      await loadUsers();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Could not update user status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminRoleGate>
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Manage Campus Users
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View registered student, faculty, and campus administrator accounts
            and manage account access.
          </p>
        </div>

        <StatusBanner
          show={Boolean(feedback.message)}
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-3 text-xs font-medium ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.message}
        </StatusBanner>

        {loading ? (
          <div className="ll-card rounded-xl border border-slate-200 bg-white p-6">
            <TableRowsSkeleton rows={4} />
          </div>
        ) : (
          <div className="ll-card overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-6 py-3">Name</th>
                    <th className="px-6 py-3">Campus ID</th>
                    <th className="px-6 py-3">Email</th>
                    <th className="px-6 py-3">Role</th>
                    <th className="px-6 py-3">Status</th>
                    <th className="px-6 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((u) => {
                    const isSelf = currentUser?.id === u.id;
                    const isBusy = busyId === u.id;
                    return (
                      <tr key={u.id} className="transition-colors duration-150 hover:bg-slate-50/70">
                        <td className="px-6 py-3 text-xs font-medium text-slate-900">
                          {u.fullName}
                        </td>
                        <td className="px-6 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {u.campusId}
                        </td>
                        <td className="px-6 py-3 text-xs text-slate-600">
                          {u.email}
                        </td>
                        <td className="px-6 py-3 text-xs font-medium text-slate-700 capitalize whitespace-nowrap">
                          {u.role}
                        </td>
                        <td
                          className={`px-6 py-3 text-xs font-medium whitespace-nowrap ${
                            u.isActive ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          {isSelf ? (
                            <span className="text-xs text-slate-400">Current Admin</span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleToggleStatus(u)}
                              className="ll-btn text-xs font-medium text-blue-700 hover:underline disabled:opacity-50"
                            >
                              {isBusy
                                ? 'Saving...'
                                : u.isActive
                                  ? 'Deactivate'
                                  : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AdminRoleGate>
  );
}
