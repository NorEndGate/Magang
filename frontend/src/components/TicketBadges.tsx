import {
  AlertTriangle,
  Clock,
  Lock,
  XCircle,
} from 'lucide-react';

import type { HolidayResponse, PriorityLabel, TicketStatus } from '@/types/api';

const STATUS_META: Record<
  TicketStatus,
  { label: string; className: string }
> = {
  open: {
    label: 'Open',
    className: 'border-sky-200 bg-sky-50 text-sky-800',
  },
  in_progress: {
    label: 'In Progress',
    className: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  },
  pending: {
    label: 'Pending',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  resolved: {
    label: 'Resolved',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  closed: {
    label: 'Closed',
    className: 'border-slate-300 bg-slate-100 text-slate-700',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

const PRIORITY_META: Record<
  PriorityLabel,
  { label: string; className: string }
> = {
  low: {
    label: 'Low',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  medium: {
    label: 'Medium',
    className: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  high: {
    label: 'High',
    className: 'border-red-200 bg-red-50 text-red-800',
  },
};

export const URGENCY_LABELS: Record<number, string> = {
  1: '1 — Rendah (Low)',
  2: '2 — Sedang (Medium)',
  3: '3 — Tinggi (High)',
  4: '4 — Kritis (Critical)',
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  const meta = STATUS_META[status] ?? {
    label: status,
    className: 'border-slate-200 bg-slate-100 text-slate-700',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: PriorityLabel | null }) {
  if (!priority) {
    return (
      <span className="inline-flex items-center rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-xs text-slate-400">
        Belum ditetapkan
      </span>
    );
  }
  const meta = PRIORITY_META[priority];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
    >
      {meta.label}
    </span>
  );
}

export function OverdueBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">
      <AlertTriangle className="h-3 w-3" />
      OVERDUE
    </span>
  );
}

export function PendingCancellationBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-800">
      <XCircle className="h-3 w-3" />
      Ajuan Batal
    </span>
  );
}

export function LockedBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
      title="Urgensi dan deadline final telah terkunci setelah finalisasi SPK (D29)"
    >
      <Lock className="h-3 w-3" />
      Terkunci (SPK)
    </span>
  );
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function formatDateOnly(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Validasi sisi klien apakah tanggal YYYY-MM-DD merupakan hari kerja (Senin-Jumat, bukan libur nasional, D43).
 * Mengembalikan pesan error string bila tidak valid, atau null bila valid.
 */
export function validateBusinessDayClient(
  isoDate: string,
  holidays: HolidayResponse[],
): string | null {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return 'Format tanggal tidak valid.';
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0 = Minggu, 6 = Sabtu
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    return 'Deadline final tidak boleh jatuh pada akhir pekan (Sabtu/Minggu) (D43).';
  }
  const matchedHoliday = holidays.find((h) => h.holiday_date === isoDate);
  if (matchedHoliday) {
    return `Tanggal ${isoDate} merupakan hari libur nasional (${matchedHoliday.name}) dan tidak diizinkan sebagai deadline final (D43).`;
  }
  return null;
}

export function DeadlineIndicator({
  finalDeadline,
  proposedDeadline,
  isOverdue,
}: {
  finalDeadline: string | null;
  proposedDeadline: string | null;
  isOverdue: boolean;
}) {
  if (finalDeadline) {
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-medium ${
          isOverdue ? 'text-red-700' : 'text-slate-700'
        }`}
      >
        <Clock className="h-3.5 w-3.5" />
        {formatDateOnly(finalDeadline)}
      </span>
    );
  }
  if (proposedDeadline) {
    return (
      <span className="text-xs text-slate-500">
        Usulan: {formatDateOnly(proposedDeadline)}
      </span>
    );
  }
  return <span className="text-xs text-slate-400">Belum ada</span>;
}
