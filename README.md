# LostLink

**Campus Lost & Found with tamper-evident blockchain accountability — without forcing students to touch a crypto wallet.**

LostLink pairs a familiar campus web app for students and faculty with an immutable Ethereum/Hardhat smart contract (`LostLinkRegistry.sol`) operated solely by authorized Campus Administrators. Personal data and private ownership proofs stay strictly off-chain in SQLite, while SHA-256 item fingerprints, claim decisions, and physical handovers are anchored on-chain and publicly verifiable via QR code.

---

## Why LostLink?

Traditional campus lost-and-found spreadsheets or portals are easy to tamper with, while pure Web3 apps fail in real college environments because students don't want to install MetaMask or pay gas fees just to report a lost calculator.

**LostLink bridges both worlds:**
- **Students & Faculty:** Sign in with a normal college email and password — **no MetaMask, no tokens, no gas fees**.
- **Campus Administrators:** Connect **MetaMask** to sign tamper-evident item registrations, claim approvals/rejections, and confirmed desk handovers on-chain.
- **Anyone on Campus:** Scan an item's **QR tag** (with no login or wallet required) to check whether the database record still matches its immutable on-chain SHA-256 fingerprint.

---

## How It Works

```text
  Student / Faculty                  Campus Admin (+ MetaMask)              Public Verifier (No Login)
         │                                      │                                      │
         ├─► Submit Lost / Found Report         │                                      │
         │   (Stored off-chain in SQLite)       │                                      │
         │                                      ├─► Review & Register On-Chain         │
         │                                      │   (Anchors SHA-256 hash + generates QR)
         │                                      │                                      │
         ├─► Submit Private Ownership Claim     │                                      │
         │   (Proof image stays private)        ├─► Approve Claim & Confirm Handover   │
         │                                      │   (Salted commitments locked on-chain)
         │                                      │                                      │
         │                                      │           Scan QR Tag / Enter Code ◄─┤
         │                                      │           Live SHA-256 check: VERIFIED / MISMATCHED
```

---

## Key Features

- **Zero-Wallet Student & Faculty Flow:** Standard JWT-authenticated portal to report items, search listings, submit private claims, and receive status notifications.
- **Privacy-First Architecture (Zero PII On-Chain):** Names, college emails, campus IDs, and private ownership evidence never touch the blockchain. Only neutral item codes (`LL-2026-0001`), statuses, timestamps, and `bytes32` SHA-256 hashes go on-chain.
- **Two-Phase Blockchain Sync:** The Express backend verifies every mined MetaMask transaction receipt against the live Hardhat node before updating SQLite.
- **Built-In QR Tagging & Tamper Detection:** Every registered `FOUND` item gets a printable QR code. Scanning it on `/verify` (via phone camera or uploaded image) recomputes the item's live SHA-256 hash and compares it against the smart contract — flagging any unauthorized SQLite edit immediately as **`MISMATCHED`**.
- **Hardened & Responsive UI:** Magic-byte upload validation, SQLite prepared statements, rate limiting, revocable in-memory JWTs, and a mobile-ready interface (`320px` to desktop) with subtle `prefers-reduced-motion` micro-animations.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router 7, Tailwind CSS v4, Motion (`motion/react`), Lucide Icons |
| **Web3 & QR** | Solidity `0.8.24`, Hardhat, `ethers.js` v6, MetaMask, `qrcode`, `jsqr` |
| **Backend & DB** | Node.js, Express 4, SQLite (`better-sqlite3` WAL mode), `multer`, `bcryptjs`, `jsonwebtoken` |

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js** `v18+` and `npm`
- **MetaMask** browser extension *(only needed for Admin on-chain actions)*

### 1. Install & Configure
```bash
npm install
cp .env.example .env
npm run db:init
npm run db:seed
npm run chain:compile
```

### 2. Run in 3 Terminals
- **Terminal 1 — Start local Hardhat blockchain (`127.0.0.1:8545`, Chain ID `31337`):**
  ```bash
  npm run chain:node
  ```
- **Terminal 2 — Deploy `LostLinkRegistry.sol`:**
  ```bash
  npm run chain:deploy
  ```
- **Terminal 3 — Start LostLink (Frontend + Express API at `http://localhost:3000`):**
  ```bash
  npm run dev
  ```

> **MetaMask tip:** In MetaMask, add `Hardhat Local` (`http://127.0.0.1:8545`, Chain ID `31337`, Currency `ETH`) and import Hardhat Account #0 from Terminal 1. If you restart `chain:node`, re-run `npm run chain:deploy` and clear MetaMask activity tab data (**Settings → Advanced → Clear activity tab data**).

---

## Demo Accounts (`npm run db:seed`)

All seeded accounts appear as 1-click **Quick-Fill** cards on `/login`:

| Role | Email | Password | Wallet Needed? |
| :--- | :--- | :--- | :--- |
| **Admin (Registrar)** | `admin@dbatu.ac.in` | `12345678` | Yes (MetaMask) |
| **Student 1 (Reporter)** | `aarav@dbatu.ac.in` | `12345678` | No |
| **Student 2 (Claimant)** | `maya@dbatu.ac.in` | `12345678` | No |
| **Faculty** | `meera@dbatu.ac.in` | `12345678` | No |

---

## Run Tests

```bash
npm run test:all && npm run lint && npm run build
```

Includes **13** smart contract unit tests (`chain:test`), **13** API workflow tests (`test:api`), **8** blockchain integration checks (`test:blockchain`), **5** QR & tamper verification tests (`test:qr`), and **5** security test suites (`test:security`).

---

## More Documentation

- **Full Technical Reference:** [`docs/PROJECT_DOCUMENTATION.md`](docs/PROJECT_DOCUMENTATION.md) — System architecture, use-case & ER diagrams, SQLite schema, smart contract deep dive, API reference, security controls, and viva demo script.
- **Hands-On Testing Guide:** [`TESTING_GUIDE.md`](TESTING_GUIDE.md) — Step-by-step walkthrough to test every feature from login to QR tamper detection.
