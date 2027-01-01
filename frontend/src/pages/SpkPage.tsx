import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  ListOrdered,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

import {
  getProjectSpkRankingRequest,
  simulateProjectSpkRequest,
} from '@/api/aiSpk';
import { getProjectDetailRequest } from '@/api/projects';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import {
  PriorityBadge,
  TicketStatusBadge,
  formatDateOnly,
} from '@/components/TicketBadges';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';
import type {
  SpkQueueRankingResponse,
  SpkSimulationTicketInput,
} from '@/types/api';

type SpkTab = 'ranking' | 'simulator';

interface SimRowDraft {
  id: number;
  ticket_code: string;
  urgency: string;
  mode: 'workdays' | 'deadline';
  workdays_to_deadline: string;
  final_deadline: string;
  max_estimated_days: string;
}

function fmtNum(val: number | undefined): string {
  if (val === undefined || Number.isNaN(val)) return '—';
  return val.toFixed(4);
}

function TopsisResultView({
  result,
  projectId,
}: {
  result: SpkQueueRankingResponse;
  projectId: number;
}) {
  const [showMatrices, setShowMatrices] = useState(false);

  return (
    <div className="space-y-5">
      {/* Parameters & Ideal Solutions Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs space-y-1.5">
          <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            Parameter &amp; Bobot Ternormalisasi
          </p>
          <p className="text-slate-600">
            Tanggal Acuan: <strong>{formatDateOnly(result.reference_date)}</strong>
          </p>
          <p className="text-slate-600">
            Urgensi (Benefit):{' '}
            <strong className="font-mono">
              {fmtNum(result.normalized_weights.urgency)}
            </strong>{' '}
            (raw: {result.raw_weights.urgency})
          </p>
          <p className="text-slate-600">
            Hari Kerja (Cost):{' '}
            <strong className="font-mono">
              {fmtNum(result.normalized_weights.workdays_to_deadline)}
            </strong>{' '}
            (raw: {result.raw_weights.workdays_to_deadline})
          </p>
          <p className="text-slate-600">
            Est. Maks (Benefit):{' '}
            <strong className="font-mono">
              {fmtNum(result.normalized_weights.max_estimated_days)}
            </strong>{' '}
            (raw: {result.raw_weights.max_estimated_days})
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs space-y-1.5">
          <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            Pembagi Normalisasi (D<sub>j</sub>) &amp; Ambang
          </p>
          <p className="text-slate-600">
            D(Urgensi):{' '}
            <strong className="font-mono">{fmtNum(result.denominators.urgency)}</strong>
          </p>
          <p className="text-slate-600">
            D(Hari Kerja):{' '}
            <strong className="font-mono">
              {fmtNum(result.denominators.workdays_to_deadline)}
            </strong>
          </p>
          <p className="text-slate-600">
            D(Est. Maks):{' '}
            <strong className="font-mono">
              {fmtNum(result.denominators.max_estimated_days)}
            </strong>
          </p>
          <p className="border-t border-slate-100 pt-1 text-slate-600">
            Ambang: Low &lt; <strong>{result.threshold_medium}</strong> ≤ Medium &lt;{' '}
            <strong>{result.threshold_high}</strong> ≤ High
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs text-xs space-y-1.5">
          <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
            Solusi Ideal Positif (A⁺) &amp; Negatif (A⁻)
          </p>
          <div className="grid grid-cols-3 gap-1 pt-0.5 text-[11px] font-semibold text-slate-400">
            <span>Kriteria</span>
            <span>A⁺ (Ideal)</span>
            <span>A⁻ (Anti)</span>
          </div>
          <div className="grid grid-cols-3 gap-1 font-mono text-slate-700">
            <span className="font-sans">Urgensi</span>
            <span className="text-emerald-700">{fmtNum(result.ideal_best.urgency)}</span>
            <span className="text-rose-700">{fmtNum(result.ideal_worst.urgency)}</span>
          </div>
          <div className="grid grid-cols-3 gap-1 font-mono text-slate-700">
            <span className="font-sans">Hari Kerja</span>
            <span className="text-emerald-700">
              {fmtNum(result.ideal_best.workdays_to_deadline)}
            </span>
            <span className="text-rose-700">
              {fmtNum(result.ideal_worst.workdays_to_deadline)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 font-mono text-slate-700">
            <span className="font-sans">Est. Maks</span>
            <span className="text-emerald-700">
              {fmtNum(result.ideal_best.max_estimated_days)}
            </span>
            <span className="text-rose-700">
              {fmtNum(result.ideal_worst.max_estimated_days)}
            </span>
          </div>
        </div>
      </div>

      {/* Main Ranking Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Hasil Ranking TOPSIS ({result.ranked_count} tiket)
          </h3>
          <button
            type="button"
            onClick={() => setShowMatrices((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
          >
            {showMatrices ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            {showMatrices
              ? 'Sembunyikan Matriks R & Y'
              : 'Tampilkan Matriks Langkah Antara (R & Y)'}
          </button>
        </div>

        {result.items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada tiket lengkap (memiliki urgensi terverifikasi, deadline final, dan
            estimasi durasi maksimum) untuk diranking.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Tiket</th>
                  <th className="px-3 py-3 text-right">Urgensi (X₁)</th>
                  <th className="px-3 py-3 text-right">Hari Kerja (X₂)</th>
                  <th className="px-3 py-3 text-right">Est. Maks (X₃)</th>
                  <th className="px-3 py-3 text-right">D⁺</th>
                  <th className="px-3 py-3 text-right">D⁻</th>
                  <th className="px-3 py-3 text-right">Skor Vᵢ</th>
                  <th className="px-4 py-3">Rekomendasi</th>
                  {result.items.some((i) => i.final_priority !== null) && (
                    <th className="px-4 py-3">Final</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((row) => (
                  <tr key={row.ticket_code} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-sm font-bold text-indigo-700">
                      #{row.rank}
                    </td>
                    <td className="px-4 py-3">
                      {row.ticket_id ? (
                        <Link
                          to={`/projects/${projectId}/tickets/${row.ticket_id}`}
                          className="font-mono font-bold text-indigo-700 hover:underline"
                        >
                          {row.ticket_code}
                        </Link>
                      ) : (
                        <span className="font-mono font-bold text-slate-900">
                          {row.ticket_code}
                        </span>
                      )}
                      {row.title && (
                        <p className="mt-0.5 max-w-xs truncate text-slate-700">
                          {row.title}
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {row.status && <TicketStatusBadge status={row.status} />}
                        {row.final_deadline && (
                          <span className="text-[11px] text-slate-500">
                            DL: {formatDateOnly(row.final_deadline)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {row.raw_criteria.urgency}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {row.raw_criteria.workdays_to_deadline}
                    </td>
                    <td className="px-3 py-3 text-right font-mono">
                      {row.raw_criteria.max_estimated_days}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-600">
                      {fmtNum(row.distance_best)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-600">
                      {fmtNum(row.distance_worst)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sm font-bold text-slate-900">
                      {fmtNum(row.score)}
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={row.recommended_priority} />
                    </td>
                    {result.items.some((i) => i.final_priority !== null) && (
                      <td className="px-4 py-3">
                        <PriorityBadge priority={row.final_priority} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Expandable Intermediate Matrices R & Y */}
      {showMatrices && result.items.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Matriks Normalisasi (Rᵢⱼ) &amp; Terbobot (Yᵢⱼ) — Untuk Verifikasi Hitung Manual (D39, D72)
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Kode</th>
                  <th className="px-3 py-2.5 text-right">R(Urg)</th>
                  <th className="px-3 py-2.5 text-right">R(HK)</th>
                  <th className="px-3 py-2.5 text-right">R(Est)</th>
                  <th className="px-3 py-2.5 text-right">Y(Urg)</th>
                  <th className="px-3 py-2.5 text-right">Y(HK)</th>
                  <th className="px-3 py-2.5 text-right">Y(Est)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {result.items.map((row) => (
                  <tr key={row.ticket_code}>
                    <td className="px-4 py-2 font-bold text-slate-900">
                      {row.ticket_code}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {fmtNum(row.normalized_values.urgency)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {fmtNum(row.normalized_values.workdays_to_deadline)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {fmtNum(row.normalized_values.max_estimated_days)}
                    </td>
                    <td className="px-3 py-2 text-right text-indigo-800">
                      {fmtNum(row.weighted_values.urgency)}
                    </td>
                    <td className="px-3 py-2 text-right text-indigo-800">
                      {fmtNum(row.weighted_values.workdays_to_deadline)}
                    </td>
                    <td className="px-3 py-2 text-right text-indigo-800">
                      {fmtNum(row.weighted_values.max_estimated_days)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const DEFAULT_SIM_ROWS: SimRowDraft[] = [
  {
    id: 1,
    ticket_code: 'UJI-01',
    urgency: '4',
    mode: 'workdays',
    workdays_to_deadline: '1',
    final_deadline: '',
    max_estimated_days: '3',
  },
  {
    id: 2,
    ticket_code: 'UJI-02',
    urgency: '2',
    mode: 'workdays',
    workdays_to_deadline: '5',
    final_deadline: '',
    max_estimated_days: '2',
  },
  {
    id: 3,
    ticket_code: 'UJI-03',
    urgency: '3',
    mode: 'workdays',
    workdays_to_deadline: '2',
    final_deadline: '',
    max_estimated_days: '5',
  },
];

export function SpkPage() {
  const { projectId: projectIdParam } = useParams();
  const projectId = Number(projectIdParam);
  const { setActiveProjectId, isPmAdmin } = useAuth();

  const [activeTab, setActiveTab] = useState<SpkTab>('ranking');
  const [asOfDate, setAsOfDate] = useState('');

  // Simulator state
  const [simRefDate, setSimRefDate] = useState('');
  const [useCustomWeights, setUseCustomWeights] = useState(false);
  const [simWU, setSimWU] = useState('0.4');
  const [simWD, setSimWD] = useState('0.35');
  const [simWE, setSimWE] = useState('0.25');
  const [simThMed, setSimThMed] = useState('0.4');
  const [simThHigh, setSimThHigh] = useState('0.7');
  const [extraHolidaysText, setExtraHolidaysText] = useState('');
  const [simRows, setSimRows] = useState<SimRowDraft[]>(DEFAULT_SIM_ROWS);
  const [simError, setSimError] = useState<string | null>(null);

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

  useEffect(() => {
    const cfg = projectQuery.data?.spk_configuration;
    if (!cfg) return;
    setSimWU(String(cfg.weight_urgency));
    setSimWD(String(cfg.weight_workdays_to_deadline));
    setSimWE(String(cfg.weight_max_estimated_days));
    setSimThMed(String(cfg.threshold_medium));
    setSimThHigh(String(cfg.threshold_high));
  }, [projectQuery.data]);

  const canUseSpk = Boolean(
    isPmAdmin ||
      projectQuery.data?.my_role === 'pm' ||
      projectQuery.data?.my_role === 'resolver',
  );

  const rankingQuery = useQuery({
    queryKey: ['spk-ranking', projectId, asOfDate],
    queryFn: () => getProjectSpkRankingRequest(projectId, asOfDate || undefined),
    enabled:
      Number.isInteger(projectId) &&
      projectId > 0 &&
      canUseSpk &&
      activeTab === 'ranking',
  });

  const simulateMutation = useMutation({
    mutationFn: (payload: Parameters<typeof simulateProjectSpkRequest>[1]) =>
      simulateProjectSpkRequest(projectId, payload),
    onError: (err) => {
      setSimError(getErrorMessage(err, 'Gagal menjalankan simulasi TOPSIS.'));
    },
  });

  if (!Number.isInteger(projectId) || projectId <= 0) {
    return <AlertBanner variant="error">ID Project tidak valid.</AlertBanner>;
  }

  if (projectQuery.isLoading) {
    return <PageLoader message="Memuat modul SPK TOPSIS..." />;
  }

  if (projectQuery.isError || !projectQuery.data) {
    return (
      <AlertBanner variant="error">
        {getErrorMessage(projectQuery.error, 'Gagal memuat data project.')}
      </AlertBanner>
    );
  }

  if (!canUseSpk) {
    return (
      <AlertBanner variant="warning" title="Akses Terbatas">
        Halaman Ranking Antrean dan Simulator SPK TOPSIS hanya dapat diakses oleh
        Resolver dan PM pada project ini.
      </AlertBanner>
    );
  }

  const handleRunSimulation = (event: FormEvent) => {
    event.preventDefault();
    setSimError(null);

    const parsedTickets: SpkSimulationTicketInput[] = [];
    for (const row of simRows) {
      if (!row.ticket_code.trim()) {
        setSimError('Kode tiket uji tidak boleh kosong.');
        return;
      }
      const urgency = Number(row.urgency);
      const maxEst = Number(row.max_estimated_days);
      if (Number.isNaN(urgency) || urgency < 1 || urgency > 4) {
        setSimError(`Urgensi pada ${row.ticket_code} harus antara 1 dan 4.`);
        return;
      }
      if (Number.isNaN(maxEst) || maxEst <= 0) {
        setSimError(`Estimasi maksimum pada ${row.ticket_code} harus > 0.`);
        return;
      }
      if (row.mode === 'deadline') {
        if (!row.final_deadline) {
          setSimError(`Tanggal deadline wajib diisi untuk ${row.ticket_code}.`);
          return;
        }
        parsedTickets.push({
          ticket_code: row.ticket_code.trim(),
          urgency,
          final_deadline: row.final_deadline,
          max_estimated_days: maxEst,
        });
      } else {
        const workdays = Number(row.workdays_to_deadline);
        if (Number.isNaN(workdays) || workdays < 0) {
          setSimError(
            `Sisa hari kerja pada ${row.ticket_code} harus angka >= 0.`,
          );
          return;
        }
        parsedTickets.push({
          ticket_code: row.ticket_code.trim(),
          urgency,
          workdays_to_deadline: workdays,
          max_estimated_days: maxEst,
        });
      }
    }

    const extraHolidays = extraHolidaysText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    simulateMutation.mutate({
      reference_date: simRefDate || null,
      extra_holidays: extraHolidays,
      weights: useCustomWeights
        ? {
            weight_urgency: Number(simWU),
            weight_workdays_to_deadline: Number(simWD),
            weight_max_estimated_days: Number(simWE),
            threshold_medium: Number(simThMed),
            threshold_high: Number(simThHigh),
          }
        : null,
      tickets: parsedTickets,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
              {projectQuery.data.code}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              SPK TOPSIS — Ranking Antrean &amp; Simulator Manual
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Transparansi matriks TOPSIS (X, R, Y, A⁺, A⁻, D⁺, D⁻, V) untuk prioritas antrean
            tiket aktif dan uji pencocokan hitungan manual/Excel (D39, D72).
          </p>
        </div>

        <Link
          to={`/projects/${projectId}/settings`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Scale className="h-3.5 w-3.5" />
          Atur Bobot &amp; Ambang SPK
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-slate-200 pb-px">
        <button
          type="button"
          onClick={() => setActiveTab('ranking')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${
            activeTab === 'ranking'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ListOrdered className="h-4 w-4" />
          Ranking Antrean Live
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('simulator')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${
            activeTab === 'simulator'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Calculator className="h-4 w-4" />
          Simulator Uji Manual (Tanpa Simpan DB)
        </button>
      </div>

      {/* TAB 1: LIVE RANKING */}
      {activeTab === 'ranking' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tanggal Acuan Hitung Sisa Hari Kerja (`as_of_date`)
                </label>
                <input
                  type="date"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              {asOfDate && (
                <button
                  type="button"
                  onClick={() => setAsOfDate('')}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Pakai Hari Ini
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void rankingQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang Ranking
            </button>
          </div>

          {rankingQuery.isLoading ? (
            <PageLoader message="Menghitung ranking TOPSIS antrean aktif..." />
          ) : rankingQuery.isError ? (
            <AlertBanner variant="error">
              {getErrorMessage(rankingQuery.error, 'Gagal memuat ranking SPK TOPSIS.')}
            </AlertBanner>
          ) : rankingQuery.data ? (
            <>
              {rankingQuery.data.skipped_incomplete_ticket_codes.length > 0 && (
                <AlertBanner
                  variant="warning"
                  title="Sebagian Tiket Aktif Belum Masuk Ranking"
                >
                  Tiket berikut belum memiliki salah satu kriteria wajib (`verified_urgency`,
                  `final_deadline`, atau `estimated_days_max`):{' '}
                  <strong className="font-mono">
                    {rankingQuery.data.skipped_incomplete_ticket_codes.join(', ')}
                  </strong>
                  .
                </AlertBanner>
              )}
              <TopsisResultView result={rankingQuery.data} projectId={projectId} />
            </>
          ) : null}
        </div>
      )}

      {/* TAB 2: SIMULATOR */}
      {activeTab === 'simulator' && (
        <div className="space-y-6">
          <form
            onSubmit={handleRunSimulation}
            className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Input Kasus Uji Simulator TOPSIS (`POST /spk/simulate`)
                </h2>
                <p className="text-xs text-slate-500">
                  Perhitungan tidak disimpan ke database — khusus untuk membandingkan langsung
                  hasil sistem dengan tabel Excel / kalkulasi manual (D39, D72).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSimRows(DEFAULT_SIM_ROWS)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Reset Contoh 3 Tiket
              </button>
            </div>

            {simError && <AlertBanner variant="error">{simError}</AlertBanner>}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tanggal Acuan Simulasi (Opsional, default hari ini)
                </label>
                <input
                  type="date"
                  value={simRefDate}
                  onChange={(e) => setSimRefDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tambahan Tanggal Libur Uji (Opsional, pisahkan koma YYYY-MM-DD)
                </label>
                <input
                  type="text"
                  value={extraHolidaysText}
                  onChange={(e) => setExtraHolidaysText(e.target.value)}
                  placeholder="Contoh: 2027-01-04, 2027-01-05"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Optional Custom Weights Override */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={useCustomWeights}
                  onChange={(e) => setUseCustomWeights(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Gunakan bobot &amp; ambang kustom untuk simulasi ini (default memakai konfigurasi project)
              </label>

              {useCustomWeights && (
                <div className="grid gap-3 sm:grid-cols-5">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Bobot Urgensi
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={simWU}
                      onChange={(e) => setSimWU(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Bobot Hari Kerja
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={simWD}
                      onChange={(e) => setSimWD(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Bobot Est. Maks
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={simWE}
                      onChange={(e) => setSimWE(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Ambang Medium
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max="0.98"
                      value={simThMed}
                      onChange={(e) => setSimThMed(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Ambang High
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.02"
                      max="0.99"
                      value={simThHigh}
                      onChange={(e) => setSimThHigh(e.target.value)}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Editable Test Rows */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-800">
                  Daftar Tiket Uji ({simRows.length})
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setSimRows((prev) => [
                      ...prev,
                      {
                        id: Date.now(),
                        ticket_code: `UJI-0${prev.length + 1}`,
                        urgency: '2',
                        mode: 'workdays',
                        workdays_to_deadline: '3',
                        final_deadline: '',
                        max_estimated_days: '2',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Baris
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Kode Tiket</th>
                      <th className="px-3 py-2">Urgensi (1–4)</th>
                      <th className="px-3 py-2">Mode Deadline</th>
                      <th className="px-3 py-2">Sisa Hari Kerja / Tanggal</th>
                      <th className="px-3 py-2">Est. Maks (Hari)</th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {simRows.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            required
                            value={row.ticket_code}
                            onChange={(e) =>
                              setSimRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, ticket_code: e.target.value } : r,
                                ),
                              )
                            }
                            className="w-28 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={row.urgency}
                            onChange={(e) =>
                              setSimRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, urgency: e.target.value } : r,
                                ),
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="1">1 (Low)</option>
                            <option value="2">2 (Medium)</option>
                            <option value="3">3 (High)</option>
                            <option value="4">4 (Critical)</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={row.mode}
                            onChange={(e) =>
                              setSimRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? {
                                        ...r,
                                        mode: e.target.value as 'workdays' | 'deadline',
                                      }
                                    : r,
                                ),
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                          >
                            <option value="workdays">Hari Kerja Langsung</option>
                            <option value="deadline">Tanggal Deadline</option>
                          </select>
                        </td>
                        <td className="px-3 py-2">
                          {row.mode === 'workdays' ? (
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={row.workdays_to_deadline}
                              onChange={(e) =>
                                setSimRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? { ...r, workdays_to_deadline: e.target.value }
                                      : r,
                                  ),
                                )
                              }
                              className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                            />
                          ) : (
                            <input
                              type="date"
                              value={row.final_deadline}
                              onChange={(e) =>
                                setSimRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? { ...r, final_deadline: e.target.value }
                                      : r,
                                  ),
                                )
                              }
                              className="rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={row.max_estimated_days}
                            onChange={(e) =>
                              setSimRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, max_estimated_days: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            className="w-24 rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          {simRows.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setSimRows((prev) =>
                                  prev.filter((_, i) => i !== idx),
                                )
                              }
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={simulateMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
              >
                <Play className="h-4 w-4" />
                {simulateMutation.isPending
                  ? 'Menghitung...'
                  : 'Hitung Simulasi TOPSIS'}
              </button>
            </div>
          </form>

          {simulateMutation.data && (
            <TopsisResultView
              result={simulateMutation.data}
              projectId={projectId}
            />
          )}
        </div>
      )}
    </div>
  );
}
