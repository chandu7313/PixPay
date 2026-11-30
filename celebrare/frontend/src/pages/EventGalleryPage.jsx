import {
  ArrowLeft,
  Calendar,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { Modal } from '../components/Modal.jsx';
import { PhotoProofCard } from '../components/PhotoProofCard.jsx';
import { formatDate, formatInrFromPaise } from '../utils/format.js';

export function EventGalleryPage() {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [selectedIds, setSelectedIds] = useState([]);
  const [inspectPhoto, setInspectPhoto] = useState(null);

  // Guest checkout details modal -> creates payment request on backend -> navigates to /checkout/:ref
  const [checkoutPromptOpen, setCheckoutPromptOpen] = useState(false);
  const [quote, setQuote] = useState(null);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    setSelectedIds([]);
    api
      .getEvent(slug)
      .then((res) => setEvent(res.event))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug]);

  const categories = useMemo(() => {
    const labels = new Set(['All']);
    for (const ph of event?.photographs || []) {
      if (ph.capture_label) labels.add(ph.capture_label);
    }
    return Array.from(labels);
  }, [event]);

  const filteredPhotos = useMemo(() => {
    const photos = event?.photographs || [];
    if (activeCategory === 'All') return photos;
    return photos.filter((p) => p.capture_label === activeCategory);
  }, [event, activeCategory]);

  const selectedPhotos = useMemo(() => {
    const map = new Set(selectedIds);
    return (event?.photographs || []).filter((p) => map.has(p.id));
  }, [event, selectedIds]);

  const totalPaise = selectedPhotos.reduce((sum, p) => sum + p.price_paise, 0);

  function togglePhoto(photoId) {
    setSelectedIds((prev) =>
      prev.includes(photoId) ? prev.filter((id) => id !== photoId) : [...prev, photoId]
    );
  }

  async function handleStartCheckout(e) {
    e.preventDefault();
    if (!event || selectedPhotos.length === 0) return;

    setCheckoutError('');
    setCreatingPayment(true);
    try {
      const res = await api.createPaymentRequest({
        eventId: event.id,
        guestName,
        guestEmail,
        photoIds: selectedPhotos.map((p) => p.id),
      });
      setCheckoutPromptOpen(false);
      navigate(`/checkout/${res.payment.payment_reference}`);
    } catch (err) {
      setCheckoutError(err.message);
    } finally {
      setCreatingPayment(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-44 animate-pulse rounded-3xl bg-slate-100" />
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h2 className="font-display text-2xl font-semibold text-navy-900">Gallery Unavailable</h2>
        <p className="mt-2 text-sm text-slate-600">{error || 'Event not found.'}</p>
        <Link
          to="/gallery"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Galleries</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="pb-28">
      {/* Light-Table Editorial Hero */}
      <section className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <Link
            to="/gallery"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>All Event Galleries</span>
          </Link>

          <div className="mt-5 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {event.photographer?.studio_name} · Direct UPI {event.photographer?.upi_id}
                </span>
              </div>

              <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight text-navy-900 sm:text-4xl">
                {event.title}
              </h1>

              {event.description && (
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
                  {event.description}
                </p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-brand-600" />
                  {formatDate(event.event_date)}
                </span>
                {event.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-brand-600" />
                    {event.location}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  Originals unlock automatically after verified bank alert
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedIds((event.photographs || []).map((p) => p.id))}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-navy-900 transition hover:bg-slate-50"
              >
                Select All ({event.photographs?.length || 0})
              </button>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Clear ({selectedIds.length})
                </button>
              )}
            </div>
          </div>

          {/* Filter Pills */}
          {categories.length > 1 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    activeCategory === cat
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Proofing Grid */}
      <section className="mx-auto mt-8 max-w-7xl px-4 sm:px-6 lg:px-8">
        {filteredPhotos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No photographs uploaded to this event yet. Photographers can upload shots from the
            Studio Dashboard.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPhotos.map((photo) => (
              <PhotoProofCard
                key={photo.id}
                photo={photo}
                selected={selectedIds.includes(photo.id)}
                onToggle={togglePhoto}
                onInspect={setInspectPhoto}
              />
            ))}
          </div>
        )}
      </section>

      {/* Floating Glassmorphic Proofing Selection Dock */}
      {selectedPhotos.length > 0 && (
        <div className="fixed inset-x-0 bottom-5 z-30 mx-auto max-w-3xl px-4 animate-fade-slide-up">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-navy-900/10 bg-navy-900/95 px-5 py-3.5 text-white shadow-float backdrop-blur-md">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2 overflow-hidden">
                {selectedPhotos.slice(0, 3).map((ph) => (
                  <img
                    key={ph.id}
                    src={ph.preview_url}
                    alt={ph.title}
                    className="h-9 w-9 rounded-lg border-2 border-navy-900 object-cover"
                  />
                ))}
              </div>
              <div>
                <p className="text-xs font-semibold text-white">
                  {selectedPhotos.length} photograph{selectedPhotos.length > 1 ? 's' : ''} selected
                </p>
                <p className="font-mono text-xs text-indigo-200 tabular-nums">
                  Total: {formatInrFromPaise(totalPaise)} · Direct to {event.photographer?.upi_id}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                setCheckoutError('');
                setCheckoutPromptOpen(true);
                try {
                  const res = await api.calculateGuestQuote({
                    eventId: event.id,
                    photoIds: selectedPhotos.map((p) => p.id),
                  });
                  setQuote(res.quote);
                } catch (err) {
                  setCheckoutError(err.message);
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-blue-500 px-5 py-2.5 text-xs font-semibold text-white shadow-md transition hover:brightness-110"
            >
              <QrCode className="h-4 w-4" />
              <span>Checkout · {formatInrFromPaise(totalPaise)}</span>
            </button>
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      <Modal
        open={Boolean(inspectPhoto)}
        onClose={() => setInspectPhoto(null)}
        maxWidth="max-w-3xl"
        title={inspectPhoto?.title || ''}
        subtitle={inspectPhoto ? `${inspectPhoto.file_name} · Watermarked Proof Preview` : ''}
      >
        {inspectPhoto && (
          <div className="space-y-4">
            <div className="relative overflow-hidden rounded-xl bg-slate-100">
              <img
                src={inspectPhoto.preview_url}
                alt={inspectPhoto.title}
                className="max-h-[65vh] w-full object-contain"
              />
              <div className="proofing-watermark pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="rounded-full border border-white/30 bg-navy-950/35 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.25em] text-white">
                  Celebrare Proof · Original Private
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                <span>Original uncompressed file unlocks upon verified UPI payment</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  togglePhoto(inspectPhoto.id);
                  setInspectPhoto(null);
                }}
                className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                {selectedIds.includes(inspectPhoto.id)
                  ? 'Remove from Selection'
                  : `Select for ${formatInrFromPaise(inspectPhoto.price_paise)}`}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Guest Details Modal before redirecting to /checkout/:paymentReference */}
      <Modal
        open={checkoutPromptOpen}
        onClose={() => setCheckoutPromptOpen(false)}
        title="Proceed to Direct UPI Checkout"
        subtitle={`${event.photographer?.studio_name} · ${quote?.photoCount ?? selectedPhotos.length} photograph(s) · ${formatInrFromPaise(quote?.amountPaise ?? totalPaise)}`}
      >
        <form onSubmit={handleStartCheckout} className="space-y-4">
          <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-3.5 text-xs text-slate-700">
            100% of{' '}
            <strong className="font-mono">
              {formatInrFromPaise(quote?.amountPaise ?? totalPaise)}
            </strong>{' '}
            goes directly to{' '}
            <strong className="font-mono text-navy-900">{event.photographer?.upi_id}</strong>. A
            unique 5-minute UPI QR request will be generated on the next screen.
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Your Full Name
              </label>
              <input
                type="text"
                required
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g. Kabir Sharma"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Email for Receipt
              </label>
              <input
                type="email"
                required
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                placeholder="kabir@example.com"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {checkoutError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {checkoutError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCheckoutPromptOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingPayment}
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <QrCode className="h-4 w-4" />
              <span>{creatingPayment ? 'Creating Request...' : 'Continue to UPI QR'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
