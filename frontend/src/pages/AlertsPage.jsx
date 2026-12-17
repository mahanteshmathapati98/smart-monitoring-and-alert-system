import { useEffect, useState, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Bell, CheckCircle2, Search, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatDateTime } from '../utils/formatters';

export default function AlertsPage() {
  const { canManage } = useAuth();
  const { lastWsEvent, refreshActiveAlerts } = useOutletContext() || {};

  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('active');
  const [severity, setSeverity] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const fetchAlerts = useCallback(async () => {
    try {
      const params = { search, severity };
      if (tab === 'active') params.status = 'active';
      else if (tab === 'resolved') params.status = 'resolved';

      const res = await api.get('/alerts', { params });
      setAlerts(res.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [tab, severity, search]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  useEffect(() => {
    if (lastWsEvent?.type?.startsWith('alert:')) {
      fetchAlerts();
    }
  }, [lastWsEvent, fetchAlerts]);

  const handleAcknowledge = async (id) => {
    try {
      await api.put(`/alerts/${id}/acknowledge`);
      await fetchAlerts();
      if (refreshActiveAlerts) refreshActiveAlerts();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to acknowledge alert.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Alert Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Prometheus Alertmanager &amp; threshold alerts with deduplication and acknowledgement tracking
          </p>
        </div>
        <button onClick={fetchAlerts} className="btn-secondary self-start">
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* Tabs & Filters */}
      <div className="panel p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          {[
            { id: 'active', label: 'Active Alerts' },
            { id: 'resolved', label: 'Resolved History' },
            { id: 'all', label: 'All Alerts' }
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === t.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search alerts or hosts..."
              className="input-field pl-9 sm:w-56"
            />
          </div>
          <select
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
            className="input-field sm:w-40"
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="WARNING">WARNING</option>
            <option value="INFO">INFO</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading alerts..." />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No alerts match the current filter"
          description="System threshold alerts and Alertmanager events will appear here automatically."
        />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-navy-900 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Alert</th>
                  <th className="px-4 py-2.5">Server / Instance</th>
                  <th className="px-4 py-2.5">Severity</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Triggered</th>
                  <th className="px-4 py-2.5">Acknowledgement</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-700">
                {alerts.map((a) => (
                  <tr key={a._id} className="hover:bg-slate-50 dark:hover:bg-navy-850">
                    <td className="px-4 py-3 max-w-sm">
                      <p className="font-semibold text-slate-900 dark:text-white">{a.alertName}</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{a.message}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{a.serverName}</span>
                      {a.instance && (
                        <span className="block font-mono text-[11px] text-slate-400">{a.instance}</span>
                      )}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={a.severity} /></td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                      {a.resolvedAt && (
                        <span className="block text-[10px] text-slate-400 mt-0.5">
                          Resolved: {formatDateTime(a.resolvedAt)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-400">
                      {formatDateTime(a.triggeredAt)}
                    </td>
                    <td className="px-4 py-3 text-[11px]">
                      {a.acknowledged ? (
                        <span className="text-emerald-400">
                          Ack by {a.acknowledgedByName || 'Operator'}
                          <span className="block text-slate-400">{formatDateTime(a.acknowledgedAt)}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Unacknowledged</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!a.acknowledged && canManage && (
                        <button
                          onClick={() => handleAcknowledge(a._id)}
                          className="btn-secondary py-1 px-2.5 text-xs"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          Acknowledge
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
