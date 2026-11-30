import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  ImagePlus,
  IndianRupee,
  MailCheck,
  MapPin,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  Settings,
  ShieldAlert,
  Upload,
  User,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { Modal } from '../components/Modal.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { formatDate, formatDateTime, formatInrFromPaise } from '../utils/format.js';

export function StudioDashboardPage() {
  const [photographers, setPhotographers] = useState([]);
  const [selectedPhotographerId, setSelectedPhotographerId] = useState('');
  const [events, setEvents] = useState([]);
  const [payments, setPayments] = useState([]);
  const [emailLogs, setEmailLogs] = useState([]);
  const [activeTab, setActiveTab] = useState('events');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [copiedSlug, setCopiedSlug] = useState('');

  // Modals
  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [uploadTargetEvent, setUploadTargetEvent] = useState(null);
  const [manageEvent, setManageEvent] = useState(null);
  const [manageEventLoading, setManageEventLoading] = useState(false);
  const [photoPriceDrafts, setPhotoPriceDrafts] = useState({});
  const [eventEditForm, setEventEditForm] = useState({
    title: '',
    location: '',
    priceInr: '',
    description: '',
  });

  // Forms
  const [regForm, setRegForm] = useState({
    fullName: '',
    studioName: '',
    email: '',
    upiId: '',
    bankAlertEmail: '',
    city: '',
    bio: '',
  });
  const [eventForm, setEventForm] = useState({
    title: '',
    location: '',
    eventDate: '2026-12-05',
    priceInr: '199',
    description: '',
  });
  const [profileForm, setProfileForm] = useState({
    fullName: '',
    studioName: '',
    upiId: '',
    bankAlertEmail: '',
    city: '',
    bio: '',
  });
  const [uploadFiles, setUploadFiles] = useState([]);
  const [uploadLabel, setUploadLabel] = useState('Candid');
  const [uploadPriceInr, setUploadPriceInr] = useState('');
  const [simForm, setSimForm] = useState({
    paymentReference: '',
    scenario: 'VALID',
    utr: '',
    amountPaise: '',
  });
  const [simResult, setSimResult] = useState(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState('');

  const activePhotographer =
    photographers.find((p) => p.id === selectedPhotographerId) || photographers[0] || null;

  function syncProfileForm(photographer) {
    if (!photographer) return;
    setProfileForm({
      fullName: photographer.full_name || '',
      studioName: photographer.studio_name || '',
      upiId: photographer.upi_id || '',
      bankAlertEmail: photographer.bank_alert_email || photographer.email || '',
      city: photographer.city || '',
      bio: photographer.bio || '',
    });
  }

  async function loadStudioData(targetPhotographerId) {
    setLoading(true);
    try {
      const pRes = await api.listPhotographers();
      const list = pRes.photographers || [];
      setPhotographers(list);

      const resolvedId = targetPhotographerId || selectedPhotographerId || list[0]?.id || '';
      setSelectedPhotographerId(resolvedId);

      const current = list.find((p) => p.id === resolvedId);
      syncProfileForm(current);

      const [evRes, payRes, logRes] = await Promise.all([
        resolvedId ? api.listEvents(resolvedId) : Promise.resolve({ events: [] }),
        resolvedId ? api.listPayments(resolvedId) : Promise.resolve({ payments: [] }),
        api.getBankEmailLogs(),
      ]);

      setEvents(evRes.events || []);
      setPayments(payRes.payments || []);
      setEmailLogs(logRes.logs || []);
    } catch (err) {
      showToast(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStudioData();
  }, []);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }

  async function handleSwitchPhotographer(newId) {
    setSelectedPhotographerId(newId);
    await loadStudioData(newId);
  }

  async function handleRegisterPhotographer(e) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const res = await api.createPhotographer(regForm);
      setRegisterModalOpen(false);
      setRegForm({
        fullName: '',
        studioName: '',
        email: '',
        upiId: '',
        bankAlertEmail: '',
        city: '',
        bio: '',
      });
      showToast(`Registered ${res.photographer.studio_name} (${res.photographer.upi_id})`);
      await loadStudioData(res.photographer.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateEvent(e) {
    e.preventDefault();
    if (!activePhotographer) return;
    setFormError('');
    setSubmitting(true);

    try {
      const pricePaise = Math.round(Number.parseFloat(eventForm.priceInr) * 100);
      const res = await api.createEvent({
        photographerId: activePhotographer.id,
        title: eventForm.title,
        location: eventForm.location,
        eventDate: eventForm.eventDate,
        pricePerPhotoPaise: pricePaise,
        description: eventForm.description,
      });
      setEventModalOpen(false);
      setEventForm({
        title: '',
        location: '',
        eventDate: '2026-12-05',
        priceInr: '199',
        description: '',
      });
      showToast(`Created event "${res.event.title}"`);
      await loadStudioData(activePhotographer.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openManageEvent(ev) {
    setFormError('');
    setManageEventLoading(true);
    setManageEvent(ev);
    setEventEditForm({
      title: ev.title || '',
      location: ev.location || '',
      priceInr: String((ev.price_per_photo_paise || 19900) / 100),
      description: ev.description || '',
    });

    try {
      const res = await api.getEvent(ev.id);
      setManageEvent(res.event);
      const drafts = {};
      for (const ph of res.event.photographs || []) {
        drafts[ph.id] = String(ph.price_paise / 100);
      }
      setPhotoPriceDrafts(drafts);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setManageEventLoading(false);
    }
  }

  async function handleSaveEventDetails(e) {
    e.preventDefault();
    if (!manageEvent) return;
    setFormError('');
    setSubmitting(true);

    try {
      const pricePerPhotoPaise = Math.round(Number.parseFloat(eventEditForm.priceInr) * 100);
      await api.updateEvent(manageEvent.id, {
        title: eventEditForm.title,
        location: eventEditForm.location,
        description: eventEditForm.description,
        pricePerPhotoPaise,
      });
      showToast(`Updated event "${eventEditForm.title}"`);
      await openManageEvent({ ...manageEvent, price_per_photo_paise: pricePerPhotoPaise });
      await loadStudioData(activePhotographer?.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSavePhotoPrice(photoId) {
    if (!manageEvent) return;
    const rawInr = Number.parseFloat(photoPriceDrafts[photoId]);
    if (!Number.isFinite(rawInr) || rawInr <= 0) {
      setFormError('Enter a valid positive INR price for the photograph.');
      return;
    }

    try {
      const pricePaise = Math.round(rawInr * 100);
      const res = await api.updatePhotograph(manageEvent.id, photoId, { pricePaise });
      setManageEvent((prev) =>
        prev
          ? {
              ...prev,
              photographs: prev.photographs.map((ph) =>
                ph.id === photoId ? res.photograph : ph
              ),
            }
          : prev
      );
      showToast(`Updated photograph price to ${formatInrFromPaise(pricePaise)}`);
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function handleUploadPhotos(e) {
    e.preventDefault();
    if (!uploadTargetEvent || uploadFiles.length === 0) return;
    setFormError('');
    setSubmitting(true);

    try {
      const formData = new FormData();
      for (const file of uploadFiles) {
        formData.append('photos', file);
      }
      formData.append('captureLabel', uploadLabel);
      if (uploadPriceInr) {
        formData.append('pricePaise', String(Math.round(Number.parseFloat(uploadPriceInr) * 100)));
      }

      const res = await api.uploadEventPhotos(uploadTargetEvent.id, formData);
      setUploadTargetEvent(null);
      setUploadFiles([]);
      setUploadPriceInr('');
      showToast(`Uploaded ${res.photographs.length} private original photograph(s)`);
      await loadStudioData(activePhotographer?.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateProfile(e) {
    e.preventDefault();
    if (!activePhotographer) return;
    setFormError('');
    setSubmitting(true);

    try {
      await api.updatePhotographer(activePhotographer.id, profileForm);
      showToast(`Saved profile & UPI details (${profileForm.upiId})`);
      await loadStudioData(activePhotographer.id);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function copyGalleryLink(slug) {
    const url = `${window.location.origin}/gallery/${slug}`;
    navigator.clipboard?.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(''), 1800);
  }

  async function handleRunDevSimulator(e) {
    e.preventDefault();
    setSimResult(null);
    setSubmitting(true);
    try {
      const payload = {
        scenario: simForm.scenario,
        paymentReference: simForm.paymentReference.trim(),
      };
      if (simForm.utr.trim()) payload.utr = simForm.utr.trim();
      if (simForm.amountPaise.trim()) payload.amountPaise = Number.parseInt(simForm.amountPaise, 10);

      const res = await api.simulateBankEmail(payload);
      setSimResult({ ok: true, data: res });
      showToast(`Simulator outcome: ${res.outcome}`);
      await loadStudioData(selectedPhotographerId);
    } catch (err) {
      setSimResult({ ok: false, error: err.message, data: err.data });
      await loadStudioData(selectedPhotographerId);
    } finally {
      setSubmitting(false);
    }
  }

  const paymentCounts = useMemo(() => {
    const verified = payments.filter((p) => p.status === 'SUCCESS');
    const pending = payments.filter((p) => p.status === 'PENDING');
    const expired = payments.filter((p) => p.status === 'EXPIRED' || p.status === 'LATE_PAYMENT');
    const suspicious = payments.filter(
      (p) =>
        p.status === 'REJECTED' ||
        p.status === 'DUPLICATE' ||
        p.status === 'LATE_PAYMENT' ||
        p.suspicious_flag
    );
    return { verified, pending, expired, suspicious };
  }, [payments]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'successful') return paymentCounts.verified;
    if (paymentFilter === 'pending') return paymentCounts.pending;
    if (paymentFilter === 'expired') return paymentCounts.expired;
    if (paymentFilter === 'suspicious') return paymentCounts.suspicious;
    return payments;
  }, [payments, paymentFilter, paymentCounts]);

  const totalRevenuePaise = paymentCounts.verified.reduce((sum, p) => sum + p.amount_paise, 0);
  const totalPhotos = events.reduce((sum, e) => sum + (e.photo_count || 0), 0);
  const suspiciousLogsCount = emailLogs.filter((l) =>
    ['REJECTED', 'DUPLICATE', 'LATE_PAYMENT'].includes(l.outcome)
  ).length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-5 top-20 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 shadow-soft animate-fade-slide-up">
          <Check className="h-4 w-4 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      {/* Photographer Profile & Studio Console Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-brand-700">
                <User className="h-3 w-3" />
                Photographer Studio
              </span>
              {activePhotographer?.city && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                  <MapPin className="h-3 w-3" />
                  {activePhotographer.city}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-2xl font-semibold text-navy-900 sm:text-3xl">
                {activePhotographer ? activePhotographer.studio_name : 'Studio Workspace'}
              </h1>
              {activePhotographer && (
                <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 font-mono text-xs font-semibold text-brand-700">
                  UPI: {activePhotographer.upi_id}
                </span>
              )}
            </div>

            {activePhotographer && (
              <div className="space-y-1 text-xs text-slate-600">
                <p>
                  <strong className="text-navy-900">{activePhotographer.full_name}</strong> ·{' '}
                  {activePhotographer.email} · Bank Alerts:{' '}
                  <span className="font-mono text-navy-900">
                    {activePhotographer.bank_alert_email || activePhotographer.email}
                  </span>
                </p>
                {activePhotographer.bio && (
                  <p className="max-w-2xl text-slate-500">{activePhotographer.bio}</p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedPhotographerId}
              onChange={(e) => handleSwitchPhotographer(e.target.value)}
              aria-label="Select photographer"
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-navy-900 outline-none focus:border-brand-500"
            >
              {photographers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.studio_name} ({p.full_name})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setFormError('');
                setRegisterModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy-900 transition hover:bg-slate-50"
            >
              <UserPlus className="h-3.5 w-3.5 text-brand-600" />
              <span>Register Photographer</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFormError('');
                setEventModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-brand-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Event</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Verified Direct Revenue"
          value={formatInrFromPaise(totalRevenuePaise)}
          hint={`${paymentCounts.verified.length} successful UPI payment(s)`}
          icon={IndianRupee}
          accent="emerald"
        />
        <StatCard
          label="Total Photographs"
          value={totalPhotos}
          hint={`Across ${events.length} published event(s)`}
          icon={ImagePlus}
          accent="brand"
        />
        <StatCard
          label="Pending / Expired"
          value={`${paymentCounts.pending.length} / ${paymentCounts.expired.length}`}
          hint="5-minute verification window"
          icon={ReceiptIndianRupee}
          accent="blue"
        />
        <StatCard
          label="Suspicious / Rejected"
          value={paymentCounts.suspicious.length}
          hint={`${suspiciousLogsCount} blocked email alert(s)`}
          icon={ShieldAlert}
          accent="navy"
        />
      </div>

      {/* Studio Tabs */}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'events', label: `Events & Photos (${events.length})`, icon: Camera },
            { id: 'payments', label: `Payments Ledger (${payments.length})`, icon: ReceiptIndianRupee },
            { id: 'logs', label: `Bank Email Logs (${emailLogs.length})`, icon: MailCheck },
            { id: 'settings', label: 'Profile, UPI & Bank Email', icon: Settings },
            ...(import.meta.env.DEV
              ? [{ id: 'simulator', label: 'Dev Email Simulator', icon: ShieldAlert }]
              : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                activeTab === tab.id
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white hover:text-navy-900'
              }`}
            >
              <tab.icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => loadStudioData(selectedPhotographerId)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-white hover:text-navy-900"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="mt-6">
        {activeTab === 'events' && (
          <div className="grid gap-5 md:grid-cols-2">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
              >
                <div className="flex gap-4">
                  <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {ev.cover_preview_url ? (
                      <img
                        src={ev.cover_preview_url}
                        alt={ev.title}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-400">
                        <Camera className="h-6 w-6" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate font-display text-lg font-semibold text-navy-900">
                        {ev.title}
                      </h3>
                      <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-700">
                        {formatInrFromPaise(ev.price_per_photo_paise)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(ev.event_date)} · {ev.location || 'Venue TBD'}
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                      /gallery/{ev.slug} · {ev.photo_count} photo(s)
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        setUploadTargetEvent(ev);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-700"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openManageEvent(ev)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Manage &amp; Pricing</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => copyGalleryLink(ev.slug)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>{copiedSlug === ev.slug ? 'Copied!' : 'Share'}</span>
                    </button>
                    <Link
                      to={`/gallery/${ev.slug}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
                    >
                      <span>Gallery</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="space-y-4">
            {/* Status Filter Pills */}
            <div className="flex flex-wrap gap-2">
              {[
                { id: 'all', label: `All (${payments.length})` },
                { id: 'successful', label: `Successful (${paymentCounts.verified.length})` },
                { id: 'pending', label: `Pending (${paymentCounts.pending.length})` },
                { id: 'expired', label: `Expired (${paymentCounts.expired.length})` },
                { id: 'suspicious', label: `Suspicious / Rejected (${paymentCounts.suspicious.length})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setPaymentFilter(pill.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    paymentFilter === pill.id
                      ? pill.id === 'suspicious'
                        ? 'bg-rose-600 text-white'
                        : 'bg-navy-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3.5">Payment Ref</th>
                      <th className="px-4 py-3.5">Guest</th>
                      <th className="px-4 py-3.5">Event</th>
                      <th className="px-4 py-3.5">Photos</th>
                      <th className="px-4 py-3.5">Amount</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">UTR / Rejection Note</th>
                      <th className="px-4 py-3.5">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPayments.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                          No {paymentFilter === 'all' ? '' : paymentFilter} payment requests found.
                        </td>
                      </tr>
                    ) : (
                      filteredPayments.map((p) => (
                        <tr
                          key={p.id}
                          className={`hover:bg-slate-50/70 ${
                            p.suspicious_flag || p.status === 'REJECTED' || p.status === 'DUPLICATE'
                              ? 'bg-rose-50/30'
                              : ''
                          }`}
                        >
                          <td className="px-4 py-3.5 font-mono font-semibold text-navy-900">
                            <Link
                              to={`/checkout/${p.payment_reference}`}
                              className="hover:text-brand-600 hover:underline"
                            >
                              {p.payment_reference}
                            </Link>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-navy-900">{p.guest_name}</p>
                            <p className="text-slate-500">{p.guest_email}</p>
                          </td>
                          <td className="px-4 py-3.5 text-slate-700">{p.event_title}</td>
                          <td className="px-4 py-3.5 tabular-nums">{p.photo_count}</td>
                          <td className="px-4 py-3.5 font-mono font-semibold text-navy-900 tabular-nums">
                            {formatInrFromPaise(p.amount_paise)}
                          </td>
                          <td className="px-4 py-3.5">
                            <StatusBadge status={p.status} />
                          </td>
                          <td className="max-w-xs px-4 py-3.5">
                            {p.upi_transaction_id ? (
                              <span className="font-mono text-slate-700">
                                {p.upi_transaction_id}
                              </span>
                            ) : p.rejection_reason ? (
                              <span className="inline-flex items-start gap-1 text-[11px] font-medium text-rose-700">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>{p.rejection_reason}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-500">
                            {formatDateTime(p.verified_at || p.created_at)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3.5">Received</th>
                    <th className="px-4 py-3.5">Sender</th>
                    <th className="px-4 py-3.5">SPF / DKIM</th>
                    <th className="px-4 py-3.5">Parsed Ref</th>
                    <th className="px-4 py-3.5">Amount</th>
                    <th className="px-4 py-3.5">Parsed UTR</th>
                    <th className="px-4 py-3.5">Verification Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {emailLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No bank email notifications processed yet.
                      </td>
                    </tr>
                  ) : (
                    emailLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5 text-slate-500">
                          {formatDateTime(log.received_at)}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-navy-900">
                          <span>{log.sender_email}</span>
                          {log.is_simulated && (
                            <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              SIMULATED
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono">
                          {log.spf_pass && log.dkim_pass ? (
                            <span className="text-emerald-700">PASS</span>
                          ) : (
                            <span className="text-rose-600">FAIL</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-navy-900">
                          {log.payment_reference || '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono tabular-nums">
                          {log.amount_paise ? formatInrFromPaise(log.amount_paise) : '—'}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-600">
                          {log.utr || '—'}
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge status={log.outcome} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'settings' && activePhotographer && (
          <form
            onSubmit={handleUpdateProfile}
            className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-card"
          >
            <h3 className="font-display text-xl font-semibold text-navy-900">
              Studio Profile, UPI ID &amp; Bank Alert Email
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              All guest UPI QR codes and Cloudflare Email Worker verification match against this
              studio profile.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Studio Name
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.studioName}
                  onChange={(e) => setProfileForm({ ...profileForm, studioName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Registered UPI ID (VPA)
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.upiId}
                  onChange={(e) => setProfileForm({ ...profileForm, upiId: e.target.value })}
                  placeholder="name@okicici"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-navy-900 outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Bank Notification Email
                </label>
                <input
                  type="email"
                  required
                  value={profileForm.bankAlertEmail}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, bankAlertEmail: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm text-navy-900 outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  City
                </label>
                <input
                  type="text"
                  value={profileForm.city}
                  onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-brand-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Account Email
                </label>
                <input
                  type="text"
                  disabled
                  value={activePhotographer.email}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Studio Bio
                </label>
                <textarea
                  rows={2}
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-navy-900 outline-none focus:border-brand-500"
                />
              </div>
            </div>

            {formError && <p className="mt-3 text-xs font-medium text-rose-600">{formError}</p>}

            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-navy-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Studio Profile & UPI'}
              </button>
            </div>
          </form>
        )}

        {import.meta.env.DEV && activeTab === 'simulator' && (
          <div className="max-w-2xl rounded-2xl border border-amber-200 bg-white p-6 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-semibold text-navy-900">
                Development Bank Email Simulator
              </h3>
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                DEV ONLY · Marked is_simulated=true
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Exercises the real Cloudflare Worker parser, HMAC signature check, and atomic backend
              verification for the 4 assignment scenarios. Never shown to guests or enabled in
              production.
            </p>

            <form onSubmit={handleRunDevSimulator} className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Target Payment Reference
                  </label>
                  <input
                    type="text"
                    required
                    value={simForm.paymentReference}
                    onChange={(e) => setSimForm({ ...simForm, paymentReference: e.target.value })}
                    placeholder="CEL-XXXXXXXX"
                    list="studio-payment-refs"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                  <datalist id="studio-payment-refs">
                    {payments.map((p) => (
                      <option key={p.id} value={p.payment_reference}>
                        {p.status} · {formatInrFromPaise(p.amount_paise)}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Test Scenario
                  </label>
                  <select
                    value={simForm.scenario}
                    onChange={(e) => setSimForm({ ...simForm, scenario: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium"
                  >
                    <option value="VALID">1. Valid Bank Credit Email</option>
                    <option value="UNTRUSTED">2. Fake / Untrusted Bank Email</option>
                    <option value="DUPLICATE_UTR">3. Duplicate UTR Reuse</option>
                    <option value="LATE_PAYMENT">4. Late Payment (After 5m Expiry)</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    UTR / Transaction ID (optional)
                  </label>
                  <input
                    type="text"
                    value={simForm.utr}
                    onChange={(e) => setSimForm({ ...simForm, utr: e.target.value })}
                    placeholder="Auto-generated 12-digit UTR"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Override Amount (Paise, optional)
                  </label>
                  <input
                    type="number"
                    value={simForm.amountPaise}
                    onChange={(e) => setSimForm({ ...simForm, amountPaise: e.target.value })}
                    placeholder="Exact payment amount"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-navy-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {submitting ? 'Simulating...' : 'Run Bank Email Simulation'}
              </button>
            </form>

            {simResult && (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-xs ${
                  simResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <p className="font-semibold">
                  Outcome: {simResult.data?.outcome || 'REJECTED'} (is_simulated=true)
                </p>
                <p className="mt-1">
                  {simResult.data?.reason ||
                    simResult.error ||
                    `Verified UTR ${simResult.data?.payment?.upi_transaction_id}`}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Manage Event & Individual Photo Pricing Modal */}
      <Modal
        open={Boolean(manageEvent)}
        onClose={() => setManageEvent(null)}
        maxWidth="max-w-3xl"
        title="Manage Event & Photograph Pricing"
        subtitle={manageEvent ? `/gallery/${manageEvent.slug}` : ''}
      >
        {manageEvent && (
          <div className="space-y-6">
            <form onSubmit={handleSaveEventDetails} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Event Details &amp; Default Price
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Event Title
                  </label>
                  <input
                    type="text"
                    required
                    value={eventEditForm.title}
                    onChange={(e) => setEventEditForm({ ...eventEditForm, title: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Default Price (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={eventEditForm.priceInr}
                    onChange={(e) =>
                      setEventEditForm({ ...eventEditForm, priceInr: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-sm"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                  type="text"
                  value={eventEditForm.location}
                  onChange={(e) => setEventEditForm({ ...eventEditForm, location: e.target.value })}
                  placeholder="Venue / City"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-navy-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Save Event
                </button>
              </div>
            </form>

            <div>
              <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-600">
                Per-Photograph Pricing ({manageEvent.photographs?.length || 0} photos)
              </p>
              {manageEventLoading ? (
                <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
              ) : (manageEvent.photographs || []).length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                  No photographs uploaded in this event yet.
                </p>
              ) : (
                <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                  {manageEvent.photographs.map((ph) => (
                    <div key={ph.id} className="flex items-center justify-between gap-3 p-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={ph.preview_url}
                          alt={ph.title}
                          className="h-11 w-14 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-navy-900">{ph.title}</p>
                          <p className="font-mono text-[11px] text-slate-400">
                            {ph.file_name} · {ph.capture_label}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <div className="relative">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">
                            ₹
                          </span>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={photoPriceDrafts[ph.id] ?? String(ph.price_paise / 100)}
                            onChange={(e) =>
                              setPhotoPriceDrafts({
                                ...photoPriceDrafts,
                                [ph.id]: e.target.value,
                              })
                            }
                            className="w-24 rounded-lg border border-slate-200 py-1.5 pl-6 pr-2 font-mono text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSavePhotoPrice(ph.id)}
                          className="rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                        >
                          Update
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}
          </div>
        )}
      </Modal>

      {/* Register Photographer Modal */}
      <Modal
        open={registerModalOpen}
        onClose={() => setRegisterModalOpen(false)}
        title="Register Photographer & UPI ID"
        subtitle="Payments settle 100% directly to the photographer’s registered VPA."
      >
        <form onSubmit={handleRegisterPhotographer} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Full Name</label>
              <input
                type="text"
                required
                value={regForm.fullName}
                onChange={(e) => setRegForm({ ...regForm, fullName: e.target.value })}
                placeholder="Riya Deshmukh"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Studio Name</label>
              <input
                type="text"
                required
                value={regForm.studioName}
                onChange={(e) => setRegForm({ ...regForm, studioName: e.target.value })}
                placeholder="Atelier Riya"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Email</label>
              <input
                type="email"
                required
                value={regForm.email}
                onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                placeholder="riya@atelier.in"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                UPI ID (VPA)
              </label>
              <input
                type="text"
                required
                value={regForm.upiId}
                onChange={(e) => setRegForm({ ...regForm, upiId: e.target.value })}
                placeholder="riya.atelier@okhdfcbank"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">City</label>
              <input
                type="text"
                value={regForm.city}
                onChange={(e) => setRegForm({ ...regForm, city: e.target.value })}
                placeholder="Pune"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Bank Alert Email
              </label>
              <input
                type="email"
                value={regForm.bankAlertEmail}
                onChange={(e) => setRegForm({ ...regForm, bankAlertEmail: e.target.value })}
                placeholder="alerts+riya@celebrare.app"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRegisterModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              {submitting ? 'Registering...' : 'Register Studio'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create Event Modal */}
      <Modal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        title="Create New Event Gallery"
        subtitle={activePhotographer ? `Hosted by ${activePhotographer.studio_name}` : ''}
      >
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Event Title</label>
            <input
              type="text"
              required
              value={eventForm.title}
              onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
              placeholder="e.g. Vikram & Tara Reception"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Event Date</label>
              <input
                type="date"
                required
                value={eventForm.eventDate}
                onChange={(e) => setEventForm({ ...eventForm, eventDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Price / Photo (₹)
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={eventForm.priceInr}
                onChange={(e) => setEventForm({ ...eventForm, priceInr: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Location</label>
              <input
                type="text"
                value={eventForm.location}
                onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                placeholder="Jaipur"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Description</label>
            <textarea
              rows={2}
              value={eventForm.description}
              onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              placeholder="Notes for guests browsing this event gallery..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEventModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              {submitting ? 'Creating...' : 'Create Event'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Upload Photographs Modal */}
      <Modal
        open={Boolean(uploadTargetEvent)}
        onClose={() => {
          setUploadTargetEvent(null);
          setUploadFiles([]);
        }}
        title="Upload Private Event Photographs"
        subtitle={uploadTargetEvent ? `Event: ${uploadTargetEvent.title}` : ''}
      >
        <form onSubmit={handleUploadPhotos} className="space-y-4">
          <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-6 text-center">
            <Upload className="mx-auto h-7 w-7 text-brand-600" />
            <p className="mt-2 text-xs font-semibold text-navy-900">
              Select high-resolution JPEG/PNG originals
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Originals are stored privately; guests only see watermarked previews until verified UPI
              payment.
            </p>
            <input
              type="file"
              accept="image/*"
              multiple
              required
              onChange={(e) => setUploadFiles(Array.from(e.target.files || []))}
              className="mt-4 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-brand-700"
            />
            {uploadFiles.length > 0 && (
              <p className="mt-2 font-mono text-xs text-emerald-700">
                {uploadFiles.length} file(s) ready to upload
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Gallery Tag / Category
              </label>
              <input
                type="text"
                value={uploadLabel}
                onChange={(e) => setUploadLabel(e.target.value)}
                placeholder="Candid, Stage, Portraits..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Price Override (₹, optional)
              </label>
              <input
                type="number"
                min="1"
                step="1"
                value={uploadPriceInr}
                onChange={(e) => setUploadPriceInr(e.target.value)}
                placeholder={
                  uploadTargetEvent
                    ? `Default ₹${uploadTargetEvent.price_per_photo_paise / 100}`
                    : ''
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          {formError && <p className="text-xs font-medium text-rose-600">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setUploadTargetEvent(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadFiles.length === 0}
              className="rounded-xl bg-brand-600 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {submitting ? 'Uploading...' : `Upload ${uploadFiles.length || ''} Photo(s)`}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
