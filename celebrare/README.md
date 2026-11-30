# Celebrare — Direct UPI Payments for Event Photos

Celebrare is an event photography proofing and direct-UPI payment platform. Photographers register their own UPI ID and bank notification email, create events, and upload private high-resolution photographs. Guests select shots, scan a dynamic UPI QR code that pays the photographer directly (zero intermediary gateways), and automatically unlock original downloads after Cloudflare Email Workers verify the bank credit notification.

---

## Project Structure

```text
celebrare/
├── .env.example
├── README.md
├── supabase/
│   └── schema.sql                     # 8 tables, atomic verify_bank_payment RPC, RLS, storage & seed
├── cloudflare-email-worker/
│   ├── package.json
│   ├── wrangler.toml                  # Worker vars, trusted authserv-id, disabled-by-default banks
│   ├── src/
│   │   ├── index.js                   # Email Worker handler & HMAC-SHA256 webhook forwarder
│   │   ├── bankPolicies.js            # Exact bank domain allowlist & per-bank SPF/DKIM/DMARC policy
│   │   └── parser.js                  # Trusted Cloudflare header extractor & deterministic parsers
│   └── test/
│       └── worker.test.js             # Unit tests for spoofed headers, disabled banks, 7-field extraction
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── app.js, server.js
│   │   ├── config/env.js
│   │   ├── db/{supabase,seedData,store}.js
│   │   ├── middleware/validate.js
│   │   ├── controllers/               # photographer, event, guest, payment, webhook, download
│   │   ├── services/                  # photographer, event, payment, verification, download
│   │   ├── routes/                    # photographers, events, guests, payments, webhooks, downloads
│   │   ├── scripts/seed.js
│   │   └── utils/{security,upi}.js
│   └── test/
│       └── verification.test.js       # 4 simulator scenarios + MANUAL_REVIEW + DEBIT rejection tests
└── frontend/                          # React + Vite + Tailwind CSS client
```

---

## Bank Email Verification Architecture & Limitations

### Security Design
1. **Trusted Cloudflare Authentication Only:** The Worker parses raw RFC-5322 headers top-to-bottom (`extractTopHeaders`) and inspects **only** the edge-stamped `Authentication-Results` header carrying Cloudflare's `authserv-id` (`mx.cloudflare.net`) before any external `Received` hop. Sender-supplied `Authentication-Results` headers are detected and rejected.
2. **Exact Bank Domain Allowlist & Bank Policies:** Sender domains and `dkim header.d=` domains must match an exact allowlisted domain in `BANK_POLICIES` with SPF, DKIM, and DMARC all passing.
3. **Deterministic 7-Field Extraction:** Extracts `transactionDirection` (`CREDIT` required — phrases like `"Payment Received"` without explicit credit confirmation are rejected), `amountPaise`, `utr`, `destinationAccount`, `paymentReference`, `payerUpiId`, and `transactionTimestamp`.
4. **8-Point Backend Validation + Atomic PostgreSQL RPC (`verify_bank_payment`):**
   - Verifies email auth, approved bank, recipient bank alert email + `account_last4`, `CREDIT` direction, exact amount in paise, exact `CEL-*` payment reference, unused UTR (`upi_transaction_id` & partial unique index on `bank_transactions`), and actual bank credit timestamp between `created_at` and `expires_at` (5-minute validity).
   - If the reference or bank transaction timestamp cannot be reliably established, the transaction is flagged **`MANUAL_REVIEW`** instead of unlocking photographs.

### Unverified Bank Format Limitation (Disabled by Default)
Real Indian bank alert gateways (HDFC, ICICI, SBI, Axis) use varying HTML templates and DKIM signing domains across regions and account tiers. Because live bank samples have not been verified against production DKIM keys in this repository, **all real bank integrations in `cloudflare-email-worker/src/bankPolicies.js` and `wrangler.toml` (`ENABLED_BANKS = ""`) are disabled by default**. Do not enable a bank in `ENABLED_BANKS` until you have tested genuine email headers and templates from that bank.

---

## Cloudflare Email Routing & Worker Setup Instructions

1. **Configure Secrets & Variables in `celebrare/cloudflare-email-worker/`:**
   - Update `BACKEND_WEBHOOK_URL` in `wrangler.toml` to your public Express API URL (e.g. `https://api.yourdomain.com`).
   - Set the shared HMAC secret (must match `WEBHOOK_SHARED_SECRET` in `backend/.env`):
     ```bash
     cd celebrare/cloudflare-email-worker
     npx wrangler secret put WEBHOOK_SHARED_SECRET
     ```
   - Once you verify live email samples from a bank, opt in via `ENABLED_BANKS` in `wrangler.toml` (e.g. `ENABLED_BANKS = "HDFC"`).

2. **Deploy the Worker:**
   ```bash
   cd celebrare/cloudflare-email-worker
   npm install
   npx wrangler deploy
   ```

### Bind Cloudflare Email Routing
   - Open the **Cloudflare Dashboard** → select your domain → **Email** → **Email Routing**.
   - Enable Email Routing (Cloudflare automatically provisions the required MX and SPF DNS records).
   - Under **Routing Rules** → **Custom Addresses** (or **Catch-all address**):
     - Create custom addresses matching each photographer's `bank_alert_email` (`alerts+asha@celebrare.app`, `alerts+metrolens@celebrare.app`) or enable a catch-all rule for `alerts+*@yourdomain.com`.
     - Set **Action** to **Send to a Worker** and choose **`celebrare-email-worker`**.

---

## Seeded Photographers & Events

- **Photographer A — Asha Photography** (`Asha Nair`)
  - UPI ID: `asha@okicici` · Bank: ICICI Bank (`XX4821`) · Alert Email: `alerts+asha@celebrare.app`
  - Event: **Navratri Celebration 2026** (`/gallery/navratri-celebration-2026`, ₹199–₹249/photo, 6 photographs)
- **Photographer B — Metro Lens** (`Vikram Rao`)
  - UPI ID: `metrolens@okaxis` · Bank: Axis Bank (`XX9104`) · Alert Email: `alerts+metrolens@celebrare.app`
  - Event: **City Marathon 2026** (`/gallery/city-marathon-2026`, ₹149–₹199/photo, 6 photographs)

4. **Photographer Bank Setup:**
   - Photographers configure their bank's transaction email alert or auto-forwarding rule to deliver UPI credit alerts to their registered `bank_alert_email`.

---

## Running Locally & Running Tests

### Start Backend & Frontend

```bash
# Terminal 1 — Backend API (http://localhost:4000)
cd celebrare/backend
npm install
npm run dev

# Terminal 2 — Frontend App (http://localhost:5173)
cd celebrare/frontend
npm install
npm run dev
```

### Run Automated Verification Tests

```bash
# Cloudflare Email Worker unit tests (spoofed header detection, disabled defaults, 7-field parser)
cd celebrare/cloudflare-email-worker
npm test

# Backend verification & simulator scenario tests (VALID, UNTRUSTED, DUPLICATE_UTR, LATE_PAYMENT, MANUAL_REVIEW)
cd celebrare/backend
npm test
```

### Development-Only Bank Email Simulator
When `NODE_ENV !== 'production'`, `POST /api/webhooks/simulate-bank-email` accepts `scenario`:
- `VALID` — Valid signed bank credit email within the 5-minute window (`SUCCESS`)
- `UNTRUSTED` — Fake bank domain with forged `Authentication-Results` (`REJECTED`)
- `DUPLICATE_UTR` — Reuses an already settled UTR (`DUPLICATE`)
- `LATE_PAYMENT` — Credit timestamp after 5-minute expiry (`LATE_PAYMENT`)

All simulated runs pass through the exact same parser and `verifyBankPaymentAtomic` pipeline and are strictly tagged `is_simulated: true` in `bank_transactions` and in the Photographer Dashboard's audit logs.
