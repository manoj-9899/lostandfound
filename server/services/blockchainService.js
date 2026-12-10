import fs from 'node:fs';
import { ethers } from 'ethers';
import { env } from '../config/env.js';

const TX_HASH_REGEX = /^0x[a-fA-F0-9]{64}$/;

export const CHAIN_STATUS_NAMES = [
  'Registered',
  'ClaimApproved',
  'HandedOver',
  'Closed',
];

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Loads the deployed CampusLedgerRegistry address and ABI from
 * blockchain/deployments/localhost.json (or CONTRACT_ADDRESS + compiled artifact).
 */
export function getContractConfig() {
  const deployment = readJsonIfExists(env.blockchain.deploymentFile);
  const artifact = readJsonIfExists(env.blockchain.artifactFile);

  const address =
    env.blockchain.contractAddressOverride || deployment?.address || '';
  const abi = deployment?.abi || artifact?.abi || [];
  const chainId = deployment?.chainId || env.blockchain.chainId;

  return {
    contractName: 'CampusLedgerRegistry',
    address: ethers.isAddress(address) ? ethers.getAddress(address) : '',
    abi,
    chainId,
    rpcUrl: env.blockchain.rpcUrl,
  };
}

export function getProvider() {
  const config = getContractConfig();
  const network = ethers.Network.from(Number(config.chainId) || 31337);
  return new ethers.JsonRpcProvider(config.rpcUrl, network, {
    staticNetwork: network,
  });
}

export function getReadOnlyContract(providerOverride = null) {
  const config = getContractConfig();
  if (!config.address || !config.abi.length) {
    const err = new Error(
      'CampusLedgerRegistry contract is not deployed locally yet. Run "npm run chain:node" and "npm run chain:deploy".'
    );
    err.statusCode = 503;
    throw err;
  }

  const provider = providerOverride || getProvider();
  return {
    contract: new ethers.Contract(config.address, config.abi, provider),
    provider,
    config,
  };
}

/**
 * Probes the local Hardhat RPC node and verifies contract bytecode exists at the configured address.
 */
export async function getBlockchainStatus() {
  const config = getContractConfig();
  const base = {
    contractName: config.contractName,
    contractAddress: config.address,
    chainId: config.chainId,
    abi: config.abi,
    nodeConnected: false,
    contractDeployed: false,
    blockNumber: null,
    totalRegisteredItems: null,
  };

  try {
    const provider = getProvider();
    const [network, blockNumber] = await Promise.all([
      provider.getNetwork(),
      provider.getBlockNumber(),
    ]);

    base.nodeConnected = true;
    base.chainId = Number(network.chainId);
    base.blockNumber = blockNumber;

    if (config.address && config.abi.length > 0) {
      const code = await provider.getCode(config.address);
      if (code && code !== '0x') {
        base.contractDeployed = true;
        const contract = new ethers.Contract(config.address, config.abi, provider);
        const total = await contract.totalRegisteredItems();
        base.totalRegisteredItems = Number(total);
      }
    }
  } catch {
    // Hardhat node is offline or unreachable; return honest disconnected status.
  }

  return base;
}

export async function isAuthorizedRegistrarOnChain(walletAddress) {
  if (!ethers.isAddress(walletAddress)) return false;
  const { contract, provider, config } = getReadOnlyContract();

  const code = await provider.getCode(config.address);
  if (!code || code === '0x') {
    const err = new Error(
      'No contract found at the configured address. Re-run "npm run chain:deploy" after restarting Hardhat.'
    );
    err.statusCode = 503;
    throw err;
  }

  return Boolean(await contract.isAuthorizedRegistrar(ethers.getAddress(walletAddress)));
}

/**
 * Builds the deterministic human-readable message signed by an admin in MetaMask
 * to cryptographically prove ownership of their registrar wallet.
 */
export function buildWalletChallengeMessage({ userId, walletAddress, nonce, chainId }) {
  return [
    'CampusLedger Campus Admin Wallet Verification',
    `Admin User ID: ${userId}`,
    `Registrar Wallet: ${ethers.getAddress(walletAddress)}`,
    `Chain ID: ${chainId}`,
    `Nonce: ${nonce}`,
    'Signing this message is free and proves you control this registrar wallet.',
  ].join('\n');
}

export function recoverSignerAddress(message, signature) {
  try {
    return ethers.getAddress(ethers.verifyMessage(message, signature));
  } catch {
    return null;
  }
}

/**
 * Independently verifies a real transaction receipt against the local Hardhat node
 * before the backend updates SQLite.
 */
export async function verifyContractTransactionReceipt({
  txHash,
  expectedFrom,
  expectedEventName,
  expectedItemCode,
  expectedHashField,
  expectedHashValue,
}) {
  if (typeof txHash !== 'string' || !TX_HASH_REGEX.test(txHash.trim())) {
    const err = new Error('Invalid transaction hash format.');
    err.statusCode = 400;
    throw err;
  }

  const normalizedTxHash = txHash.trim();
  const { provider, config } = getReadOnlyContract();

  let receipt;
  try {
    receipt = await provider.getTransactionReceipt(normalizedTxHash);
  } catch {
    const err = new Error(
      'Unable to reach the local Hardhat node to verify this transaction receipt.'
    );
    err.statusCode = 503;
    throw err;
  }

  if (!receipt) {
    const err = new Error(
      'Transaction receipt not found yet on the local blockchain. Wait for confirmation and retry.'
    );
    err.statusCode = 409;
    throw err;
  }

  if (receipt.status !== 1) {
    const err = new Error(
      'Blockchain transaction failed or reverted on-chain. Database was not modified.'
    );
    err.statusCode = 400;
    throw err;
  }

  if (!receipt.to || ethers.getAddress(receipt.to) !== config.address) {
    const err = new Error(
      'Transaction target address does not match the deployed CampusLedgerRegistry contract.'
    );
    err.statusCode = 400;
    throw err;
  }

  const actualFrom = ethers.getAddress(receipt.from);
  if (expectedFrom && actualFrom !== ethers.getAddress(expectedFrom)) {
    const err = new Error(
      'Transaction was not signed by your verified administrator registrar wallet.'
    );
    err.statusCode = 403;
    throw err;
  }

  const iface = new ethers.Interface(config.abi);
  let matchedEvent = null;

  for (const log of receipt.logs) {
    if (ethers.getAddress(log.address) !== config.address) continue;
    try {
      const parsed = iface.parseLog(log);
      if (parsed && parsed.name === expectedEventName) {
        matchedEvent = parsed;
        break;
      }
    } catch {
      // Ignore unrelated logs
    }
  }

  if (!matchedEvent) {
    const err = new Error(
      `Expected contract event "${expectedEventName}" was not emitted by this transaction.`
    );
    err.statusCode = 400;
    throw err;
  }

  if (
    expectedItemCode &&
    String(matchedEvent.args.itemCode || '').toUpperCase() !==
      String(expectedItemCode).toUpperCase()
  ) {
    const err = new Error('Transaction event itemCode does not match the target item.');
    err.statusCode = 400;
    throw err;
  }

  if (expectedHashField && expectedHashValue) {
    const actualHash = String(matchedEvent.args[expectedHashField] || '').toLowerCase();
    if (actualHash !== String(expectedHashValue).toLowerCase()) {
      const err = new Error(
        'Transaction event fingerprint hash does not match the prepared database payload.'
      );
      err.statusCode = 400;
      throw err;
    }
  }

  return {
    txHash: receipt.hash,
    blockNumber: Number(receipt.blockNumber),
    actorWallet: actualFrom,
    eventArgs: matchedEvent.args,
  };
}

/**
 * Reads an item's live on-chain record and full history from Hardhat.
 */
export async function readOnChainItem(itemCode) {
  const { contract } = getReadOnlyContract();
  const exists = await contract.itemExists(itemCode);
  if (!exists) {
    return { exists: false, item: null, history: [] };
  }

  const [record, rawHistory] = await Promise.all([
    contract.getItem(itemCode),
    contract.getItemHistory(itemCode),
  ]);

  return {
    exists: true,
    item: {
      itemCode: record.itemCode,
      itemType: Number(record.itemType) === 0 ? 'LOST' : 'FOUND',
      statusIndex: Number(record.status),
      status: CHAIN_STATUS_NAMES[Number(record.status)] || 'Unknown',
      recordHash: record.recordHash,
      latestDecisionHash: record.latestDecisionHash,
      handoverHash: record.handoverHash,
      registeredBy: record.registeredBy,
      lastUpdatedBy: record.lastUpdatedBy,
      registeredAt: Number(record.registeredAt),
      updatedAt: Number(record.updatedAt),
      handedOverAt: Number(record.handedOverAt),
    },
    history: rawHistory.map((entry) => ({
      action: entry.action,
      resultingStatus:
        CHAIN_STATUS_NAMES[Number(entry.resultingStatus)] || 'Unknown',
      payloadHash: entry.payloadHash,
      actor: entry.actor,
      timestamp: Number(entry.timestamp),
    })),
  };
}
