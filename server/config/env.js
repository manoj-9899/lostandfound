import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

// Use process.env.JWT_SECRET when provided; otherwise generate a strong
// per-process random secret in memory so no secret is ever hardcoded.
const runtimeJwtSecret =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  jwtSecret: runtimeJwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  dbPath: path.resolve(
    process.cwd(),
    process.env.SQLITE_DB_PATH || 'server/data/campus-ledger.db'
  ),
  uploadsDir: path.resolve(
    process.cwd(),
    process.env.UPLOADS_DIR || 'server/uploads'
  ),
  privateUploadsDir: path.resolve(
    process.cwd(),
    process.env.PRIVATE_UPLOADS_DIR || 'server/private_uploads'
  ),
  adminBootstrap: {
    email: process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase() || '',
    password: process.env.ADMIN_BOOTSTRAP_PASSWORD || '',
    fullName: process.env.ADMIN_BOOTSTRAP_NAME?.trim() || 'Campus Administrator',
    campusId: process.env.ADMIN_BOOTSTRAP_CAMPUS_ID?.trim() || 'ADMIN-001',
  },
  blockchain: {
    rpcUrl: process.env.HARDHAT_RPC_URL?.trim() || 'http://127.0.0.1:8545',
    chainId: Number(process.env.BLOCKCHAIN_CHAIN_ID) || 31337,
    contractAddressOverride: process.env.CONTRACT_ADDRESS?.trim() || '',
    deploymentFile: path.resolve(
      process.cwd(),
      'blockchain/deployments/localhost.json'
    ),
    artifactFile: path.resolve(
      process.cwd(),
      'blockchain/artifacts/contracts/CampusLedgerRegistry.sol/CampusLedgerRegistry.json'
    ),
  },
};
