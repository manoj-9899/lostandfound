import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Unlink,
  Wallet,
  X,
} from 'lucide-react';
import { LL_TRANSITION, LL_VARIANTS } from '../../config/motion';
import { StatusBanner } from '../common/MotionPrimitives';
import { useLayoutRole } from '../../context/LayoutRoleContext';
import { useAdminWallet } from '../../context/WalletContext';
import { truncateAddress } from '../../services/blockchainClient';

export default function AdminWalletModal() {
  const { isAdmin, walletModalOpen, setWalletModalOpen } = useLayoutRole();
  const {
    hasWalletExtension,
    connectedAccount,
    walletChainId,
    contractConfig,
    loadingConfig,
    walletBusy,
    walletError,
    isWalletVerified,
    verifiedWalletAddress,
    isWrongNetwork,
    isAccountMismatch,
    clearWalletError,
    refreshConfig,
    connectAndVerifyWallet,
    unlinkWallet,
  } = useAdminWallet();

  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!walletModalOpen) return undefined;

    setSuccessMsg('');
    clearWalletError();
    if (isAdmin) {
      refreshConfig();
    }
  }, [walletModalOpen, isAdmin, refreshConfig, clearWalletError]);

  useEffect(() => {
    if (!walletModalOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setWalletModalOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [walletModalOpen, setWalletModalOpen]);

  const handleVerify = async () => {
    setSuccessMsg('');
    try {
      const res = await connectAndVerifyWallet();
      setSuccessMsg(
        res?.message || 'Admin registrar wallet verified and linked.'
      );
    } catch {
      // Error is exposed via walletError from WalletContext
    }
  };

  const handleUnlink = async () => {
    setSuccessMsg('');
    try {
      await unlinkWallet();
      setSuccessMsg('Registrar wallet unlinked from your administrator account.');
    } catch {
      // Error is exposed via walletError from WalletContext
    }
  };

  const nodeReady = Boolean(
    contractConfig?.nodeConnected && contractConfig?.contractDeployed
  );

  return (
    <AnimatePresence>
      {walletModalOpen && isAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-wallet-modal-title"
        >
          <m.div
            variants={LL_VARIANTS.fade}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.base}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={() => setWalletModalOpen(false)}
            aria-hidden="true"
          />

          <m.div
            variants={LL_VARIANTS.modal}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={LL_TRANSITION.base}
            className="relative z-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 shrink-0">
                  <Wallet className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="admin-wallet-modal-title"
                    className="font-display text-base font-semibold text-slate-900"
                  >
                    Admin Registrar Wallet
                  </h2>
                  <p className="text-xs text-slate-500">
                    MetaMask cryptographic verification · Authorized admins only
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                aria-label="Close modal"
                className="ll-btn ll-icon inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

        <div className="mt-5 space-y-4 text-sm text-slate-600">
          {/* Local Hardhat node & contract status */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">
                Local Hardhat Blockchain
              </span>
              <button
                type="button"
                onClick={refreshConfig}
                disabled={loadingConfig}
                className="inline-flex items-center gap-1 text-blue-700 hover:underline disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingConfig ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Node &amp; Contract</dt>
                <dd
                  className={`font-medium ${
                    nodeReady ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {loadingConfig && !contractConfig
                    ? 'Checking...'
                    : nodeReady
                      ? `Connected · Block #${contractConfig.blockNumber}`
                      : contractConfig?.nodeConnected
                        ? 'Node online · Contract not deployed'
                        : 'Hardhat node offline'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Expected Network</dt>
                <dd className="font-mono text-slate-800 tabular-nums">
                  Hardhat Local (Chain ID {contractConfig?.chainId || 31337})
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-slate-500">CampusLedgerRegistry Contract</dt>
                <dd className="font-mono text-[11px] text-slate-800 break-all">
                  {contractConfig?.contractAddress || 'Not deployed yet'}
                </dd>
              </div>
            </dl>

            {!nodeReady && (
              <p className="pt-1 text-[11px] text-slate-600">
                Run <span className="font-mono text-slate-800">npm run chain:node</span>{' '}
                in one terminal and{' '}
                <span className="font-mono text-slate-800">npm run chain:deploy</span>{' '}
                in a second terminal to activate real local blockchain writes.
              </p>
            )}
          </div>

          {/* Verified wallet summary */}
          {isWalletVerified ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 space-y-1.5 text-xs text-emerald-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Verified Registrar Wallet Linked</span>
              </p>
              <p className="font-mono text-[11px] break-all">
                {verifiedWalletAddress}
              </p>
              <p className="text-emerald-800">
                Ownership was proven via signed single-use challenge and confirmed
                against CampusLedgerRegistry.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-1.5 text-xs text-slate-700">
              <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                <ShieldCheck
                  className="h-4 w-4 text-blue-700 shrink-0"
                  aria-hidden="true"
                />
                <span>Signature Challenge Required</span>
              </p>
              <p>
                Connect an authorized registrar account in MetaMask and sign a
                one-time challenge message. Signing is free (no gas) and proves
                wallet ownership before you can record items, claim decisions, or
                handovers on-chain.
              </p>
            </div>
          )}

          {/* MetaMask browser extension / network / account warnings */}
          {!hasWalletExtension && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                MetaMask was not detected in this browser. Install MetaMask and
                import an authorized Hardhat registrar account to sign admin
                transactions. Students and faculty never need MetaMask.
              </p>
            </div>
          )}

          {hasWalletExtension && isAccountMismatch && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                MetaMask is currently set to{' '}
                <span className="font-mono font-semibold">
                  {truncateAddress(connectedAccount)}
                </span>
                , which differs from your verified wallet{' '}
                <span className="font-mono font-semibold">
                  {truncateAddress(verifiedWalletAddress)}
                </span>
                . Switch back in MetaMask or re-verify the active registrar account.
              </p>
            </div>
          )}

          {hasWalletExtension && isWrongNetwork && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                MetaMask is on Chain ID{' '}
                <span className="font-mono font-semibold">{walletChainId}</span>.
                CampusLedger uses Hardhat Local (Chain ID{' '}
                <span className="font-mono font-semibold">
                  {contractConfig?.chainId || 31337}
                </span>
                ). Clicking verify will prompt MetaMask to switch networks.
              </p>
            </div>
          )}

          <StatusBanner
            show={Boolean(walletError)}
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
          >
            {walletError}
          </StatusBanner>

          <StatusBanner
            show={Boolean(successMsg)}
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
          >
            {successMsg}
          </StatusBanner>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {isWalletVerified ? (
            <button
              type="button"
              disabled={walletBusy}
              onClick={handleUnlink}
              className="ll-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unlink Wallet</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              Students &amp; faculty never use MetaMask
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWalletModalOpen(false)}
              className="ll-btn inline-flex min-h-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>

            <button
              type="button"
              disabled={walletBusy || !hasWalletExtension || !nodeReady}
              onClick={handleVerify}
              className="ll-btn inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {walletBusy
                  ? 'Waiting for MetaMask...'
                  : isWalletVerified
                    ? 'Re-Verify Wallet'
                    : 'Connect & Verify MetaMask'}
              </span>
            </button>
          </div>
        </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
}
