import { Loader2 } from 'lucide-react';

export default function LoadingSpinner({ label = 'Loading telemetry...' }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-slate-500 dark:text-slate-400">
      <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
      <span className="text-sm">{label}</span>
    </div>
  );
}
