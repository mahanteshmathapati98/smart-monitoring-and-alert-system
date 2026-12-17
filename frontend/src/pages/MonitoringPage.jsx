import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  Check,
  RefreshCw
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import {
  formatPercent,
  formatBps,
  formatUptime,
  formatDateTime,
  formatTimeShort,
  formatBytes
} from '../utils/formatters';

export default function MonitoringPage() {
  const { canManage } = useAuth();
  const { lastWsEvent } = useOutletContext() || {};
  const [searchParams, setSearchParams] = useSearchParams();

  const [servers, setServers] = useState([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('serverId') || '');
  const [minutes, setMinutes] = useState(60);
  const [telemetry, setTelemetry] = useState(null);
  const [anomalies, setAnomalies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadServers = useCallback(async () => {
    const res = await api.get('/servers');
    const list = res.data.data || [];
    setServers(list);
    if (!selectedId && list.length > 0) {
      setSelectedId(list[0]._id);
    }
    return list;
  }, [selectedId]);

  const loadServerTelemetry = useCallback(async (id, rangeMins) => {
    if (!id) {
      setLoading(false);
      return;
    }
    try {
      const [monRes, anomRes] = await Promise.all([
        api.get(`/monitoring/servers/${id}`, { params: { minutes: rangeMins } }),
        api.get('/monitoring/anomalies', { params: { limit: 20 } })
      ]);
      setTelemetry(monRes.data);
      setAnomalies(
        (anomRes.data.data || []).filter(
          (a) => !a.serverId || String(a.serverId) === String(id)
        )
      );
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch Prometheus monitoring telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadServers();
  }, [loadServers]);

  useEffect(() => {
    if (selectedId) {
      setSearchParams({ serverId: selectedId });
      loadServerTelemetry(selectedId, minutes);
      const timer = setInterval(() => loadServerTelemetry(selectedId, minutes), 7000);
      return () => clearInterval(timer);
    } else {
      setLoading(false);
    }
  }, [selectedId, minutes, loadServerTelemetry, setSearchParams]);

  useEffect(() => {
    if (lastWsEvent?.type === 'monitoring:update' && selectedId) {
      loadServerTelemetry(selectedId, minutes);
    }
  }, [lastWsEvent, selectedId, minutes, loadServerTelemetry]);

  const handleAcknowledgeAnomaly = async (id) => {
    await api.put(`/monitoring/anomalies/${id}/acknowledge`);
    loadServerTelemetry(selectedId, minutes);
  };

  if (loading && !telemetry) {
    return <LoadingSpinner label="Connecting to Prometheus metrics stream..." />;
  }

  const server = telemetry?.server;
  const m = server?.lastMetrics || {};
  const chartData = (telemetry?.timeSeries || []).map((p) => ({
    time: formatTimeShort(p.timestamp),
    cpu: p.cpuPercent ?? null,
    memory: p.memoryPercent ?? null,
    rxKB: p.networkRxBps !== undefined && p.networkRxBps !== null ? Number((p.networkRxBps / 1024).toFixed(2)) : null,
    txKB: p.networkTxBps !== undefined && p.networkTxBps !== null ? Number((p.networkTxBps / 1024).toFixed(2)) : null
  }));

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Real-Time Monitoring</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live Prometheus HTTP API metrics • Auto-refresh every 7s • Source: {telemetry?.source || 'unavailable'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="input-field w-56"
          >
            {servers.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name} ({s.os})
              </option>
            ))}
          </select>

          <select
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className="input-field w-32"
          >
            <option value={15}>Last 15m</option>
            <option value={60}>Last 1h</option>
            <option value={180}>Last 3h</option>
            <option value={360}>Last 6h</option>
            <option value={1440}>Last 24h</option>
          </select>

          <button onClick={() => loadServerTelemetry(selectedId, minutes)} className="btn-secondary">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {error}
        </div>
      )}

      {telemetry && !telemetry.prometheusConnected && (
        <div className="p-3 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Prometheus Connection Error</p>
            <p className="mt-0.5">{telemetry.prometheusError || 'Prometheus is unreachable.'}</p>
          </div>
        </div>
      )}

      {!server ? (
        <EmptyState
          icon={Activity}
          title="No server selected"
          description="Add a server on the Servers page to view live Prometheus charts."
        />
      ) : (
        <>
          {/* Current Snapshot Strip */}
          <div className="panel p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
            <div>
              <span className="text-slate-400 block">Status</span>
              <div className="mt-1"><StatusBadge status={server.status} /></div>
            </div>
            <div>
              <span className="text-slate-400 block">CPU Usage</span>
              <span className="mt-1 block text-base font-mono font-semibold">{formatPercent(m.cpuPercent)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Memory Usage</span>
              <span className="mt-1 block text-base font-mono font-semibold">{formatPercent(m.memoryPercent)}</span>
              {m.memoryTotalBytes && (
                <span className="text-[11px] text-slate-400">
                  {formatBytes(m.memoryUsedBytes)} / {formatBytes(m.memoryTotalBytes)}
                </span>
              )}
            </div>
            <div>
              <span className="text-slate-400 block">Disk Usage</span>
              <span className="mt-1 block text-base font-mono font-semibold">{formatPercent(m.diskPercent)}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Network Rx / Tx</span>
              <span className="mt-1 block font-mono font-semibold">
                {m.metricsAvailable ? `${formatBps(m.networkRxBps)} / ${formatBps(m.networkTxBps)}` : 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">System Uptime</span>
              <span className="mt-1 block font-mono font-semibold">{formatUptime(m.uptimeSeconds)}</span>
              <span className="text-[11px] text-slate-400">
                Last sync: {m.lastUpdated ? formatDateTime(m.lastUpdated) : 'Never'}
              </span>
            </div>
          </div>

          {/* Time-Series Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="panel p-4">
              <h2 className="text-sm font-semibold mb-3">CPU Utilization Over Time (%)</h2>
              {chartData.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No time-series points returned for this interval.
                </div>
              )}
            </div>

            <div className="panel p-4">
              <h2 className="text-sm font-semibold mb-3">Memory Utilization Over Time (%)</h2>
              {chartData.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Area type="monotone" dataKey="memory" name="RAM %" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No time-series points returned for this interval.
                </div>
              )}
            </div>

            <div className="panel p-4 lg:col-span-2">
              <h2 className="text-sm font-semibold mb-3">Network I/O Throughput (KB/s)</h2>
              {chartData.length > 0 ? (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} unit=" KB/s" />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Line type="monotone" dataKey="rxKB" name="Receive KB/s" stroke="#3b82f6" dot={false} />
                      <Line type="monotone" dataKey="txKB" name="Transmit KB/s" stroke="#f59e0b" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No network throughput samples available.
                </div>
              )}
            </div>
          </div>

          {/* Python Statistical Anomalies Section */}
          <div className="panel overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BrainCircuit className="w-4 h-4 text-blue-500" />
                <h2 className="text-sm font-semibold">Statistical Anomaly Detection History</h2>
              </div>
              <span className="text-[11px] text-slate-400">
                Advisory warnings (rolling mean &amp; std Z-score) — separate from threshold failures
              </span>
            </div>
            {anomalies.length === 0 ? (
              <p className="p-6 text-xs text-slate-400 text-center">
                No statistical anomalies recorded for this host.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-navy-700">
                {anomalies.map((an) => (
                  <div key={an._id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold">
                        {an.metric.toUpperCase()} Anomaly • Z-Score {an.zScore}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{an.summary}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatDateTime(an.detectedAt)}
                      </p>
                    </div>
                    {!an.acknowledged && canManage ? (
                      <button
                        onClick={() => handleAcknowledgeAnomaly(an._id)}
                        className="btn-secondary text-xs py-1 px-2.5"
                      >
                        <Check className="w-3.5 h-3.5" /> Dismiss
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {an.acknowledged ? 'Acknowledged' : 'Advisory'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
