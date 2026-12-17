import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Plus,
  Search,
  Server as ServerIcon,
  Edit2,
  Trash2,
  Terminal,
  Eye,
  X,
  AlertCircle
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatPercent, formatBps, formatUptime, formatDateTime } from '../utils/formatters';

const INITIAL_FORM = {
  name: '',
  hostname: '',
  port: 9100,
  os: 'Linux',
  environment: 'Production',
  description: '',
  tags: ''
};

export default function ServersPage() {
  const { canManage } = useAuth();
  const [searchParams] = useSearchParams();

  const [servers, setServers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [envFilter, setEnvFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [detailServer, setDetailServer] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const fetchServers = useCallback(async () => {
    try {
      const res = await api.get('/servers', {
        params: { search, status: statusFilter, environment: envFilter }
      });
      setServers(res.data.data || []);
      setError('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load servers.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, envFilter]);

  useEffect(() => {
    fetchServers();
    const timer = setInterval(fetchServers, 10000);
    return () => clearInterval(timer);
  }, [fetchServers]);

  const openAddModal = () => {
    setEditingServer(null);
    setForm(INITIAL_FORM);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (srv) => {
    setEditingServer(srv);
    setForm({
      name: srv.name,
      hostname: srv.hostname,
      port: srv.port,
      os: srv.os,
      environment: srv.environment,
      description: srv.description || '',
      tags: (srv.tags || []).join(', ')
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleOsChange = (os) => {
    setForm((prev) => ({
      ...prev,
      os,
      port: prev.port === 9100 || prev.port === 9182 ? (os === 'Windows' ? 9182 : 9100) : prev.port
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        port: Number(form.port),
        tags: form.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      };

      if (editingServer) {
        await api.put(`/servers/${editingServer._id}`, payload);
      } else {
        await api.post('/servers', payload);
      }

      setModalOpen(false);
      await fetchServers();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save server.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (srv) => {
    if (!window.confirm(`Delete server "${srv.name}" (${srv.hostname})?`)) return;
    try {
      await api.delete(`/servers/${srv._id}`);
      await fetchServers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete server.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Server Inventory</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage Linux (node_exporter) and Windows (windows_exporter) monitored targets
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setSetupOpen(true)} className="btn-secondary">
            <Terminal className="w-4 h-4" />
            Exporter Setup Guide
          </button>
          {canManage && (
            <button onClick={openAddModal} className="btn-primary">
              <Plus className="w-4 h-4" />
              Add Server
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="panel p-3 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by server name, hostname, IP, or tag..."
            className="input-field pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field md:w-44"
        >
          <option value="">All Statuses</option>
          <option value="Healthy">Healthy</option>
          <option value="Warning">Warning</option>
          <option value="Critical">Critical</option>
          <option value="Offline">Offline</option>
        </select>
        <select
          value={envFilter}
          onChange={(e) => setEnvFilter(e.target.value)}
          className="input-field md:w-44"
        >
          <option value="">All Environments</option>
          <option value="Production">Production</option>
          <option value="Testing">Testing</option>
          <option value="Development">Development</option>
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading server inventory..." />
      ) : servers.length === 0 ? (
        <EmptyState
          icon={ServerIcon}
          title="No matching servers found"
          description="Register a server with its IP/hostname and Prometheus exporter port to start real-time collection."
          action={
            canManage && (
              <button onClick={openAddModal} className="btn-primary">
                <Plus className="w-4 h-4" /> Add Server
              </button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {servers.map((srv) => {
            const m = srv.lastMetrics || {};
            return (
              <div key={srv._id} className="panel p-4 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {srv.name}
                      </h3>
                      <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {srv.hostname}:{srv.port}
                      </p>
                    </div>
                    <StatusBadge status={srv.status} />
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                      {srv.os}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                      {srv.environment}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700 font-mono">
                      {srv.exporterType}
                    </span>
                  </div>

                  {!m.exporterReachable ? (
                    <div className="mt-3 p-2.5 rounded bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-navy-700 text-xs text-slate-500 dark:text-slate-400">
                      {m.errorMessage || 'Exporter unreachable. Start node_exporter / windows_exporter on this host.'}
                    </div>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                        <span className="text-slate-400 block text-[11px]">CPU</span>
                        <span className="font-mono font-semibold">{formatPercent(m.cpuPercent)}</span>
                      </div>
                      <div className="p-2 rounded bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                        <span className="text-slate-400 block text-[11px]">Memory</span>
                        <span className="font-mono font-semibold">{formatPercent(m.memoryPercent)}</span>
                      </div>
                      <div className="p-2 rounded bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                        <span className="text-slate-400 block text-[11px]">Disk</span>
                        <span className="font-mono font-semibold">{formatPercent(m.diskPercent)}</span>
                      </div>
                      <div className="p-2 rounded bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
                        <span className="text-slate-400 block text-[11px]">Uptime</span>
                        <span className="font-mono font-semibold">{formatUptime(m.uptimeSeconds)}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-navy-700 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-slate-400">
                    Updated: {m.lastUpdated ? formatDateTime(m.lastUpdated) : 'Never'}
                  </span>
                  <div className="flex items-center gap-1">
                    <Link
                      to={`/monitoring?serverId=${srv._id}`}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-900 text-blue-500"
                      title="Open real-time charts"
                    >
                      <Eye className="w-4 h-4" />
                    </Link>
                    <button
                      onClick={() => setDetailServer(srv)}
                      className="px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-navy-900 text-slate-500 dark:text-slate-300"
                    >
                      Details
                    </button>
                    {canManage && (
                      <>
                        <button
                          onClick={() => openEditModal(srv)}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-900 text-slate-400 hover:text-blue-400"
                          title="Edit server"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(srv)}
                          className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-900 text-slate-400 hover:text-red-400"
                          title="Delete server"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="panel w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold">
                {editingServer ? 'Edit Server' : 'Add Monitored Server'}
              </h2>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 p-2.5 rounded bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Server Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="prod-web-01"
                  className="input-field"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium mb-1">IP Address / Hostname</label>
                  <input
                    type="text"
                    required
                    value={form.hostname}
                    onChange={(e) => setForm({ ...form, hostname: e.target.value })}
                    placeholder="192.168.1.50 or host.docker.internal"
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Exporter Port</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={65535}
                    value={form.port}
                    onChange={(e) => setForm({ ...form, port: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Operating System</label>
                  <select
                    value={form.os}
                    onChange={(e) => handleOsChange(e.target.value)}
                    className="input-field"
                  >
                    <option value="Linux">Linux (node_exporter)</option>
                    <option value="Windows">Windows (windows_exporter)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Environment</label>
                  <select
                    value={form.environment}
                    onChange={(e) => setForm({ ...form, environment: e.target.value })}
                    className="input-field"
                  >
                    <option value="Development">Development</option>
                    <option value="Testing">Testing</option>
                    <option value="Production">Production</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Tags (comma separated)</label>
                <input
                  type="text"
                  value={form.tags}
                  onChange={(e) => setForm({ ...form, tags: e.target.value })}
                  placeholder="aws, ec2, web"
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Optional role or location notes"
                  className="input-field"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving...' : editingServer ? 'Save Changes' : 'Add Server'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Server Details Modal */}
      {detailServer && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="panel w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">{detailServer.name}</h2>
                <p className="text-xs font-mono text-slate-400">
                  {detailServer.hostname}:{detailServer.port}
                </p>
              </div>
              <button onClick={() => setDetailServer(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-slate-400">Status:</span> <StatusBadge status={detailServer.status} /></div>
              <div><span className="text-slate-400">OS:</span> {detailServer.os}</div>
              <div><span className="text-slate-400">Environment:</span> {detailServer.environment}</div>
              <div><span className="text-slate-400">Exporter:</span> {detailServer.exporterType}</div>
              <div><span className="text-slate-400">CPU:</span> {formatPercent(detailServer.lastMetrics?.cpuPercent)}</div>
              <div><span className="text-slate-400">Memory:</span> {formatPercent(detailServer.lastMetrics?.memoryPercent)}</div>
              <div><span className="text-slate-400">Disk:</span> {formatPercent(detailServer.lastMetrics?.diskPercent)}</div>
              <div><span className="text-slate-400">Uptime:</span> {formatUptime(detailServer.lastMetrics?.uptimeSeconds)}</div>
              <div><span className="text-slate-400">Net Rx:</span> {formatBps(detailServer.lastMetrics?.networkRxBps)}</div>
              <div><span className="text-slate-400">Net Tx:</span> {formatBps(detailServer.lastMetrics?.networkTxBps)}</div>
            </div>
            {detailServer.description && (
              <p className="text-xs text-slate-400">{detailServer.description}</p>
            )}
          </div>
        </div>
      )}

      {/* Exporter Setup Guide Modal */}
      {setupOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="panel w-full max-w-2xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Connect a Machine to Smart Server Monitoring</h2>
              <button onClick={() => setSetupOpen(false)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-blue-400">1. Windows 10 / 11 Host (windows_exporter on port 9182)</h3>
              <p className="text-slate-400">
                Run PowerShell as Administrator in the repository root to install windows_exporter and open port 9182:
              </p>
              <pre className="p-3 rounded bg-navy-950 border border-navy-700 font-mono text-[11px] overflow-x-auto text-slate-200">
{`.\\monitoring\\exporters\\windows-exporter-setup.ps1`}
              </pre>
              <p className="text-slate-400">
                Then add the server using hostname <code className="text-blue-400">host.docker.internal</code> and port <code className="text-blue-400">9182</code>.
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-emerald-400">2. Linux / Ubuntu / AWS EC2 Server (node_exporter on port 9100)</h3>
              <p className="text-slate-400">
                Run the setup script on the target Linux host and allow inbound TCP 9100 from your Prometheus server:
              </p>
              <pre className="p-3 rounded bg-navy-950 border border-navy-700 font-mono text-[11px] overflow-x-auto text-slate-200">
{`chmod +x monitoring/exporters/linux-node-exporter-setup.sh
./monitoring/exporters/linux-node-exporter-setup.sh`}
              </pre>
              <p className="text-slate-400">
                Then add the server with its private/public IP and port <code className="text-emerald-400">9100</code>. Prometheus reloads targets automatically every 15 seconds.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
