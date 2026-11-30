import { Camera, Compass, ShieldCheck, Sparkles } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

export function Navbar({ storageMode }) {
  const location = useLocation();
  const isStudio = location.pathname.startsWith('/studio');
  const isGallery = location.pathname.startsWith('/gallery');

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
        <Link to="/" className="group flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-navy-900 via-brand-700 to-blue-600 text-white shadow-sm transition-transform duration-200 group-hover:scale-105">
            <Camera className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-xl font-semibold tracking-tight text-navy-900">
                Celebrare
              </span>
              <span className="hidden rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-brand-700 sm:inline-block">
                Direct UPI
              </span>
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2">
          <Link
            to="/gallery"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isGallery
                ? 'bg-brand-50 text-brand-700'
                : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
            }`}
          >
            <Compass className="h-4 w-4" />
            <span>Guest Galleries</span>
          </Link>

          <Link
            to="/studio"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isStudio
                ? 'bg-navy-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Photographer Studio</span>
          </Link>

          {storageMode && (
            <div
              title={
                storageMode === 'supabase'
                  ? 'Connected to Supabase PostgreSQL & Storage'
                  : 'Running with seeded local demo store'
              }
              className="ml-1 hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 md:inline-flex"
            >
              <ShieldCheck
                className={`h-3.5 w-3.5 ${
                  storageMode === 'supabase' ? 'text-emerald-600' : 'text-brand-600'
                }`}
              />
              <span>{storageMode === 'supabase' ? 'Supabase Live' : 'Demo Store'}</span>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
