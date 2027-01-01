import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Lock,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  finalizeTicketSpkRequest,
  getTicketSpkDecisionRequest,
} from '@/api/aiSpk';
import { AlertBanner } from '@/components/StatusFeedback';
import {
  PriorityBadge,
  URGENCY_LABELS,
  formatDateOnly,
  formatDateTime,
  validateBusinessDayClient,
} from '@/components/TicketBadges';
import { getErrorMessage } from '@/lib/apiClient';
import type {
  AiAnalysisResponse,
  HolidayResponse,
  PriorityLabel,
  ProblemCategoryResponse,
  ProjectComponentResponse,
  TicketDetailResponse,
} from '@/types/api';

interface SpkTicketPanelProps {
  projectId: number;
  ticket: TicketDetailResponse;
  categories: ProblemCategoryResponse[];
  components: ProjectComponentResponse[];
  holidays: HolidayResponse[];
  canFinalize: boolean;
  aiPrefill?: AiAnalysisResponse | null;
  onPrefillConsumed?: () => void;
}

export function SpkTicketPanel({
  projectId,
  ticket,
  categories,
  components,
  holidays,
  canFinalize,
  aiPrefill,
  onPrefillConsumed,
}: SpkTicketPanelProps) {
  const queryClient = useQueryClient();

  const decisionQuery = useQuery({
    queryKey: ['ticket-spk-decision', projectId, ticket.id],
    queryFn: () => getTicketSpkDecisionRequest(projectId, ticket.id),
  });

  const [urgency, setUrgency] = useState(
    ticket.verified_urgency ? String(ticket.verified_urgency) : '2',
  );
  const [finalDeadline, setFinalDeadline] = useState(
    ticket.final_deadline ?? ticket.proposed_deadline ?? '',
  );
  const [estMin, setEstMin] = useState(
    ticket.estimated_days_min !== null ? String(ticket.estimated_days_min) : '',
  );
  const [estMax, setEstMax] = useState(
    ticket.estimated_days_max !== null ? String(ticket.estimated_days_max) : '',
  );
  const [categoryId, setCategoryId] = useState(
    ticket.category_id ? String(ticket.category_id) : '',
  );
  const [componentId, setComponentId] = useState(
    ticket.component_id ? String(ticket.component_id) : '',
  );
  const [useOverride, setUseOverride] = useState(false);
  const [overridePriority, setOverridePriority] =
    useState<PriorityLabel>('high');
  const [overrideReason, setOverrideReason] = useState('');
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!aiPrefill) return;
    if (aiPrefill.suggested_urgency) {
      setUrgency(String(aiPrefill.suggested_urgency));
    }
    if (aiPrefill.estimated_days_min !== null) {
      setEstMin(String(aiPrefill.estimated_days_min));
    }
    if (aiPrefill.estimated_days_max !== null) {
      setEstMax(String(aiPrefill.estimated_days_max));
    }
    if (aiPrefill.suggested_category_id) {
      setCategoryId(String(aiPrefill.suggested_category_id));
    }
    if (aiPrefill.suggested_component_id) {
      setComponentId(String(aiPrefill.suggested_component_id));
    }
    setFeedback({
      type: 'info',
      message:
        'Nilai saran AI sudah diisikan ke formulir SPK. Silakan tinjau, tetapkan deadline final (hari kerja), lalu klik Finalisasi & Hitung TOPSIS.',
    });
    onPrefillConsumed?.();
  }, [aiPrefill, onPrefillConsumed]);

  const finalizeMutation = useMutation({
    mutationFn: () =>
      finalizeTicketSpkRequest(projectId, ticket.id, {
        verified_urgency: Number(urgency),
        final_deadline: finalDeadline,
        estimated_days_min: estMin.trim() ? Number(estMin) : null,
        estimated_days_max: Number(estMax),
        category_id: categoryId ? Number(categoryId) : null,
        component_id: componentId ? Number(componentId) : null,
        final_priority_override: useOverride ? overridePriority : null,
        override_reason: useOverride ? overrideReason.trim() : '',
      }),
    onSuccess: (decision) => {
      queryClient.invalidateQueries({
        queryKey: ['ticket-spk-decision', projectId, ticket.id],
      });
      queryClient.invalidateQueries({
        queryKey: ['ticket', projectId, ticket.id],
      });
      queryClient.invalidateQueries({ queryKey: ['tickets', projectId] });
      queryClient.invalidateQueries({ queryKey: ['spk-ranking', projectId] });
      setFeedback({
        type: 'success',
        message: `SPK TOPSIS selesai! Skor ${decision.topsis_score.toFixed(4)} (Rank #${decision.topsis_rank}/${decision.queue_size}) → Prioritas final: ${decision.final_priority.toUpperCase()}. Urgensi & deadline kini terkunci (D29).`,
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal memfinalisasi SPK TOPSIS.'),
      });
    },
  });

  const decision = decisionQuery.data;
  const activeCategories = categories.filter((c) => c.is_active);
  const activeComponents = components.filter((c) => c.is_active);
  const isTerminal = ticket.status === 'closed' || ticket.status === 'cancelled';

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);

    const bizErr = validateBusinessDayClient(finalDeadline, holidays);
    if (bizErr) {
      setFeedback({ type: 'error', message: bizErr });
      return;
    }

    const numEstMax = Number(estMax);
    if (Number.isNaN(numEstMax) || numEstMax <= 0 || numEstMax > 365) {
      setFeedback({
        type: 'error',
        message: 'Estimasi durasi maksimum wajib diisi (0.1 – 365 hari) (D44).',
      });
      return;
    }

    if (estMin.trim() && Number(estMin) > numEstMax) {
      setFeedback({
        type: 'error',
        message: 'Estimasi minimum tidak boleh lebih besar dari estimasi maksimum.',
      });
      return;
    }

    if (useOverride && !overrideReason.trim()) {
      setFeedback({
        type: 'error',
        message:
          'Alasan override wajib diisi apabila Anda mengubah prioritas rekomendasi TOPSIS (D21).',
      });
      return;
    }

    finalizeMutation.mutate();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <Scale className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Keputusan Prioritas SPK TOPSIS
            </h2>
            <p className="text-[11px] text-slate-500">
              3 kriteria: urgensi (benefit), sisa hari kerja (cost), estimasi maks (benefit) — dihitung sekali &amp; dikunci (D24, D29).
            </p>
          </div>
        </div>

        <Link
          to={`/projects/${projectId}/spk`}
          className="text-xs font-semibold text-indigo-600 hover:underline"
        >
          Lihat Ranking Antrean →
        </Link>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      {decisionQuery.isLoading ? (
        <p className="text-xs text-slate-500">Memuat snapshot keputusan SPK...</p>
      ) : decision ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-6 w-6 text-emerald-700" />
              <div>
                <p className="text-xs font-semibold text-emerald-900">
                  Snapshot SPK Terkunci (D29)
                </p>
                <p className="text-[11px] text-emerald-800">
                  Ditetapkan oleh <strong>{decision.decided_by_name}</strong> pada{' '}
                  {formatDateTime(decision.created_at)} (acuan:{' '}
                  {formatDateOnly(decision.reference_date)})
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-[11px] text-emerald-800">Skor TOPSIS</p>
                <p className="font-mono text-lg font-bold text-emerald-950">
                  {decision.topsis_score.toFixed(4)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-emerald-800">Prioritas Final</p>
                <PriorityBadge priority={decision.final_priority} />
              </div>
            </div>
          </div>

          {decision.override_reason && (
            <AlertBanner
              variant="info"
              title={`Prioritas Di-override Manusia (D21): Rekomendasi TOPSIS "${decision.recommended_priority.toUpperCase()}" → Final "${decision.final_priority.toUpperCase()}"`}
            >
              Alasan: {decision.override_reason}
            </AlertBanner>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Peringkat Antrean
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                #{decision.topsis_rank} dari {decision.queue_size} tiket
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Urgensi (Terkunci)
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {URGENCY_LABELS[decision.urgency] ?? decision.urgency}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Sisa Hari Kerja
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {decision.workdays_to_deadline} hari kerja
              </p>
              <p className="text-[10px] text-slate-500">
                Deadline: {formatDateOnly(decision.final_deadline)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">
                Estimasi Maksimum
              </p>
              <p className="mt-1 font-semibold text-slate-900">
                {decision.max_estimated_days} hari
              </p>
              <p className="text-[10px] text-slate-500">
                D+ {decision.distance_best.toFixed(4)} / D−{' '}
                {decision.distance_worst.toFixed(4)}
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
            <strong>Snapshot Bobot &amp; Ambang saat Diputuskan:</strong> Urgensi{' '}
            <code>{decision.weight_urgency}</code>, Hari Kerja{' '}
            <code>{decision.weight_workdays_to_deadline}</code>, Estimasi Maks{' '}
            <code>{decision.weight_max_estimated_days}</code> · Ambang Medium{' '}
            <code>{decision.threshold_medium}</code>, High{' '}
            <code>{decision.threshold_high}</code>.
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowBreakdown((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
            >
              {showBreakdown ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {showBreakdown
                ? 'Sembunyikan Rincian Snapshot JSON'
                : 'Lihat Rincian Perhitungan TOPSIS (Snapshot)'}
            </button>
            {showBreakdown && (
              <pre className="mt-2 max-h-72 overflow-auto rounded-lg bg-slate-900 p-3.5 text-[11px] text-slate-100">
                {JSON.stringify(decision.calculation_breakdown, null, 2)}
              </pre>
            )}
          </div>
        </div>
      ) : canFinalize && !isTerminal ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          <AlertBanner variant="info">
            Finalisasi ini akan menghitung prioritas TOPSIS satu kali, menyimpan snapshot
            audit, serta <strong>mengunci urgensi dan deadline final (D29)</strong>.
          </AlertBanner>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Urgensi Terverifikasi * (1–4)
              </label>
              <select
                required
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="1">1 — Low</option>
                <option value="2">2 — Medium</option>
                <option value="3">3 — High</option>
                <option value="4">4 — Critical</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Deadline Final * (Hari Kerja, D43)
              </label>
              <input
                type="date"
                required
                value={finalDeadline}
                onChange={(e) => setFinalDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Est. Min
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="365"
                  value={estMin}
                  onChange={(e) => setEstMin(e.target.value)}
                  placeholder="Ops."
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Est. Maks * (D44)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="365"
                  required
                  value={estMax}
                  onChange={(e) => setEstMax(e.target.value)}
                  placeholder="Hari"
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Kategori (Opsional)
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Pertahankan saat ini</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Komponen (Opsional)
              </label>
              <select
                value={componentId}
                onChange={(e) => setComponentId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
              >
                <option value="">Pertahankan saat ini</option>
                {activeComponents.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Optional Human Priority Override (D21) */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={useOverride}
                onChange={(e) => setUseOverride(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Override prioritas hasil rekomendasi TOPSIS secara manual (D21)
            </label>

            {useOverride && (
              <div className="grid gap-3 pt-1 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Prioritas Final Override *
                  </label>
                  <select
                    value={overridePriority}
                    onChange={(e) =>
                      setOverridePriority(e.target.value as PriorityLabel)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Alasan Override * (Wajib dicatat untuk audit)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={1000}
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Contoh: Dampak ke jadwal demo klien besok pagi..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={finalizeMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
            >
              <Lock className="h-3.5 w-3.5" />
              {finalizeMutation.isPending
                ? 'Menghitung TOPSIS...'
                : 'Finalisasi & Kunci SPK TOPSIS'}
            </button>
          </div>
        </form>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-200 p-4 text-xs text-slate-500">
          Keputusan SPK TOPSIS belum difinalisasi untuk tiket ini.
          {!canFinalize &&
            ' Finalisasi prioritas dilakukan oleh PM atau Resolver yang berwenang.'}
        </p>
      )}
    </div>
  );
}
