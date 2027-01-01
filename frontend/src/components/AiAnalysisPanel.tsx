import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

import {
  getTicketAiAnalysesRequest,
  reviewTicketAiAnalysisRequest,
  runTicketAiAnalysisRequest,
} from '@/api/aiSpk';
import { AlertBanner } from '@/components/StatusFeedback';
import { URGENCY_LABELS, formatDateTime } from '@/components/TicketBadges';
import { getErrorMessage } from '@/lib/apiClient';
import type { AiAnalysisResponse } from '@/types/api';

interface AiAnalysisPanelProps {
  projectId: number;
  ticketId: number;
  canReviewAi: boolean;
  canApplyToSpk: boolean;
  onApplyToSpk?: (analysis: AiAnalysisResponse) => void;
}

export function AiAnalysisPanel({
  projectId,
  ticketId,
  canReviewAi,
  canApplyToSpk,
  onApplyToSpk,
}: AiAnalysisPanelProps) {
  const queryClient = useQueryClient();
  const [reviewNote, setReviewNote] = useState('');
  const [showReviewBox, setShowReviewBox] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const aiQuery = useQuery({
    queryKey: ['ticket-ai', projectId, ticketId],
    queryFn: () => getTicketAiAnalysesRequest(projectId, ticketId),
  });

  const runMutation = useMutation({
    mutationFn: () => runTicketAiAnalysisRequest(projectId, ticketId),
    onSuccess: (record) => {
      queryClient.invalidateQueries({
        queryKey: ['ticket-ai', projectId, ticketId],
      });
      if (record.status === 'success') {
        setFeedback({
          type: 'success',
          message: `Analisis AI percobaan #${record.attempt_number} berhasil diperbarui.`,
        });
      } else {
        setFeedback({
          type: 'warning',
          message:
            record.error_message ||
            `Analisis AI berstatus "${record.status}". Tiket tetap dapat dikelola secara normal.`,
        });
      }
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menjalankan analisis AI.'),
      });
    },
  });

  const reviewMutation = useMutation({
    mutationFn: (analysisId: number) =>
      reviewTicketAiAnalysisRequest(projectId, ticketId, analysisId, {
        review_note: reviewNote.trim(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['ticket-ai', projectId, ticketId],
      });
      setShowReviewBox(false);
      setReviewNote('');
      setFeedback({
        type: 'success',
        message: 'Hasil rekomendasi AI ditandai sudah diverifikasi.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal memverifikasi hasil AI.'),
      });
    },
  });

  const data = aiQuery.data;
  const latest = data?.latest ?? null;
  const isSuccess = latest?.status === 'success';

  return (
    <div className="rounded-xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Rekomendasi AI Kontekstual
            </h2>
            <p className="text-[11px] text-slate-500">
              AI hanya memberikan saran (klasifikasi, ringkasan, urgensi &amp; estimasi) — keputusan final tetap oleh manusia (D21).
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={runMutation.isPending}
          onClick={() => {
            setFeedback(null);
            runMutation.mutate();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
        >
          {runMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {runMutation.isPending
            ? 'Menganalisis...'
            : latest
              ? 'Coba Analisis Lagi'
              : 'Jalankan Analisis AI'}
        </button>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      {aiQuery.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Memuat riwayat analisis AI...
        </div>
      ) : aiQuery.isError ? (
        <AlertBanner variant="error">
          {getErrorMessage(aiQuery.error, 'Gagal memuat hasil analisis AI.')}
        </AlertBanner>
      ) : !latest ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
          Analisis AI belum dijalankan untuk tiket ini. Klik{' '}
          <strong>Jalankan Analisis AI</strong> untuk meminta rekomendasi, atau lanjutkan
          penanganan tiket secara manual.
        </div>
      ) : !isSuccess ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <p className="font-semibold">
                Analisis AI Belum Tersedia (Status: {latest.status})
              </p>
              <p>
                {latest.error_message ||
                  'Layanan AI belum aktif, timeout, atau mengembalikan format tidak valid.'}
              </p>
              <p className="text-[11px] text-amber-800">
                Tiket tetap aman dan dapat ditangani penuh secara manual. Anda dapat menekan{' '}
                <strong>Coba Analisis Lagi</strong> kapan saja tanpa menggandakan tiket.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Status & Verification Meta */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-600">
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                Tersedia · Percobaan #{latest.attempt_number}
              </span>
              <span>Provider: {latest.provider_name}</span>
              <span>· {formatDateTime(latest.created_at)}</span>
            </div>

            {latest.is_reviewed ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Diverifikasi oleh {latest.reviewed_by_name}
              </span>
            ) : (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">
                Belum Diverifikasi Manusia
              </span>
            )}
          </div>

          {/* Suggested New Category Fallback Notice (D15) */}
          {latest.suggested_new_category && (
            <AlertBanner
              variant="warning"
              title="Usulan Kategori Baru dari AI (D15)"
            >
              AI mengusulkan kategori baru{' '}
              <strong>&ldquo;{latest.suggested_new_category}&rdquo;</strong> yang belum
              terdaftar di project. Backend memetakannya sementara ke kategori fallback{' '}
              <strong>{latest.suggested_category_name || 'Lainnya'}</strong> tanpa membuat
              kategori otomatis.
            </AlertBanner>
          )}

          {/* Structured Recommendations Grid */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Saran Kategori
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {latest.suggested_category_name || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Saran Komponen
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {latest.suggested_component_name || '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Saran Urgensi
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {latest.suggested_urgency
                  ? URGENCY_LABELS[latest.suggested_urgency] ?? latest.suggested_urgency
                  : '—'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Rentang Estimasi
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {latest.estimated_days_min !== null &&
                latest.estimated_days_max !== null
                  ? `${latest.estimated_days_min} – ${latest.estimated_days_max} hari`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Summary */}
          {latest.summary && (
            <div>
              <p className="text-xs font-semibold text-slate-700">
                Ringkasan Masalah (AI)
              </p>
              <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-sm text-slate-800">
                {latest.summary}
              </p>
            </div>
          )}

          {/* Rationale & Uncertainty (D23) */}
          {(latest.estimation_rationale || latest.estimation_uncertainty) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {latest.estimation_rationale && (
                <div className="rounded-lg border border-slate-200 p-3 text-xs">
                  <p className="font-semibold text-slate-700">
                    Alasan Estimasi Durasi (D23)
                  </p>
                  <p className="mt-1 text-slate-600">
                    {latest.estimation_rationale}
                  </p>
                </div>
              )}
              {latest.estimation_uncertainty && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 text-xs">
                  <p className="font-semibold text-amber-900">
                    Catatan Ketidakpastian
                  </p>
                  <p className="mt-1 text-amber-800">
                    {latest.estimation_uncertainty}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Clarification Questions */}
          {latest.clarification_questions.length > 0 && (
            <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-sky-900">
                <HelpCircle className="h-3.5 w-3.5 text-sky-600" />
                Pertanyaan Klarifikasi yang Disarankan
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-sky-950">
                {latest.clarification_questions.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Review Note if reviewed */}
          {latest.is_reviewed && latest.review_note && (
            <p className="text-xs text-slate-600">
              <strong>Catatan verifikasi:</strong> {latest.review_note} (
              {formatDateTime(latest.reviewed_at)})
            </p>
          )}

          {/* Action buttons for Resolver/PM */}
          {(canReviewAi || canApplyToSpk) && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              {canApplyToSpk && onApplyToSpk && (
                <button
                  type="button"
                  onClick={() => onApplyToSpk(latest)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Isi Form Finalisasi SPK dari Saran AI
                </button>
              )}

              {canReviewAi && !latest.is_reviewed && (
                <button
                  type="button"
                  onClick={() => setShowReviewBox((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Tandai Hasil AI Diverifikasi
                </button>
              )}
            </div>
          )}

          {showReviewBox && canReviewAi && !latest.is_reviewed && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
              <input
                type="text"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Catatan verifikasi manusia (opsional)..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReviewBox(false)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={reviewMutation.isPending}
                  onClick={() => reviewMutation.mutate(latest.id)}
                  className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {reviewMutation.isPending ? 'Menyimpan...' : 'Konfirmasi Verifikasi'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attempt History Toggle */}
      {data && data.history.length > 1 && (
        <div className="border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            {showHistory ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            Riwayat Percobaan Analisis ({data.history.length})
          </button>

          {showHistory && (
            <ul className="mt-2 space-y-1.5 text-xs">
              {data.history.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2"
                >
                  <div>
                    <span className="font-semibold text-slate-800">
                      #{item.attempt_number} · {item.status}
                    </span>{' '}
                    <span className="text-slate-500">({item.provider_name})</span>
                    {item.error_message && (
                      <p className="text-[11px] text-amber-700">
                        {item.error_message}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {formatDateTime(item.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
