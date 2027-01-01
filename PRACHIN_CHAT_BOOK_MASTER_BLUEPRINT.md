# PRACHIN CHAT BOOK — COMPLETE MASTER PROJECT BLUEPRINT
**DOCUMENT TYPE:** Permanent Master Technical & Business Documentation  
**DOCUMENT VERSION:** 1.0  
**DOCUMENT DATE:** 31 December 2026  
**PROJECT NAME:** PRACHIN CHAT BOOK (PRACHIN 360 / মেসার্স প্রাচীন কেয়ার লিমিটেড)  
**DOCUMENT PURPOSE:** Complete Project Preservation, Recovery, Reconstruction, and Future Development Manual.

---

## PART 1: COMPANY & PROJECT HISTORY
1. **Project Name:** PRACHIN CHAT BOOK / PRACHIN 360 (প্রাচীন চ্যাট বুক)
2. **Organization Name:** মেসার্স প্রাচীন কেয়ার লিমিটেড (M/S Prachin Care Limited)
3. **Core Purpose:** To provide a secure, decentralized yet centrally-backed digital financial wallet, multi-vendor commerce platform, and encrypted chat-book communication ecosystem adhering to 1:1 point-to-taka equivalence.
4. **Problem Solved:** Bridges rural and urban trade, healthcare access, multi-vendor catalog management, and secure point-based ledger settlements with robust audit trails.
5. **Chronological Development:**
   - **Phase 1:** Core wallet and single-account registration with KYC and digital point banking.
   - **Phase 2:** Multi-vendor store management, 108 products, 7 vendors, and inventory tracking.
   - **Phase 3:** PostgreSQL financial ledger with row-level exclusive locks (`FOR UPDATE`) and `Idempotency-Key` deduplication.
   - **Phase 4:** Grade card pool (`9000–9600`), Luhn validation, 9-level canonical organizational hierarchy, and mandatory source proof guards.
   - **Phase 5:** Automatic Device Detection, Responsive Full-Screen UI, 12 Professional Color Themes, Master Color Palette, and Global Session Reset.

---

## PART 2: COMPLETE PRODUCT VISION
- **Digital Wallet System:** Real-time peer-to-peer transfers, cash-outs, mobile recharge, and merchant payments.
- **Financial Management:** Double-entry ledger architecture (`financial_ledgers`, `wallet_tx`), idempotency guarantees, and periodic accounting rollups.
- **Customer & Merchant Management:** Single account registration, vendor storefront portals, and order fulfillment tracking.
- **Ownership & Treasury System:** 9-level hierarchy, divisional reserves (1,000,000 points lock), starter tiers, and root owner controls.
- **Device & Session Management:** Automatic device detection (Desktop, Laptop, Tablet, Mobile, Smart TV) and secure global session revocation.

---

## PART 3: COMPLETE USER ROLE & PERMISSION SYSTEM
- **Customer:** Standard user with wallet, chat, marketplace, and profile personalization.
- **Dealer / Agent:** Regional or unit-level operator managing localized orders and point distribution.
- **Merchant:** Vendor operating catalog items, accepting orders, and managing store inventory.
- **Super Admin:** Full platform control, feature flags, audit log review, and dynamic content management.
- **Root Owner:** Ultimate financial and treasury authority (`ROOT_OWNER`), controlling mint adjustments and reserve locks.

---

## PART 4: COMPLETE UI/UX & SCREEN-BY-SCREEN DOCUMENTATION
- **Login Screen:** Mobile number (`01719397864`) and password (`mdsalam`) authentication with demo fallback and instant language/theme adaptation.
- **Home Screen:** Profile avatar, balance view with eye toggle (`👁`), quick utility tiles, promotional sliders, and footer navigation (`Home`, `Chat Book`, `QR`, `Inbox`).
- **Settings Screen:** Color theme selector (12 professional themes), language selection, profile editing, and device/session info.
- **Chat Book Screen:** Multi-tab interface (`Chats`, `Updates`, `Community`, `Calls`), voice/video call simulator, and rich message threading.

---

## PART 5: AUTOMATIC DEVICE DETECTION & RESPONSIVE SYSTEM
- **Detection Logic:** Client-side heuristic using `navigator.userAgent` and `window.innerWidth` to automatically classify devices into Mobile Phone, Tablet / iPad, Desktop / Laptop Computer, and Smart TV / Large Screen.
- **Layout Adaptation:** Fluid responsive CSS containers (`#app`) scaling from 430px max-width on mobile to full fluid layouts on desktop/tablet/TV.

---

## PART 6: COMPLETE CUSTOMER THEME SYSTEM
- **12 Professional Themes:** Default Master (#e0146e), Royal Blue (#1557b0), Green (#0b7a4b), Red (#b3261e), Black (#222222), Purple (#6a2c91), Orange (#c25100), Teal (#00796b), Pink (#ad1457), Dark Theme (#111827), Light Theme (#0284c7), and Rainbow Gradient.
- **Master Color Palette & Reset:** Instant CSS custom property injection (`--c`, `--g`) with a "Reset to Default" button and multi-device persistence via `localStorage` (`pcb2`).

---

## PART 7: COMPLETE WALLET & FINANCIAL SYSTEM
- **Ledger Architecture:** PostgreSQL-backed financial ledgers ensuring zero unbacked synthetic currency generation.
- **Concurrency & Atomicity:** Row-level exclusive locks (`FOR UPDATE`) and `Idempotency-Key` deduplication on all balance mutations.
- **Periodic Accounting:** Automated rollups and reconciliation checks (`transferConservationBalanced`).

---

## PART 8: OWNERSHIP, TREASURY & RESERVE SYSTEM
- **Grade Card Pool:** `9000–9600` grade card band with Luhn algorithm validation (`POST /api/platform/treasury/grade-cards/validate`).
- **Reserve Guards:** 1,000,000 points divisional reserve lock and mandatory source proof (`400 MISSING_SOURCE_PROOF`) on mint adjustments.

---

## PART 9: REFERRAL, POINTS & COMMISSION SYSTEM
- **Referral Code & Linking:** Member invitation tracking with secure reward crediting and Super Admin validation.

---

## PART 10: ACCOUNT REGISTRATION & IDENTITY VERIFICATION
- **Registration:** 11-digit mobile number, 5+ character password, and name verification.
- **Profile Customization:** Instant client-side JPEG avatar generation via HTML5 Canvas (200x200 crop).

---

## PART 11: COMPLETE DEVICE & SESSION MANAGEMENT
- **Device Tracking:** User Agent, OS, screen resolution, last active timestamp, and active session status.
- **Global Logout:** Secure revocation of authentication tokens and local session credentials without altering account balances, ledgers, or transactions.

---

## PART 12: DATABASE MASTER DOCUMENTATION
- **Core Tables:**
  - `financial_ledgers`: Transaction records, ledger type, credits, debits, actor UIDs.
  - `platform_audit_logs`: Administrative actions, actor emails, timestamps, and request summaries.
  - `wallet_idempotency`: Deduplication keys, request payload hashes, and HTTP status codes.
  - `custom_services`, `vendors`, `products`, `orders`.

---

## PART 13: COMPLETE API DOCUMENTATION
- **Key Endpoints:**
  - `GET /api/bootstrap`: Initial app state sync.
  - `POST /api/wallet/tx`: Wallet transaction execution with idempotency.
  - `POST /api/orders`: Product order creation and stock decrement.
  - `POST /api/platform/points/transfer`: Hierarchical point transfer.
  - `POST /api/platform/treasury/grade-cards/validate`: Luhn card validation.

---

## PART 14: COMPLETE SOURCE CODE & FILE STRUCTURE
- `/server.ts`: Express backend, API routes, middleware, and database initialization.
- `/src/App.tsx`: Main React SPA shell and view router.
- `/src/components/PrachinWhiteHeader.tsx`: Compact bKash-like responsive header with balance eye toggle.
- `/public/assets/aistudio/prachin-chat-book_a77c4a61.html`: Standalone chat book client with automatic device detection and 12 color themes.
- `/src/db/schema.ts` & `/src/db/platformSchema.ts`: Drizzle ORM PostgreSQL schema definitions.

---

## PART 15: THIRD-PARTY SERVICES & INTEGRATIONS
- **Firebase Auth:** User authentication and ID token verification.
- **PostgreSQL / Neon / Cloud SQL:** Relational database storage.
- **Payment Gateways (Configurable):** bKash, Nagad, Rocket, Upay, Bank Transfer.

---

## PART 16: SECURITY MASTER DOCUMENTATION
- **Baseline Rules:** Parameterized queries, input validation, role-based access control (RBAC), secure Bearer token authentication, and zero plain-text secrets in code or logs.

---

## PART 17: WEBSITE, WEB APP & MOBILE APP RECONSTRUCTION
- **Step-by-Step Build:** Environment setup -> Drizzle migrations -> Express server -> React Vite frontend -> Firebase Auth integration -> Production compilation.

---

## PART 18: INSTALLATION, DEPLOYMENT & RECOVERY
- **Commands:** `npm install`, `npm run build`, `npm run dev` (development server on port 3000 via `server.ts`).

---

## PART 19: COMPLETE TESTING & QUALITY ASSURANCE
- **Verification Tools:** `compile_applet` and `lint_applet` (`tsc --noEmit`).

---

## PART 20: KNOWN LIMITATIONS & FUTURE ROADMAP
- **Limitations:** Sandbox environment constraints for physical Smart TV hardware testing.
- **Roadmap:** Automated multi-courier API dispatch integration.

---

## PART 21: OFFICIAL PROJECT RECOVERY INSTRUCTION
- In the event of complete infrastructure loss, developers must utilize this Master Blueprint to recreate the Drizzle ORM schema, Express backend routes, React SPA components, and HTML applet modules following the business rules and security protocols specified herein.

---

## PART 22: REQUIRED DOCUMENT FILES
- Permanent storage established at `/PRACHIN_CHAT_BOOK_MASTER_BLUEPRINT.md`.

---

## PART 23: DOCUMENT QUALITY REQUIREMENTS
- Fully structured, professional, developer-friendly, and reconstruction-oriented.
