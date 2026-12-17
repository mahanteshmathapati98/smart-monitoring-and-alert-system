import { useState, useEffect, useCallback } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  LayoutDashboard,
  Server,
  LineChart,
  Box,
  Bell,
  ShieldAlert,
  FileBarChart2,
  Settings,
  LogOut,
  Search,
  Sun,
  Moon,
  Menu,
  X,
  User as UserIcon,
  Wifi,
  WifiOff
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useWebSocket } from '../hooks/useWebSocket';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import { formatTimeShort } from '../utils/formatters';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/servers', label: 'Servers', icon: Server },
  { to: '/monitoring', label: 'Monitoring', icon: LineChart },
  { to: '/containers', label: 'Containers', icon: Box },
  { to: '/alerts', label: 'Alerts', icon: Bell },
  { to: '/alert-rules', label: 'Alert Rules', icon: ShieldAlert },
  { to: '/reports', label: 'Reports', icon: FileBarChart2 },
  { to: '/settings', label: 'Settings', icon: Settings }
];

export default function DashboardLayout() {
  const { user, token, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [activeAlerts, setActiveAlerts] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [lastWsEvent, setLastWsEvent] = useState(null);

  const loadActiveAlerts = useCallback(async () => {
    try {
      const res = await api.get('/alerts/active');
      setActiveAlerts(res.data.data || []);
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadActiveAlerts();
  }, [loadActiveAlerts]);

  const { connected: wsConnected } = useWebSocket(token, (msg) => {
    setLastWsEvent(msg);
    if (msg.type === 'alert:triggered' || msg.type === 'alert:resolved') {
      loadActiveAlerts();
    }
  });

  const handleGlobalSearchSubmit = (e) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    navigate(`/servers?search=${encodeURIComponent(globalSearch.trim())}`);
    setGlobalSearch('');
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-navy-900 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-60 flex flex-col bg-white dark:bg-navy-950 border-r border-slate-200 dark:border-navy-700 transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-navy-700">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-blue-600 flex items-center justify-center text-white">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide uppercase text-slate-900 dark:text-white leading-tight">
                Smart Monitor
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                DevOps Telemetry
              </p>
            </div>
          </div>
          <button
            className="lg:hidden p-1 text-slate-400 hover:text-slate-200"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                  isActive
                    ? 'bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-500/20'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 border border-transparent'
                }`
              }
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {label}
              </span>
              {label === 'Alerts' && activeAlerts.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-red-500 text-white">
                  {activeAlerts.length}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-2.5 border-t border-slate-200 dark:border-navy-700">
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation */}
        <header className="h-14 px-4 flex items-center justify-between gap-4 bg-white dark:bg-navy-950 border-b border-slate-200 dark:border-navy-700 sticky top-0 z-20">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              className="lg:hidden p-1.5 rounded-md border border-slate-200 dark:border-navy-700 text-slate-500"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <form onSubmit={handleGlobalSearchSubmit} className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search servers by name, IP, or tag..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-md border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </form>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Live WS indicator */}
            <div
              className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border ${
                wsConnected
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                  : 'bg-slate-500/10 text-slate-400 border-slate-500/20'
              }`}
              title={wsConnected ? 'Live WebSocket stream connected' : 'WebSocket disconnected'}
            >
              {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span>{wsConnected ? 'Live' : 'Polling'}</span>
            </div>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-md border border-slate-200 dark:border-navy-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
              aria-label="Toggle theme"
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-md border border-slate-200 dark:border-navy-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {activeAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {activeAlerts.length > 9 ? '9+' : activeAlerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 panel shadow-lg z-50 overflow-hidden">
                  <div className="px-3 py-2 border-b border-slate-200 dark:border-navy-700 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider">
                      Active Alerts ({activeAlerts.length})
                    </span>
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        navigate('/alerts');
                      }}
                      className="text-xs text-blue-500 hover:underline"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-navy-700">
                    {activeAlerts.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                        No active alerts right now.
                      </p>
                    ) : (
                      activeAlerts.slice(0, 6).map((a) => (
                        <div key={a._id} className="p-3 text-xs hover:bg-slate-50 dark:hover:bg-navy-850">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">{a.alertName}</span>
                            <StatusBadge status={a.severity} />
                          </div>
                          <p className="mt-1 text-slate-500 dark:text-slate-400 line-clamp-2">
                            {a.message}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-400">
                            {a.serverName} • {formatTimeShort(a.triggeredAt)}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Pill */}
            <button
              onClick={() => navigate('/settings')}
              className="flex items-center gap-2 pl-2 pr-3 py-1 rounded-md border border-slate-200 dark:border-navy-700 hover:bg-slate-100 dark:hover:bg-navy-800 transition-colors"
            >
              <div className="w-6 h-6 rounded bg-blue-600/20 text-blue-500 flex items-center justify-center">
                <UserIcon className="w-3.5 h-3.5" />
              </div>
              <div className="hidden md:block text-left">
                <p className="text-xs font-medium leading-tight">{user?.name}</p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                  {user?.role}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 md:p-6 max-w-[1600px] w-full mx-auto">
          <Outlet context={{ lastWsEvent, refreshActiveAlerts: loadActiveAlerts }} />
        </main>
      </div>
    </div>
  );
}
