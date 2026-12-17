import { useEffect, useState, useCallback } from 'react';
import { Download, FileSpreadsheet, FileText, FileBarChart2 } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import api from '../services/api';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatPercent, formatTimeShort } from '../utils/formatters';

export default function ReportsPage() {
  const [range, setRange] = useState('daily');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [serverId, setServerId] = useState('');
  const [servers, setServers] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const [repRes, srvRes] = await Promise.all([
        api.get('/reports', {
          params: {
            range,
            ...(startDate ? { startDate } : {}),
            ...(endDate ? { endDate } : {}),
            ...(serverId ? { serverId } : {})
          }
        }),
        api.get('/servers')
      ]);
      setReport(repRes.data.data);
      setServers(srvRes.data.data || []);
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, serverId]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleExport = async (format) => {
    const res = await api.get('/reports/export', {
      params: {
        format,
        range,
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
        ...(serverId ? { serverId } : {})
      },
      responseType: 'blob'
    });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `monitoring-report-${range}.${format}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const chartData = (report?.timeSeries || []).map((t) => ({
    time: formatTimeShort(t.timestamp),
    cpu: t.cpuPercent,
    memory: t.memoryPercent,
    disk: t.diskPercent
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Reports &amp; Analytics</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Generated from persisted MongoDB monitoring history and alert records
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => handleExport('csv')} className="btn-secondary">
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            Export CSV
          </button>
          <button onClick={() => handleExport('pdf')} className="btn-primary">
            <FileText className="w-4 h-4" />
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="panel p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block text-slate-400 mb-1">Report Window</label>
          <select value={range} onChange={(e) => setRange(e.target.value)} className="input-field">
            <option value="daily">Daily (24h)</option>
            <option value="weekly">Weekly (7d)</option>
            <option value="monthly">Monthly (30d)</option>
          </select>
        </div>
        <div>
          <label className="block text-slate-400 mb-1">Filter Server</label>
          <select value={serverId} onChange={(e) => setServerId(e.target.value)} className="input-field">
            <option value="">All Servers</option>
            {servers.map((s) => (
              <option key={s._id} value={s._id}>{s.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-slate-400 mb-1">Custom Start</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-field" />
        </div>
        <div>
          <label className="block text-slate-400 mb-1">Custom End</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-field" />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Aggregating historical performance report..." />
      ) : !report ? (
        <EmptyState icon={FileBarChart2} title="No report data" />
      ) : (
        <>
          {/* Alert Statistics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Alerts', val: report.alertStats.total },
              { label: 'Active', val: report.alertStats.active },
              { label: 'Resolved', val: report.alertStats.resolved },
              { label: 'Critical', val: report.alertStats.critical },
              { label: 'Warning', val: report.alertStats.warning },
              { label: 'Info', val: report.alertStats.info }
            ].map((item) => (
              <div key={item.label} className="panel p-3">
                <span className="text-[11px] uppercase text-slate-400">{item.label}</span>
                <p className="mt-1 text-xl font-semibold font-mono">{item.val}</p>
              </div>
            ))}
          </div>

          {/* Historical Resource Chart */}
          <div className="panel p-4">
            <h2 className="text-sm font-semibold mb-3">CPU, Memory &amp; Disk Utilization History</h2>
            {chartData.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Line type="monotone" dataKey="cpu" name="CPU %" stroke="#3b82f6" dot={false} />
                    <Line type="monotone" dataKey="memory" name="RAM %" stroke="#10b981" dot={false} />
                    <Line type="monotone" dataKey="disk" name="Disk %" stroke="#f59e0b" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-slate-400">
                No historical samples recorded for the selected date range yet.
              </p>
            )}
          </div>

          {/* Per-Server Performance & Uptime Table */}
          <div className="panel overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700">
              <h2 className="text-sm font-semibold">Server Performance &amp; Uptime Summary</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-navy-900 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5">Server</th>
                    <th className="px-4 py-2.5">OS / Env</th>
                    <th className="px-4 py-2.5">Samples</th>
                    <th className="px-4 py-2.5">Uptime %</th>
                    <th className="px-4 py-2.5">Avg CPU</th>
                    <th className="px-4 py-2.5">Peak CPU</th>
                    <th className="px-4 py-2.5">Avg RAM</th>
                    <th className="px-4 py-2.5">Peak RAM</th>
                    <th className="px-4 py-2.5">Avg Disk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-navy-700">
                  {report.serverSummaries.map((s) => (
                    <tr key={s.serverId}>
                      <td className="px-4 py-3 font-semibold">{s.serverName}</td>
                      <td className="px-4 py-3">{s.os} • {s.environment}</td>
                      <td className="px-4 py-3 font-mono">{s.samples}</td>
                      <td className="px-4 py-3 font-mono">{formatPercent(s.uptimePercentage)}</td>
                      <td className="px-4 py-3 font-mono">{formatPercent(s.avgCpu)}</td>
                      <td className="px-4 py-3 font-mono">{formatPercent(s.maxCpu)}</td>
                      <td className="px-4 py-3 font-mono">{formatPercent(s.avgMemory)}</td>
                      <td className="px-4 py-3 font-mono">{formatPercent(s.maxMemory)}</td>
                      <td className="px-4 py-3 font-mono">{formatPercent(s.avgDisk)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
