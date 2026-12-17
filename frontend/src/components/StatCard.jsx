export default function StatCard({ title, value, subtitle, icon: Icon, tone = 'blue' }) {
  const toneClasses = {
    blue: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
    green: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20',
    orange: 'text-amber-500 bg-amber-500/10 border-amber-500/20',
    red: 'text-red-500 bg-red-500/10 border-red-500/20',
    slate: 'text-slate-400 bg-slate-500/10 border-slate-500/20'
  }[tone] || 'text-blue-500 bg-blue-500/10 border-blue-500/20';

  return (
    <div className="panel p-4 flex items-start justify-between">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
          {title}
        </p>
        <p className="mt-1.5 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
          {value}
        </p>
        {subtitle && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
        )}
      </div>
      {Icon && (
        <div className={`p-2 rounded-md border ${toneClasses}`}>
          <Icon className="w-5 h-5" />
        </div>
      )}
    </div>
  );
}
