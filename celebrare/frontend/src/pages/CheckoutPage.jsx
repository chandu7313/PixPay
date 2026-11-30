import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { formatCountdown, formatDateTime, formatInrFromPaise } from '../utils/format.js';

export function CheckoutPage() {
  const { paymentReference } = useParams();
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [copiedField, setCopiedField] = useState('');
  const [countdown, setCountdown] = useState({
    totalSeconds: 300,
    formatted: '05:00',
    expired: false,
  });

  async function fetchPayment({ silent = false } = {}) {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const res = await api.getPaymentStatus(paymentReference);
      setPayment(res.payment);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetchPayment();
  }, [paymentReference]);

  // Live 5-minute countdown while payment is PENDING
  useEffect(() => {
    if (!payment || payment.status !== 'PENDING') return undefined;

    const tick = () => {
      const next = formatCountdown(payment.expires_at);
      setCountdown(next);
      if (next.expired) {
        fetchPayment({ silent: true });
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [payment?.payment_reference, payment?.status, payment?.expires_at]);

  // Poll backend every 3s while payment is PENDING
  useEffect(() => {
    if (!payment || payment.status !== 'PENDING') return undefined;
    const poller = setInterval(() => {
      fetchPayment({ silent: true });
    }, 3000);
    return () => clearInterval(poller);
  }, [payment?.payment_reference, payment?.status]);

  function copyValue(key, value) {
    navigator.clipboard?.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(''), 1800);
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
        <div className="mt-6 h-96 animate-pulse rounded-3xl bg-slate-100" />
      </div>
    );
  }

  if (error || !payment) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <XCircle className="h-7 w-7" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-semibold text-navy-900">
          Payment Request Not Found
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {error || `Could not locate payment reference ${paymentReference}.`}
        </p>
        <Link
          to="/gallery"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Browse Event Galleries</span>
        </Link>
      </div>
    );
  }

  const galleryLink = payment.event?.slug ? `/gallery/${payment.event.slug}` : '/gallery';
  const progressPercent = Math.max(0, Math.min(100, Math.round((countdown.totalSeconds / 300) * 100)));
  const isPending = payment.status === 'PENDING';
  const isVerified = payment.status === 'SUCCESS';
  const isExpired = payment.status === 'EXPIRED';
  const isRejected =
    payment.status === 'REJECTED' ||
    payment.status === 'LATE_PAYMENT' ||
    payment.status === 'DUPLICATE' ||
    payment.status === 'MANUAL_REVIEW';

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={galleryLink}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to {payment.event?.title || 'Event Gallery'}</span>
        </Link>
        <div className="flex items-center gap-2">
          <StatusBadge status={payment.status} />
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-semibold text-navy-900">
            {payment.payment_reference}
          </span>
        </div>
      </div>

      {/* =====================================================================
          STATE 1: PAYMENT PENDING (UPI Checkout + 5-Min Countdown)
         ===================================================================== */}
      {isPending && (
        <div className="mt-6 space-y-6 animate-fade-slide-up">
          {/* Pending Status & Countdown Banner */}
          <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-amber-50/70 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Clock className="h-5 w-5 animate-pulse" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-navy-900">
                    Payment Pending · Waiting for Bank Confirmation
                  </p>
                  <p className="text-xs text-slate-600">
                    Complete your UPI transfer within 5 minutes. Photos unlock automatically once
                    your bank alert email is verified.
                  </p>
                </div>
              </div>

              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Time Remaining
                </p>
                <p
                  className={`font-mono text-2xl font-bold tabular-nums ${
                    countdown.totalSeconds < 60 ? 'text-rose-600' : 'text-navy-900'
                  }`}
                >
                  {countdown.formatted}
                </p>
              </div>
            </div>
            <div className="h-1.5 w-full bg-amber-100">
              <div
                className={`h-full transition-all duration-1000 ${
                  countdown.totalSeconds < 60 ? 'bg-rose-500' : 'bg-brand-600'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Main UPI Checkout Card */}
          <div className="grid gap-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-card md:grid-cols-[270px_1fr] md:p-8">
            {/* QR Column */}
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
              <div className="rounded-2xl bg-white p-3 shadow-sm">
                <QRCodeSVG
                  value={payment.upi_intent_uri}
                  size={200}
                  level="M"
                  fgColor="#0B1533"
                  bgColor="#FFFFFF"
                />
              </div>
              <p className="mt-3 text-center text-xs font-medium text-slate-600">
                Scan with Google Pay, PhonePe, Paytm, or BHIM
              </p>
              <a
                href={payment.upi_intent_uri}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-600 to-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110"
              >
                <span>Open UPI App</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {/* Payment Details Column */}
            <div className="flex flex-col justify-between space-y-5">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                  <Sparkles className="h-3 w-3" />
                  <span>Direct-to-Photographer Settlement</span>
                </div>

                <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Paying Directly To</p>
                    <h1 className="mt-0.5 font-display text-2xl font-semibold text-navy-900">
                      {payment.photographer?.full_name}
                    </h1>
                    <p className="text-xs font-medium text-brand-700">
                      {payment.photographer?.studio_name}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-xs font-medium text-slate-500">Exact Amount</p>
                    <p className="font-display text-3xl font-semibold text-navy-900 tabular-nums">
                      {formatInrFromPaise(payment.amount_paise)}
                    </p>
                  </div>
                </div>

                <dl className="mt-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-slate-500">Photographer UPI ID</dt>
                    <dd>
                      <button
                        type="button"
                        onClick={() => copyValue('upi', payment.upi_id)}
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-navy-900 hover:text-brand-600"
                      >
                        <span>{payment.upi_id}</span>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </dd>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-slate-500">Payment Reference (UTR Remark)</dt>
                    <dd>
                      <button
                        type="button"
                        onClick={() => copyValue('ref', payment.payment_reference)}
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-brand-700 hover:text-brand-500"
                      >
                        <span>{payment.payment_reference}</span>
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </dd>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5">
                    <dt className="text-slate-500">Guest Receipt</dt>
                    <dd className="font-medium text-navy-900">
                      {payment.guest_name} ({payment.guest_email})
                    </dd>
                  </div>
                </dl>

                {copiedField && (
                  <p className="mt-2 text-right text-xs font-medium text-emerald-600">
                    Copied {copiedField === 'upi' ? 'UPI ID' : 'Payment Reference'} to clipboard!
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <ShieldCheck className="h-4 w-4 text-brand-600" />
                  <span>Auto-checking every 3 seconds…</span>
                </p>
                <button
                  type="button"
                  onClick={() => fetchPayment({ silent: true })}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>Check Payment Status</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 2: PAYMENT SUCCESSFUL (Verified + Selected Downloads Only)
         ===================================================================== */}
      {isVerified && (
        <div className="mt-6 space-y-6 animate-fade-slide-up">
          <div className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-emerald-50/40 p-6 shadow-card sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                    Payment Successful
                  </span>
                  <h1 className="mt-1 font-display text-2xl font-semibold text-navy-900 sm:text-3xl">
                    Your Photographs Are Unlocked
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Direct UPI transfer of{' '}
                    <strong className="text-navy-900">
                      {formatInrFromPaise(payment.amount_paise)}
                    </strong>{' '}
                    to <strong>{payment.photographer?.studio_name}</strong> (
                    <span className="font-mono">{payment.upi_id}</span>) has been verified.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-xs">
                <p className="text-slate-500">Verified UTR / Txn ID</p>
                <p className="mt-0.5 font-mono font-semibold text-navy-900">
                  {payment.upi_transaction_id}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {formatDateTime(payment.verified_at)}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-navy-900">
                  Purchased Photographs ({payment.authorized_downloads?.length || 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Only the photographs selected in {payment.payment_reference} are authorized for
                  download.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {(payment.authorized_downloads || []).map((dl) => {
                const meta = (payment.photographs || []).find((p) => p.id === dl.photograph_id);
                return (
                  <div
                    key={dl.photograph_id}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 p-3.5 transition hover:border-brand-300"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      {meta?.preview_url && (
                        <img
                          src={meta.preview_url}
                          alt={dl.title}
                          className="h-16 w-20 shrink-0 rounded-xl object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900">{dl.title}</p>
                        <p className="mt-0.5 truncate font-mono text-xs text-slate-500">
                          {dl.file_name}
                        </p>
                      </div>
                    </div>

                    <a
                      href={api.resolveDownloadUrl(dl.download_url)}
                      download={dl.file_name}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 3: PAYMENT EXPIRED (5-Minute Window Elapsed)
         ===================================================================== */}
      {isExpired && (
        <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-card animate-fade-slide-up">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <span className="mt-4 inline-block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Payment Expired
          </span>
          <h1 className="mt-1 font-display text-2xl font-semibold text-navy-900 sm:text-3xl">
            5-Minute UPI Window Elapsed
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            Payment request <span className="font-mono font-semibold">{payment.payment_reference}</span>{' '}
            for <strong>{formatInrFromPaise(payment.amount_paise)}</strong> expired at{' '}
            {formatDateTime(payment.expires_at)}. Expired requests cannot unlock photographs.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to={galleryLink}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Return to Gallery &amp; Retry</span>
            </Link>
          </div>
        </div>
      )}

      {/* =====================================================================
          STATE 4: PAYMENT REJECTED (Verification Failed / Suspicious Alert)
         ===================================================================== */}
      {isRejected && (
        <div className="mt-6 rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-card animate-fade-slide-up">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <span className="mt-4 inline-block text-xs font-semibold uppercase tracking-wider text-rose-600">
            {payment.status === 'LATE_PAYMENT'
              ? 'Late Payment Received'
              : payment.status === 'DUPLICATE'
                ? 'Duplicate Transaction Rejected'
                : payment.status === 'MANUAL_REVIEW'
                  ? 'Flagged for Manual Review'
                  : 'Payment Rejected'}
          </span>
          <h1 className="mt-1 font-display text-2xl font-semibold text-navy-900 sm:text-3xl">
            {payment.status === 'LATE_PAYMENT'
              ? 'Payment Arrived After 5-Minute Expiry'
              : payment.status === 'DUPLICATE'
                ? 'Duplicate UPI Transaction ID Blocked'
                : payment.status === 'MANUAL_REVIEW'
                  ? 'Transaction Requires Photographer Review'
                  : 'Verification Rejected This Payment Attempt'}
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
            {payment.rejection_reason ||
              'The incoming payment verification did not match the exact amount, trusted bank sender checks, or unique transaction ID requirements.'}
          </p>
          <div className="mx-auto mt-4 max-w-md rounded-xl border border-rose-100 bg-rose-50/70 px-4 py-2.5 font-mono text-xs text-rose-800">
            Ref: {payment.payment_reference} · Expected {formatInrFromPaise(payment.amount_paise)}
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to={galleryLink}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Return to Gallery &amp; Start Fresh</span>
            </Link>
          </div>
        </div>
      )}

      {/* Locked Selection Summary for non-verified states */}
      {!isVerified && (payment.photographs || []).length > 0 && (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Lock className="h-3.5 w-3.5" />
              <span>Selected Photographs in This Request ({payment.photographs.length})</span>
            </p>
            <span className="font-mono text-xs font-semibold text-navy-900">
              {formatInrFromPaise(payment.amount_paise)}
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {payment.photographs.map((ph) => (
              <div
                key={ph.id}
                className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5"
              >
                <img
                  src={ph.preview_url}
                  alt={ph.title}
                  className="h-11 w-14 shrink-0 rounded-lg object-cover opacity-85"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-navy-900">{ph.title}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {formatInrFromPaise(ph.price_paise)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
