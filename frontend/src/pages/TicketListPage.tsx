import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Filter,
  Plus,
  RotateCcw,
  Search,
  Ticket as TicketIcon,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import {
  getProjectDetailRequest,
  listProjectMembersRequest,
} from '@/api/projects';
import { listTicketsRequest } from '@/api/tickets';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import {
  DeadlineIndicator,
  LockedBadge,
  OverdueBadge,
  PendingCancellationBadge,
  PriorityBadge,
  TicketStatusBadge,
  formatDateTime,
} from '@/components/TicketBadges';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';
import type { PriorityLabel, TicketStatus } from '@/types/api';

export function TicketListPage() {
  const { projectId: projectIdParam } = useParams();
  const projectId = Number(projectIdParam);
  const { setActiveProjectId, isProjectRequester } = useAuth();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TicketStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<PriorityLabel | ''>('');
  const [resolverFilter, setResolverFilter] = useState<string>('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [pendingCancelOnly, setPendingCancelOnly] = useState(false);

  useEffect(() => {
    if (Number.isInteger(projectId) && projectId > 0) {
      setActiveProjectId(projectId);
    }
  }, [projectId, setActiveProjectId]);

  const projectQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => getProjectDetailRequest(projectId),
    enabled: Number.isInteger(projectId) && projectId > 0,
  });

  const membersQuery = useQuery({
    queryKey: ['project', projectId, 'members'],
    queryFn: () => listProjectMembersRequest(projectId),
    enabled: Number.isInteger(projectId) && projectId > 0,
  });

  const ticketsQuery = useQuery({
    queryKey: [
      'tickets',
      projectId,
      search.trim(),
      statusFilter,
      categoryFilter,
      priorityFilter,
      resolverFilter,
      overdueOnly,
      pendingCancelOnly,
    ],
    queryFn: () =>
      listTicketsRequest(projectId, {
        search: search.trim() || undefined,
        status: statusFilter,
        category_id: categoryFilter ? Number(categoryFilter) : null,
        priority: priorityFilter,
        assigned_resolver_id: resolverFilter ? Number(resolverFilter) : null,
        is_overdue: overdueOnly ? true : null,
        has_pending_cancellation: pendingCancelOnly ? true : null,
      }),
    enabled: Number.isInteger(projectId) && projectId > 0,
  });

  if (!Number.isInteger(projectId) || projectId <= 0) {
    return <AlertBanner variant="error">ID Project tidak valid.</AlertBanner>;
  }

  const resolvers = (membersQuery.data ?? []).filter(
    (m) => m.role === 'resolver',
  );
  const categories = projectQuery.data?.categories ?? [];
  const hasActiveFilter = Boolean(
    search.trim() ||
      statusFilter ||
      categoryFilter ||
      priorityFilter ||
      resolverFilter ||
      overdueOnly ||
      pendingCancelOnly,
  );

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setPriorityFilter('');
    setResolverFilter('');
    setOverdueOnly(false);
    setPendingCancelOnly(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {projectQuery.data && (
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                {projectQuery.data.code}
              </span>
            )}
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Daftar Tiket Project
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {isProjectRequester
              ? 'Menampilkan tiket gangguan teknis yang Anda laporkan pada project ini (D09).'
              : 'Menampilkan seluruh tiket gangguan teknis pada project ini sesuai peran Anda (D08).'}
          </p>
        </div>

        <Link
          to={`/projects/${projectId}/tickets/new`}
          className={`inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 ${
            projectQuery.data && !projectQuery.data.is_active
              ? 'pointer-events-none opacity-50'
              : ''
          }`}
        >
          <Plus className="h-4 w-4" />
          Buat Tiket Baru
        </Link>
      </div>

      {/* Filter Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode tiket, judul, atau deskripsi..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as TicketStatus | '')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Semua Status</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="pending">Pending</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            value={priorityFilter}
            onChange={(e) =>
              setPriorityFilter(e.target.value as PriorityLabel | '')
            }
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Semua Prioritas</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={resolverFilter}
            onChange={(e) => setResolverFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Semua Resolver</option>
            {resolvers.map((r) => (
              <option key={r.user_id} value={r.user_id}>
                {r.user_full_name}
                {r.is_lead_resolver ? ' (Lead)' : ''}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1 font-medium text-slate-500">
              <Filter className="h-3.5 w-3.5" />
              Filter Cepat:
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => setOverdueOnly(e.target.checked)}
                className="rounded border-slate-300 text-red-600 focus:ring-red-500"
              />
              Hanya Overdue
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-700">
              <input
                type="checkbox"
                checked={pendingCancelOnly}
                onChange={(e) => setPendingCancelOnly(e.target.checked)}
                className="rounded border-slate-300 text-orange-600 focus:ring-orange-500"
              />
              Menunggu Review Pembatalan
            </label>
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Tickets Table */}
      {ticketsQuery.isLoading ? (
        <PageLoader message="Memuat daftar tiket..." />
      ) : ticketsQuery.isError ? (
        <AlertBanner variant="error">
          {getErrorMessage(ticketsQuery.error, 'Gagal memuat daftar tiket.')}
        </AlertBanner>
      ) : ticketsQuery.data && ticketsQuery.data.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Tiket</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Prioritas</th>
                  <th className="px-4 py-3">Kategori / Komponen</th>
                  <th className="px-4 py-3">Resolver Utama</th>
                  <th className="px-4 py-3">Deadline</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ticketsQuery.data.map((ticket) => (
                  <tr key={ticket.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/projects/${projectId}/tickets/${ticket.id}`}
                          className="font-mono text-xs font-bold text-indigo-700 hover:underline"
                        >
                          {ticket.ticket_code}
                        </Link>
                        {ticket.is_overdue && <OverdueBadge />}
                        {ticket.has_pending_cancellation && (
                          <PendingCancellationBadge />
                        )}
                        {ticket.is_locked && <LockedBadge />}
                      </div>
                      <Link
                        to={`/projects/${projectId}/tickets/${ticket.id}`}
                        className="mt-1 block font-semibold text-slate-900 hover:text-indigo-700"
                      >
                        {ticket.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Pelapor: {ticket.requester.full_name} ·{' '}
                        {formatDateTime(ticket.created_at)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <TicketStatusBadge status={ticket.status} />
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <PriorityBadge priority={ticket.final_priority} />
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs">
                      <p className="font-medium text-slate-800">
                        {ticket.category_name || 'Belum diklasifikasi'}
                      </p>
                      <p className="text-slate-500">
                        {ticket.component_name || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs">
                      {ticket.assigned_resolver ? (
                        <span className="font-medium text-slate-800">
                          {ticket.assigned_resolver.full_name}
                        </span>
                      ) : (
                        <span className="text-slate-400">Belum ditugaskan</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <DeadlineIndicator
                        finalDeadline={ticket.final_deadline}
                        proposedDeadline={ticket.proposed_deadline}
                        isOverdue={ticket.is_overdue}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <TicketIcon className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">
            {hasActiveFilter
              ? 'Tidak ada tiket yang cocok dengan filter.'
              : 'Belum ada tiket pada project ini.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {hasActiveFilter
              ? 'Coba ubah atau reset kata kunci dan filter di atas.'
              : 'Klik tombol Buat Tiket Baru untuk melaporkan gangguan teknis pertama.'}
          </p>
        </div>
      )}
    </div>
  );
}
