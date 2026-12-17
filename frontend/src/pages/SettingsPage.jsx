import { useEffect, useState, useCallback } from 'react';
import { Save, Send, ExternalLink, Shield, CheckCircle2 } from 'lucide-react';
import api, { GRAFANA_URL, PROMETHEUS_URL } from '../services/api';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatDateTime } from '../utils/formatters';

export default function SettingsPage() {
  const { user, isAdmin, refreshProfile } = useAuth();
  const [settings, setSettings] = useState(null);
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [profileName, setProfileName] = useState(user?.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const loadData = useCallback(async () => {
    try {
      const requests = [api.get('/settings')];
      if (isAdmin) {
        requests.push(api.get('/auth/users'), api.get('/settings/audit-logs?limit=25'));
      }
      const results = await Promise.all(requests);
      const s = results[0].data.data;
      setSettings({
        ...s,
        emailRecipientsText: (s.emailRecipients || []).join(', ')
      });
      if (isAdmin) {
        setUsers(results[1].data.users || []);
        setAuditLogs(results[2].data.data || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      await api.put('/auth/profile', {
        name: profileName,
        ...(newPassword ? { currentPassword, newPassword } : {})
      });
      setCurrentPassword('');
      setNewPassword('');
      await refreshProfile();
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update profile.');
    }
  };

  const handleSettingsSave = async (e) => {
    e.preventDefault();
    setMessage('');
    setError('');
    try {
      const payload = {
        ...settings,
        smtpPort: Number(settings.smtpPort),
        cooldownSeconds: Number(settings.cooldownSeconds),
        emailRecipients: (settings.emailRecipientsText || '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean)
      };
      await api.put('/settings', payload);
      setMessage('Notification settings saved.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save notification settings.');
    }
  };

  const handleTestNotification = async (channel) => {
    setMessage('');
    setError('');
    try {
      const res = await api.post('/settings/test-notification', { channel });
      const chRes = res.data.results?.[channel];
      if (chRes?.sent) {
        setMessage(`Test ${channel} notification sent successfully.`);
      } else {
        setError(chRes?.error || chRes?.reason || `Test ${channel} failed.`);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send test notification.');
    }
  };

  const handleRoleChange = async (userId, role) => {
    try {
      await api.patch(`/auth/users/${userId}/role`, { role });
      loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update user role.');
    }
  };

  if (loading) return <LoadingSpinner label="Loading system settings..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">System Settings &amp; Profile</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage operator credentials, alert channels, RBAC roles, and DevOps links
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href={GRAFANA_URL} target="_blank" rel="noreferrer" className="btn-secondary text-xs">
            Open Grafana <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a href={PROMETHEUS_URL} target="_blank" rel="noreferrer" className="btn-secondary text-xs">
            Open Prometheus <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {message && (
        <div className="p-3 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-md bg-red-500/10 border border-red-500/30 text-red-500 text-xs">
          {error}
        </div>
      )}

      {/* User Profile */}
      <form onSubmit={handleProfileSave} className="panel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Your Profile ({user?.role})</h2>
          <span className="text-xs text-slate-400">{user?.email}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Display Name</label>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Current Password</label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Required only to change password"
              className="input-field"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="input-field"
            />
          </div>
        </div>
        <button type="submit" className="btn-primary text-xs">
          <Save className="w-3.5 h-3.5" /> Update Profile
        </button>
      </form>

      {/* Notification Integrations (Admin editable) */}
      {settings && (
        <form onSubmit={handleSettingsSave} className="panel p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Alert Notification Integrations &amp; Cooldowns</h2>
            {!isAdmin && (
              <span className="text-xs text-amber-400">Read-only (Admin required to edit)</span>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            {/* Email */}
            <div className="space-y-3 p-4 rounded bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Email (SMTP)</span>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={settings.emailEnabled}
                    onChange={(e) => setSettings({ ...settings, emailEnabled: e.target.checked })}
                  />
                  Enabled
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={settings.smtpHost || ''}
                  onChange={(e) => setSettings({ ...settings, smtpHost: e.target.value })}
                  placeholder="SMTP Host (smtp.gmail.com)"
                  className="input-field"
                />
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={settings.smtpPort || 587}
                  onChange={(e) => setSettings({ ...settings, smtpPort: e.target.value })}
                  placeholder="587"
                  className="input-field"
                />
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={settings.smtpUser || ''}
                  onChange={(e) => setSettings({ ...settings, smtpUser: e.target.value })}
                  placeholder="SMTP Username"
                  className="input-field"
                />
                <input
                  type="password"
                  disabled={!isAdmin}
                  value={settings.smtpPass || ''}
                  onChange={(e) => setSettings({ ...settings, smtpPass: e.target.value })}
                  placeholder="SMTP App Password"
                  className="input-field"
                />
              </div>
              <input
                type="text"
                disabled={!isAdmin}
                value={settings.emailRecipientsText || ''}
                onChange={(e) => setSettings({ ...settings, emailRecipientsText: e.target.value })}
                placeholder="Recipients (comma-separated emails)"
                className="input-field"
              />
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleTestNotification('email')}
                  className="btn-secondary text-xs"
                >
                  <Send className="w-3.5 h-3.5" /> Test Email
                </button>
              )}
            </div>

            {/* Telegram & Cooldown */}
            <div className="space-y-3 p-4 rounded bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-navy-700">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Telegram Bot</span>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={!isAdmin}
                    checked={settings.telegramEnabled}
                    onChange={(e) => setSettings({ ...settings, telegramEnabled: e.target.checked })}
                  />
                  Enabled
                </label>
              </div>
              <input
                type="password"
                disabled={!isAdmin}
                value={settings.telegramBotToken || ''}
                onChange={(e) => setSettings({ ...settings, telegramBotToken: e.target.value })}
                placeholder="Telegram Bot Token"
                className="input-field"
              />
              <input
                type="text"
                disabled={!isAdmin}
                value={settings.telegramChatId || ''}
                onChange={(e) => setSettings({ ...settings, telegramChatId: e.target.value })}
                placeholder="Telegram Chat ID"
                className="input-field"
              />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Cooldown (seconds)</label>
                  <input
                    type="number"
                    disabled={!isAdmin}
                    min={30}
                    max={86400}
                    value={settings.cooldownSeconds || 300}
                    onChange={(e) => setSettings({ ...settings, cooldownSeconds: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!isAdmin}
                      checked={settings.deduplicationEnabled}
                      onChange={(e) => setSettings({ ...settings, deduplicationEnabled: e.target.checked })}
                    />
                    Deduplicate alerts
                  </label>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleTestNotification('telegram')}
                  className="btn-secondary text-xs"
                >
                  <Send className="w-3.5 h-3.5" /> Test Telegram
                </button>
              )}
            </div>
          </div>

          {isAdmin && (
            <button type="submit" className="btn-primary text-xs">
              <Save className="w-3.5 h-3.5" /> Save Notification Settings
            </button>
          )}
        </form>
      )}

      {/* Admin: User Management & Audit Logs */}
      {isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="panel overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700 flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-500" />
              <h2 className="text-sm font-semibold">User Role Management</h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-navy-700">
              {users.map((u) => (
                <div key={u.id} className="px-4 py-3 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold">{u.name}</p>
                    <p className="text-slate-400">{u.email}</p>
                  </div>
                  <select
                    value={u.role}
                    onChange={(e) => handleRoleChange(u.id, e.target.value)}
                    className="input-field w-40"
                  >
                    <option value="Admin">Admin</option>
                    <option value="DevOps Engineer">DevOps Engineer</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="panel overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-700">
              <h2 className="text-sm font-semibold">Recent Security Audit Logs</h2>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-navy-700">
              {auditLogs.map((log) => (
                <div key={log._id} className="px-4 py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-blue-400">{log.action}</span>
                    <span className="text-[11px] text-slate-400">{formatDateTime(log.timestamp)}</span>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    {log.userEmail} ({log.userRole}) • {log.resourceType}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
