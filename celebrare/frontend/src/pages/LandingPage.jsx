import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  MailCheck,
  QrCode,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { formatDate, formatInrFromPaise } from '../utils/format.js';

export function LandingPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .listEvents()
      .then((res) => setEvents(res.events || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="relative overflow-hidden">
      {/* Subtle architectural aura */}
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_top,_rgba(99,85,245,0.12),_rgba(59,130,246,0.06)_45%,_transparent_75%)]" />

      {/* Hero Section */}
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-200/80 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-700 shadow-sm">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Zero Gateway Fees · Direct-to-Photographer UPI</span>
          </div>

          <h1 className="mt-6 font-display text-4xl font-semibold tracking-tight text-navy-900 sm:text-6xl sm:leading-[1.08]">
            Event photography, paid directly to the creator.
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Guests proof watermarked event galleries, scan a dynamic UPI QR code that pays the
            photographer&apos;s VPA directly, and unlock private high-resolution originals the
            moment Cloudflare Email Workers verify the bank credit alert.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to="/gallery"
              className="inline-flex items-center gap-2 rounded-xl bg-navy-900 px-6 py-3 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-700"
            >
              <span>Browse Event Galleries</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/studio"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-semibold text-navy-900 shadow-sm transition hover:border-brand-300 hover:bg-brand-50/40"
            >
              <Camera className="h-4 w-4 text-brand-600" />
              <span>Open Photographer Studio</span>
            </Link>
          </div>
        </div>

        {/* 4-Step Trust Architecture */}
        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: QrCode,
              title: '1. Direct UPI QR',
              desc: 'Dynamic INR QR bound to the photographer’s UPI ID and a unique CEL reference.',
            },
            {
              icon: Clock,
              title: '2. 5-Minute Window',
              desc: 'Server-enforced 300s expiry protects reconciliation and prevents stale matches.',
            },
            {
              icon: MailCheck,
              title: '3. Bank Email Worker',
              desc: 'Cloudflare Worker checks SPF/DKIM, signs payload via HMAC, and blocks duplicate UTRs.',
            },
            {
              icon: Lock,
              title: '4. Private Originals',
              desc: 'High-res files stay private in Supabase Storage until backend verification unlocks tokens.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-slate-200/90 bg-white/90 p-5 shadow-card backdrop-blur-sm"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <item.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-navy-900">{item.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Seeded Events */}
      <section className="border-t border-slate-200/80 bg-white py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
                Live Proofing Galleries
              </p>
              <h2 className="mt-1 font-display text-3xl font-semibold text-navy-900">
                Featured Event Collections
              </h2>
            </div>
            <Link
              to="/gallery"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
            >
              <span>View all events</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
                />
              ))}
            </div>
          ) : (
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              {events.slice(0, 4).map((ev) => (
                <Link
                  key={ev.id}
                  to={`/gallery/${ev.slug}`}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-soft"
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-slate-100">
                    {ev.cover_preview_url ? (
                      <img
                        src={ev.cover_preview_url}
                        alt={ev.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-slate-400">
                        <Camera className="h-10 w-10" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-navy-950/75 via-navy-950/15 to-transparent" />
                    <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4 text-white">
                      <div>
                        <p className="text-xs font-medium text-white/80">
                          {ev.photographer?.studio_name} · {formatDate(ev.event_date)}
                        </p>
                        <h3 className="mt-1 font-display text-2xl font-semibold">{ev.title}</h3>
                      </div>
                      <span className="shrink-0 rounded-full bg-white/95 px-3 py-1 font-mono text-xs font-semibold text-navy-900">
                        {formatInrFromPaise(ev.price_per_photo_paise)}/photo
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-5 py-4 text-xs text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      <span>
                        Direct UPI:{' '}
                        <strong className="font-mono text-navy-900">
                          {ev.photographer?.upi_id}
                        </strong>
                      </span>
                    </span>
                    <span className="font-semibold text-brand-700 group-hover:underline">
                      {ev.photo_count} photos →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
