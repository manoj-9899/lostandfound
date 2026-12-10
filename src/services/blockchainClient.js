import { BrowserProvider, Contract, getAddress } from 'ethers';

export function hasMetaMask() {
  return typeof window !== 'undefined' && Boolean(window.ethereum);
}

export function truncateAddress(address) {
  if (!address || typeof address !== 'string') return '';
  if (address.length <= 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function truncateHash(hash) {
  if (!hash || typeof hash !== 'string') return '';
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

export function formatWalletError(err) {
  if (!err) return 'Blockchain transaction failed.';

  const code = err.code ?? err?.info?.error?.code;
  const rawMessage = String(err.shortMessage || err.reason || err.message || '');
  const lower = rawMessage.toLowerCase();

  if (
    code === 4001 ||
    code === 'ACTION_REJECTED' ||
    lower.includes('user rejected') ||
    lower.includes('user denied')
  ) {
    return 'Request cancelled in MetaMask. No database changes were saved.';
  }

  if (lower.includes('nonce') && (lower.includes('too high') || lower.includes('invalid'))) {
    return 'MetaMask nonce is out of sync with the local Hardhat node. In MetaMask, open Settings -> Advanced -> Clear activity tab data, then retry.';
  }

  if (lower.includes('failed to fetch') || lower.includes('could not coalesce') || lower.includes('network error')) {
    return 'Could not reach the local Hardhat node. Make sure "npm run chain:node" is running on port 8545.';
  }

  if (err.reason) {
    return `Smart contract reverted: ${err.reason}`;
  }

  return rawMessage || 'Blockchain transaction failed.';
}

export async function getConnectedAccountsSilent() {
  if (!hasMetaMask()) return [];
  const accounts = await window.ethereum.request({ method: 'eth_accounts' });
  if (!Array.isArray(accounts)) return [];
  return accounts.map((addr) => getAddress(addr));
}

export async function getCurrentChainId() {
  if (!hasMetaMask()) return null;
  const hexChainId = await window.ethereum.request({ method: 'eth_chainId' });
  return Number.parseInt(hexChainId, 16);
}

export async function connectMetaMaskAccount() {
  if (!hasMetaMask()) {
    throw new Error(
      'MetaMask browser extension was not detected. Install MetaMask in your admin browser to sign blockchain transactions.'
    );
  }

  const accounts = await window.ethereum.request({
    method: 'eth_requestAccounts',
  });

  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error('No MetaMask account was selected.');
  }

  return getAddress(accounts[0]);
}

export async function ensureHardhatNetwork(expectedChainId = 31337) {
  if (!hasMetaMask()) {
    throw new Error('MetaMask browser extension is required.');
  }

  const targetChainId = Number(expectedChainId) || 31337;
  const currentChainId = await getCurrentChainId();
  if (currentChainId === targetChainId) {
    return targetChainId;
  }

  const hexChainId = `0x${targetChainId.toString(16)}`;

  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: hexChainId }],
    });
    return targetChainId;
  } catch (switchErr) {
    const switchCode = switchErr?.code ?? switchErr?.data?.originalError?.code;
    if (switchCode === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          {
            chainId: hexChainId,
            chainName: 'Hardhat Local (CampusLedger)',
            rpcUrls: ['http://127.0.0.1:8545'],
            nativeCurrency: {
              name: 'Ethereum',
              symbol: 'ETH',
              decimals: 18,
            },
          },
        ],
      });
      return targetChainId;
    }
    throw switchErr;
  }
}

export async function signChallengeMessage(message) {
  if (!hasMetaMask()) {
    throw new Error('MetaMask browser extension is required.');
  }
  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return signer.signMessage(message);
}

export async function sendRegistryTransaction({ address, abi, method, args }) {
  if (!hasMetaMask()) {
    throw new Error('MetaMask browser extension is required.');
  }
  if (!address || !Array.isArray(abi) || abi.length === 0) {
    throw new Error(
      'CampusLedgerRegistry smart contract is not configured. Deploy it to your local Hardhat node first.'
    );
  }

  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  const contract = new Contract(address, abi, signer);

  if (typeof contract[method] !== 'function') {
    throw new Error(`Contract method "${method}" is unavailable in the loaded ABI.`);
  }

  const tx = await contract[method](...args);
  const receipt = await tx.wait();

  if (!receipt || receipt.status !== 1) {
    throw new Error('Blockchain transaction reverted before confirmation.');
  }

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
  };
}
