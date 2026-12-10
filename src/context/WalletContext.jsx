import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { getAddress } from 'ethers';
import { useLayoutRole } from './LayoutRoleContext';
import { api } from '../services/api';
import {
  connectMetaMaskAccount,
  ensureHardhatNetwork,
  formatWalletError,
  getConnectedAccountsSilent,
  getCurrentChainId,
  hasMetaMask,
  sendRegistryTransaction,
  signChallengeMessage,
  truncateAddress,
} from '../services/blockchainClient';

const WalletContext = createContext(null);

export function WalletProvider({ children }) {
  const { user, isAdmin, refreshUser } = useLayoutRole();

  const [hasWalletExtension, setHasWalletExtension] = useState(() =>
    hasMetaMask()
  );
  const [connectedAccount, setConnectedAccount] = useState(null);
  const [walletChainId, setWalletChainId] = useState(null);
  const [contractConfig, setContractConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletError, setWalletError] = useState('');

  const refreshConfig = useCallback(async () => {
    if (!isAdmin) return null;
    setLoadingConfig(true);
    try {
      const cfg = await api.blockchain.config();
      setContractConfig(cfg);
      return cfg;
    } catch (err) {
      setWalletError(
        err.message || 'Could not fetch local blockchain configuration.'
      );
      return null;
    } finally {
      setLoadingConfig(false);
    }
  }, [isAdmin]);

  // Only interact with MetaMask or blockchain config when signed in as an Admin.
  // Students and faculty never trigger window.ethereum calls.
  useEffect(() => {
    if (!isAdmin) {
      setConnectedAccount(null);
      setWalletChainId(null);
      setContractConfig(null);
      setWalletError('');
      return undefined;
    }

    const extensionPresent = hasMetaMask();
    setHasWalletExtension(extensionPresent);
    refreshConfig();

    if (!extensionPresent) {
      return undefined;
    }

    let cancelled = false;

    Promise.all([getConnectedAccountsSilent(), getCurrentChainId()])
      .then(([accounts, chainId]) => {
        if (cancelled) return;
        setConnectedAccount(accounts[0] || null);
        setWalletChainId(chainId);
      })
      .catch(() => {
        // Silent check only; never interrupt admin UI on passive load
      });

    const handleAccountsChanged = (accounts) => {
      if (Array.isArray(accounts) && accounts.length > 0) {
        try {
          setConnectedAccount(getAddress(accounts[0]));
        } catch {
          setConnectedAccount(null);
        }
      } else {
        setConnectedAccount(null);
      }
    };

    const handleChainChanged = (hexChainId) => {
      const parsed = Number.parseInt(hexChainId, 16);
      setWalletChainId(Number.isNaN(parsed) ? null : parsed);
    };

    window.ethereum.on?.('accountsChanged', handleAccountsChanged);
    window.ethereum.on?.('chainChanged', handleChainChanged);

    return () => {
      cancelled = true;
      window.ethereum.removeListener?.('accountsChanged', handleAccountsChanged);
      window.ethereum.removeListener?.('chainChanged', handleChainChanged);
    };
  }, [isAdmin, refreshConfig]);

  const connectAndVerifyWallet = useCallback(async () => {
    if (!isAdmin) {
      throw new Error('Only campus administrators can connect a registrar wallet.');
    }

    setWalletBusy(true);
    setWalletError('');

    try {
      const cfg = (await refreshConfig()) || contractConfig;
      if (!cfg?.nodeConnected || !cfg?.contractDeployed) {
        throw new Error(
          'Local Hardhat blockchain or CampusLedgerRegistry contract is not running. Start "npm run chain:node" and deploy with "npm run chain:deploy".'
        );
      }

      const account = await connectMetaMaskAccount();
      setConnectedAccount(account);

      const chainId = await ensureHardhatNetwork(cfg.chainId);
      setWalletChainId(chainId);

      // Step 1: Request single-use nonce challenge from backend
      const challenge = await api.blockchain.walletChallenge(account);

      // Step 2: Sign challenge in MetaMask (proves private key ownership)
      const signature = await signChallengeMessage(challenge.message);

      // Step 3: Submit signature to backend for cryptographic verification
      const verified = await api.blockchain.walletVerify({
        walletAddress: account,
        nonce: challenge.nonce,
        signature,
      });

      await refreshUser();
      await refreshConfig();
      return verified;
    } catch (err) {
      const friendly = formatWalletError(err);
      setWalletError(friendly);
      throw new Error(friendly);
    } finally {
      setWalletBusy(false);
    }
  }, [isAdmin, contractConfig, refreshConfig, refreshUser]);

  const unlinkWallet = useCallback(async () => {
    if (!isAdmin) return;
    setWalletBusy(true);
    setWalletError('');
    try {
      await api.blockchain.walletUnlink();
      await refreshUser();
    } catch (err) {
      const friendly = err.message || 'Could not unlink registrar wallet.';
      setWalletError(friendly);
      throw new Error(friendly);
    } finally {
      setWalletBusy(false);
    }
  }, [isAdmin, refreshUser]);

  /**
   * Executes a real state-changing smart contract call via MetaMask.
   * Verifies that the active MetaMask account matches the admin's verified wallet
   * and is on the configured local Hardhat network before signing.
   */
  const executeAdminTx = useCallback(
    async ({ method, args }) => {
      if (!isAdmin) {
        throw new Error('Administrator access required for blockchain transactions.');
      }
      if (!user?.walletVerified || !user?.walletAddress) {
        throw new Error(
          'Verify your Admin Registrar Wallet in MetaMask before submitting blockchain transactions.'
        );
      }

      const cfg = (await refreshConfig()) || contractConfig;
      if (!cfg?.nodeConnected || !cfg?.contractDeployed || !cfg?.contractAddress) {
        throw new Error(
          'Local Hardhat node or deployed CampusLedgerRegistry contract is unavailable.'
        );
      }

      try {
        const activeAccount = await connectMetaMaskAccount();
        setConnectedAccount(activeAccount);

        if (activeAccount.toLowerCase() !== user.walletAddress.toLowerCase()) {
          throw new Error(
            `MetaMask is currently using ${truncateAddress(activeAccount)}, but your verified registrar wallet is ${truncateAddress(user.walletAddress)}. Switch accounts in MetaMask and retry.`
          );
        }

        const chainId = await ensureHardhatNetwork(cfg.chainId);
        setWalletChainId(chainId);

        const result = await sendRegistryTransaction({
          address: cfg.contractAddress,
          abi: cfg.abi,
          method,
          args,
        });

        return result;
      } catch (err) {
        throw new Error(formatWalletError(err));
      }
    },
    [isAdmin, user, contractConfig, refreshConfig]
  );

  const isWalletVerified = Boolean(
    isAdmin && user?.walletVerified && user?.walletAddress
  );
  const isWrongNetwork = Boolean(
    isAdmin &&
      connectedAccount &&
      contractConfig?.chainId &&
      walletChainId &&
      walletChainId !== contractConfig.chainId
  );
  const isAccountMismatch = Boolean(
    isWalletVerified &&
      connectedAccount &&
      connectedAccount.toLowerCase() !== user.walletAddress.toLowerCase()
  );

  const clearWalletError = useCallback(() => {
    setWalletError('');
  }, []);

  const value = useMemo(
    () => ({
      hasWalletExtension,
      connectedAccount,
      walletChainId,
      contractConfig,
      loadingConfig,
      walletBusy,
      walletError,
      isWalletVerified,
      verifiedWalletAddress: isWalletVerified ? user.walletAddress : null,
      isWrongNetwork,
      isAccountMismatch,
      clearWalletError,
      refreshConfig,
      connectAndVerifyWallet,
      unlinkWallet,
      executeAdminTx,
    }),
    [
      hasWalletExtension,
      connectedAccount,
      walletChainId,
      contractConfig,
      loadingConfig,
      walletBusy,
      walletError,
      isWalletVerified,
      user?.walletAddress,
      isWrongNetwork,
      isAccountMismatch,
      clearWalletError,
      refreshConfig,
      connectAndVerifyWallet,
      unlinkWallet,
      executeAdminTx,
    ]
  );

  return (
    <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
  );
}

export function useAdminWallet() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useAdminWallet must be used within a WalletProvider');
  }
  return ctx;
}
