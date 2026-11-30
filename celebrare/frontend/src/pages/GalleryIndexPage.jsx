import { AlertCircle, Calendar, Camera, MapPin, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { formatDate, formatInrFromPaise } from '../utils/format.js';

export function GalleryIndexPage() {
  const [events, setEvents] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .listEvents()
      .then((res) => setEvents(res.events || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = events.filter((ev) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      ev.title.toLowerCase().includes(q) ||
      (ev.location || '').toLowerCase().includes(q) ||
      (ev.photographer?.studio_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-8 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
            Guest Proofing Portal
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-navy-900 sm:text-4xl">
            Find Your Event Gallery
          </h1>
          <p className="mt-2 max-w-xl text-sm text-slate-600">
            Select your favourite candid shots, pay the event photographer directly via UPI, and
            download full-resolution originals in seconds.
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search event, venue, or studio..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-navy-900 shadow-sm outline-none transition focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
          />
        </div>
      </div>

      {error && (
        <div className="mt-6 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-80 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Camera className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="mt-3 font-display text-xl font-semibold text-navy-900">
            No matching event galleries
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing your search filter or create a new event in the Photographer Studio.
          </p>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ev) => (
            <Link
              key={ev.id}
              to={`/gallery/${ev.slug}`}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition-all duration-300 hover:-translate-y-1 hover:shadow-soft"
            >
              <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                {ev.cover_preview_url ? (
                  <img
                    src={ev.cover_preview_url}
                    alt={ev.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <Camera className="h-8 w-8" />
                  </div>
                )}
                <span className="absolute right-3 top-3 rounded-full bg-white/95 px-2.5 py-1 font-mono text-xs font-semibold text-navy-900 shadow-sm">
                  {formatInrFromPaise(ev.price_per_photo_paise)} / photo
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between p-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
                    {ev.photographer?.studio_name || ev.photographer?.full_name}
                  </p>
                  <h2 className="mt-1 font-display text-xl font-semibold text-navy-900 group-hover:text-brand-700">
                    {ev.title}
                  </h2>
                  {ev.description && (
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {ev.description}
                    </p>
                  )}
                </div>

                <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDate(ev.event_date)}
                    </span>
                    <span className="font-semibold text-navy-900">{ev.photo_count} photos</span>
                  </div>
                  {ev.location && (
                    <p className="inline-flex items-center gap-1.5 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{ev.location}</span>
                    </p>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
