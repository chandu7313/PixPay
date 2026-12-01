-- =============================================================================
-- Celebrare — Direct UPI Event Photography Platform
-- Supabase PostgreSQL Schema: 8 Core Tables, Atomic Verification RPC, RLS & Seed
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. photographers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS photographers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  studio_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  city TEXT,
  bio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. bank_accounts (Photographer UPI ID + Bank Alert Email for matching)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bank_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  photographer_id UUID NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  upi_id TEXT NOT NULL UNIQUE CHECK (upi_id ~* '^[a-zA-Z0-9._-]+@[a-zA-Z]{2,}$'),
  account_holder_name TEXT NOT NULL,
  bank_name TEXT,
  account_last4 TEXT,
  bank_alert_email TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (photographer_id, upi_id)
);

CREATE INDEX IF NOT EXISTS idx_bank_accounts_photographer_id ON bank_accounts(photographer_id);
CREATE INDEX IF NOT EXISTS idx_bank_accounts_alert_email ON bank_accounts(LOWER(bank_alert_email));

-- -----------------------------------------------------------------------------
-- 3. events
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  photographer_id UUID NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  bank_account_id UUID NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  location TEXT,
  event_date DATE NOT NULL,
  price_per_photo_paise INTEGER NOT NULL CHECK (price_per_photo_paise > 0),
  cover_preview_url TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_events_photographer_id ON events(photographer_id);
CREATE INDEX IF NOT EXISTS idx_events_slug ON events(slug);

-- -----------------------------------------------------------------------------
-- 4. photos (Private original_storage_path is NEVER exposed to guests)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  photographer_id UUID NOT NULL REFERENCES photographers(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  width INTEGER,
  height INTEGER,
  file_size_bytes INTEGER,
  price_paise INTEGER CHECK (price_paise IS NULL OR price_paise > 0),
  preview_storage_path TEXT,
  original_storage_path TEXT NOT NULL,
  preview_url TEXT,
  capture_label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_photos_event_id ON photos(event_id);
CREATE INDEX IF NOT EXISTS idx_photos_photographer_id ON photos(photographer_id);

-- -----------------------------------------------------------------------------
-- 5. guests
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS guests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guests_email ON guests(LOWER(email));

-- -----------------------------------------------------------------------------
-- 6. payment_requests (5-minute validity, INR paise, 6 canonical states)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_reference TEXT NOT NULL UNIQUE,
  photographer_id UUID NOT NULL REFERENCES photographers(id) ON DELETE RESTRICT,
  bank_account_id UUID NOT NULL REFERENCES bank_accounts(id) ON DELETE RESTRICT,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
  guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE RESTRICT,
  selected_photo_ids UUID[] NOT NULL CHECK (cardinality(selected_photo_ids) > 0),
  upi_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  upi_intent_uri TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'SUCCESS', 'EXPIRED', 'REJECTED', 'LATE_PAYMENT', 'DUPLICATE', 'MANUAL_REVIEW')),
  rejection_reason TEXT,
  suspicious_flag BOOLEAN NOT NULL DEFAULT FALSE,
  upi_transaction_id TEXT UNIQUE,
  verification_source TEXT,
  download_token TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_requests_reference ON payment_requests(payment_reference);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status_expires ON payment_requests(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_payment_requests_photographer_id ON payment_requests(photographer_id);
CREATE INDEX IF NOT EXISTS idx_payment_requests_guest_id ON payment_requests(guest_id);

-- -----------------------------------------------------------------------------
-- 7. bank_transactions (Inbound bank email verification audit + UTR uniqueness)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bank_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id UUID REFERENCES payment_requests(id) ON DELETE SET NULL,
  photographer_id UUID REFERENCES photographers(id) ON DELETE SET NULL,
  bank_account_id UUID REFERENCES bank_accounts(id) ON DELETE SET NULL,
  message_id TEXT UNIQUE,
  sender_email TEXT NOT NULL,
  recipient_email TEXT,
  subject TEXT,
  utr TEXT,
  amount_paise INTEGER,
  payment_reference TEXT,
  spf_pass BOOLEAN NOT NULL DEFAULT FALSE,
  dkim_pass BOOLEAN NOT NULL DEFAULT FALSE,
  dmarc_pass BOOLEAN NOT NULL DEFAULT FALSE,
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  transaction_direction TEXT,
  destination_account TEXT,
  payer_upi_id TEXT,
  transaction_timestamp TIMESTAMPTZ,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  outcome TEXT NOT NULL
    CHECK (outcome IN ('SUCCESS', 'EXPIRED', 'REJECTED', 'LATE_PAYMENT', 'DUPLICATE', 'MANUAL_REVIEW', 'UNMATCHED')),
  failure_reason TEXT,
  raw_excerpt TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_bank_transactions_success_utr
  ON bank_transactions(UPPER(utr))
  WHERE outcome = 'SUCCESS' AND utr IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bank_transactions_utr ON bank_transactions(utr);
CREATE INDEX IF NOT EXISTS idx_bank_transactions_ref ON bank_transactions(payment_reference);

-- -----------------------------------------------------------------------------
-- 8. photo_entitlements (Granted ONLY after server-verified SUCCESS payment)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS photo_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id UUID NOT NULL REFERENCES payment_requests(id) ON DELETE CASCADE,
  guest_id UUID NOT NULL REFERENCES guests(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  photo_id UUID NOT NULL REFERENCES photos(id) ON DELETE RESTRICT,
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  download_count INTEGER NOT NULL DEFAULT 0,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (payment_request_id, photo_id)
);

CREATE INDEX IF NOT EXISTS idx_photo_entitlements_payment_id ON photo_entitlements(payment_request_id);
CREATE INDEX IF NOT EXISTS idx_photo_entitlements_guest_id ON photo_entitlements(guest_id);

-- -----------------------------------------------------------------------------
-- 9. Atomic Payment Verification RPC (Prevents race conditions & duplicate UTRs)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION verify_bank_payment(
  p_message_id TEXT,
  p_sender_email TEXT,
  p_recipient_email TEXT,
  p_subject TEXT,
  p_utr TEXT,
  p_amount_paise INTEGER,
  p_payment_reference TEXT,
  p_spf_pass BOOLEAN,
  p_dkim_pass BOOLEAN,
  p_dmarc_pass BOOLEAN,
  p_signature_valid BOOLEAN,
  p_sender_trusted BOOLEAN,
  p_raw_excerpt TEXT,
  p_verification_source TEXT,
  p_download_token TEXT,
  p_transaction_direction TEXT DEFAULT 'CREDIT',
  p_destination_account TEXT DEFAULT NULL,
  p_payer_upi_id TEXT DEFAULT NULL,
  p_transaction_timestamp TIMESTAMPTZ DEFAULT NULL,
  p_is_simulated BOOLEAN DEFAULT FALSE,
  p_reference_ambiguous BOOLEAN DEFAULT FALSE,
  p_auth_failure_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_pr payment_requests%ROWTYPE;
  v_bank bank_accounts%ROWTYPE;
  v_dup_pr payment_requests%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_normalized_utr TEXT := UPPER(TRIM(COALESCE(p_utr, '')));
  v_normalized_ref TEXT := UPPER(TRIM(COALESCE(p_payment_reference, '')));
  v_direction TEXT := UPPER(TRIM(COALESCE(p_transaction_direction, 'UNKNOWN')));
  v_reason TEXT;
BEGIN
  IF v_normalized_ref <> '' THEN
    SELECT * INTO v_pr
    FROM payment_requests
    WHERE payment_reference = v_normalized_ref
    FOR UPDATE;
  END IF;

  -- 1. Untrusted / unauthenticated sender or bank policy failure
  IF NOT p_sender_trusted THEN
    v_reason := COALESCE(p_auth_failure_reason, 'Rejected untrusted or unauthenticated bank email');
    IF v_pr.id IS NOT NULL AND v_pr.status = 'PENDING' THEN
      UPDATE payment_requests
      SET status = 'REJECTED', rejection_reason = v_reason, suspicious_flag = TRUE
      WHERE id = v_pr.id;
    END IF;

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, NULLIF(v_normalized_utr, ''), p_amount_paise, NULLIF(v_normalized_ref, ''),
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'REJECTED', v_reason, p_raw_excerpt
    );

    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 403, 'outcome', 'REJECTED', 'reason', v_reason);
  END IF;

  -- 2. Must explicitly be a CREDIT transaction
  IF v_direction <> 'CREDIT' THEN
    v_reason := format('Transaction direction must be CREDIT (received %s)', v_direction);
    IF v_pr.id IS NOT NULL AND v_pr.status = 'PENDING' THEN
      UPDATE payment_requests
      SET status = 'REJECTED', rejection_reason = v_reason, suspicious_flag = TRUE
      WHERE id = v_pr.id;
    END IF;

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, NULLIF(v_normalized_utr, ''), p_amount_paise, NULLIF(v_normalized_ref, ''),
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'REJECTED', v_reason, p_raw_excerpt
    );

    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 422, 'outcome', 'REJECTED', 'reason', v_reason);
  END IF;

  -- 3. Manual review when payment reference or bank transaction timestamp cannot be reliably established
  IF p_reference_ambiguous OR v_normalized_ref = '' OR p_transaction_timestamp IS NULL THEN
    v_reason := 'Reference or bank transaction timestamp could not be reliably established; flagged for manual review';
    IF v_pr.id IS NOT NULL AND v_pr.status = 'PENDING' THEN
      UPDATE payment_requests
      SET status = 'MANUAL_REVIEW', rejection_reason = v_reason
      WHERE id = v_pr.id;
    END IF;

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, NULLIF(v_normalized_utr, ''), p_amount_paise, NULLIF(v_normalized_ref, ''),
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'MANUAL_REVIEW', v_reason, p_raw_excerpt
    );

    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 202, 'outcome', 'MANUAL_REVIEW', 'reason', v_reason);
  END IF;

  -- 4. Required amount & UTR check
  IF v_normalized_utr = '' OR p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    v_reason := 'Bank alert missing amount or UTR';
    INSERT INTO bank_transactions (
      payment_request_id, message_id, sender_email, recipient_email, subject,
      utr, amount_paise, payment_reference, spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, p_message_id, p_sender_email, p_recipient_email, p_subject,
      NULLIF(v_normalized_utr, ''), p_amount_paise, v_normalized_ref,
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'REJECTED', v_reason, p_raw_excerpt
    );
    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 422, 'outcome', 'REJECTED', 'reason', v_reason);
  END IF;

  -- 5. Duplicate UTR check
  SELECT * INTO v_dup_pr
  FROM payment_requests
  WHERE upi_transaction_id = v_normalized_utr;

  IF v_dup_pr.id IS NOT NULL THEN
    v_reason := format('Duplicate UTR %s already redeemed on %s', v_normalized_utr, v_dup_pr.payment_reference);
    IF v_pr.id IS NOT NULL AND v_pr.status = 'PENDING' THEN
      UPDATE payment_requests
      SET status = 'DUPLICATE', rejection_reason = v_reason, suspicious_flag = TRUE
      WHERE id = v_pr.id;
    END IF;

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      COALESCE(v_pr.id, v_dup_pr.id), COALESCE(v_pr.photographer_id, v_dup_pr.photographer_id),
      COALESCE(v_pr.bank_account_id, v_dup_pr.bank_account_id), p_message_id, p_sender_email,
      p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'DUPLICATE', v_reason, p_raw_excerpt
    );

    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 409, 'outcome', 'DUPLICATE', 'reason', v_reason);
  END IF;

  -- 6. Matching payment request exists
  IF v_pr.id IS NULL THEN
    v_reason := format('No payment request found for reference %s', v_normalized_ref);
    INSERT INTO bank_transactions (
      message_id, sender_email, recipient_email, subject, utr, amount_paise,
      payment_reference, spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      p_message_id, p_sender_email, p_recipient_email, p_subject, v_normalized_utr,
      p_amount_paise, v_normalized_ref, p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'UNMATCHED', v_reason, p_raw_excerpt
    );
    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 404, 'outcome', 'UNMATCHED', 'reason', v_reason);
  END IF;

  -- 7. Match photographer's bank account (recipient alert email + optional account last4)
  SELECT * INTO v_bank FROM bank_accounts WHERE id = v_pr.bank_account_id;
  IF v_bank.id IS NOT NULL THEN
    IF p_recipient_email IS NULL OR TRIM(p_recipient_email) = ''
       OR LOWER(TRIM(p_recipient_email)) <> LOWER(v_bank.bank_alert_email) THEN
      v_reason := 'Bank alert recipient email does not match photographer bank account';
      UPDATE payment_requests
      SET status = 'REJECTED', rejection_reason = v_reason, suspicious_flag = TRUE
      WHERE id = v_pr.id AND status = 'PENDING';

      INSERT INTO bank_transactions (
        payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
        recipient_email, subject, utr, amount_paise, payment_reference,
        spf_pass, dkim_pass, dmarc_pass, signature_valid,
        transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
        outcome, failure_reason, raw_excerpt
      ) VALUES (
        v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
        p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
        p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
        v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
        'REJECTED', v_reason, p_raw_excerpt
      );
      RETURN jsonb_build_object('verified', FALSE, 'statusCode', 403, 'outcome', 'REJECTED', 'reason', v_reason);
    END IF;

    IF v_bank.account_last4 IS NOT NULL AND p_destination_account IS NOT NULL
       AND RIGHT(p_destination_account, 4) <> v_bank.account_last4 THEN
      v_reason := 'Destination bank account identifier does not match photographer bank account';
      UPDATE payment_requests
      SET status = 'REJECTED', rejection_reason = v_reason, suspicious_flag = TRUE
      WHERE id = v_pr.id AND status = 'PENDING';

      INSERT INTO bank_transactions (
        payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
        recipient_email, subject, utr, amount_paise, payment_reference,
        spf_pass, dkim_pass, dmarc_pass, signature_valid,
        transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
        outcome, failure_reason, raw_excerpt
      ) VALUES (
        v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
        p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
        p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
        v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
        'REJECTED', v_reason, p_raw_excerpt
      );
      RETURN jsonb_build_object('verified', FALSE, 'statusCode', 403, 'outcome', 'REJECTED', 'reason', v_reason);
    END IF;
  END IF;

  -- 8. Already settled check
  IF v_pr.status = 'SUCCESS' THEN
    v_reason := 'Payment request was already verified';
    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'DUPLICATE', v_reason, p_raw_excerpt
    );
    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 409, 'outcome', 'DUPLICATE', 'reason', v_reason);
  END IF;

  -- 9. Actual bank credit time MUST fall between payment creation and 5-minute expiry
  IF p_transaction_timestamp < v_pr.created_at THEN
    v_reason := 'Bank credit timestamp predates payment request creation';
    UPDATE payment_requests
    SET status = 'REJECTED', rejection_reason = v_reason, suspicious_flag = TRUE
    WHERE id = v_pr.id AND status = 'PENDING';

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'REJECTED', v_reason, p_raw_excerpt
    );
    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 422, 'outcome', 'REJECTED', 'reason', v_reason);
  END IF;

  IF v_pr.status IN ('EXPIRED', 'LATE_PAYMENT') OR p_transaction_timestamp > v_pr.expires_at OR v_now > v_pr.expires_at THEN
    v_reason := 'Bank credit arrived after the 5-minute expiration window';
    UPDATE payment_requests
    SET status = 'LATE_PAYMENT', rejection_reason = v_reason
    WHERE id = v_pr.id AND status IN ('PENDING', 'EXPIRED');

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'LATE_PAYMENT', v_reason, p_raw_excerpt
    );
    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 410, 'outcome', 'LATE_PAYMENT', 'reason', v_reason);
  END IF;

  -- 10. Exact amount match in paise
  IF p_amount_paise <> v_pr.amount_paise THEN
    v_reason := format('Amount mismatch: expected %s paise, bank reported %s paise', v_pr.amount_paise, p_amount_paise);
    UPDATE payment_requests
    SET status = 'REJECTED', rejection_reason = v_reason, suspicious_flag = TRUE
    WHERE id = v_pr.id;

    INSERT INTO bank_transactions (
      payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
      recipient_email, subject, utr, amount_paise, payment_reference,
      spf_pass, dkim_pass, dmarc_pass, signature_valid,
      transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
      outcome, failure_reason, raw_excerpt
    ) VALUES (
      v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
      p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
      p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
      v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
      'REJECTED', v_reason, p_raw_excerpt
    );
    RETURN jsonb_build_object('verified', FALSE, 'statusCode', 422, 'outcome', 'REJECTED', 'reason', v_reason);
  END IF;

  -- 11. Atomic transition to SUCCESS + grant photo_entitlements + log bank_transactions
  UPDATE payment_requests
  SET
    status = 'SUCCESS',
    verified_at = v_now,
    upi_transaction_id = v_normalized_utr,
    verification_source = p_verification_source,
    download_token = p_download_token
  WHERE id = v_pr.id AND status = 'PENDING';

  INSERT INTO photo_entitlements (payment_request_id, guest_id, event_id, photo_id, price_paise)
  SELECT
    v_pr.id,
    v_pr.guest_id,
    v_pr.event_id,
    ph.id,
    COALESCE(ph.price_paise, ev.price_per_photo_paise)
  FROM photos ph
  JOIN events ev ON ev.id = v_pr.event_id
  WHERE ph.id = ANY(v_pr.selected_photo_ids)
  ON CONFLICT (payment_request_id, photo_id) DO NOTHING;

  INSERT INTO bank_transactions (
    payment_request_id, photographer_id, bank_account_id, message_id, sender_email,
    recipient_email, subject, utr, amount_paise, payment_reference,
    spf_pass, dkim_pass, dmarc_pass, signature_valid,
    transaction_direction, destination_account, payer_upi_id, transaction_timestamp, is_simulated,
    outcome, raw_excerpt
  ) VALUES (
    v_pr.id, v_pr.photographer_id, v_pr.bank_account_id, p_message_id, p_sender_email,
    p_recipient_email, p_subject, v_normalized_utr, p_amount_paise, v_normalized_ref,
    p_spf_pass, p_dkim_pass, p_dmarc_pass, p_signature_valid,
    v_direction, p_destination_account, p_payer_upi_id, p_transaction_timestamp, p_is_simulated,
    'SUCCESS', p_raw_excerpt
  );

  SELECT * INTO v_pr FROM payment_requests WHERE id = v_pr.id;
  RETURN jsonb_build_object('verified', TRUE, 'statusCode', 200, 'outcome', 'SUCCESS', 'payment', to_jsonb(v_pr));
END;
$$;

-- -----------------------------------------------------------------------------
-- 10. Row Level Security (Backend service role manages all mutations & originals)
-- -----------------------------------------------------------------------------
ALTER TABLE photographers ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE guests ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE photo_entitlements ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- -----------------------------------------------------------------------------
-- 11. Storage Buckets (Originals strictly private; previews public)
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('originals', 'originals', FALSE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('previews', 'previews', TRUE)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 12. Seed Data: 2 Photographers, 2 Bank Accounts, 2 Events, 12 Photos
-- -----------------------------------------------------------------------------
INSERT INTO photographers (id, full_name, studio_name, email, city, bio)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'Asha Nair',
    'Asha Photography',
    'asha@ashaphotography.in',
    'Ahmedabad',
    'Festive wedding, garba, and cultural celebration photography across Gujarat and Mumbai.'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'Vikram Rao',
    'Metro Lens',
    'vikram@metrolens.in',
    'Bengaluru',
    'Endurance sports, marathon action shots, and live city event photography.'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO bank_accounts (
  id, photographer_id, upi_id, account_holder_name, bank_name, account_last4, bank_alert_email, is_primary
)
VALUES
  (
    'aaaa1111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111101',
    'asha@okicici',
    'Asha Nair',
    'ICICI Bank',
    '4821',
    'alerts+asha@celebrare.app',
    TRUE
  ),
  (
    'aaaa1111-1111-4111-8111-111111111102',
    '11111111-1111-4111-8111-111111111102',
    'metrolens@okaxis',
    'Vikram Rao',
    'Axis Bank',
    '9104',
    'alerts+metrolens@celebrare.app',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO events (
  id, photographer_id, bank_account_id, title, slug, description, location,
  event_date, price_per_photo_paise, cover_preview_url, is_published
)
VALUES
  (
    '22222222-2222-4222-8222-222222222201',
    '11111111-1111-4111-8111-111111111101',
    'aaaa1111-1111-4111-8111-111111111101',
    'Navratri Celebration 2026',
    'navratri-celebration-2026',
    'Vibrant garba circles, dandiya portraits, and traditional attire candids from GMDC Ground Navratri nights.',
    'GMDC Ground, Ahmedabad',
    '2026-10-18',
    19900,
    'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1200&q=80',
    TRUE
  ),
  (
    '22222222-2222-4222-8222-222222222202',
    '11111111-1111-4111-8111-111111111102',
    'aaaa1111-1111-4111-8111-111111111102',
    'City Marathon 2026',
    'city-marathon-2026',
    'Finish-line sprints, sunrise start waves, pacer groups, and medal podium portraits from Cubbon Park.',
    'Cubbon Park, Bengaluru',
    '2026-11-15',
    14900,
    'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=1200&q=80',
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO photos (
  id, event_id, photographer_id, title, file_name, mime_type, width, height,
  file_size_bytes, price_paise, preview_storage_path, original_storage_path, preview_url, capture_label
)
VALUES
  ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Garba Circle Lights', 'ASHA_0104.jpg', 'image/jpeg', 4000, 2667, 6420100, 19900, 'seed/navratri-2026/preview-01.jpg', 'seed/navratri-2026/original-01.jpg', 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1000&q=75', 'Garba'),
  ('33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Dandiya Mid-Spin', 'ASHA_0148.jpg', 'image/jpeg', 4000, 2667, 5890200, 19900, 'seed/navratri-2026/preview-02.jpg', 'seed/navratri-2026/original-02.jpg', 'https://images.unsplash.com/photo-1511285560929-80b456fea0bc?auto=format&fit=crop&w=1000&q=75', 'Dance Floor'),
  ('33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Chaniya Choli Portrait', 'ASHA_0215.jpg', 'image/jpeg', 3000, 4000, 5120400, 24900, 'seed/navratri-2026/preview-03.jpg', 'seed/navratri-2026/original-03.jpg', 'https://images.unsplash.com/photo-1583939003579-730e3918a45a?auto=format&fit=crop&w=1000&q=75', 'Portraits'),
  ('33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Aarti Lamp Glow', 'ASHA_0264.jpg', 'image/jpeg', 4000, 2667, 6014000, 19900, 'seed/navratri-2026/preview-04.jpg', 'seed/navratri-2026/original-04.jpg', 'https://images.unsplash.com/photo-1522673607200-164d1b6ce486?auto=format&fit=crop&w=1000&q=75', 'Aarti'),
  ('33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Family Group Celebration', 'ASHA_0310.jpg', 'image/jpeg', 4000, 2667, 6780900, 24900, 'seed/navratri-2026/preview-05.jpg', 'seed/navratri-2026/original-05.jpg', 'https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?auto=format&fit=crop&w=1000&q=75', 'Group Shot'),
  ('33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', 'Dhol Beats Finale', 'ASHA_0391.jpg', 'image/jpeg', 4000, 2667, 6190500, 19900, 'seed/navratri-2026/preview-06.jpg', 'seed/navratri-2026/original-06.jpg', 'https://images.unsplash.com/photo-1519225421980-715cb0215aed?auto=format&fit=crop&w=1000&q=75', 'Celebration'),
  ('33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Sunrise Start Wave', 'MTR_0041.jpg', 'image/jpeg', 4000, 2667, 5410000, 14900, 'seed/marathon-2026/preview-01.jpg', 'seed/marathon-2026/original-01.jpg', 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&w=1000&q=75', 'Start Line'),
  ('33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Half Marathon Pacers', 'MTR_0089.jpg', 'image/jpeg', 4000, 2667, 4980300, 14900, 'seed/marathon-2026/preview-02.jpg', 'seed/marathon-2026/original-02.jpg', 'https://images.unsplash.com/photo-1513593771513-7b58b6c4af38?auto=format&fit=crop&w=1000&q=75', 'Action'),
  ('33333333-3333-4333-8333-333333333309', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', '10K Boulevard Stride', 'MTR_0123.jpg', 'image/jpeg', 4000, 2667, 5210000, 14900, 'seed/marathon-2026/preview-03.jpg', 'seed/marathon-2026/original-03.jpg', 'https://images.unsplash.com/photo-1452626038306-9aae5e071dd3?auto=format&fit=crop&w=1000&q=75', 'Action'),
  ('33333333-3333-4333-8333-333333333310', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Finish Line Sprint', 'MTR_0167.jpg', 'image/jpeg', 4000, 2667, 5590100, 17900, 'seed/marathon-2026/preview-04.jpg', 'seed/marathon-2026/original-04.jpg', 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?auto=format&fit=crop&w=1000&q=75', 'Finish Line'),
  ('33333333-3333-4333-8333-333333333311', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Finisher Medal Portrait', 'MTR_0202.jpg', 'image/jpeg', 3000, 4000, 4730200, 19900, 'seed/marathon-2026/preview-05.jpg', 'seed/marathon-2026/original-05.jpg', 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1000&q=75', 'Podium'),
  ('33333333-3333-4333-8333-333333333312', '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Hydration Zone Cheers', 'MTR_0258.jpg', 'image/jpeg', 4000, 2667, 6045000, 14900, 'seed/marathon-2026/preview-06.jpg', 'seed/marathon-2026/original-06.jpg', 'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?auto=format&fit=crop&w=1000&q=75', 'Candid')
ON CONFLICT (id) DO NOTHING;
