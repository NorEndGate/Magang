import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Settings,
  ShieldCheck,
  Ticket,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';

import { getHealthRequest, getUnreadNotificationsRequest } from '@/api/auth';
import { RoleBadge } from '@/components/RoleBadge';
import { AlertBanner } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  end?: boolean;
}

export function AppLayout() {
  const {
    user,
    activeProject,
    activeProjectId,
    setActiveProjectId,
    logout,
    isPmAdmin,
    canUseSpkCurrentProject,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const userInitials = user
    ? user.full_name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('') || 'U'
    : 'U';

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: getHealthRequest,
    refetchInterval: 30_000,
    retry: false,
  });

  const unreadNotificationsQuery = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: getUnreadNotificationsRequest,
    enabled: Boolean(user),
    refetchInterval: 60_000,
    retry: false,
  });

  const unreadCount = unreadNotificationsQuery.data?.length ?? 0;

  const mainNav: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/notifications', label: 'Notifikasi', icon: Bell, badge: unreadCount },
    { to: '/holidays', label: 'Hari Libur Nasional', icon: CalendarDays },
  ];

  const projectNav: NavItem[] = activeProject
    ? [
        {
          to: `/projects/${activeProject.project_id}/tickets`,
          label: 'Tiket Project',
          icon: Ticket,
        },
        ...(canUseSpkCurrentProject
          ? [
              {
                to: `/projects/${activeProject.project_id}/spk`,
                label: 'Ranking & Simulator SPK',
                icon: Scale,
              },
            ]
          : []),
        {
          to: `/projects/${activeProject.project_id}/settings`,
          label: 'Pengaturan Project',
          icon: Settings,
        },
      ]
    : [];

  const adminNav: NavItem[] = isPmAdmin
    ? [
        { to: '/admin/projects', label: 'Daftar Project', icon: FolderKanban },
        { to: '/admin/users', label: 'Manajemen User', icon: Users },
      ]
    : [];

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const renderNavSection = (title: string, items: NavItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          {title}
        </p>
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <span className="flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="ml-2 rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => setSidebarOpen(false)}>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-bold text-slate-900">Axioma Ticketing</p>
            <p className="text-[11px] text-slate-500">Multi-Project AI &amp; SPK</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Project Switcher */}
      <div className="border-b border-slate-200 p-3.5">
        <label
          htmlFor="project-switcher"
          className="mb-1.5 block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
        >
          Project Aktif
        </label>
        {user && user.projects.length > 0 ? (
          <div className="relative">
            <select
              id="project-switcher"
              value={activeProjectId ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                if (Number.isInteger(nextId) && nextId > 0) {
                  setActiveProjectId(nextId);
                  const projectRouteMatch = location.pathname.match(
                    /^\/projects\/\d+(\/.*)?$/,
                  );
                  if (projectRouteMatch) {
                    const suffix = projectRouteMatch[1] || '/tickets';
                    const safeSuffix = suffix.startsWith('/tickets/')
                      ? '/tickets'
                      : suffix;
                    navigate(`/projects/${nextId}${safeSuffix}`);
                  }
                }
              }}
              className="w-full appearance-none rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-3 text-sm font-medium text-slate-800 transition-colors hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              {user.projects.map((project) => (
                <option key={project.project_id} value={project.project_id}>
                  [{project.project_code}] {project.project_name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute top-2.5 right-2.5 h-4 w-4 text-slate-400" />
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Belum terdaftar di project mana pun.
          </div>
        )}

        {activeProject && (
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Peran di project ini:</span>
            <RoleBadge
              role={activeProject.role}
              isLeadResolver={activeProject.is_lead_resolver}
            />
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {renderNavSection('Utama', mainNav)}
        {renderNavSection(
          activeProject ? `Project: ${activeProject.project_code}` : 'Project',
          projectNav,
        )}
        {renderNavSection('Administrasi PM', adminNav)}
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 border-r border-slate-200 bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              {activeProject ? (
                <>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                    {activeProject.project_code}
                  </span>
                  <span className="hidden text-sm font-medium text-slate-700 sm:inline">
                    {activeProject.project_name}
                  </span>
                </>
              ) : (
                <span className="text-sm font-medium text-slate-500">
                  PT Axioma Technology Indonesia
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Backend Health Pill */}
            <div
              className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium sm:inline-flex ${
                healthQuery.isSuccess
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
              title="Status koneksi API Backend lokal"
            >
              {healthQuery.isSuccess ? (
                <>
                  <Wifi className="h-3.5 w-3.5" />
                  API Terhubung
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  API Tidak Terjangkau
                </>
              )}
            </div>

            <Link
              to="/notifications"
              className="relative rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label="Notifikasi"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Link>

            {/* Account Dropdown (Top-Right) */}
            {user && (
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((prev) => !prev)}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-1.5 text-left transition-colors hover:bg-slate-50 focus:border-indigo-500 focus:outline-none"
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-md bg-indigo-600 text-xs font-bold text-white">
                    {userInitials}
                  </span>
                  <div className="hidden max-w-[140px] leading-tight sm:block">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {user.full_name}
                    </p>
                    <p className="truncate text-[10px] text-slate-500">
                      {user.is_pm_admin ? 'PM Admin' : user.email}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-slate-400 transition-transform ${
                      accountMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 origin-top-right rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
                  >
                    <div className="border-b border-slate-100 px-3 py-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {user.full_name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {user.email}
                          </p>
                        </div>
                        {user.is_pm_admin && <RoleBadge role="pm_admin" />}
                      </div>
                    </div>

                    <div className="mt-1 space-y-0.5">
                      <Link
                        to="/account/password"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                      >
                        <KeyRound className="h-4 w-4 text-slate-500" />
                        Ganti Password
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          handleLogout();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-50"
                      >
                        <LogOut className="h-4 w-4 text-rose-600" />
                        Keluar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Must Change Password Banner */}
        {user?.must_change_password && (
          <div className="mx-4 mt-4 sm:mx-6">
            <AlertBanner
              variant="warning"
              title="Wajib Ganti Password Awal"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Akun ini masih menggunakan password awal/reset dari PM. Segera ubah
                  password Anda untuk keamanan akses.
                </span>
                <Link
                  to="/account/password"
                  className="rounded-md bg-amber-700 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  Ganti Password Sekarang
                </Link>
              </div>
            </AlertBanner>
          </div>
        )}

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
