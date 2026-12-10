# CampusLedger — Tamper-Evident Campus Lost & Found Verification

CampusLedger is a single-campus Lost & Found management web application that pairs a practical, zero-crypto everyday workflow for students and faculty with a tamper-evident Ethereum/Hardhat smart contract registry (`CampusLedgerRegistry.sol`) managed exclusively by authorized Campus Administrators.

Personal data and private ownership proof stay strictly off-chain in SQLite, while SHA-256 item fingerprints, salted decision commitments, handover hashes, and status transitions are anchored on-chain and publicly verifiable via QR codes without requiring login or MetaMask.

---

## Table of Contents

1. [Core Principles & Features](#1-core-principles--features)
2. [Tech Stack](#2-tech-stack)
3. [System Architecture & Diagrams](#3-system-architecture--diagrams)
4. [Database Schema & ER Diagram](#4-database-schema--er-diagram)
5. [Smart Contract & Cryptographic Hashing](#5-smart-contract--cryptographic-hashing)
6. [Installation & Configuration](#6-installation--configuration)
7. [Running the Application & Local Blockchain](#7-running-the-application--local-blockchain)
8. [MetaMask Setup & Hardhat Reset Recovery](#8-metamask-setup--hardhat-reset-recovery)
9. [Safe Demo Accounts & Sample Data](#9-safe-demo-accounts--sample-data)
10. [API Reference Summary](#10-api-reference-summary)
11. [Security Measures](#11-security-measures)
12. [Automated Testing & Verification Results](#12-automated-testing--verification-results)
13. [Project Limitations & Future Scope](#13-project-limitations--future-scope)
14. [College Project Demonstration Sequence](#14-college-project-demonstration-sequence)

---

## 1. Core Principles & Features

- **Zero-Wallet Experience for Students & Faculty:** Students and faculty register/sign in with standard college credentials (JWT held in JS memory) to report lost or found items, search listings, submit private ownership claims, and receive notifications—never needing MetaMask or gas.
- **Authorized Registrar Blockchain Writes:** Only Campus Administrators (`admin`) connect MetaMask, pass a single-use cryptographic `personal_sign` wallet verification challenge, and sign on-chain transactions (`registerItem`, `approveClaim`, `recordClaimRejection`, `confirmHandover`, `closeItem`).
- **Off-Chain Privacy, On-Chain Integrity:** Names, college emails, campus IDs, phone numbers, internal desk notes, and private claim evidence images (`server/private_uploads`) never leave SQLite/server disk. Only neutral item codes (`LL-2026-0001`), SHA-256 `bytes32` fingerprints, and lifecycle states are stored on-chain.
- **Two-Phase Prepare → MetaMask Sign → Confirm Receipt Flow:** The Express backend never mutates SQLite on unverified client claims; it verifies the mined Hardhat transaction receipt (`status === 1`, target contract address, `from === adminWallet`, emitted event, `itemCode`, and exact `bytes32` hash) before persisting database state.
- **Public No-Login QR Verification & Tamper Detection:** Registered `FOUND` items generate unique QR tags pointing to `/verify/:itemCode`. Anyone can scan via live camera or photo upload (powered by `jsQR`) to compare a freshly recomputed off-chain SHA-256 fingerprint against the immutable smart contract record (`VERIFIED`, `MISMATCHED`, or `UNAVAILABLE`).

---

## 2. Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 19, React Router DOM 7, Tailwind CSS v4, Motion (`motion/react`), Lucide React | Mobile-responsive campus portal, subtle micro-animations (`prefers-reduced-motion` aware), admin console, and public QR verifier |
| **Client QR & Web3** | `jsqr`, `ethers` v6 (`BrowserProvider`, `Contract`) | Camera/photo QR decoding and MetaMask signing for admins |
| **Backend API** | Node.js, Express 4 (`server/index.js`), Vite 8 middleware | REST API, static/SPA serving, rate limiting, security headers |
| **Database & Storage** | SQLite (`better-sqlite3` WAL mode), `multer` | Off-chain relational data, public `/uploads`, private `/private_uploads` |
| **Auth & Crypto** | `bcryptjs` (12 rounds), `jsonwebtoken` (`HS256`), Node `crypto` | Password hashing, revocable JWTs, canonical SHA-256 fingerprints |
| **QR Generation** | `qrcode` | Printable PNG and data-URL verification QR tags |
| **Blockchain** | Solidity `0.8.24`, Hardhat `2.22.18`, Chai | Local EVM network (`Chain ID: 31337`) and `CampusLedgerRegistry` contract |

---

## 3. System Architecture & Diagrams

### System Architecture Diagram

```mermaid
flowchart TB
    subgraph Client["Browser Clients"]
        SF["Student / Faculty / Public Browser (No Wallet)"]
        AB["Campus Admin Browser + MetaMask"]
    end

    subgraph Server["Node.js + Express 4 Server (server/index.js)"]
        UI["React 19 SPA (Vite Dev / dist Static)"]
        API["REST API Routes (/api/auth, /items, /claims, /admin, /blockchain, /verify)"]
        MW["Security Middleware (JWT + jti Blocklist, RBAC, Rate Limiter, Magic-Byte Upload)"]
        BC["Blockchain Service (ethers.js JsonRpcProvider Receipt Verifier)"]
    end

    subgraph Storage["Off-Chain Persistence"]
        DB[("SQLite Database (WAL Mode, 9 Tables)")]
        PUB["Public Item Photos (server/uploads)"]
        PRIV["Private Claim Proof Images (server/private_uploads)"]
    end

    subgraph Chain["Local Ethereum-Compatible Blockchain (Hardhat :8545)"]
        SC["CampusLedgerRegistry.sol (Chain ID 31337)"]
    end

    SF -->|HTTPS/HTTP JSON + FormData| API
    AB -->|HTTPS/HTTP JSON + Auth Bearer| API
    AB -->|Sign Tx & personal_sign| SC
    UI --> API
    API --> MW
    MW --> DB
    MW --> PUB
    MW --> PRIV
    API --> BC
    BC -->|Read State & Verify Tx Receipts| SC
```

### Use-Case Diagram

```mermaid
flowchart LR
    Guest["Public Verifier (No Login)"]
    User["Student / Faculty"]
    Admin["Campus Administrator (MetaMask)"]

    subgraph CampusLedger["CampusLedger Campus System"]
        UC1(["Register & Sign In (Email/Password)"])
        UC2(["Submit Lost / Found Report & Photo"])
        UC3(["Edit Report While PENDING_REVIEW"])
        UC4(["Browse & Filter Campus Listings"])
        UC5(["Submit Private Ownership Claim & Proof"])
        UC6(["View Notifications & Claim Status"])
        UC7(["Review, Sanitize & Approve/Reject Reports"])
        UC8(["Verify Registrar Wallet (personal_sign)"])
        UC9(["Register Item Hash On-Chain"])
        UC10(["Review Private Evidence & Decide Claim On-Chain"])
        UC11(["Confirm Physical Desk Handover On-Chain"])
        UC12(["Scan QR Tag / Verify Item Fingerprint"])
        UC13(["Manage Campus User Accounts"])
    end

    User --> UC1
    User --> UC2
    User --> UC3
    User --> UC4
    User --> UC5
    User --> UC6
    User --> UC12

    Guest --> UC4
    Guest --> UC12

    Admin --> UC1
    Admin --> UC7
    Admin --> UC8
    Admin --> UC9
    Admin --> UC10
    Admin --> UC11
    Admin --> UC12
    Admin --> UC13
```

### End-to-End Lifecycle & Blockchain Workflow

```mermaid
sequenceDiagram
    actor Finder as Student / Faculty
    participant API as Express API + SQLite
    actor Admin as Campus Admin (MetaMask)
    participant Chain as CampusLedgerRegistry.sol
    actor Owner as Claimant
    actor Public as Public QR Scanner

    Finder->>API: POST /api/items (FOUND report + photo)
    API-->>Finder: 201 Created (PENDING_REVIEW, record_hash)

    Admin->>API: POST /api/blockchain/items/:code/prepare-register
    API-->>Admin: intentId, itemTypeIndex, recordHash
    Admin->>Chain: registerItem(itemCode, itemType, recordHash)
    Chain-->>Admin: Tx Receipt (ItemRegistered)
    Admin->>API: POST /api/blockchain/items/:code/confirm-register (txHash)
    API->>Chain: Verify receipt, sender, event & recordHash
    API-->>Admin: Status -> ACTIVE (on_chain_registered = 1)

    Owner->>API: POST /api/claims (private proof + private image)
    API-->>Owner: Claim PENDING (Item -> CLAIM_UNDER_REVIEW)

    Admin->>API: POST /api/blockchain/claims/:id/prepare-decision (APPROVE)
    API-->>Admin: salted decisionHash
    Admin->>Chain: approveClaim(itemCode, decisionHash)
    Chain-->>Admin: Tx Receipt (ClaimApproved)
    Admin->>API: POST /api/blockchain/claims/:id/confirm-decision
    API-->>Admin: Winning claim APPROVED; competing claims auto-REJECTED

    Admin->>API: POST /api/blockchain/handovers/prepare
    Admin->>Chain: confirmHandover(itemCode, handoverHash)
    Admin->>API: POST /api/blockchain/handovers/confirm
    API-->>Admin: Item locked -> HANDED_OVER

    Public->>API: GET /api/verify/:itemCode (No Auth / No Wallet)
    API->>Chain: getItem() + verifyItemHash(recomputedHash)
    API-->>Public: VERIFIED / MISMATCHED + non-personal history
```

---

## 4. Database Schema & ER Diagram

SQLite is initialized in [server/config/db.js](file:///home/manoj/Developer/lostandfound/server/config/db.js) with `journal_mode = WAL` and `foreign_keys = ON`.

### Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ ITEMS : "reports"
    USERS ||--o{ CLAIMS : "submits"
    USERS ||--o{ CLAIMS : "reviews"
    USERS ||--o{ WALLET_NONCES : "requests"
    USERS ||--o{ REVOKED_TOKENS : "revokes"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ HANDOVERS : "verifies_or_receives"
    USERS ||--o{ BLOCKCHAIN_TRANSACTIONS : "executes"
    USERS ||--o{ BLOCKCHAIN_INTENTS : "stages"

    ITEMS ||--o{ CLAIMS : "has"
    ITEMS ||--o| HANDOVERS : "completed_by"
    CLAIMS ||--o| HANDOVERS : "fulfilled_by"
    ITEMS ||--o{ BLOCKCHAIN_TRANSACTIONS : "logs"
    ITEMS ||--o{ BLOCKCHAIN_INTENTS : "stages_tx_for"

    USERS {
        int id PK
        text full_name
        text email UK
        text campus_id UK
        text department
        text phone
        text password_hash
        text role
        text wallet_address UK
        int wallet_verified
        int is_active
    }

    ITEMS {
        int id PK
        text item_code UK
        int reporter_id FK
        text report_type
        text title
        text category
        text description
        text location
        text date_occurred
        text image_path
        text image_sha256
        text status
        text admin_notes
        text record_hash
        text blockchain_tx_hash
        int on_chain_registered
    }

    CLAIMS {
        int id PK
        int item_id FK
        int claimant_id FK
        text proof_description
        text proof_image_path
        text status
        int reviewed_by FK
        text admin_notes
        text decision_salt
        text decision_hash
        text blockchain_tx_hash
    }

    HANDOVERS {
        int id PK
        int item_id FK
        int claim_id FK
        int verified_by_admin_id FK
        int recipient_id FK
        text handover_notes
        text handover_salt
        text handover_hash
        text blockchain_tx_hash
    }

    BLOCKCHAIN_TRANSACTIONS {
        int id PK
        text item_code FK
        text action
        text payload_hash
        text tx_hash UK
        int block_number
        int admin_user_id FK
        text actor_wallet
    }

    BLOCKCHAIN_INTENTS {
        int id PK
        text item_code FK
        int claim_id
        text action
        text payload_hash
        text salt
        text metadata_json
        int admin_user_id FK
    }

    WALLET_NONCES {
        int id PK
        int user_id FK
        text wallet_address
        text nonce UK
        text expires_at
        int used
    }

    REVOKED_TOKENS {
        text jti PK
        int user_id FK
        int expires_at
    }

    NOTIFICATIONS {
        int id PK
        int user_id FK
        text item_code
        text type
        text title
        text message
        int is_read
    }
```

### Table Summary

| Table | Purpose |
| :--- | :--- |
| `users` | Campus accounts (`student`, `faculty`, `admin`), bcrypt password hashes, activation flags, and verified admin registrar wallet addresses. |
| `items` | Lost/found reports (`LL-YYYY-NNNN`), public photo paths/digests, off-chain status, internal `admin_notes`, and canonical `record_hash`. |
| `claims` | Private ownership claims (`PENDING`, `APPROVED`, `REJECTED`), private proof image filenames, and salted `decision_hash`. Partial unique index `idx_claims_one_approved_per_item` enforces at most one `APPROVED` claim per item. |
| `handovers` | 1-to-1 terminal desk handover record linking an item, winning claim, verifying admin, recipient, notes, and salted `handover_hash`. |
| `blockchain_intents` | Temporary staged hashes/salts between `prepare-*` and `confirm-*` API calls so SQLite only updates after receipt verification. |
| `blockchain_transactions` | Immutable off-chain index of verified mined Hardhat transactions (`REGISTER`, `CLAIM_APPROVED`, `CLAIM_REJECTED`, `HANDED_OVER`, `CLOSED`). |
| `wallet_nonces` | Single-use 5-minute challenge nonces for MetaMask `personal_sign` verification. |
| `revoked_tokens` | Server-side JWT ID (`jti`) revocation store populated on `/api/auth/logout`. |
| `notifications` | In-app notifications for report review outcomes, claim submissions/decisions, and desk handover confirmations. |

---

## 5. Smart Contract & Cryptographic Hashing

The smart contract at [`blockchain/contracts/CampusLedgerRegistry.sol`](../blockchain/contracts/CampusLedgerRegistry.sol) implements a permissioned campus registry:

- **Registrar Governance:** Deployer becomes `superAdmin` and initial authorized registrar (`registrars[msg.sender] = true`). Only `superAdmin` may call `authorizeRegistrar`, `revokeRegistrar`, or `transferSuperAdmin`.
- **Lifecycle Functions (`onlyRegistrar`):**
  - `registerItem(itemCode, itemType, recordHash)` → `Registered (0)`
  - `recordClaimRejection(itemCode, decisionHash)` → keeps `Registered (0)`, appends `CLAIM_REJECTED` history entry
  - `approveClaim(itemCode, decisionHash)` → `ClaimApproved (1)`
  - `confirmHandover(itemCode, handoverHash)` → `HandedOver (2)` (terminal)
  - `closeItem(itemCode, reasonHash)` → `Closed (3)` (terminal)
- **Public Read Functions (No Gas / No Wallet):** `itemExists`, `getItem`, `getItemHistory`, `verifyItemHash`, `isAuthorizedRegistrar`.

### Backend-to-Blockchain Status Mapping

| SQLite Status | Smart Contract `ItemStatus` | On-Chain Write |
| :--- | :--- | :--- |
| `PENDING_REVIEW` / `REJECTED_REPORT` | *(Off-chain only)* | None |
| `ACTIVE` / `CLAIM_UNDER_REVIEW` | `Registered` (`0`) | `registerItem(...)` / `recordClaimRejection(...)` |
| `CLAIM_APPROVED` | `ClaimApproved` (`1`) | `approveClaim(...)` |
| `HANDED_OVER` | `HandedOver` (`2`, terminal) | `confirmHandover(...)` |
| `CLOSED` | `Closed` (`3`, terminal) | `closeItem(...)` |

### Privacy-Safe SHA-256 Fingerprints ([server/utils/hashHelper.js](file:///home/manoj/Developer/lostandfound/server/utils/hashHelper.js))

- **Public Item Fingerprint (`campus-ledger-v1`):** `SHA256(JSON.stringify(["campus-ledger-v1", ITEM_CODE, REPORT_TYPE, title, category, description, location, dateOccurred, imageSha256]))` — recomputable anytime during public QR verification.
- **Salted Decision/Handover/Closure Commitments (`campus-ledger-claim-v1`, `campus-ledger-handover-v1`, `campus-ledger-close-v1`):** Combined with a 16-byte random hex salt so on-chain hashes cannot be dictionary-attacked for claim IDs or outcomes.

---

## 6. Installation & Configuration

### Prerequisites

- **Node.js** `v20+` (verified on `v22.22.1`) and **npm**
- **MetaMask** browser extension (required **only** in the Campus Administrator browser)

### Fresh Installation Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Create your environment file:**
   ```bash
   cp .env.example .env
   ```
   Review `.env` and optionally set `JWT_SECRET` (at least 16 characters; if left blank, a strong random secret is generated in memory per server start).
3. **Compile the Solidity smart contract:**
   ```bash
   npm run chain:compile
   ```
4. **Initialize the SQLite database:**
   ```bash
   npm run db:init
   ```
5. **(Optional) Seed safe demo accounts and sample campus items:**
   ```bash
   npm run db:seed
   ```
   > **Note:** Skip `npm run db:seed` if you want to demonstrate the first-run **Claim Initial Campus Administrator Account** setup screen on `/login`.

---

## 7. Running the Application & Local Blockchain

### Development Mode (3 Terminals)

1. **Terminal 1 — Start local Hardhat JSON-RPC node (`http://127.0.0.1:8545`, Chain ID `31337`):**
   ```bash
   npm run chain:node
   ```
2. **Terminal 2 — Deploy `CampusLedgerRegistry` to the local node:**
   ```bash
   npm run chain:deploy
   ```
   This writes the contract address and ABI to `blockchain/deployments/localhost.json`.
   *(Optional)* To authorize an extra registrar wallet at deploy time:
   ```bash
   EXTRA_REGISTRAR_ADDRESS=0xYourSecondAdminWallet npm run chain:deploy
   ```
3. **Terminal 3 — Start the CampusLedger Express + Vite server (`http://localhost:3000`):**
   ```bash
   npm run dev
   ```

### Production Build & Run

```bash
npm run build
npm start
```

---

## 8. MetaMask Setup & Hardhat Reset Recovery

### Configuring MetaMask for Campus Admins

1. Open **MetaMask** → Network selector → **Add network** → **Add a network manually**:
   - **Network Name:** `Hardhat Local`
   - **New RPC URL:** `http://127.0.0.1:8545`
   - **Chain ID:** `31337`
   - **Currency Symbol:** `ETH`
   *(Clicking **Connect & Verify MetaMask** in CampusLedger's **Admin Registrar Wallet** modal also prompts MetaMask to add/switch to this network automatically.)*
2. Import Hardhat **Account #0** (the `superAdmin` contract deployer printed when `npm run chain:node` starts, address `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`) using the deterministic local test private key printed in Terminal 1.
   > **Security warning:** Hardhat Account #0's key is publicly known and strictly for **local `localhost:8545` development/demos only**. Never send real funds or use it on public networks.
3. Sign in to CampusLedger as **Admin**, open **Admin Registrar Wallet**, and click **Connect & Verify MetaMask** to sign the free one-time verification challenge.

### Recovery After Restarting `npm run chain:node`

Every restart of `npm run chain:node` resets the ephemeral local blockchain back to Block `#0`, leaving MetaMask with stale cached transaction nonces (**"Nonce too high"** / **"Invalid transaction nonce"**):

1. Re-deploy the smart contract:
   ```bash
   npm run chain:deploy
   ```
2. In **MetaMask**: open menu (`⋮`) → **Settings** → **Advanced** → **Clear activity tab data** (clears cached nonces only; preserves accounts).
3. Refresh the CampusLedger Admin page so it loads the new contract address from `/api/blockchain/config`.
4. If an item's transaction was mined before the server updated SQLite, click **Sync** on that item in **Review Reports** (`/admin/items`) to reconcile SQLite with live contract state.

---

## 9. Safe Demo Accounts & Sample Data

Running `npm run db:seed` populates local-only demonstration accounts (if not already present) and 4 sample campus items (if `items` is empty):

| Role | Email | Campus ID | Password | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Admin (Registrar)** | `admin@dbatu.ac.in` | `ADMIN-001` | `12345678` | Uses MetaMask for on-chain actions |
| **Student 1 (Reporter)** | `aarav@dbatu.ac.in` | `CS2026-101` | `12345678` | No wallet required |
| **Student 2 (Claimant)** | `maya@dbatu.ac.in` | `EC2026-204` | `12345678` | No wallet required |
| **Faculty** | `meera@dbatu.ac.in` | `FAC-305` | `12345678` | No wallet required |

> On `/login`, click any card under **Quick-Fill Demo Account** to populate the email and password in one click.

**Sample Items Created by `db:seed`:**
- `LL-<YEAR>-0001` (`FOUND`, `PENDING_REVIEW`): *Black Casio fx-991EX Scientific Calculator* — ready to anchor on-chain via MetaMask.
- `LL-<YEAR>-0002` (`FOUND`, `CLAIM_UNDER_REVIEW`): *Silver Sony WH-1000XM5 Wireless Headphones* — includes a `PENDING` private claim by Maya Nair (`EC2026-204`).
- `LL-<YEAR>-0003` (`LOST`, `ACTIVE`): *Blue Spiral Thermodynamics Lab Notebook*.
- `LL-<YEAR>-0004` (`FOUND`, `PENDING_REVIEW`): *Matte Black Insulated Steel Water Bottle*.

---

## 10. API Reference Summary

| Group | Endpoints | Access |
| :--- | :--- | :--- |
| **Auth** | `GET /api/auth/setup-status`, `POST /api/auth/admin-setup`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Public / Auth |
| **Items** | `GET /api/items`, `GET /api/items/categories`, `GET /api/items/:identifier`, `GET /api/items/my/reports`, `POST /api/items`, `PATCH /api/items/:identifier` | Public Read / Auth Write |
| **Claims** | `GET /api/claims/mine`, `POST /api/claims`, `GET /api/claims/:id/proof-image` | Auth (Proof image: Claimant or Admin) |
| **Notifications** | `GET /api/notifications`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read` | Auth |
| **Admin** | `GET /api/admin/overview`, `GET /api/admin/items`, `PATCH /api/admin/items/:identifier/review`, `GET /api/admin/claims`, `PATCH /api/admin/claims/:id/review`, `POST/GET /api/admin/handovers`, `GET /api/admin/users`, `PATCH /api/admin/users/:id/status` | `admin` Role |
| **Blockchain** | `GET /api/blockchain/config` (Public), `GET /api/blockchain/activity`, `POST /api/blockchain/wallet/challenge`, `POST /api/blockchain/wallet/verify`, `DELETE /api/blockchain/wallet`, `POST /api/blockchain/items/:itemCode/prepare-register\|confirm-register\|prepare-close\|confirm-close\|sync`, `POST /api/blockchain/claims/:claimId/prepare-decision\|confirm-decision`, `POST /api/blockchain/handovers/prepare\|confirm` | `admin` Role + Verified Wallet |
| **Public Verify** | `GET /api/verify/:itemCode`, `GET /api/verify/:itemCode/qr` (`?format=png` supported) | Public (No Auth / No Wallet) |

---

## 11. Security Measures

- **Session & Auth Hardening:** JWT tokens (`HS256`) are stored strictly in JS memory (`src/services/api.js`) to prevent `localStorage` XSS theft; `/api/auth/logout` revokes `jti` server-side in `revoked_tokens`; deactivated users (`is_active = 0`) are rejected immediately on every request.
- **Role & Ownership Guards:** `requireRoles('admin')` protects `/api/admin/*` and `/api/blockchain/*` write endpoints; reporters cannot claim their own found items; `adminNotes` and reporter details are stripped from public item responses.
- **Upload Security:** `multer` enforces 5 MB size limit, single-file uploads, MIME filtering (`image/jpeg`, `image/png`, `image/webp`), **binary magic-byte signature verification** (`hasValidImageSignature`), random 32-hex filenames, strict path confinement, and `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff` headers. Private claim proof images live outside `/uploads` in `server/private_uploads` and are served only to the claimant or an admin with `Cache-Control: private, no-store`.
- **SQL Injection & Input Validation:** All queries use parameterized prepared statements (`better-sqlite3`), `LIKE` wildcards (`%`, `_`, `\`) are escaped via `escapeLikePattern`, calendar dates are strictly validated (`isValidIsoDate` rejects impossible dates like `2026-02-31`), and Express rate limiters cap `/api` (`150` req / 15 min) and auth routes (`25` req / 15 min).
- **On-Chain Integrity Lock:** Items with `on_chain_registered = 1` cannot be edited via `PATCH /api/items/:identifier` or transitioned via off-chain `/api/admin/*` routes (`409 Conflict`).

---

## 12. Automated Testing & Verification Results

Run the full test suite anytime with:

```bash
npm run test:all && npm run lint && npm run build
```

| Suite | Command | Verified Result |
| :--- | :--- | :--- |
| **Smart Contract Unit Tests** | `npm run chain:test` | **13 passing** (Access control, duplicate prevention, lifecycle state machine, read-only hash check) |
| **API & Workflow Tests** | `npm run test:api` | **13/13 scenarios passing** (Auth, edits, search filters, multi-claim auto-rejection, handovers, notifications) |
| **Blockchain Integration Tests** | `npm run test:blockchain` | **8/8 passes** (Live Hardhat node, MetaMask signature verification, fake tx rejection, idempotency, sync recovery, `closeItem`) |
| **QR & Tamper Verification Tests** | `npm run test:qr` | **5/5 passes** (QR PNG generation + `jsQR` decode, privacy audit, live SQLite tamper `MISMATCHED`, offline `UNAVAILABLE`) |
| **Security & Regression Tests** | `npm run test:security` | **5/5 groups passing** (RBAC, upload magic-bytes, SQLi/LIKE escaping, private proof access, `txHash` replay guard) |
| **TypeScript & Production Build** | `npm run lint && npm run build` | `tsc --noEmit` exits `0`; `vite build` bundles `dist/` cleanly |
| **Responsive Headless Browser Audit** | Chromium E2E across `320px`, `375px`, `390px`, `430px`, `768px`, and `1280px` | **0 console/page errors, 0 HTTP 5xx, 0px horizontal overflow**, verified drawer/modal/dropdown animations, and `prefers-reduced-motion` support |

> **Step-by-step manual QA walkthrough:** See [`TESTING_GUIDE.md`](../TESTING_GUIDE.md) for a complete hands-on test flow covering registration, admin MetaMask verification, claims, handovers, QR scanning, and tamper detection.

---

## 13. Project Limitations & Future Scope

- **Local Ephemeral Blockchain:** Hardhat's local node resets state on restart. Production deployment would target a persistent EVM testnet/consortium chain (e.g., Sepolia or Hyperledger Besu) with persisted RPC keys.
- **In-Memory Session Persistence:** Because JWTs are stored strictly in JS memory (avoiding `localStorage` exposure), a full browser refresh signs the user out. Production deployments can add `HttpOnly; SameSite=Strict` refresh cookies.
- **Manual Physical Desk Verification:** Physical handover still relies on Campus Security Desk staff checking a physical college ID card before triggering `confirmHandover`.
- **No External Email/SMS Gateway:** Notifications are currently delivered in-app via SQLite (`notifications` table).
- **Single-Campus Scope:** Designed for one campus office; multi-campus tenancy would require campus/organization scoping on tables and contract keys.

---

## 14. College Project Demonstration Sequence

Follow this step-by-step sequence during live evaluation:

1. **Pre-Demo Startup (Before Presenting):**
   - Terminal 1: `npm run chain:node`
   - Terminal 2: `npm run chain:deploy`
   - Initialize & seed clean data: `rm -f server/data/campus-ledger.db* && npm run db:init && npm run db:seed`
   - Terminal 3: `npm run dev`
   - Open `http://localhost:3000` in the presenter browser (with MetaMask unlocked on `Hardhat Local` Account #0).
2. **Step 1 — Public Landing & Unified Lifecycle (`/`):**
   - Show the problem statement, wallet-free student/faculty flow, and the off-chain vs. on-chain lifecycle table.
3. **Step 2 — Student Report Without MetaMask (`aarav@dbatu.ac.in`):**
   - Sign in as Student 1 (click **Student 1** in Quick-Fill on `/login`), open `/report`, submit a new **Found** item (e.g., with a photo), and show it enters `PENDING_REVIEW` with a computed SHA-256 `recordHash`.
4. **Step 3 — Admin Wallet Verification & On-Chain Registration (`admin@dbatu.ac.in`):**
   - Sign in as Admin, open **Admin Registrar Wallet**, click **Connect & Verify MetaMask**, and sign the free `personal_sign` challenge.
   - Go to **Review Reports** (`/admin/items`), click **Register On-Chain** on `LL-2026-0001` (or the newly submitted item), confirm the MetaMask transaction, and show the real transaction hash, block number, and generated **QR Tag** (`ItemQrCard`).
5. **Step 4 — Private Ownership Claim (`maya@dbatu.ac.in`):**
   - Sign in as Student 2, browse `/items`, open the anchored Found item, submit a private ownership claim with a proof image, and show that public `/verify/:itemCode` never exposes private proof or claimant PII.
6. **Step 5 — Claim Approval & Physical Handover On-Chain (`admin@dbatu.ac.in`):**
   - Sign back in as Admin → **Ownership Claims** (`/admin/claims`), inspect the private proof image, click **Approve On-Chain** (signs via MetaMask), then enter desk ID verification notes and click **Confirm Handover On-Chain** (locks terminal `HANDED_OVER` state).
7. **Step 6 — Public No-Login QR Verification & Live Tamper Detection (`/verify`):**
   - Sign out completely (or open an incognito window with **no login and no MetaMask**).
   - Scan the downloaded QR PNG via **Scan QR → Scan from Photo / Image** on `/verify` → observe **STATE: VERIFIED** with matching SHA-256 fingerprints and full blockchain history.
   - *(Optional Tamper Demo)* Modify the item title directly in SQLite (`sqlite3 server/data/campus-ledger.db "UPDATE items SET title='Tampered Item' WHERE item_code='LL-2026-0001';"`), click **Re-Verify**, and show CampusLedger immediately flags **STATE: MISMATCHED** (`Tamper alert`).
8. **Step 7 — Show Automated Test Verification:**
   - Run `npm run test:all` in terminal to demonstrate all 5 automated test suites passing end-to-end.
