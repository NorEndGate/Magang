import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  History,
  Lock,
  MessageSquare,
  Send,
  SlidersHorizontal,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';

import { listHolidaysRequest } from '@/api/holidays';
import {
  getProjectDetailRequest,
  listProjectMembersRequest,
} from '@/api/projects';
import {
  addTicketCommentRequest,
  assignTicketRequest,
  cancelTicketRequest,
  getTicketDetailRequest,
  reviewCancellationRequest,
  transitionTicketStatusRequest,
  updateTicketReviewRequest,
  uploadTicketAttachmentRequest,
} from '@/api/tickets';
import { AiAnalysisPanel } from '@/components/AiAnalysisPanel';
import { AttachmentGallery } from '@/components/AttachmentGallery';
import { SpkTicketPanel } from '@/components/SpkTicketPanel';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import {
  LockedBadge,
  OverdueBadge,
  PendingCancellationBadge,
  PriorityBadge,
  TicketStatusBadge,
  URGENCY_LABELS,
  formatDateOnly,
  formatDateTime,
  validateBusinessDayClient,
} from '@/components/TicketBadges';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';
import type {
  AiAnalysisResponse,
  PriorityLabel,
  TicketStatus,
} from '@/types/api';

interface FlashState {
  flashSuccess?: string;
  flashWarning?: string;
}

export function TicketDetailPage() {
  const { projectId: projectIdParam, ticketId: ticketIdParam } = useParams();
  const projectId = Number(projectIdParam);
  const ticketId = Number(ticketIdParam);
  const location = useLocation();
  const flash = (location.state as FlashState | null) ?? null;

  const { user, isPmAdmin, setActiveProjectId } = useAuth();
  const queryClient = useQueryClient();

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(() => {
    if (flash?.flashWarning) {
      return { type: 'warning', message: flash.flashWarning };
    }
    if (flash?.flashSuccess) {
      return { type: 'success', message: flash.flashSuccess };
    }
    return null;
  });

  useEffect(() => {
    if (Number.isInteger(projectId) && projectId > 0) {
      setActiveProjectId(projectId);
    }
  }, [projectId, setActiveProjectId]);

  const ticketQuery = useQuery({
    queryKey: ['ticket', projectId, ticketId],
    queryFn: () => getTicketDetailRequest(projectId, ticketId),
    enabled:
      Number.isInteger(projectId) &&
      projectId > 0 &&
      Number.isInteger(ticketId) &&
      ticketId > 0,
  });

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

  const holidaysQuery = useQuery({
    queryKey: ['holidays', 'all'],
    queryFn: () => listHolidaysRequest(),
  });

  const ticket = ticketQuery.data;
  const project = projectQuery.data;

  // --- Form states ---
  const [commentBody, setCommentBody] = useState('');
  const [assignResolverId, setAssignResolverId] = useState('');
  const [assignNote, setAssignNote] = useState('');

  // Status transition form
  const [targetStatus, setTargetStatus] = useState<TicketStatus | ''>('');
  const [statusNote, setStatusNote] = useState('');
  const [resolutionNote, setResolutionNote] = useState('');

  // Triage / review form
  const [showTriageForm, setShowTriageForm] = useState(false);
  const [revCategoryId, setRevCategoryId] = useState('');
  const [revComponentId, setRevComponentId] = useState('');
  const [revUrgency, setRevUrgency] = useState('');
  const [revEstMin, setRevEstMin] = useState('');
  const [revEstMax, setRevEstMax] = useState('');
  const [revDeadline, setRevDeadline] = useState('');
  const [revPriority, setRevPriority] = useState<PriorityLabel | ''>('');

  // Cancel & review cancellation form
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReviewNote, setCancelReviewNote] = useState('');
  const [aiPrefillForSpk, setAiPrefillForSpk] =
    useState<AiAnalysisResponse | null>(null);

  useEffect(() => {
    if (!ticket) return;
    setAssignResolverId(
      ticket.assigned_resolver ? String(ticket.assigned_resolver.id) : '',
    );
    setRevCategoryId(ticket.category_id ? String(ticket.category_id) : '');
    setRevComponentId(ticket.component_id ? String(ticket.component_id) : '');
    setRevUrgency(ticket.verified_urgency ? String(ticket.verified_urgency) : '');
    setRevEstMin(
      ticket.estimated_days_min !== null ? String(ticket.estimated_days_min) : '',
    );
    setRevEstMax(
      ticket.estimated_days_max !== null ? String(ticket.estimated_days_max) : '',
    );
    setRevDeadline(ticket.final_deadline ?? '');
    setRevPriority(ticket.final_priority ?? '');
    setTargetStatus('');
    setStatusNote('');
    setResolutionNote('');
  }, [ticket]);

  const invalidateTicket = () => {
    queryClient.invalidateQueries({ queryKey: ['ticket', projectId, ticketId] });
    queryClient.invalidateQueries({ queryKey: ['tickets', projectId] });
  };

  // Mutations
  const commentMutation = useMutation({
    mutationFn: (body: string) =>
      addTicketCommentRequest(projectId, ticketId, { body }),
    onSuccess: () => {
      setCommentBody('');
      invalidateTicket();
      setFeedback({ type: 'success', message: 'Komentar berhasil ditambahkan.' });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menambahkan komentar.'),
      }),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      uploadTicketAttachmentRequest(projectId, ticketId, file),
    onSuccess: (att) => {
      invalidateTicket();
      setFeedback({
        type: 'success',
        message: `Lampiran "${att.original_filename}" berhasil diunggah.`,
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal mengunggah lampiran.'),
      }),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      assignTicketRequest(projectId, ticketId, {
        resolver_id: Number(assignResolverId),
        note: assignNote.trim(),
      }),
    onSuccess: (updated) => {
      setAssignNote('');
      invalidateTicket();
      setFeedback({
        type: 'success',
        message: `Tiket berhasil ditugaskan ke ${updated.assigned_resolver?.full_name ?? 'Resolver'}.`,
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menugaskan Resolver.'),
      }),
  });

  const statusMutation = useMutation({
    mutationFn: () =>
      transitionTicketStatusRequest(projectId, ticketId, {
        to_status: targetStatus as TicketStatus,
        note: statusNote.trim(),
        resolution_note:
          targetStatus === 'resolved' ? resolutionNote.trim() : undefined,
      }),
    onSuccess: (updated) => {
      setTargetStatus('');
      setStatusNote('');
      setResolutionNote('');
      invalidateTicket();
      setFeedback({
        type: 'success',
        message: `Status tiket diperbarui menjadi "${updated.status}".`,
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal mengubah status tiket.'),
      }),
  });

  const triageMutation = useMutation({
    mutationFn: () =>
      updateTicketReviewRequest(projectId, ticketId, {
        category_id: revCategoryId ? Number(revCategoryId) : undefined,
        component_id: revComponentId ? Number(revComponentId) : undefined,
        verified_urgency:
          !ticket?.is_locked && revUrgency ? Number(revUrgency) : undefined,
        estimated_days_min: revEstMin ? Number(revEstMin) : undefined,
        estimated_days_max: revEstMax ? Number(revEstMax) : undefined,
        final_deadline:
          !ticket?.is_locked && revDeadline ? revDeadline : undefined,
        final_priority: revPriority || undefined,
      }),
    onSuccess: () => {
      setShowTriageForm(false);
      invalidateTicket();
      setFeedback({
        type: 'success',
        message: 'Atribut review/triage tiket berhasil diperbarui.',
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal memperbarui atribut tiket.'),
      }),
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      cancelTicketRequest(projectId, ticketId, { reason: cancelReason.trim() }),
    onSuccess: (res) => {
      setShowCancelForm(false);
      setCancelReason('');
      invalidateTicket();
      setFeedback({
        type: 'success',
        message:
          res.action === 'cancelled_immediately'
            ? 'Tiket berhasil dibatalkan langsung.'
            : 'Permintaan pembatalan telah diajukan dan menunggu persetujuan PM (status tiket tetap sampai PM meninjau).',
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal memproses pembatalan tiket.'),
      }),
  });

  const reviewCancelMutation = useMutation({
    mutationFn: ({
      requestId,
      decision,
    }: {
      requestId: number;
      decision: 'approved' | 'rejected';
    }) =>
      reviewCancellationRequest(projectId, ticketId, requestId, {
        decision,
        review_note: cancelReviewNote.trim(),
      }),
    onSuccess: (_updated, variables) => {
      setCancelReviewNote('');
      invalidateTicket();
      setFeedback({
        type: 'success',
        message:
          variables.decision === 'approved'
            ? 'Permintaan pembatalan disetujui — tiket berstatus Cancelled.'
            : 'Permintaan pembatalan ditolak — tiket dilanjutkan sesuai status aktif.',
      });
    },
    onError: (err) =>
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal meninjau permintaan pembatalan.'),
      }),
  });

  if (
    !Number.isInteger(projectId) ||
    projectId <= 0 ||
    !Number.isInteger(ticketId) ||
    ticketId <= 0
  ) {
    return <AlertBanner variant="error">Parameter URL tiket tidak valid.</AlertBanner>;
  }

  if (ticketQuery.isLoading) {
    return <PageLoader message="Memuat detail tiket..." />;
  }

  if (ticketQuery.isError || !ticket) {
    return (
      <div className="space-y-4">
        <Link
          to={`/projects/${projectId}/tickets`}
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke daftar tiket
        </Link>
        <AlertBanner variant="error">
          {getErrorMessage(ticketQuery.error, 'Tiket tidak ditemukan atau akses ditolak.')}
        </AlertBanner>
      </div>
    );
  }

  // Permission flags aligned with backend tickets.py
  const isPm = Boolean(isPmAdmin || project?.my_role === 'pm');
  const isResolver = project?.my_role === 'resolver';
  const isLeadResolver = Boolean(isResolver && project?.my_is_lead_resolver);
  const isAssignedResolver = Boolean(
    user && ticket.assigned_resolver?.id === user.id,
  );
  const isRequesterOwner = Boolean(user && ticket.requester.id === user.id);
  const isTerminal = ticket.status === 'closed' || ticket.status === 'cancelled';

  const canAssign = !isTerminal && (isPm || isLeadResolver);
  const canTriage =
    !isTerminal &&
    (isPm ||
      isLeadResolver ||
      (isResolver &&
        (ticket.assigned_resolver === null || isAssignedResolver)));
  const canCancel =
    (isPm || isRequesterOwner) &&
    ['open', 'in_progress', 'pending'].includes(ticket.status) &&
    !ticket.has_pending_cancellation;

  // Allowed next status options per state machine & role
  const nextStatusOptions: { value: TicketStatus; label: string }[] = [];
  if (ticket.status === 'open' && (isPm || isAssignedResolver)) {
    nextStatusOptions.push({ value: 'in_progress', label: 'Mulai Penanganan (In Progress)' });
  } else if (ticket.status === 'in_progress' && (isPm || isAssignedResolver)) {
    nextStatusOptions.push(
      { value: 'pending', label: 'Tunda Sementara (Pending)' },
      { value: 'resolved', label: 'Tandai Selesai (Resolved)' },
    );
  } else if (ticket.status === 'pending' && (isPm || isAssignedResolver)) {
    nextStatusOptions.push({ value: 'in_progress', label: 'Lanjutkan Penanganan (In Progress)' });
  } else if (ticket.status === 'resolved' && isPm) {
    nextStatusOptions.push(
      { value: 'closed', label: 'Verifikasi & Tutup Tiket (Closed)' },
      { value: 'in_progress', label: 'Buka Kembali / Reopen (In Progress)' },
    );
  }

  const resolvers = (membersQuery.data ?? []).filter((m) => m.role === 'resolver');
  const activeCategories = (project?.categories ?? []).filter((c) => c.is_active);
  const activeComponents = (project?.components ?? []).filter((c) => c.is_active);
  const pendingCancellationReq = ticket.cancellation_requests.find(
    (r) => r.status === 'pending',
  );

  const handleCommentSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setFeedback(null);
    commentMutation.mutate(commentBody.trim());
  };

  const handleAssignSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!assignResolverId) return;
    setFeedback(null);
    assignMutation.mutate();
  };

  const handleStatusSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!targetStatus) return;
    setFeedback(null);
    if (targetStatus === 'pending' && !statusNote.trim()) {
      setFeedback({
        type: 'error',
        message: 'Catatan alasan tertunda wajib diisi saat mengubah ke Pending.',
      });
      return;
    }
    if (targetStatus === 'resolved' && !resolutionNote.trim()) {
      setFeedback({
        type: 'error',
        message: 'Catatan solusi wajib diisi saat mengubah ke Resolved.',
      });
      return;
    }
    if (
      ticket.status === 'resolved' &&
      targetStatus === 'in_progress' &&
      !statusNote.trim()
    ) {
      setFeedback({
        type: 'error',
        message: 'Catatan alasan reopen wajib diisi oleh PM.',
      });
      return;
    }
    statusMutation.mutate();
  };

  const handleTriageSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!ticket.is_locked && revDeadline) {
      const bizErr = validateBusinessDayClient(
        revDeadline,
        holidaysQuery.data ?? [],
      );
      if (bizErr) {
        setFeedback({ type: 'error', message: bizErr });
        return;
      }
    }
    if (revEstMin && revEstMax && Number(revEstMin) > Number(revEstMax)) {
      setFeedback({
        type: 'error',
        message: 'Estimasi minimum tidak boleh lebih besar dari estimasi maksimum.',
      });
      return;
    }
    triageMutation.mutate();
  };

  const handleCancelSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (cancelReason.trim().length < 5) {
      setFeedback({
        type: 'error',
        message: 'Alasan pembatalan minimal 5 karakter.',
      });
      return;
    }
    cancelMutation.mutate();
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Title */}
      <div className="space-y-2">
        <Link
          to={`/projects/${projectId}/tickets`}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke Daftar Tiket {project?.code ?? ''}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-bold text-indigo-700">
                {ticket.ticket_code}
              </span>
              <TicketStatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.final_priority} />
              {ticket.is_overdue && <OverdueBadge />}
              {ticket.has_pending_cancellation && <PendingCancellationBadge />}
              {ticket.is_locked && <LockedBadge />}
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              {ticket.title}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Dilaporkan oleh <strong>{ticket.requester.full_name}</strong> ({ticket.requester.email}) ·{' '}
              {formatDateTime(ticket.created_at)}
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      {/* Pending Cancellation Review Banner (D06, D12) */}
      {pendingCancellationReq && (
        <div className="rounded-xl border border-orange-300 bg-orange-50 p-5 shadow-xs">
          <div className="flex items-start gap-3">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <h2 className="text-sm font-bold text-orange-950">
                  Permintaan Pembatalan Menunggu Persetujuan PM (D12)
                </h2>
                <p className="mt-1 text-xs text-orange-900">
                  Diajukan oleh{' '}
                  <strong>{pendingCancellationReq.requested_by.full_name}</strong> pada{' '}
                  {formatDateTime(pendingCancellationReq.created_at)}
                </p>
                <p className="mt-1.5 rounded-lg border border-orange-200 bg-white/80 p-3 text-sm text-slate-800">
                  &ldquo;{pendingCancellationReq.reason}&rdquo;
                </p>
              </div>

              {isPm && (
                <div className="space-y-2.5 border-t border-orange-200 pt-3">
                  <input
                    type="text"
                    value={cancelReviewNote}
                    onChange={(e) => setCancelReviewNote(e.target.value)}
                    placeholder="Catatan review PM (opsional)..."
                    className="w-full rounded-lg border border-orange-300 bg-white px-3 py-2 text-xs focus:border-orange-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={reviewCancelMutation.isPending}
                      onClick={() =>
                        reviewCancelMutation.mutate({
                          requestId: pendingCancellationReq.id,
                          decision: 'approved',
                        })
                      }
                      className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      Setujui Pembatalan (Ubah ke Cancelled)
                    </button>
                    <button
                      type="button"
                      disabled={reviewCancelMutation.isPending}
                      onClick={() =>
                        reviewCancelMutation.mutate({
                          requestId: pendingCancellationReq.id,
                          decision: 'rejected',
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Tolak Pembatalan (Lanjutkan Tiket)
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* LEFT COLUMN (2/3): Description, Resolution, Attachments, Comments, Histories */}
        <div className="space-y-6 lg:col-span-2">
          {/* Problem Description Card */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">
              Detail Laporan Masalah
            </h2>

            <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">
              {ticket.description}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-3">
                <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Pihak / Orang Terdampak
                </p>
                <p className="mt-1 text-sm font-medium text-slate-800">
                  {ticket.impacted_people}
                </p>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-3">
                <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Perangkat / Komponen Terdampak
                </p>
                <p className="mt-1 text-sm font-medium text-slate-800">
                  {ticket.impacted_component_text}
                </p>
              </div>
            </div>

            {ticket.steps_tried && (
              <div>
                <p className="text-xs font-semibold text-slate-600">
                  Langkah yang Sudah Dicoba
                </p>
                <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50/50 p-3 text-sm text-slate-700">
                  {ticket.steps_tried}
                </p>
              </div>
            )}

            {ticket.resolution_note && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  Catatan Penyelesaian (Resolution Note)
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-sm text-emerald-950">
                  {ticket.resolution_note}
                </p>
              </div>
            )}
          </div>

          {/* Panel Rekomendasi AI (Fase 4) */}
          <AiAnalysisPanel
            projectId={projectId}
            ticketId={ticket.id}
            canReviewAi={isPm || isResolver}
            canApplyToSpk={canTriage && !ticket.is_locked}
            onApplyToSpk={(analysis) => setAiPrefillForSpk(analysis)}
          />

          {/* Panel Keputusan & Finalisasi SPK TOPSIS (Fase 4) */}
          <SpkTicketPanel
            projectId={projectId}
            ticket={ticket}
            categories={project?.categories ?? []}
            components={project?.components ?? []}
            holidays={holidaysQuery.data ?? []}
            canFinalize={canTriage}
            aiPrefill={aiPrefillForSpk}
            onPrefillConsumed={() => setAiPrefillForSpk(null)}
          />

          {/* Authorized Attachments */}
          <AttachmentGallery
            attachments={ticket.attachments}
            canUpload={!isTerminal}
            isUploading={uploadMutation.isPending}
            onUploadFile={(file) => uploadMutation.mutate(file)}
          />

          {/* Collaboration Comments (D10) */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <MessageSquare className="h-4 w-4 text-indigo-600" />
              Komentar Kolaborasi ({ticket.comments.length})
            </h2>

            <div className="mt-4 space-y-3">
              {ticket.comments.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  Belum ada komentar pada tiket ini.
                </p>
              ) : (
                ticket.comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        {c.author.full_name}
                      </span>
                      <span className="text-slate-500">
                        {formatDateTime(c.created_at)}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">
                      {c.body}
                    </p>
                  </div>
                ))
              )}
            </div>

            {!isTerminal && (
              <form onSubmit={handleCommentSubmit} className="mt-4 space-y-2.5">
                <textarea
                  rows={2}
                  required
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Tulis catatan temuan, klarifikasi, atau koordinasi tim..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={commentMutation.isPending || !commentBody.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {commentMutation.isPending ? 'Mengirim...' : 'Kirim Komentar'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Audit Timeline: Status History + Assignment History + Cancellation History */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-5">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <History className="h-4 w-4 text-indigo-600" />
                Riwayat Status ({ticket.status_histories.length})
              </h2>
              <ol className="mt-3 space-y-2.5 border-l-2 border-slate-200 pl-4">
                {ticket.status_histories.map((h) => (
                  <li key={h.id} className="relative text-xs">
                    <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-indigo-500 ring-2 ring-white" />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {h.from_status && (
                        <>
                          <TicketStatusBadge status={h.from_status} />
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                        </>
                      )}
                      <TicketStatusBadge status={h.to_status} />
                      <span className="text-slate-500">
                        oleh <strong>{h.changed_by.full_name}</strong> ·{' '}
                        {formatDateTime(h.created_at)}
                      </span>
                    </div>
                    {h.note && (
                      <p className="mt-1 text-slate-600">{h.note}</p>
                    )}
                  </li>
                ))}
              </ol>
            </div>

            {ticket.assignments.length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Riwayat Penugasan Resolver ({ticket.assignments.length})
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {ticket.assignments.map((a) => (
                    <li
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">
                          {a.resolver.full_name}
                        </span>{' '}
                        <span className="text-slate-500">
                          (ditugaskan oleh {a.assigned_by.full_name})
                        </span>
                        {a.note && (
                          <p className="text-slate-600">Catatan: {a.note}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {a.is_active && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Aktif
                          </span>
                        )}
                        <span className="text-slate-400">
                          {formatDateTime(a.created_at)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {ticket.cancellation_requests.length > 0 && (
              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  Riwayat Permintaan Pembatalan ({ticket.cancellation_requests.length})
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {ticket.cancellation_requests.map((cr) => (
                    <li
                      key={cr.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900">
                          Pemohon: {cr.requested_by.full_name}
                        </span>
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                          {cr.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">Alasan: {cr.reason}</p>
                      {cr.reviewed_by && (
                        <p className="mt-1 text-slate-500">
                          Ditinjau oleh {cr.reviewed_by.full_name} (
                          {formatDateTime(cr.reviewed_at)})
                          {cr.review_note ? ` — "${cr.review_note}"` : ''}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (1/3): Metadata & Workflow Actions */}
        <div className="space-y-5 lg:col-span-1">
          {/* Metadata Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">
              Ringkasan Atribut Tiket
            </h2>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Resolver Utama</dt>
                <dd className="text-right font-semibold text-slate-900">
                  {ticket.assigned_resolver?.full_name || 'Belum ditugaskan'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Kategori</dt>
                <dd className="text-right font-medium text-slate-800">
                  {ticket.category_name || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Komponen</dt>
                <dd className="text-right font-medium text-slate-800">
                  {ticket.component_name || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Urgensi Terverifikasi</dt>
                <dd className="text-right font-medium text-slate-800">
                  {ticket.verified_urgency
                    ? URGENCY_LABELS[ticket.verified_urgency] ?? ticket.verified_urgency
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Estimasi Durasi</dt>
                <dd className="text-right font-medium text-slate-800">
                  {ticket.estimated_days_min !== null ||
                  ticket.estimated_days_max !== null
                    ? `${ticket.estimated_days_min ?? '?'} – ${ticket.estimated_days_max ?? '?'} hari`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Deadline Usulan</dt>
                <dd className="text-right font-medium text-slate-700">
                  {formatDateOnly(ticket.proposed_deadline)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Deadline Final</dt>
                <dd
                  className={`text-right font-semibold ${
                    ticket.is_overdue ? 'text-red-700' : 'text-slate-900'
                  }`}
                >
                  {formatDateOnly(ticket.final_deadline)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Status Kunci SPK</dt>
                <dd className="text-right font-medium text-slate-800">
                  {ticket.is_locked ? 'Terkunci (D29)' : 'Belum dikunci'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Workflow: Transisi Status */}
          {nextStatusOptions.length > 0 && (
            <form
              onSubmit={handleStatusSubmit}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ClipboardCheck className="h-4 w-4 text-indigo-600" />
                Ubah Status Tiket
              </h2>

              {ticket.status === 'open' &&
                (!ticket.assigned_resolver || !ticket.final_deadline) && (
                  <AlertBanner variant="warning">
                    Syarat masuk <strong>In Progress</strong>: tiket wajib memiliki{' '}
                    {!ticket.assigned_resolver && <strong>Resolver utama</strong>}
                    {!ticket.assigned_resolver && !ticket.final_deadline && ' dan '}
                    {!ticket.final_deadline && <strong>Deadline final</strong>}{' '}
                    (D10, D20).
                  </AlertBanner>
                )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Transisi ke Status
                </label>
                <select
                  required
                  value={targetStatus}
                  onChange={(e) =>
                    setTargetStatus(e.target.value as TicketStatus | '')
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">-- Pilih aksi status --</option>
                  {nextStatusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {targetStatus === 'resolved' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Catatan Solusi (Resolution Note) *
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Jelaskan tindakan perbaikan dan hasil verifikasi teknis..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}

              {targetStatus && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Catatan Transisi{' '}
                    {targetStatus === 'pending' ||
                    (ticket.status === 'resolved' && targetStatus === 'in_progress')
                      ? '*'
                      : '(Opsional)'}
                  </label>
                  <textarea
                    rows={2}
                    required={
                      targetStatus === 'pending' ||
                      (ticket.status === 'resolved' &&
                        targetStatus === 'in_progress')
                    }
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder={
                      targetStatus === 'pending'
                        ? 'Jelaskan hal/komponen/informasi yang sedang ditunggu...'
                        : 'Catatan tambahan untuk riwayat status...'
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={!targetStatus || statusMutation.isPending}
                className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {statusMutation.isPending ? 'Memproses...' : 'Terapkan Perubahan Status'}
              </button>
            </form>
          )}

          {/* Workflow: Penugasan Resolver Utama (Lead Resolver / PM) */}
          {canAssign && (
            <form
              onSubmit={handleAssignSubmit}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <UserPlus className="h-4 w-4 text-indigo-600" />
                Tugaskan Resolver Utama (D02, D10)
              </h2>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Pilih Resolver Aktif *
                </label>
                <select
                  required
                  value={assignResolverId}
                  onChange={(e) => setAssignResolverId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">-- Pilih Resolver --</option>
                  {resolvers.map((r) => (
                    <option key={r.user_id} value={r.user_id}>
                      {r.user_full_name}
                      {r.is_lead_resolver ? ' (Lead)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Catatan Penugasan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={1000}
                  value={assignNote}
                  onChange={(e) => setAssignNote(e.target.value)}
                  placeholder="Instruksi singkat untuk Resolver..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={!assignResolverId || assignMutation.isPending}
                className="w-full rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                {assignMutation.isPending ? 'Menugaskan...' : 'Simpan Penugasan'}
              </button>
            </form>
          )}

          {/* Workflow: Triage / Review Attributes */}
          {canTriage && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                  Review / Triage Atribut
                </h2>
                <button
                  type="button"
                  onClick={() => setShowTriageForm((prev) => !prev)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  {showTriageForm ? 'Tutup' : 'Ubah'}
                </button>
              </div>

              {showTriageForm ? (
                <form onSubmit={handleTriageSubmit} className="mt-3 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Kategori Masalah
                    </label>
                    <select
                      value={revCategoryId}
                      onChange={(e) => setRevCategoryId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">—</option>
                      {activeCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Komponen
                    </label>
                    <select
                      value={revComponentId}
                      onChange={(e) => setRevComponentId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">—</option>
                      {activeComponents.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
                      <span>Urgensi Terverifikasi (1–4)</span>
                      {ticket.is_locked && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                          <Lock className="h-3 w-3" /> Terkunci
                        </span>
                      )}
                    </label>
                    <select
                      disabled={ticket.is_locked}
                      value={revUrgency}
                      onChange={(e) => setRevUrgency(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">—</option>
                      <option value="1">1 — Low</option>
                      <option value="2">2 — Medium</option>
                      <option value="3">3 — High</option>
                      <option value="4">4 — Critical</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Est. Min (Hari)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="365"
                        value={revEstMin}
                        onChange={(e) => setRevEstMin(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Est. Maks (Hari)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="365"
                        value={revEstMax}
                        onChange={(e) => setRevEstMax(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-slate-700">
                      <span>Deadline Final (Hari Kerja)</span>
                      {ticket.is_locked && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400">
                          <Lock className="h-3 w-3" /> Terkunci
                        </span>
                      )}
                    </label>
                    <input
                      type="date"
                      disabled={ticket.is_locked}
                      value={revDeadline}
                      onChange={(e) => setRevDeadline(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">
                      Akhir pekan &amp; libur nasional otomatis ditolak (D43).
                    </p>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Prioritas Final
                    </label>
                    <select
                      value={revPriority}
                      onChange={(e) =>
                        setRevPriority(e.target.value as PriorityLabel | '')
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Belum ditetapkan</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={triageMutation.isPending}
                    className="w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {triageMutation.isPending ? 'Menyimpan...' : 'Simpan Atribut Triage'}
                  </button>
                </form>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500">
                  Perbarui kategori, komponen, estimasi, urgensi, atau deadline final sebelum dikunci SPK.
                </p>
              )}
            </div>
          )}

          {/* Workflow: Pembatalan Tiket (D06, D12) */}
          {canCancel && (
            <div className="rounded-xl border border-rose-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-rose-800">
                  <Ban className="h-4 w-4 text-rose-600" />
                  {ticket.status === 'open'
                    ? 'Batalkan Tiket'
                    : 'Ajukan Pembatalan Tiket'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCancelForm((prev) => !prev)}
                  className="text-xs font-semibold text-rose-700 hover:underline"
                >
                  {showCancelForm ? 'Tutup' : 'Buka'}
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {ticket.status === 'open'
                  ? 'Karena masih Open, tiket akan langsung dibatalkan (D06).'
                  : 'Karena sudah ditangani, permintaan akan ditandai untuk persetujuan PM tanpa mengubah status (D12).'}
              </p>

              {showCancelForm && (
                <form onSubmit={handleCancelSubmit} className="mt-3 space-y-2.5">
                  <textarea
                    rows={2}
                    required
                    minLength={5}
                    maxLength={2000}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Tuliskan alasan pembatalan (minimal 5 karakter)..."
                    className="w-full rounded-lg border border-rose-300 px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={cancelMutation.isPending}
                    className="w-full rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {cancelMutation.isPending
                      ? 'Memproses...'
                      : ticket.status === 'open'
                        ? 'Batalkan Tiket Sekarang'
                        : 'Kirim Permintaan Pembatalan'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
