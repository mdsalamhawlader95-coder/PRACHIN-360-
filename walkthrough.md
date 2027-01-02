# Security Summary

This security audit and hardening pass isolated the Prachin WhatsApp and customer shell from administrative portals, closed an privilege-escalation gap where customer/OTP gate tokens and partner accounts could reach Super Admin & Treasury endpoints, eliminated hardcoded fallback PIN defaults, and added mandatory server-verified Multi-Factor Authentication (MFA) to the Super Admin Portal.

## Reviewed Files

| Area | Files Audited & Hardened |
| :--- | :--- |
| Frontend Customer & WhatsApp UI | `src/components/BkashChatBookShell.tsx`, `src/App.tsx`, `src/components/SupplementsView.tsx`, `src/components/BalancePermissionModal.tsx`, `src/components/connect/PrachinConnectPanel.tsx`, `src/components/ChatModule.tsx`, `src/lib/firebase.ts` |
| Super Admin Portal & Security UI | `src/components/admin/SuperAdminPortal.tsx`, `src/components/admin/ControlBrandingPanel.tsx`, `src/components/admin/CompanyStorageArchivePanel.tsx` |
| Auth & Security Middleware | `src/middleware/auth.ts`, `src/middleware/securityMiddleware.ts`, `src/lib/superAdminMfa.ts`, `src/lib/superAdminSecurityAuthority.ts`, `src/lib/companyFinancialSecurity.ts`, `src/lib/multiRoleOtpGate.ts` |
| Backend API Routes | `src/routes/bkashAuthWalletRoutes.ts`, `src/routes/platformRoutes.ts`, `src/routes/treasuryRoutes.ts`, `src/routes/prachin360Routes.ts` |
| Environment Template | `.env.example` |

## Issues Resolved

| Risk Area | Root Cause Identified | Remediation Applied |
| :--- | :--- | :--- |
| Admin Links Exposed Inside Customer & WhatsApp Shell | `BkashChatBookShell.tsx` (`⋮` menu & Profile tab), `App.tsx` (`SettingsModal` & modal launcher), and `SupplementsView.tsx` exposed Super Admin Portal links and `BalancePermissionModal` inside the shared customer/WhatsApp shell. | Removed all Super Admin portal links, admin account permission buttons, and `BalancePermissionModal` wiring from `BkashChatBookShell.tsx`, `App.tsx`, and `SupplementsView.tsx`. Administrative tools now exist strictly on the isolated `/admin/prachin-unified` portal. |
| Customer/OTP Gate & Partner Escalation to Treasury/Admin APIs | `requireSuperAdminDual` in `bkashAuthWalletRoutes.ts` accepted `pgs1.*` Gate/OTP tokens, ignored Firebase `email_verified`, and treated `role === 'admin'` or `hierarchyTier === 'company_ownership'` as Super Admin across all 13 Treasury/Ownership/Audit/DPS admin routes. `BalancePermissionModal.tsx` also forwarded `x-gate-token`. | Rewrote `requireSuperAdminDual` to reject all `x-gate-token` / `pgs1.*` bearer tokens, verify Firebase ID tokens directly via `adminAuth.verifyIdToken`, enforce `email_verified === true` paired strictly with the bound Super Admin email, require a valid `X-Super-Admin-Mfa` token, and stripped `x-gate-token` headers from `BalancePermissionModal.tsx`. Also disabled `stagingOtpNotice` emission on privileged accounts. |
| Missing Second-Factor (MFA), Authenticator QR & Recovery Codes | Signing into Google in `SuperAdminPortal.tsx` granted immediate access to Treasury Vault, Ledger adjustments, Kill Switch, and RBAC routes without a second factor; First-Run Claim lacked offline single-use Recovery Codes and scannable QR enrollment. | Created `src/lib/superAdminMfa.ts` with server-side MFA status, First-Run Passcode claim (`scrypt` salted hash) + RFC-6238 TOTP secret provisioning + 8 SHA-256-hashed single-use Recovery Codes (`adminSecuritySettings` + KV sync), regeneration via `POST /api/platform/super-admin/mfa/recovery-codes/regenerate`, and HMAC-SHA256 `samfa1.*` step-up tokens bound to UID & email (held strictly in JS memory). Updated `SuperAdminPortal.tsx` with passcode confirmation, scannable TOTP QR code (`qrcode`), offline `.txt` Recovery Code download, explicit secret-sharing warnings, and a 3-mode unlock form (Passcode / 6-digit TOTP / Recovery Code). |
| Hardcoded Fallback Security PIN (`360360`) | `superAdminSecurityAuthority.ts`, `companyFinancialSecurity.ts`, `platformRoutes.ts`, and `CompanyStorageArchivePanel.tsx` fell back to `'360360'` when `FINANCIAL_SECURITY_PIN` was unset. | Removed all `'360360'` fallbacks, routed PIN checks through `verifyMasterSecurityPin()` (`FINANCIAL_SECURITY_PIN` env or claimed `scrypt` credential), rejected weak passcodes during claim, and moved Archive unlock validation to `POST /api/platform/super-admin/mfa/verify`. |
| WhatsApp Listed as Admin OTP Channel | `multiRoleOtpGate.ts` configured `whatsapp` as the default OTP channel for `super_admin`, `owner`, and `divisional` roles. | Removed `whatsapp` from `divisional`, `owner`, and `super_admin` OTP policies (`['totp', 'gmail']`, default `'totp'`) and enforced policy sanitization on load and save so WhatsApp stays strictly a communication channel. |

## Safeguards Verified

| Safeguard | Enforcement Mechanism | Verification Status |
| :--- | :--- | :--- |
| WhatsApp UI Isolation | Zero `/admin/prachin-unified` or `BalancePermissionModal` triggers in `BkashChatBookShell.tsx`, `App.tsx`, `SupplementsView.tsx`, `PrachinConnectPanel.tsx`, `ChatModule.tsx` | Verified |
| Gate/OTP Token Rejection on Admin & Treasury Routes | Strict Firebase verified-ID + `email_verified` + `X-Super-Admin-Mfa` validation rejecting `x-gate-token` and `Bearer pgs1.*` | Verified (401/403 on all tested endpoints) |
| Server-Side MFA, TOTP QR & Single-Use Recovery Codes | `scrypt` Passcode + RFC-6238 TOTP (`otpauth://totp/...`) + 8 single-use hashed Recovery Codes + UID/email-bound HMAC-SHA256 `samfa1.*` token | Verified |
| Elimination of Hardcoded Default PIN | `verifyMasterSecurityPin('360360')` returns `false`; weak passcodes rejected at claim time | Verified |
| Accounting Integrity Preserved | Existing PostgreSQL `financial_ledgers` rows untouched (`Credits = 60`, `Debits = 60`, `Variance = 0`) | Verified |

---

## PoC Verification

### 1. Customer/WhatsApp Gate & Partner Privilege-Escalation Check
- **Goal**: Confirm that a signed Gate/OTP session token (`pgs1.*`), even when minted for the Super Admin email or a `company_ownership` partner (`pcb_owner_001`), cannot access Treasury, Ownership Reconciliation, Forensic Audit, DPS Admin, Kill Switch, or Platform Admin endpoints.
- **Execution**:
  - Minted two cryptographically valid `pgs1.*` tokens bound to `poc_test_device_01` for `mdsalamhawlader95@gmail.com` and `company_ownership` partner `pcb_owner_001`.
  - Dispatched both via `x-gate-token` and `Authorization: Bearer pgs1.*` to:
    - `GET /api/admin/owners/reconciliation`
    - `GET /api/admin/audit/forensic-reconciliation`
    - `GET /api/admin/users/balance-visibility`
    - `GET /api/admin/dps/all`
    - `POST /api/admin/ledger/reverse`
    - `GET /api/platform/admin/overview`
    - `GET /api/platform/treasury/vault`
    - `GET /api/prachin360/services/control`
    - `GET /api/platform/super-admin/mfa/status`
- **Result**: Every request returned `401` or `403` (`allAdminRoutesBlockedForGateAndPartner: true`).

### 2. Default PIN & WhatsApp Admin Channel Isolation Check
- **Goal**: Confirm hardcoded default PIN `'360360'` is no longer accepted and WhatsApp is disallowed as an authentication channel for privileged roles.
- **Result**:
  - `verifyMasterSecurityPin('360360')` returned `false`.
  - `getRoleOtpPolicies()` confirmed `whatsapp` is absent from `super_admin`, `owner`, and `divisional` `allowedChannels`.

### 3. Super Admin MFA Token Binding & Ledger Preservation Check
- **Goal**: Confirm signed MFA step-up tokens reject mismatched UIDs/emails and database ledger balances remain intact.
- **Result**:
  - `verifySuperAdminMfaToken` accepted matching `(uid, email)` and returned `null` for tampered/cross-account actors (`mfaBindingVerified: true`).
  - `financial_ledgers` trial balance remained exact: `credits: 60`, `debits: 60`, `variance: 0`.
  - Customer verification endpoint `/api/auth/verification-status` responded `200 OK`.

### 4. First-Run MFA Claim, Single-Use Recovery Codes & Regeneration Lifecycle
- **Goal**: Verify First-Run Claim generates 8 single-use Recovery Codes alongside TOTP provisioning, enforces single-use consumption (normalized with or without hyphens), blocks replay, supports authenticated regeneration, and restores clean unclaimed state for the real owner.
- **Result**:
  - Weak passcode (`360360`) was rejected (`WEAK_PASSCODE`); valid strong passcode initialized `totpSecret`, `otpauthUrl`, and 8 unique recovery codes (`claimedStatus.recoveryCodesRemaining === 8`).
  - Re-claim attempt returned `409 ALREADY_CLAIMED`.
  - Recovery Code #1 unlocked a valid `samfa1.*` MFA token (`recoveryCodesRemaining: 7`), and replaying Recovery Code #1 failed.
  - Regenerating fresh codes invalidated unused old codes and activated the new batch; unauthenticated `POST /api/platform/super-admin/mfa/recovery-codes/regenerate` returned `401`.
  - Clean pre-claim state (`claimed: false`, `totpConfigured: false`, `recoveryCodesRemaining: 0`) was restored so the authorized Super Admin completes personal setup directly on `/admin/prachin-unified`.

