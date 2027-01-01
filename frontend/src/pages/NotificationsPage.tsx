import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  Play,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  evaluateProjectOverdueRequest,
  listNotificationsRequest,
  markAllNotificationsReadRequest,
  markNotificationReadRequest,
} from '@/api/dashboardNotifications';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { formatDateOnly, formatDateTime } from '@/components/TicketBadges';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';
import type { OverdueEvaluationResponse } from '@/types/api';

export function NotificationsPage() {
  const { user, activeProject, isPmAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [filterProjectId, setFilterProjectId] = useState<string>('');
  const [evalProjectId, setEvalProjectId] = useState<string>(
    activeProject ? String(activeProject.project_id) : '',
  );
  const [evalAsOfDate, setEvalAsOfDate] = useState('');
  const [evalResult, setEvalResult] =
    useState<OverdueEvaluationResponse | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'list', unreadOnly, filterProjectId],
    queryFn: () =>
      listNotificationsRequest({
        unread_only: unreadOnly,
        project_id: filterProjectId ? Number(filterProjectId) : null,
      }),
  });

  const invalidateNotifications = () => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const markReadMutation = useMutation({
    mutationFn: (id: number) => markNotificationReadRequest(id),
    onSuccess: () => {
      invalidateNotifications();
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menandai notifikasi.'),
      }),
  });

  const markAllReadMutation = useMutation({
    mutationFn: markAllNotificationsReadRequest,
    onSuccess: (res) => {
      invalidateNotifications();
      setFeedback({
        type: 'success',
        message: `${res.marked_count} notifikasi ditandai sudah dibaca.`,
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menandai semua notifikasi.'),
      }),
  });

  const evaluateOverdueMutation = useMutation({
    mutationFn: ({ pid, asOf }: { pid: number; asOf?: string }) =>
      evaluateProjectOverdueRequest(pid, asOf),
    onSuccess: (res) => {
      setEvalResult(res);
      invalidateNotifications();
      queryClient.invalidateQueries({ queryKey: ['tickets', res.project_id] });
      setFeedback({
        type: 'success',
        message: `Evaluasi overdue selesai (acuan ${formatDateOnly(res.reference_date)}): ${res.newly_marked_overdue_ticket_codes.length} tiket baru ditandai overdue, ${res.notifications_created} notifikasi PM dibuat.`,
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menjalankan evaluasi overdue.'),
      }),
  });

  const pmProjects = (user?.projects ?? []).filter(
    (p) => isPmAdmin || p.role === 'pm',
  );
  const canEvaluateOverdue = pmProjects.length > 0;
  const selectedEvalPid =
    evalProjectId || (pmProjects[0] ? String(pmProjects[0].project_id) : '');

  const handleEvaluateSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const pid = Number(selectedEvalPid);
    if (!Number.isInteger(pid) || pid <= 0) {
      setFeedback({
        type: 'error',
        message: 'Pilih project yang akan dievaluasi.',
      });
      return;
    }
    evaluateOverdueMutation.mutate({
      pid,
      asOf: evalAsOfDate || undefined,
    });
  };

  const unreadInCurrentList = (notificationsQuery.data ?? []).filter(
    (n) => !n.is_read,
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Pusat Notifikasi &amp; Evaluasi Overdue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Notifikasi otomatis PM untuk tiket yang melewati pukul 23.59 tanggal deadline
            final tanpa mengubah prioritas SPK (D31, D32).
          </p>
        </div>

        <button
          type="button"
          disabled={markAllReadMutation.isPending || unreadInCurrentList === 0}
          onClick={() => {
            setFeedback(null);
            markAllReadMutation.mutate();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <CheckCheck className="h-4 w-4 text-indigo-600" />
          Tandai Semua Dibaca
        </button>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      {/* PM Overdue Evaluation Panel */}
      {canEvaluateOverdue && (
        <form
          onSubmit={handleEvaluateSubmit}
          className="space-y-4 rounded-xl border border-amber-200 bg-amber-50/40 p-5 shadow-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <h2 className="text-sm font-bold text-amber-950">
                Evaluasi Tiket Overdue Project (Khusus PM — D31, D32)
              </h2>
              <p className="mt-0.5 text-xs text-amber-900">
                Memeriksa tiket aktif yang melewati deadline final (&gt; 23.59), memberi flag{' '}
                <strong>Overdue</strong>, dan mengirim notifikasi ke PM project tanpa mengubah
                prioritas final.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Project *
              </label>
              <select
                required
                value={selectedEvalPid}
                onChange={(e) => setEvalProjectId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium focus:border-indigo-500 focus:outline-none"
              >
                {pmProjects.map((p) => (
                  <option key={p.project_id} value={p.project_id}>
                    [{p.project_code}] {p.project_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Tanggal Acuan (Opsional, default hari ini)
              </label>
              <input
                type="date"
                value={evalAsOfDate}
                onChange={(e) => setEvalAsOfDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex items-end sm:col-span-3">
              <button
                type="submit"
                disabled={evaluateOverdueMutation.isPending}
                className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {evaluateOverdueMutation.isPending
                  ? 'Mengevaluasi...'
                  : 'Evaluasi Overdue'}
              </button>
            </div>
          </div>

          {evalResult && (
            <div className="rounded-lg border border-amber-200 bg-white p-3.5 text-xs text-slate-700 space-y-1">
              <p>
                <strong>Hasil Evaluasi ({formatDateOnly(evalResult.reference_date)}):</strong>{' '}
                Total tiket aktif overdue: <strong>{evalResult.total_active_overdue_tickets}</strong> ·
                Notifikasi baru dibuat: <strong>{evalResult.notifications_created}</strong>
              </p>
              {evalResult.newly_marked_overdue_ticket_codes.length > 0 ? (
                <p>
                  Tiket baru ditandai overdue:{' '}
                  <span className="font-mono font-semibold text-red-700">
                    {evalResult.newly_marked_overdue_ticket_codes.join(', ')}
                  </span>
                </p>
              ) : (
                <p className="text-slate-500">
                  Tidak ada tiket baru yang melewati deadline pada tanggal acuan ini.
                </p>
              )}
            </div>
          )}
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setUnreadOnly(false)}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${
              !unreadOnly
                ? 'bg-white text-indigo-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Semua Notifikasi
          </button>
          <button
            type="button"
            onClick={() => setUnreadOnly(true)}
            className={`rounded-md px-3 py-1 text-xs font-semibold ${
              unreadOnly
                ? 'bg-white text-indigo-700 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Belum Dibaca
          </button>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500" htmlFor="notif-proj-filter">
            Project:
          </label>
          <select
            id="notif-proj-filter"
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
          >
            <option value="">Semua Project</option>
            {(user?.projects ?? []).map((p) => (
              <option key={p.project_id} value={p.project_id}>
                [{p.project_code}] {p.project_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Notification List */}
      {notificationsQuery.isLoading ? (
        <PageLoader message="Memuat daftar notifikasi..." />
      ) : notificationsQuery.isError ? (
        <AlertBanner variant="error">
          {getErrorMessage(notificationsQuery.error, 'Gagal memuat notifikasi.')}
        </AlertBanner>
      ) : notificationsQuery.data && notificationsQuery.data.length > 0 ? (
        <div className="space-y-3">
          {notificationsQuery.data.map((notif) => (
            <div
              key={notif.id}
              className={`rounded-xl border p-4 shadow-xs transition-colors ${
                notif.is_read
                  ? 'border-slate-200 bg-white'
                  : 'border-indigo-200 bg-indigo-50/30'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {!notif.is_read && (
                      <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        BARU
                      </span>
                    )}
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                      {notif.project_code}
                    </span>
                    <Link
                      to={`/projects/${notif.project_id}/tickets/${notif.ticket_id}`}
                      className="inline-flex items-center gap-1 font-mono text-xs font-bold text-indigo-700 hover:underline"
                    >
                      {notif.ticket_code}
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                    <span className="text-[11px] text-slate-400">
                      · {formatDateTime(notif.created_at)}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-slate-900">
                    {notif.title}
                  </p>
                  <p className="text-xs text-slate-600">{notif.message}</p>

                  {notif.is_read && notif.read_at && (
                    <p className="text-[11px] text-slate-400">
                      Dibaca pada {formatDateTime(notif.read_at)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    to={`/projects/${notif.project_id}/tickets/${notif.ticket_id}`}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Buka Tiket
                  </Link>
                  {!notif.is_read && (
                    <button
                      type="button"
                      disabled={markReadMutation.isPending}
                      onClick={() => markReadMutation.mutate(notif.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Tandai Dibaca
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Bell className="mx-auto h-9 w-9 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">
            {unreadOnly
              ? 'Tidak ada notifikasi yang belum dibaca.'
              : 'Belum ada notifikasi.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Notifikasi Overdue akan muncul di sini apabila terdapat tiket melewati tenggat pada project yang Anda kelola sebagai PM.
          </p>
        </div>
      )}
    </div>
  );
}
