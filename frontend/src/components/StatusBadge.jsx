const STATUS_STYLES = {
  Healthy: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  running: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  resolved: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  Warning: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  WARNING: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  Critical: 'bg-red-500/10 text-red-400 border-red-500/30',
  CRITICAL: 'bg-red-500/10 text-red-400 border-red-500/30',
  active: 'bg-red-500/10 text-red-400 border-red-500/30',
  Offline: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  exited: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  Unknown: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  INFO: 'bg-blue-500/10 text-blue-400 border-blue-500/30'
};

const DOT_COLORS = {
  Healthy: 'bg-emerald-400',
  running: 'bg-emerald-400',
  resolved: 'bg-emerald-400',
  Warning: 'bg-amber-400',
  WARNING: 'bg-amber-400',
  Critical: 'bg-red-400',
  CRITICAL: 'bg-red-400',
  active: 'bg-red-400',
  Offline: 'bg-slate-400',
  exited: 'bg-slate-400',
  Unknown: 'bg-slate-400',
  INFO: 'bg-blue-400'
};

export default function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || 'bg-blue-500/10 text-blue-400 border-blue-500/30';
  const dot = DOT_COLORS[status] || 'bg-blue-400';

  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border ${style}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}
