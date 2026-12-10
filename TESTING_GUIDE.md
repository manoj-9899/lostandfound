# CampusLedger — Complete Step-by-Step Testing Guide

Follow this checklist in order to test every feature, role, blockchain transaction, QR scan, and security guard in **CampusLedger**.

---

## 0. Start the System (3 Terminals)

Run these commands from the project root (`/home/manoj/Developer/lostandfound`):

1. **Terminal 1 — Start the local Hardhat blockchain:**
   ```bash
   npm run chain:node
   ```
   Keep this terminal open. Note **Account #0** (`0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`) and its private key printed in the output.

2. **Terminal 2 — Deploy the smart contract & seed clean demo data:**
   ```bash
   npm run chain:deploy
   rm -f server/data/campus-ledger.db*
   npm run db:init
   npm run db:seed
   ```

3. **Terminal 3 — Start the CampusLedger web server (`http://localhost:3000`):**
   ```bash
   npm run dev
   ```

4. **One-Time MetaMask Setup (Admin Browser Only):**
   - Open MetaMask → **Add a network manually**:
     - **Network Name:** `Hardhat Local`
     - **RPC URL:** `http://127.0.0.1:8545`
     - **Chain ID:** `31337`
     - **Currency Symbol:** `ETH`
   - Import **Account #0** using the private key from Terminal 1.
   - *(If you ever restart Terminal 1 later: re-run `npm run chain:deploy`, then in MetaMask open `⋮` → **Settings → Advanced → Clear activity tab data**, and refresh the browser.)*

---

## Demo Accounts Quick Reference

| Role | Email | Password | Needs MetaMask? |
| :--- | :--- | :--- | :--- |
| **Admin (Registrar)** | `admin@dbatu.ac.in` | `12345678` | **Yes** |
| **Student 1 (Reporter)** | `aarav@dbatu.ac.in` | `12345678` | No |
| **Student 2 (Claimant)** | `maya@dbatu.ac.in` | `12345678` | No |
| **Faculty** | `meera@dbatu.ac.in` | `12345678` | No |

> On `/login`, you can click any role card under **Quick-Fill Demo Account** to auto-fill email and password in one click.

---

## Part 1: Student Reporting & Editing (No MetaMask)

1. Open `http://localhost:3000` and click **Sign In** (top right) → `/login`.
2. Click **Student 1** (`aarav@dbatu.ac.in`) in **Quick-Fill Demo Account**, optionally click the **eye icon** to verify `12345678`, and click **Sign In**.
   - **Expected:** Redirects to `/dashboard` showing Student 1's stats, notifications, and submitted reports.
3. Click **Report Item** in the left sidebar (`/report`).
4. Select **I Found an Item**, fill in:
   - **Item Title:** `Black Leather Wallet`
   - **Category:** `Keys & Wallets`
   - **Campus Location:** `Main Canteen Table 5`
   - **Public Description:** `Black bifold wallet found on table near billing counter.`
   - **Optional Photo:** Upload any small `.jpg`, `.png`, or `.webp` image.
5. Click **Submit Item Report**.
   - **Expected:** Green confirmation banner with a new item code (e.g., `LL-2026-0005`), status `PENDING_REVIEW`, and a computed `SHA-256 Record Hash`.
6. Click **View or Edit Submitted Report** → click **Edit Report** → update the location to `Main Canteen Counter` → click **Save Changes**.
   - **Expected:** Message `Report updated and SHA-256 record hash recalculated.`
7. **Security Check (RBAC):** Manually visit `http://localhost:3000/admin` while signed in as Student 1 (or use browser back/address bar — note hard reload clears memory JWT so sign in again if reloaded).
   - **Expected:** Shows **Administrator Access Required** (`AdminRoleGate`), blocking student access.

---

## Part 2: Admin Wallet Verification & On-Chain Registration

1. Click **Sign Out** in the sidebar.
2. On `/login`, click **Admin** (`admin@dbatu.ac.in`) → click **Sign In**.
   - **Expected:** Redirects to `/admin` (**Admin Overview**).
3. Click **Admin Registrar Wallet** (top right) → click **Connect & Verify MetaMask**.
   - Approve MetaMask account connection, switch to `Hardhat Local (31337)` if prompted, and **Sign** the free one-time challenge message.
   - **Expected:** Green banner **Verified Registrar Wallet Linked** with Account #0's address. Close the modal.
4. Go to **Review Reports** (`/admin/items`).
5. **Test Off-Chain Rejection:** Find `LL-2026-0004` (*Matte Black Insulated Steel Water Bottle*), enter `Duplicate test report` in the note box, and click **Reject Report**.
   - **Expected:** Status changes to `REJECTED_REPORT` (stays off-chain only; never appears in public `/items` or `/verify`).
6. **Test On-Chain Registration:** Find your newly submitted item (`Black Leather Wallet`, or `LL-2026-0001`), enter `Verified at Security Desk` in the note box, and click **Register On-Chain**.
   - Confirm the MetaMask transaction (`registerItem`).
   - **Expected:** Status becomes `ACTIVE · On-Chain`, displays `Registration Tx: 0x...`, and a **QR Tag** button appears.
7. Click **QR Tag** → click **Download QR PNG** (save this PNG file for Part 5) and test **Copy Verify Link**.
8. Click **View Details** on that anchored item.
   - **Expected:** The **Edit Report** button is gone (on-chain items cannot be tampered with or edited via standard forms).

---

## Part 3: Search, Filters & Competing Ownership Claims

1. Click **Sign Out** → sign in as **Student 2** (`maya@dbatu.ac.in` via Quick-Fill).
2. Open **Browse Items** (`/items`):
   - Type `Wallet` in the search box, toggle `All / Lost / Found`, filter by `Category`, `Location`, or `Date`, then click **Reset**.
   - **Expected:** Approved/on-chain items appear; `PENDING_REVIEW` and `REJECTED_REPORT` items never appear.
3. Open your registered **Found** item (`Black Leather Wallet`).
4. Scroll to **Submit Ownership Claim**:
   - **Private Proof of Ownership:** `Contains my DBATU library card and a faded receipt from BookWorld inside the inner zipper.`
   - **Optional Proof Image:** Attach any valid `.jpg`/`.png`/`.webp` image.
   - Click **Submit Ownership Claim**.
   - **Expected:** Claim appears under **Your Ownership Claim** (`PENDING`), the proof image loads securely via `ProtectedProofImage`, and the item status becomes `CLAIM_UNDER_REVIEW`.
5. **Duplicate Claim Check:** Refreshing or revisiting the item while your claim is `PENDING` hides the claim form and states you already have a pending claim.
6. *(Optional Competing Claim Test)* Sign out → sign in as **Faculty** (`meera@dbatu.ac.in`), open the same item, and submit a second claim (`I think I dropped a wallet near the canteen yesterday.`).
7. Check **My Claims** (`/claims`) and click the **Bell icon** in the top header to test the notifications dropdown and **Mark all read**.

---

## Part 4: Admin Claim Decision, Auto-Rejection & Handover On-Chain

1. Sign out → sign in as **Admin** (`admin@dbatu.ac.in`).
   - *(Since JWT is in memory, if you reloaded the browser tab, your wallet stays linked in SQLite; just ensure MetaMask is still connected to Account #0.)*
2. Open **Ownership Claims** (`/admin/claims`).
   - **Expected:** Both Student 2's claim (with private proof image) and Faculty's claim (if submitted) are visible to Admin.
3. *(If Faculty submitted a competing claim)* Click **Reject On-Chain** on Faculty's claim → confirm MetaMask (`recordClaimRejection`).
   - **Expected:** Claim becomes `REJECTED` with a decision tx hash; item remains open for Student 2's claim.
4. Click **Approve On-Chain** on Student 2's (`maya@dbatu.ac.in`) claim → confirm MetaMask (`approveClaim`).
   - **Expected:** Student 2's claim becomes `APPROVED`, item status becomes `CLAIM_APPROVED` (any remaining `PENDING` competing claims are automatically rejected).
5. Inside the blue **Ready for Physical Desk Handover** box:
   - Enter `Verified EC2026-204 college ID card at Security Desk` and click **Confirm Handover On-Chain**.
   - Confirm MetaMask (`confirmHandover`).
   - **Expected:** Item locks permanently in `HANDED_OVER` with `Handover Hash` and `Handover Tx`.
6. Open **Admin Overview** (`/admin`) and verify the **Verified Blockchain Activity** table shows all real transaction hashes and block numbers.
7. Open **Manage Users** (`/admin/users`) and click **Deactivate** then **Reactivate** on `meera@dbatu.ac.in` to test account access control.

---

## Part 5: Public No-Login QR Verification & Tamper Detection

1. Click **Sign Out** (or open a **Private / Incognito browser window** with **no login and no MetaMask**).
2. Go to `http://localhost:3000/verify`.
3. Click **Scan QR** → **Scan from Photo / Image** → select the `CampusLedger-...-QR.png` you downloaded in Part 2.
   - **Expected:**
     - Navigates to `/verify/LL-2026-XXXX`.
     - Shows **`STATE: VERIFIED · Authentic On-Chain Campus Record`**.
     - `Live Recomputed Database Fingerprint` matches `Immutable On-Chain Record Hash`.
     - `Handover Status` shows `Confirmed`, and the full `Tamper-Evident On-Chain Lifecycle History` table renders.
     - **Privacy Check:** Zero reporter names, emails, campus IDs, internal `adminNotes`, or private claim proof appear anywhere on the page.
4. **Live Tamper Detection Demo (Optional):**
   - Run in Terminal 2:
     ```bash
     node -e "import('./server/config/db.js').then(({getDb, closeDatabase}) => { getDb().prepare(\"UPDATE items SET title = 'TAMPERED FAKE TITLE' WHERE item_code = 'LL-2026-0005'\").run(); closeDatabase(); })"
     ```
     *(Replace `LL-2026-0005` with your registered item code.)*
   - Click **Re-Verify** on `/verify/LL-2026-XXXX`.
   - **Expected:** Banner turns red: **`STATE: MISMATCHED · Fingerprint Mismatch Detected`**.
   - Restore the original title (`Black Leather Wallet`) and click **Re-Check** → returns to **`STATE: VERIFIED`**.
5. **Offline Blockchain Check (Optional):**
   - Stop Terminal 1 (`Ctrl+C`) and click **Re-Verify**.
   - **Expected:** Banner turns amber: **`STATE: UNAVAILABLE · Blockchain Verification Temporarily Unavailable`**.

---

## Part 6: Mobile & Tablet Responsiveness Check

1. Open browser DevTools (`F12`) → Toggle Device Toolbar:
   - **Mobile (`375 × 812`):** Verify no horizontal scrolling on `/`, `/login`, `/verify`, `/dashboard`, `/items`, `/report`, `/claims`, `/admin*`; verify the bottom 4-tab bar and top-left hamburger drawer open/close cleanly.
   - **Tablet (`768 × 1024`):** Verify layout grids and tables scroll cleanly inside their containers with no page overflow.

---

## Part 7: Automated Full-Suite Verification

Run every automated test suite (smart contract, API workflows, blockchain integration, QR round-trip, security regressions, TypeScript check, and production build) in one command:

```bash
npm run test:all && npm run lint && npm run build
```

All 5 test suites should pass with exit code `0`.
