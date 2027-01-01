import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Plus, Trash2 } from 'lucide-react';

import {
  createHolidayRequest,
  deleteHolidayRequest,
  listHolidaysRequest,
} from '@/api/holidays';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';

function formatIndoDate(isoDate: string): { formatted: string; weekday: string } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const formatted = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
  const weekday = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(dt);
  return { formatted, weekday };
}

export function HolidaysPage() {
  const { isPmAdmin } = useAuth();
  const queryClient = useQueryClient();

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [holidayDate, setHolidayDate] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const holidaysQuery = useQuery({
    queryKey: ['holidays', selectedYear],
    queryFn: () => listHolidaysRequest(selectedYear),
  });

  const createMutation = useMutation({
    mutationFn: createHolidayRequest,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      const createdYear = Number(created.holiday_date.slice(0, 4));
      if (Number.isInteger(createdYear) && createdYear !== selectedYear) {
        setSelectedYear(createdYear);
      }
      setHolidayDate('');
      setName('');
      setDescription('');
      setFeedback({
        type: 'success',
        message: `Hari libur "${created.name}" (${created.holiday_date}) berhasil ditambahkan.`,
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menambahkan hari libur.'),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteHolidayRequest,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['holidays'] });
      setFeedback({
        type: 'success',
        message: 'Hari libur berhasil dihapus dari kalender.',
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        message: getErrorMessage(err, 'Gagal menghapus hari libur.'),
      });
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    createMutation.mutate({
      holiday_date: holidayDate,
      name: name.trim(),
      description: description.trim(),
    });
  };

  const yearOptions = [
    currentYear - 1,
    currentYear,
    currentYear + 1,
    currentYear + 2,
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kalender Hari Libur Nasional
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Dipakai oleh SPK TOPSIS untuk menghitung sisa hari kerja (Senin–Jumat) dan menolak
            deadline final pada hari libur (D28, D43).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="holiday-year" className="text-xs font-medium text-slate-600">
            Tahun:
          </label>
          <select
            id="holiday-year"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      <div className={`grid gap-6 ${isPmAdmin ? 'lg:grid-cols-3' : 'grid-cols-1'}`}>
        {/* Form Tambah Libur (PM Admin only) */}
        {isPmAdmin && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-1">
            <h2 className="text-base font-semibold text-slate-900">
              Tambah Hari Libur
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Hanya PM Admin yang dapat menambah atau menghapus tanggal libur nasional.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Tanggal *
                </label>
                <input
                  type="date"
                  required
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Hari Libur *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Hari Kemerdekaan RI"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Keterangan (Opsional)
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Cuti bersama / libur nasional"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={createMutation.isPending}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {createMutation.isPending ? 'Menyimpan...' : 'Tambah ke Kalender'}
              </button>
            </form>
          </div>
        )}

        {/* Daftar Libur */}
        <div
          className={`rounded-xl border border-slate-200 bg-white shadow-xs ${
            isPmAdmin ? 'lg:col-span-2' : ''
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Daftar Hari Libur Tahun {selectedYear}
              </h2>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              {holidaysQuery.data?.length ?? 0} tanggal
            </span>
          </div>

          {holidaysQuery.isLoading ? (
            <PageLoader message="Memuat kalender libur..." />
          ) : holidaysQuery.isError ? (
            <div className="p-5">
              <AlertBanner variant="error">
                {getErrorMessage(holidaysQuery.error, 'Gagal memuat hari libur.')}
              </AlertBanner>
            </div>
          ) : holidaysQuery.data && holidaysQuery.data.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {holidaysQuery.data.map((item) => {
                const { formatted, weekday } = formatIndoDate(item.holiday_date);
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-semibold text-indigo-700">
                          {item.holiday_date}
                        </span>
                        <span className="text-xs text-slate-500">
                          {weekday}, {formatted}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-900">
                        {item.name}
                      </p>
                      {item.description && (
                        <p className="text-xs text-slate-500">{item.description}</p>
                      )}
                    </div>

                    {isPmAdmin && (
                      <button
                        type="button"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Hapus hari libur "${item.name}" (${item.holiday_date})?`,
                            )
                          ) {
                            deleteMutation.mutate(item.id);
                          }
                        }}
                        className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                        title="Hapus hari libur"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada hari libur terdaftar untuk tahun {selectedYear}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
