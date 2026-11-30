const STATUS_STYLES = {
  PENDING: {
    label: 'PENDING',
    classes: 'border-amber-200 bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
  },
  SUCCESS: {
    label: 'SUCCESS',
    classes: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dot: 'bg-emerald-500',
  },
  EXPIRED: {
    label: 'EXPIRED',
    classes: 'border-slate-200 bg-slate-100 text-slate-600',
    dot: 'bg-slate-400',
  },
  REJECTED: {
    label: 'REJECTED',
    classes: 'border-rose-200 bg-rose-50 text-rose-700',
    dot: 'bg-rose-500',
  },
  LATE_PAYMENT: {
    label: 'LATE PAYMENT',
    classes: 'border-orange-200 bg-orange-50 text-orange-800',
    dot: 'bg-orange-500',
  },
  DUPLICATE: {
    label: 'DUPLICATE UTR',
    classes: 'border-rose-200 bg-rose-50 text-rose-700',
    dot: 'bg-rose-600',
  },
  MANUAL_REVIEW: {
    label: 'MANUAL REVIEW',
    classes: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    dot: 'bg-indigo-500',
  },
  UNMATCHED: {
    label: 'UNMATCHED',
    classes: 'border-slate-200 bg-slate-100 text-slate-600',
    dot: 'bg-slate-400',
  },
};

export function StatusBadge({ status, customLabel }) {
  const normalized = String(status || '').toUpperCase();
  const style = STATUS_STYLES[normalized] || {
    label: status || 'Unknown',
    classes: 'border-slate-200 bg-slate-50 text-slate-700',
    dot: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${style.classes}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      <span>{customLabel || style.label}</span>
    </span>
  );
}
