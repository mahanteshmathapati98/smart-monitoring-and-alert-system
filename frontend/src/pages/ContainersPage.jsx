import { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Play,
  Square,
  RotateCw,
  Info,
  RefreshCw,
  AlertTriangle,
  X
} from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import { formatPercent, formatBytes, formatUptime } from '../utils/formatters';

export default function ContainersPage() {
  const { isAdmin } = useAuth();
  const [containers, setContainers] = useState([]);
  const [dockerAvailable, setDockerAvailable] = useState(true);
  const [dockerError, setDockerError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [selectedContainer, setSelectedContainer] = useState(null);
  const [actionError, setActionError] = useState('');

  const fetchContainers = useCallback(async () => {
    try {
      const res = await api.get('/containers');
      setDockerAvailable(res.data.dockerAvailable);
      setDockerError(res.data.error || '');
      setContainers(res.data.data || []);
    } catch (err) {
      setDockerAvailable(false);
      setDockerError(err.response?.data?.message || 'Unable to query container service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchContainers();
    const timer = setInterval(fetchContainers, 8000);
    return () => clearInterval(timer);
  }, [fetchContainers]);

  const runAction = async (id, action) => {
    setBusyId(id);
    setActionError('');
    try {
      await api.post(`/containers/${id}/${action}`);
      await fetchContainers();
    } catch (err) {
      setActionError(err.response?.data?.message || `Failed to ${action} container.`);
    } finally {
      setBusyId(null);
    }
  };

  const inspectContainer = async (id) => {
    try {
      const res = await api.get(`/containers/${id}`);
      setSelectedContainer(res.data.data);
    } catch (err) {
      setActionError(err.response?.data?.message || 'Failed to inspect container.');
    }
  };

  if (loading) {
    return <LoadingSpinner label="Querying Docker containers via backend API..." />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Docker Container Monitoring
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Secure backend Docker Engine integration • Lifecycle controls restricted to Administrators
          </p>
        </div>
        <button onClick={fetchContainers} className="btn-secondary self-start">
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {!dockerAvailable && (
        <div className="p-3.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Docker Engine Unavailable</p>
            <p className="mt-0.5">{dockerError || 'Start Docker Desktop with WSL2 backend to monitor containers.'}</p>
          </div>
        </div>
      )}

      {actionError && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {actionError}
        </div>
      )}

      {containers.length === 0 ? (
        <EmptyState
          icon={Box}
          title="No containers found"
          description={dockerAvailable ? 'No Docker containers exist on this host.' : 'Connect Docker Engine to inspect live containers.'}
        />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-navy-900 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-2.5">Container</th>
                  <th className="px-4 py-2.5">Image</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">CPU</th>
                  <th className="px-4 py-2.5">Memory</th>
                  <th className="px-4 py-2.5">Network Rx / Tx</th>
                  <th className="px-4 py-2.5">Uptime</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-navy-700">
                {containers.map((c) => {
                  const isRunning = c.state === 'running';
                  const isBusy = busyId === c.id;
                  return (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-navy-850">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{c.name}</p>
                        <p className="font-mono text-[11px] text-slate-400">{c.shortId}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px]">{c.image}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={c.state} />
                        <p className="text-[11px] text-slate-400 mt-0.5">{c.statusText}</p>
                      </td>
                      <td className="px-4 py-3 font-mono">{formatPercent(c.cpuPercent)}</td>
                      <td className="px-4 py-3 font-mono">
                        {c.memoryPercent !== null
                          ? `${formatPercent(c.memoryPercent)} (${formatBytes(c.memoryUsageBytes)})`
                          : 'N/A'}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {c.networkRxBytes !== null
                          ? `${formatBytes(c.networkRxBytes)} / ${formatBytes(c.networkTxBytes)}`
                          : 'N/A'}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {isRunning ? formatUptime(c.uptimeSeconds) : 'Stopped'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => inspectContainer(c.id)}
                            className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-navy-900 text-blue-500"
                            title="Inspect container"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                          {isAdmin && (
                            <>
                              {!isRunning && (
                                <button
                                  disabled={isBusy}
                                  onClick={() => runAction(c.id, 'start')}
                                  className="p-1.5 rounded hover:bg-emerald-500/10 text-emerald-500 disabled:opacity-40"
                                  title="Start container"
                                >
                                  <Play className="w-4 h-4" />
                                </button>
                              )}
                              {isRunning && (
                                <>
                                  <button
                                    disabled={isBusy}
                                    onClick={() => runAction(c.id, 'restart')}
                                    className="p-1.5 rounded hover:bg-amber-500/10 text-amber-500 disabled:opacity-40"
                                    title="Restart container"
                                  >
                                    <RotateCw className="w-4 h-4" />
                                  </button>
                                  <button
                                    disabled={isBusy}
                                    onClick={() => runAction(c.id, 'stop')}
                                    className="p-1.5 rounded hover:bg-red-500/10 text-red-500 disabled:opacity-40"
                                    title="Stop container"
                                  >
                                    <Square className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Inspect Container Modal */}
      {selectedContainer && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="panel w-full max-w-xl p-6 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">{selectedContainer.name}</h2>
                <p className="text-xs font-mono text-slate-400">{selectedContainer.id}</p>
              </div>
              <button onClick={() => setSelectedContainer(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-slate-400">Image:</span> {selectedContainer.image}</div>
              <div><span className="text-slate-400">State:</span> <StatusBadge status={selectedContainer.state} /></div>
              <div><span className="text-slate-400">Restarts:</span> {selectedContainer.restartCount}</div>
              <div><span className="text-slate-400">Exit Code:</span> {selectedContainer.exitCode}</div>
              <div><span className="text-slate-400">CPU:</span> {formatPercent(selectedContainer.cpuPercent)}</div>
              <div><span className="text-slate-400">Memory:</span> {formatPercent(selectedContainer.memoryPercent)}</div>
            </div>
            {selectedContainer.mounts?.length > 0 && (
              <div className="text-xs">
                <p className="font-semibold mb-1.5">Mounts</p>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {selectedContainer.mounts.map((m, idx) => (
                    <div key={idx} className="p-2 rounded bg-slate-50 dark:bg-navy-900 font-mono text-[11px]">
                      {m.source} → {m.destination} ({m.rw ? 'rw' : 'ro'})
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
