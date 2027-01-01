import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  Bell,
  Clock,
  FolderKanban,
  Plus,
  RefreshCw,
  Scale,
  Ticket,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  getGlobalDashboardRequest,
  getProjectDashboardRequest,
} from '@/api/dashboardNotifications';
import { RoleBadge } from '@/components/RoleBadge';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';

type DashboardMode = 'global' | 'project';

const STATUS_BAR_META: {
  key: string;
  label: string;
  barClass: string;
  dotClass: string;
}[] = [
  { key: 'open', label: 'Open', barClass: 'bg-sky-500', dotClass: 'bg-sky-500' },
  {
    key: 'in_progress',
    label: 'In Progress',
    barClass: 'bg-indigo-600',
    dotClass: 'bg-indigo-600',
  },
  {
    key: 'pending',
    label: 'Pending',
    barClass: 'bg-amber-500',
    dotClass: 'bg-amber-500',
  },
  {
    key: 'resolved',
    label: 'Resolved',
    barClass: 'bg-emerald-500',
    dotClass: 'bg-emerald-500',
  },
  {
    key: 'closed',
    label: 'Closed',
    barClass: 'bg-slate-500',
    dotClass: 'bg-slate-500',
  },
  {
    key: 'cancelled',
    label: 'Cancelled',
    barClass: 'bg-rose-500',
    dotClass: 'bg-rose-500',
  },
];

const PRIORITY_SLICES: {
  key: string;
  label: string;
  color: string;
  badgeClass: string;
}[] = [
  {
    key: 'high',
    label: 'High',
    color: '#ef4444',
    badgeClass: 'bg-red-100 text-red-800',
  },
  {
    key: 'medium',
    label: 'Medium',
    color: '#f59e0b',
    badgeClass: 'bg-amber-100 text-amber-900',
  },
  {
    key: 'low',
    label: 'Low',
    color: '#10b981',
    badgeClass: 'bg-emerald-100 text-emerald-800',
  },
  {
    key: 'unassigned',
    label: 'Belum Ditetapkan',
    color: '#cbd5e1',
    badgeClass: 'bg-slate-100 text-slate-700',
  },
];

function formatHours(hours: number | null): string {
  if (hours === null || Number.isNaN(hours)) return 'Belum cukup data';
  if (hours < 24) return `${hours.toFixed(1)} jam`;
  const days = hours / 24;
  return `${hours.toFixed(1)} jam (${days.toFixed(1)} hari)`;
}

function PriorityDonutChart({
  byPriority,
}: {
  byPriority: Record<string, number>;
}) {
  const counts = PRIORITY_SLICES.map((s) => ({
    ...s,
    count: byPriority[s.key] ?? 0,
  }));
  const total = counts.reduce((acc, item) => acc + item.count, 0);
  const unassignedCount = byPriority.unassigned ?? 0;
  const highCount = byPriority.high ?? 0;
  const finalizedCount = Math.max(0, total - unassignedCount);
  const finalizedPct =
    total > 0 ? Math.round((finalizedCount / total) * 100) : 0;

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="flex flex-1 flex-col justify-between gap-5">
      <div className="flex flex-1 flex-col items-center justify-center gap-6 sm:flex-row">
        <div className="relative h-44 w-44 shrink-0">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#f1f5f9"
              strokeWidth="18"
            />
            {total > 0 &&
              counts
                .filter((c) => c.count > 0)
                .map((slice) => {
                  const dash = (slice.count / total) * circumference;
                  const dashOffset = -cumulative;
                  cumulative += dash;
                  return (
                    <circle
                      key={slice.key}
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth="18"
                      strokeDasharray={`${dash} ${circumference - dash}`}
                      strokeDashoffset={dashOffset}
                    />
                  );
                })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold text-slate-900">{total}</span>
            <span className="text-[11px] font-medium text-slate-500 uppercase">
              Tiket
            </span>
          </div>
        </div>

        <div className="w-full flex-1 space-y-3 text-xs">
          {counts.map((item) => {
            const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-50/80 px-3 py-2"
              >
                <span className="flex items-center gap-2 font-medium text-slate-700">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
                <span className="font-mono font-semibold text-slate-900">
                  {item.count}{' '}
                  <span className="font-normal text-slate-400">({pct}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ringkasan bawah agar kartu seimbang dengan kartu Status */}
      <div className="grid grid-cols-3 gap-2.5 border-t border-slate-100 pt-3.5 text-center">
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <p className="text-[10px] font-medium text-slate-500">
            Sudah Difinalisasi
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">
            {finalizedCount}{' '}
            <span className="text-[11px] font-normal text-slate-500">
              ({finalizedPct}%)
            </span>
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 px-2 py-2">
          <p className="text-[10px] font-medium text-slate-500">
            Belum Ditetapkan
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900">
            {unassignedCount}
          </p>
        </div>
        <div className="rounded-lg bg-red-50/70 px-2 py-2">
          <p className="text-[10px] font-medium text-red-700">
            Prioritas High
          </p>
          <p className="mt-0.5 text-sm font-bold text-red-800">{highCount}</p>
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const {
    user,
    activeProject,
    setActiveProjectId,
    isPmAdmin,
    canUseSpkCurrentProject,
  } = useAuth();

  const [mode, setMode] = useState<DashboardMode>('global');
  const [asOfDate, setAsOfDate] = useState('');

  const effectiveMode: DashboardMode =
    mode === 'project' && activeProject ? 'project' : 'global';

  const dashboardQuery = useQuery({
    queryKey: [
      'dashboard',
      effectiveMode,
      effectiveMode === 'project' ? activeProject?.project_id : 'all',
      asOfDate,
    ],
    queryFn: () =>
      effectiveMode === 'project' && activeProject
        ? getProjectDashboardRequest(
            activeProject.project_id,
            asOfDate || undefined,
          )
        : getGlobalDashboardRequest(asOfDate || undefined),
    enabled: Boolean(user),
  });

  if (!user) return null;

  const data = dashboardQuery.data;

  const scopeLabel =
    data?.scope === 'my_tickets'
      ? 'Scope Requester: hanya tiket yang Anda buat (D09, D33)'
      : data?.scope === 'project'
        ? `Scope Project: ${data.project_code ?? activeProject?.project_code ?? ''}`
        : 'Scope Lintas Project: seluruh project yang Anda kelola / ikuti (D33)';

  const maxCategoryCount = Math.max(
    1,
    ...(data?.by_category.map((c) => c.count) ?? [1]),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard Monitoring Tiket
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Metrik dihitung langsung dari database PostgreSQL sesuai peran Anda (D33, D34).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeProject && (
            <>
              <Link
                to={`/projects/${activeProject.project_id}/tickets/new`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Tiket ({activeProject.project_code})
              </Link>
              {canUseSpkCurrentProject && (
                <Link
                  to={`/projects/${activeProject.project_id}/spk`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Scale className="h-3.5 w-3.5" />
                  Ranking SPK
                </Link>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mode Switcher & Date Control */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setMode('global')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                effectiveMode === 'global'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Project Saya
            </button>
            <button
              type="button"
              disabled={!activeProject}
              onClick={() => setMode('project')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                effectiveMode === 'project'
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {activeProject
                ? `Project Aktif (${activeProject.project_code})`
                : 'Project Aktif'}
            </button>
          </div>

          {data && (
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
              {scopeLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-slate-500" htmlFor="dash-as-of">
            Tanggal acuan:
          </label>
          <input
            id="dash-as-of"
            type="date"
            value={asOfDate}
            onChange={(e) => setAsOfDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void dashboardQuery.refetch()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Main Metrics */}
      {dashboardQuery.isLoading ? (
        <PageLoader message="Menghitung metrik dashboard dari database..." />
      ) : dashboardQuery.isError ? (
        <AlertBanner variant="error">
          {getErrorMessage(dashboardQuery.error, 'Gagal memuat metrik dashboard.')}
        </AlertBanner>
      ) : data ? (
        <>
          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-medium">Total Tiket</span>
                <Ticket className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {data.total_tickets}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Terselesaikan: {data.resolution_metrics.resolved_count} tiket
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 shadow-xs ${
                data.overdue_tickets > 0
                  ? 'border-red-200 bg-red-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-slate-600">
                <span className="text-xs font-medium">Tiket Overdue</span>
                <AlertTriangle
                  className={`h-4 w-4 ${
                    data.overdue_tickets > 0 ? 'text-red-600' : 'text-slate-400'
                  }`}
                />
              </div>
              <p
                className={`mt-2 text-3xl font-bold ${
                  data.overdue_tickets > 0 ? 'text-red-700' : 'text-slate-900'
                }`}
              >
                {data.overdue_tickets}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Lewat 23.59 deadline (D31, D32)
              </p>
            </div>

            <div
              className={`rounded-xl border p-4 shadow-xs ${
                data.pending_cancellation_tickets > 0
                  ? 'border-orange-200 bg-orange-50/60'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between text-slate-600">
                <span className="text-xs font-medium">Ajuan Pembatalan</span>
                <Ban
                  className={`h-4 w-4 ${
                    data.pending_cancellation_tickets > 0
                      ? 'text-orange-600'
                      : 'text-slate-400'
                  }`}
                />
              </div>
              <p
                className={`mt-2 text-3xl font-bold ${
                  data.pending_cancellation_tickets > 0
                    ? 'text-orange-800'
                    : 'text-slate-900'
                }`}
              >
                {data.pending_cancellation_tickets}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Menunggu review PM (D12)
              </p>
            </div>

            <Link
              to="/notifications"
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-indigo-300"
            >
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-medium">Notifikasi Belum Dibaca</span>
                <Bell className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {data.unread_notifications_count}
              </p>
              <p className="mt-1 text-[11px] font-medium text-indigo-600">
                Buka pusat notifikasi →
              </p>
            </Link>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-medium">Rata-rata Penyelesaian</span>
                <Clock className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-base font-bold text-slate-900">
                {formatHours(data.resolution_metrics.average_resolution_hours)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Penanganan:{' '}
                {formatHours(data.resolution_metrics.average_handling_hours)}
              </p>
            </div>
          </div>

          {/* Distribution Charts Grid */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Status Distribution */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Distribusi Status Tiket
                </h2>
                <p className="text-xs text-slate-500">
                  Proporsi seluruh status dalam alur kerja tiket (Open → Closed / Cancelled).
                </p>
              </div>

              <div className="space-y-3">
                {STATUS_BAR_META.map((item) => {
                  const count = data.by_status[item.key] ?? 0;
                  const pct =
                    data.total_tickets > 0
                      ? Math.round((count / data.total_tickets) * 100)
                      : 0;
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${item.dotClass}`}
                          />
                          {item.label}
                        </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {count}{' '}
                          <span className="font-normal text-slate-400">
                            ({pct}%)
                          </span>
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${item.barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Priority Distribution */}
            <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Distribusi Prioritas Final (SPK)
                </h2>
                <p className="text-xs text-slate-500">
                  Pemetaan label Low, Medium, High, dan tiket yang belum difinalisasi SPK.
                </p>
              </div>

              <PriorityDonutChart byPriority={data.by_priority} />
            </div>
          </div>

          {/* Category Distribution */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Distribusi Kategori Masalah
              </h2>
              <p className="text-xs text-slate-500">
                Jumlah tiket berdasarkan kategori masalah yang tercatat di database.
              </p>
            </div>

            {data.by_category.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                Belum ada data tiket untuk menampilkan distribusi kategori.
              </p>
            ) : (
              <div className="space-y-3">
                {data.by_category.map((cat) => {
                  const widthPct = Math.round(
                    (cat.count / maxCategoryCount) * 100,
                  );
                  return (
                    <div
                      key={`${cat.category_id ?? 'none'}-${cat.category_name}`}
                      className="space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {cat.category_name}
                        </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {cat.count} tiket
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-indigo-500 transition-all"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : null}

      {/* Project Membership Quick Switcher */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <FolderKanban className="h-4 w-4 text-indigo-600" />
              Project Anda ({user.projects.length})
            </h2>
            <p className="text-xs text-slate-500">
              Pilih project untuk membuka daftar tiket atau beralih ke mode dashboard per project.
            </p>
          </div>
          {isPmAdmin && (
            <Link
              to="/admin/projects"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Kelola Semua Project
            </Link>
          )}
        </div>

        {user.projects.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            Anda belum tergabung ke project mana pun. Hubungi PM untuk mendapatkan akses project.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {user.projects.map((project) => {
              const isSelected = activeProject?.project_id === project.project_id;
              return (
                <div
                  key={project.project_id}
                  className={`rounded-lg border p-4 transition-all ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/30 ring-1 ring-indigo-500'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700">
                      {project.project_code}
                    </span>
                    <RoleBadge
                      role={project.role}
                      isLeadResolver={project.is_lead_resolver}
                    />
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900">
                    {project.project_name}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <Link
                      to={`/projects/${project.project_id}/tickets`}
                      onClick={() => setActiveProjectId(project.project_id)}
                      className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Buka Tiket
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProjectId(project.project_id);
                        setMode('project');
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Lihat Metrik
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
