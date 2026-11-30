import { Check, Eye, Lock } from 'lucide-react';
import { formatInrFromPaise } from '../utils/format.js';

export function PhotoProofCard({ photo, selected, onToggle, onInspect }) {
  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-white transition-all duration-200 ${
        selected
          ? 'border-brand-500 ring-2 ring-brand-500/20 shadow-soft'
          : 'border-slate-200/90 shadow-card hover:-translate-y-0.5 hover:border-slate-300'
      }`}
    >
      <div
        className="relative aspect-[4/3] cursor-pointer overflow-hidden bg-slate-100"
        onClick={() => onToggle(photo.id)}
      >
        <img
          src={photo.preview_url}
          alt={photo.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />

        {/* Proofing watermark layer to reinforce that originals remain private until verified payment */}
        <div className="proofing-watermark pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="select-none rounded-full border border-white/25 bg-navy-950/25 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/85 backdrop-blur-[2px]">
            Celebrare Proof
          </span>
        </div>

        {/* Top-left selection toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle(photo.id);
          }}
          className={`absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border transition-all ${
            selected
              ? 'border-brand-600 bg-brand-600 text-white shadow-md scale-105'
              : 'border-white/60 bg-navy-950/45 text-white/90 backdrop-blur-sm hover:bg-navy-900/75'
          }`}
          aria-label={selected ? 'Remove from selection' : 'Select photograph'}
        >
          {selected ? <Check className="h-4 w-4 stroke-[2.5]" /> : <span className="h-2.5 w-2.5 rounded-full border border-white/80" />}
        </button>

        {/* Top-right inspect lightbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInspect(photo);
          }}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-white/50 bg-navy-950/45 text-white opacity-0 backdrop-blur-sm transition-all hover:bg-navy-900/80 group-hover:opacity-100"
          aria-label="Inspect photograph"
        >
          <Eye className="h-4 w-4" />
        </button>

        {/* Bottom-left tag */}
        {photo.capture_label && (
          <span className="absolute bottom-3 left-3 rounded-full bg-navy-950/60 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
            {photo.capture_label}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-navy-900">{photo.title}</p>
          <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-slate-400">
            <Lock className="h-3 w-3" />
            <span className="truncate">{photo.file_name}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onToggle(photo.id)}
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
            selected
              ? 'bg-brand-600 text-white'
              : 'bg-slate-100 text-navy-900 hover:bg-brand-50 hover:text-brand-700'
          }`}
        >
          {selected ? 'Selected · ' : ''}
          {formatInrFromPaise(photo.price_paise)}
        </button>
      </div>
    </div>
  );
}
