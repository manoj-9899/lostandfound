# CampusLedger Smart Contract (`CampusLedgerRegistry.sol`)

This directory contains the standalone Solidity smart contract, Hardhat configuration, deployment script, and unit tests for **CampusLedger**.

## Privacy & Access Control Model

- **Authorized Registrars Only:** Only wallet addresses authorized as campus registrars (starting with the deployer `superAdmin`) can register items, record claim approvals/rejections, confirm handovers, or close items.
- **No Wallet Required for Students & Faculty:** Ordinary campus users interact only with the web app and Express backend; they never sign blockchain transactions.
- **Zero Personal Data On-Chain:** Names, college emails, roll numbers, phone numbers, and private ownership claim descriptions/images stay strictly off-chain in SQLite. Only neutral item codes (`LL-2026-0001`), SHA-256 `bytes32` fingerprints, status enums, wallet addresses, and timestamps are written on-chain.

## Backend-to-Blockchain Status Mapping

| SQLite Backend Status | Smart Contract `ItemStatus` | On-Chain Write Function |
| :--- | :--- | :--- |
| `PENDING_REVIEW` / `REJECTED_REPORT` | *(Off-chain only)* | None |
| `ACTIVE` / `CLAIM_UNDER_REVIEW` | `Registered` (`0`) | `registerItem(...)` / `recordClaimRejection(...)` |
| `CLAIM_APPROVED` | `ClaimApproved` (`1`) | `approveClaim(...)` |
| `HANDED_OVER` | `HandedOver` (`2`, terminal) | `confirmHandover(...)` |
| `CLOSED` | `Closed` (`3`, terminal) | `closeItem(...)` |

## Commands

Run all commands from the project root:

1. **Compile the smart contract:**
   ```bash
   npm run chain:compile
   ```

2. **Run automated smart contract tests:**
   ```bash
   npm run chain:test
   ```

3. **Start a local Ethereum-compatible Hardhat blockchain (Terminal 1):**
   ```bash
   npm run chain:node
   ```
   This starts a local JSON-RPC node at `http://127.0.0.1:8545` (`Chain ID: 31337`) with 20 pre-funded test accounts.

4. **Deploy `CampusLedgerRegistry` to your local Hardhat node (Terminal 2):**
   ```bash
   npm run chain:deploy
   ```
   Deployment output (contract address, chain ID, deployer address, and ABI) is written to `blockchain/deployments/localhost.json`.

   *(Optional)* To automatically authorize a second registrar wallet during deployment:
   ```bash
   EXTRA_REGISTRAR_ADDRESS=0xYourSecondAdminWallet npm run chain:deploy
   ```

## Local Hardhat Reset & MetaMask Recovery Guide

Every time you stop and restart `npm run chain:node`, Hardhat resets its local blockchain back to Block `#0`. If MetaMask was previously connected to that local network, MetaMask may still remember old transaction nonces and reject new transactions with errors like **"Nonce too high"** or **"Invalid transaction nonce"**.

Follow these 3 quick steps after any local Hardhat node restart:

1. **Re-deploy the contract:**
   ```bash
   npm run chain:deploy
   ```
2. **Clear MetaMask local activity / nonce cache:**
   - Open **MetaMask** and ensure the **Hardhat Local** network (`http://127.0.0.1:8545`, Chain ID `31337`) is selected.
   - Click the top-right menu (`⋮`) → **Settings** → **Advanced**.
   - Click **Clear activity tab data** (this clears cached nonces only—it never deletes your accounts or keys).
3. **Refresh the CampusLedger Admin page** so it picks up the newly deployed contract address.
