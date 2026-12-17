import { useEffect, useState, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Server,
  CheckCircle2,
  AlertTriangle,
  XOctagon,
  PowerOff,
  BellRing,
  RefreshCw,
  AlertCircle,
  BrainCircuit,
  ArrowRight
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import api from '../services/api';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatPercent, formatBps, formatUptime, formatDateTime, formatTimeShort } from '../utils/formatters';

export default function OverviewPage() {
  const { lastWsEvent } = useOutletContext() || {};
  const [overview, setOverview] = useState(null);
  const [historySeries, setHistorySeries] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchOverview = useCallback(async () => {
    try {
      const [ovRes, histRes, anomRes] = await Promise.all([
        api.get('/monitoring/overview'),
        api.get('/monitoring/history', { params: { minutes: 120, limit: 200 } }),
        api.get('/monitoring/anomalies', { params: { acknowledged: 'false', limit: 5 } })
      ]);

      setOverview(ovRes.data);
      setAnomalies(anomRes.data.data || []);

      // Aggregate history rows by minute bucket across servers for fleet overview charts
      const raw = histRes.data.data || [];
      const bucketMap = new Map();
      for (const row of raw) {
        const key = new Date(row.timestamp).toISOString().slice(0, 16);
        if (!bucketMap.has(key)) {
          bucketMap.set(key, {
            time: formatTimeShort(row.timestamp),
            cpuSum: 0,
            cpuCnt: 0,
            memSum: 0,
            memCnt: 0,
            rxSum: 0,
            txSum: 0,
            onlineCount: 0,
            totalCount: 0
          });
        }
        const b = bucketMap.get(key);
        b.totalCount += 1;
        if (row.status !== 'Offline' && row.status !== 'Unknown') b.onlineCount += 1;
        if (typeof row.cpuPercent === 'number') {
          b.cpuSum += row.cpuPercent;
          b.cpuCnt += 1;
        }
        if (typeof row.memoryPercent === 'number') {
          b.memSum += row.memoryPercent;
          b.memCnt += 1;
        }
        if (typeof row.networkRxBps === 'number') b.rxSum += row.networkRxBps;
        if (typeof row.networkTxBps === 'number') b.txSum += row.networkTxBps;
      }

      const formatted = Array.from(bucketMap.values()).map((b) => ({
        time: b.time,
        cpu: b.cpuCnt ? Number((b.cpuSum / b.cpuCnt).toFixed(1)) : null,
        memory: b.memCnt ? Number((b.memSum / b.memCnt).toFixed(1)) : null,
        networkRxKB: Number((b.rxSum / 1024).toFixed(1)),
        networkTxKB: Number((b.txSum / 1024).toFixed(1)),
        uptimePct: b.totalCount ? Number(((b.onlineCount / b.totalCount) * 100).toFixed(1)) : 0
      }));
      setHistorySeries(formatted);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
    const timer = setInterval(fetchOverview, 8000);
    return () => clearInterval(timer);
  }, [fetchOverview]);

  useEffect(() => {
    if (lastWsEvent?.type === 'monitoring:update' || lastWsEvent?.type?.startsWith('alert:')) {
      fetchOverview();
    }
  }, [lastWsEvent, fetchOverview]);

  if (loading && !overview) {
    return <LoadingSpinner label="Loading infrastructure telemetry..." />;
  }

  const summary = overview?.summary || {
    totalServers: 0,
    healthyServers: 0,
    warningServers: 0,
    criticalServers: 0,
    offlineServers: 0,
    activeAlerts: 0
  };
  const telemetry = overview?.telemetry || {};
  const servers = overview?.servers || [];
  const recentAlerts = overview?.recentAlerts || [];

  const diskChartData = servers
    .filter((s) => s.lastMetrics?.diskPercent !== null && s.lastMetrics?.diskPercent !== undefined)
    .map((s) => ({
      name: s.name,
      disk: s.lastMetrics.diskPercent
    }));

  return (
    <div className="space-y-6">
      {/* Header & Telemetry Status */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Infrastructure Overview
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Last telemetry sync: {formatDateTime(telemetry.lastUpdated)}
          </p>
        </div>
        <button onClick={fetchOverview} className="btn-secondary self-start">
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Now
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Prometheus Connection Warning Banner */}
      {!telemetry.prometheusConnected && (
        <div className="p-3.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Prometheus Telemetry Disconnected</p>
            <p className="mt-0.5 opacity-90">
              {telemetry.prometheusError || 'Unable to reach Prometheus HTTP API.'} Live metrics are unavailable and servers cannot be verified until Prometheus and exporters are running.
            </p>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard title="Total Servers" value={summary.totalServers} icon={Server} tone="blue" />
        <StatCard title="Healthy" value={summary.healthyServers} icon={CheckCircle2} tone="green" />
        <StatCard title="Warning" value={summary.warningServers} icon={AlertTriangle} tone="orange" />
        <StatCard title="Critical" value={summary.criticalServers} icon={XOctagon} tone="red" />
        <StatCard title="Offline" value={summary.offlineServers} icon={PowerOff} tone="slate" />
        <StatCard title="Active Alerts" value={summary.activeAlerts} icon={BellRing} tone={summary.activeAlerts > 0 ? 'red' : 'green'} />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* CPU Usage Over Time */}
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Fleet CPU Utilization (%)</h2>
            <span className="text-[11px] text-slate-400">Last 2h summary</span>
          </div>
          {historySeries.some((d) => d.cpu !== null) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={historySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="cpu" name="Avg CPU %" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No CPU telemetry samples recorded yet.
            </div>
          )}
        </div>

        {/* RAM Usage Over Time */}
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Fleet Memory Utilization (%)</h2>
            <span className="text-[11px] text-slate-400">Last 2h summary</span>
          </div>
          {historySeries.some((d) => d.memory !== null) ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={historySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="memory" name="Avg RAM %" stroke="#10b981" fill="#10b981" fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No memory telemetry samples recorded yet.
            </div>
          )}
        </div>

        {/* Disk Utilization by Server */}
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Disk Utilization by Server (%)</h2>
            <span className="text-[11px] text-slate-400">Live exporter snapshot</span>
          </div>
          {diskChartData.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={diskChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                  />
                  <Bar dataKey="disk" name="Disk %" fill="#f59e0b" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No live disk metrics available (exporters offline).
            </div>
          )}
        </div>

        {/* Network Traffic & Uptime History */}
        <div className="panel p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Network Traffic (KB/s) & Availability (%)</h2>
            <span className="text-[11px] text-slate-400">Rx / Tx / Uptime</span>
          </div>
          {historySeries.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={historySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                  />
                  <Line type="monotone" dataKey="networkRxKB" name="Rx KB/s" stroke="#3b82f6" dot={false} />
                  <Line type="monotone" dataKey="networkTxKB" name="Tx KB/s" stroke="#f59e0b" dot={false} />
                  <Line type="monotone" dataKey="uptimePct" name="Fleet Online %" stroke="#10b981" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No network or uptime history recorded yet.
            </div>
          )}
        </div>
      </div>

      {/* Bottom Split: Recent Alerts + Statistical Anomalies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="panel overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Threshold Alerts</h2>
            <Link to="/alerts" className="text-xs text-blue-500 hover:underline inline-flex items-center gap-1">
              Manage alerts <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-navy-700">
            {recentAlerts.length === 0 ? (
              <p className="p-6 text-xs text-slate-400 text-center">No threshold alerts triggered.</p>
            ) : (
              recentAlerts.slice(0, 6).map((a) => (
                <div key={a._id} className="px-4 py-3 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{a.alertName}</span>
                      <StatusBadge status={a.severity} />
                      <StatusBadge status={a.status} />
                    </div>
                    <p className="mt-1 text-slate-500 dark:text-slate-400">{a.message}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      {a.serverName} • {formatDateTime(a.triggeredAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="panel overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BrainCircuit className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-semibold">Python Anomaly Advisories (Statistical)</h2>
            </div>
            <Link to="/monitoring" className="text-xs text-blue-500 hover:underline inline-flex items-center gap-1">
              Inspect <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-navy-700">
            {anomalies.length === 0 ? (
              <p className="p-6 text-xs text-slate-400 text-center">
                No statistical anomalies detected by the Python rolling-baseline analyzer.
              </p>
            ) : (
              anomalies.map((an) => (
                <div key={an._id} className="px-4 py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{an.serverName} • {an.metric}</span>
                    <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 text-[11px]">
                      Z-Score {an.zScore}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-500 dark:text-slate-400">{an.summary}</p>
                  <p className="mt-1 text-[10px] text-slate-400">
                    Advisory only (distinct from confirmed failures) • {formatDateTime(an.detectedAt)}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Server Status Table */}
      <div className="panel overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Server Status Overview</h2>
          <Link to="/servers" className="text-xs text-blue-500 hover:underline">
            Manage servers
          </Link>
        </div>

        {servers.length === 0 ? (
          <EmptyState
            icon={Server}
            title="No servers registered"
            description="Add a Linux or Windows server to begin monitoring via Prometheus exporters."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-navy-900 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Server</th>
                  <th className="px-4 py-2.5">OS / Env</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">CPU</th>
                  <th className="px-4 py-2.5">Memory</th>
                  <th className="px-4 py-2.5">Disk</th>
                  <th className="px-4 py-2.5">Network Rx / Tx</th>
                  <th className="px-4 py-2.5">Uptime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-700">
                {servers.map((srv) => (
                  <tr key={srv._id} className="hover:bg-slate-50 dark:hover:bg-navy-850">
                    <td className="px-4 py-3">
                      <Link to={`/monitoring?serverId=${srv._id}`} className="font-semibold text-blue-500 hover:underline">
                        {srv.name}
                      </Link>
                      <p className="text-[11px] font-mono text-slate-400">
                        {srv.hostname}:{srv.port}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span>{srv.os}</span>
                      <span className="block text-[11px] text-slate-400">{srv.environment}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={srv.status} />
                    </td>
                    <td className="px-4 py-3 font-mono">{formatPercent(srv.lastMetrics?.cpuPercent)}</td>
                    <td className="px-4 py-3 font-mono">{formatPercent(srv.lastMetrics?.memoryPercent)}</td>
                    <td className="px-4 py-3 font-mono">{formatPercent(srv.lastMetrics?.diskPercent)}</td>
                    <td className="px-4 py-3 font-mono">
                      {srv.lastMetrics?.metricsAvailable
                        ? `${formatBps(srv.lastMetrics?.networkRxBps)} / ${formatBps(srv.lastMetrics?.networkTxBps)}`
                        : 'N/A'}
                    </td>
                    <td className="px-4 py-3 font-mono">{formatUptime(srv.lastMetrics?.uptimeSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
