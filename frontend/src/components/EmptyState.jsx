export default function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="panel p-8 text-center flex flex-col items-center justify-center">
      {Icon && (
        <div className="w-11 h-11 rounded-md bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700 flex items-center justify-center text-slate-400 mb-3">
          <Icon className="w-5 h-5" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {description && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
