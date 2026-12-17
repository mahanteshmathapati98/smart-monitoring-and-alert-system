import { useEffect, useState, useCallback } from 'react';
import { ShieldAlert, Plus, Trash2, X } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

const INITIAL_RULE = {
  name: '',
  metric: 'cpu',
  operator: '>',
  threshold: 80,
  durationSeconds: 60,
  severity: 'WARNING',
  targetOs: 'All',
  enabled: true,
  description: ''
};

export default function AlertRulesPage() {
  const { canManage, isAdmin } = useAuth();
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(INITIAL_RULE);
  const [error, setError] = useState('');

  const fetchRules = useCallback(async () => {
    try {
      const res = await api.get('/alert-rules');
      setRules(res.data.data || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load alert rules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRules();
  }, [fetchRules]);

  const handleToggle = async (rule) => {
    try {
      await api.put(`/alert-rules/${rule._id}`, { enabled: !rule.enabled });
      fetchRules();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to toggle rule.');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.post('/alert-rules', {
        ...form,
        threshold: Number(form.threshold),
        durationSeconds: Number(form.durationSeconds)
      });
      setModalOpen(false);
      setForm(INITIAL_RULE);
      fetchRules();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create rule.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this alert rule?')) return;
    try {
      await api.delete(`/alert-rules/${id}`);
      fetchRules();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete rule.');
    }
  };

  if (loading) return <LoadingSpinner label="Loading alert rules..." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Alert Rules</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure threshold-based monitoring rules evaluated against real exporter telemetry
          </p>
        </div>
        {canManage && (
          <button onClick={() => setModalOpen(true)} className="btn-primary self-start">
            <Plus className="w-4 h-4" />
            New Alert Rule
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rules.map((rule) => (
          <div key={rule._id} className="panel p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-blue-500" />
                  <h3 className="text-sm font-semibold">{rule.name}</h3>
                </div>
                <StatusBadge status={rule.severity} />
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {rule.description || `Condition: ${rule.metric} ${rule.operator} ${rule.threshold}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                  {rule.metric} {rule.operator} {rule.threshold}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                  OS: {rule.targetOs}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                  For: {rule.durationSeconds}s
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-navy-700 flex items-center justify-between text-xs">
              <button
                disabled={!canManage}
                onClick={() => handleToggle(rule)}
                className={`px-2.5 py-1 rounded text-xs font-medium border ${
                  rule.enabled
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-slate-500/10 text-slate-400 border-slate-500/30'
                }`}
              >
                {rule.enabled ? 'Enabled' : 'Disabled'}
              </button>

              {isAdmin && (
                <button
                  onClick={() => handleDelete(rule._id)}
                  className="p-1.5 rounded text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                  title="Delete rule"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="panel w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">Create Alert Rule</h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Rule Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Production CPU Spike"
                  className="input-field"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium mb-1">Metric</label>
                  <select
                    value={form.metric}
                    onChange={(e) => setForm({ ...form, metric: e.target.value })}
                    className="input-field"
                  >
                    <option value="cpu">CPU %</option>
                    <option value="memory">Memory %</option>
                    <option value="disk">Disk %</option>
                    <option value="availability">Availability</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Operator</label>
                  <select
                    value={form.operator}
                    onChange={(e) => setForm({ ...form, operator: e.target.value })}
                    className="input-field"
                  >
                    <option value=">">&gt;</option>
                    <option value=">=">&gt;=</option>
                    <option value="<">&lt;</option>
                    <option value="==">==</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Threshold</label>
                  <input
                    type="number"
                    required
                    value={form.threshold}
                    onChange={(e) => setForm({ ...form, threshold: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-medium mb-1">Severity</label>
                  <select
                    value={form.severity}
                    onChange={(e) => setForm({ ...form, severity: e.target.value })}
                    className="input-field"
                  >
                    <option value="INFO">INFO</option>
                    <option value="WARNING">WARNING</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Target OS</label>
                  <select
                    value={form.targetOs}
                    onChange={(e) => setForm({ ...form, targetOs: e.target.value })}
                    className="input-field"
                  >
                    <option value="All">All</option>
                    <option value="Linux">Linux</option>
                    <option value="Windows">Windows</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Description</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="input-field"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">Create Rule</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
