# PRACHIN 360 / PRACHIN OMNICARE - REST API SPECIFICATION (OpenAPI 3.0 Markdown)
Generated At: 2026-12-30T12:12:00Z
Base URL: `https://ais-dev-sqxhv5vg6z57tbj5r3cie3-267871022817.asia-east1.run.app/api`

---

## 1. Global Authentication & Headers
- **Bearer Token**: Authenticated endpoints require `Authorization: Bearer <Firebase_ID_Token>`.
- **Guest / Device ID**: Public or unauthenticated routes accept `x-guest-id: <guest_id>` header.
- **Idempotency**: Financial ledger mutations (`/wallet/tx`, `/platform/points/transfer`) require a mandatory `Idempotency-Key` header (`400 MISSING_IDEMPOTENCY_KEY` if absent).
- **Tenant Scope**: Server-side tenant checks ignore client spoofed headers and strictly enforce actor membership context.

---

## 2. Core Endpoints

### 2.1 Bootstrap App State
- **Path**: `/bootstrap`
- **Method**: `GET`
- **Auth**: Optional (`optionalAuth` + `x-guest-id` header)
- **Description**: Loads app settings, vendors, products, custom services, orders, and user wallet state.
- **Request Headers**:
  - `x-guest-id` (string, optional)
  - `Authorization` (string, optional)
- **Response 200 OK**:
  ```json
  {
    "settings": {
      "companyName": "মেসার্স প্রাচীন কেয়ার লিমিটেড",
      "hotline": "01719397864"
    },
    "vendors": [{ "id": 1, "shopNameBn": "প্রাচীন সুপার শপ" }],
    "products": [{ "id": 1, "name": "কালিজিরা মধু", "price": 850 }],
    "walletBalance": 0,
    "transactions": []
  }
  ```
- **Error Codes**: `500 INTERNAL_ERROR`

---

### 2.2 Products Catalog
- **Path**: `/products`
- **Method**: `GET`
- **Auth**: Public
- **Description**: Retrieves live catalog of products (108+ items).
- **Response 200 OK**:
  ```json
  [
    {
      "id": 1,
      "name": "কালিজিরা মধু",
      "slug": "kalijira-modhu-1",
      "price": 850,
      "stock": 50,
      "category": "supplements"
    }
  ]
  ```

---

### 2.3 Vendors List
- **Path**: `/vendors`
- **Method**: `GET`
- **Auth**: Public
- **Description**: Retrieves registered vendor shops (7+ vendors).
- **Response 200 OK**:
  ```json
  [
    {
      "id": 1,
      "shopNameBn": "প্রাচীন সুপার শপ ও মাল্টিভেন্ডর",
      "slug": "prachin-super-shop",
      "status": "active"
    }
  ]
  ```

---

### 2.4 Wallet Transaction (Hardened)
- **Path**: `/wallet/tx`
- **Method**: `POST`
- **Auth**: Required (`requireAuth`)
- **Headers**:
  - `Authorization: Bearer <token>`
  - `Idempotency-Key: <unique_key>` (Mandatory)
- **Request Body**:
  ```json
  {
    "txType": "send_money",
    "amount": 500,
    "recipientId": "PC-2002",
    "pin": "1234"
  }
  ```
- **Response 200 OK (or Deduplicated 200)**:
  ```json
  {
    "ok": true,
    "txRef": "IDP-ABCD12345678",
    "newBalance": 495,
    "fee": 5
  }
  ```
- **Error Codes**:
  - `400 MISSING_IDEMPOTENCY_KEY`: Idempotency header omitted.
  - `400 INVALID_RECIPIENT`: Malformed or self-transfer recipient ID.
  - `401 AUTH_REQUIRED`: Missing or invalid Bearer token.
  - `409 INSUFFICIENT_BALANCE`: Wallet balance below required amount + fee.
  - `409 IDEMPOTENCY_CONFLICT`: Same idempotency key used with different request payload.

---

### 2.5 Points Transfer
- **Path**: `/platform/points/transfer`
- **Method**: `POST`
- **Auth**: Required (`requireAuth`)
- **Headers**:
  - `Authorization: Bearer <token>`
  - `Idempotency-Key: <unique_key>` (Mandatory)
- **Request Body**:
  ```json
  {
    "recipientId": "PC-2002",
    "amount": 100
  }
  ```
- **Response 200 OK**:
  ```json
  {
    "ok": true,
    "transferCode": "TR-1767000000-XYZ",
    "availablePoints": 900
  }
  ```
- **Error Codes**: `400 MISSING_IDEMPOTENCY_KEY`, `400 INVALID_RECIPIENT`, `401`, `409 INSUFFICIENT_BALANCE`, `409 IDEMPOTENCY_CONFLICT`.

---

### 2.6 AI Assistant Message (with Fallback Chain & Rate Limit)
- **Path**: `/ai/message` (Aliases: `/prachin-ai/message`, `/v1/prachin-ai/message`)
- **Method**: `POST`
- **Auth**: Optional (`optionalAuth`)
- **Description**: Conversational AI assistant with sliding-window rate limiting (12 req/min) and Gemini-to-Router-to-Hotline fallback.
- **Request Body**:
  ```json
  {
    "conversation_id": "conv_client_99",
    "message": "প্রাচীন কেয়ারের ফুড সাপ্লিমেন্ট সম্পর্কে বলুন।",
    "vendorId": 1
  }
  ```
- **Response 200 OK**:
  ```json
  {
    "conversation_id": "conv_client_99",
    "assistant_name": "প্রাচীন এআই সহকারী",
    "reply_text": "আসসালামু আলাইকুম। প্রাচীন কেয়ারের ১০০+ অর্গানিক ফুড সাপ্লিমেন্ট...",
    "provider": "gemini_primary",
    "fallbackUsed": false,
    "rate_limit_remaining": 11
  }
  ```
- **Error Codes**:
  - `400`: Missing `conversation_id` or `message`.
  - `403 CROSS_TENANT_DENIED`: Unauthorized access to another vendor's session.
  - `429 RATE_LIMITED`: Exceeded 12 requests per minute window (returns `Retry-After` header).

---

### 2.7 Prachin Connect Chat & Ringtones (Disabled / Gated State)
- **Path**: `/connect/*`
- **Method**: `GET` / `POST`
- **Auth**: Required (`requireAuth`)
- **Status**: **Gated / Default-OFF (`chatEnabled: false`)**
- **Description**: Protected chat module. Non-testers / unverified callers receive `403 CHAT_DISABLED` unless authorized in admin config.
- **Error Codes**: `401 AUTH_REQUIRED`, `403 CHAT_DISABLED`.

---

### 2.8 Dynamic Brand Config (White-Label Display Layer)
- **Path**: `/platform/brand-config`
- **Method**: `GET` (Public) / `PATCH` (Root Owner only)
- **Description**: Returns dynamic white-label branding (falls back to `"PRACHIN 360"`).
- **Response 200 OK**:
  ```json
  {
    "ok": true,
    "brand": {
      "displayName": "PRACHIN 360",
      "appName": "PRACHIN 360 • প্রাচীন ৩৬০",
      "isWhiteLabeled": false,
      "source": "default_fallback"
    }
  }
  ```

---

### 2.9 Multi-Tier Admin RBAC & Treasury Vault
- **Path**: `/platform/admin-rbac/me` & `/platform/treasury/vault`
- **Method**: `GET`
- **Auth**: Required (`requireAuth`, `requireRootOwner`)
- **Description**: Root Owner protected endpoints for central treasury (200 Million points reserve) and RBAC privilege checks.
- **Error Codes**: `401 AUTH_REQUIRED`, `403 ROOT_PROTECTED`, `403 CROSS_TENANT_DENIED`.

---

## 3. Future Modular Payments & FX Multi-Currency Roadmap
*Full specification available in `/ROADMAP_PAYMENTS.md` and TypeScript contracts in `src/lib/paymentAdapters.ts`.*

- **Modular Payment Adapter Pattern**: Standardized interface (`PaymentProviderAdapter`) for bKash, Nagad, and Binimoy (IDTP) / NPSB National Payment Switches.
- **Bank & Card Payout Engine**: State machine (`initiated` -> `regulatory_compliance_check` -> `kyc_cleared` -> `queued_for_batch` -> `dispatched_to_bank` -> `settled_success` / `failed_reversed`) with mandatory `Idempotency-Key`, PostgreSQL `FOR UPDATE` row locks, unique reference format `SETTLE-{YYYYMMDD}-{PROVIDER}-{UUID}`, and `platform_audit_logs`.
- **FX & Multi-Currency (BDT / USD)**: Ledger metadata modeling in `financial_ledgers.meta_json` capturing `baseCurrency`, `targetCurrency`, `fxRateSnapshot`, `spreadBps`, `feeBreakdown`, and Bangladesh Bank `purposeCode` / KYC regulatory hold statuses.
- **Legal & Operational Status**: Architectural roadmap reference for future central bank licensing and merchant agreements. Currently, zero live bank/MFS/FX APIs are connected; all operations are strictly secured by internal PostgreSQL ledgers and treasury reserves.

