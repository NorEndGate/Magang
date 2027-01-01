import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ImagePlus, Send, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { getProjectDetailRequest } from '@/api/projects';
import {
  createTicketRequest,
  uploadTicketAttachmentRequest,
} from '@/api/tickets';
import { validateImageFile } from '@/components/AttachmentGallery';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { formatFileSize } from '@/components/TicketBadges';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';

export function TicketCreatePage() {
  const { projectId: projectIdParam } = useParams();
  const projectId = Number(projectIdParam);
  const { setActiveProjectId } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [impactedPeople, setImpactedPeople] = useState('');
  const [impactedComponentText, setImpactedComponentText] = useState('');
  const [stepsTried, setStepsTried] = useState('');
  const [proposedDeadline, setProposedDeadline] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [componentId, setComponentId] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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

  if (!Number.isInteger(projectId) || projectId <= 0) {
    return <AlertBanner variant="error">ID Project tidak valid.</AlertBanner>;
  }

  if (projectQuery.isLoading) {
    return <PageLoader message="Memuat formulir tiket..." />;
  }

  if (projectQuery.isError || !projectQuery.data) {
    return (
      <AlertBanner variant="error">
        {getErrorMessage(projectQuery.error, 'Gagal memuat data project.')}
      </AlertBanner>
    );
  }

  const project = projectQuery.data;
  const activeCategories = project.categories.filter((c) => c.is_active);
  const activeComponents = project.components.filter((c) => c.is_active);

  const handleFilePick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      const err = validateImageFile(file);
      if (err) {
        setErrorMessage(err);
        return;
      }
    }
    setErrorMessage(null);
    setSelectedFiles((prev) => [...prev, ...files]);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (title.trim().length < 5) {
      setErrorMessage('Judul masalah minimal 5 karakter.');
      return;
    }
    if (description.trim().length < 10) {
      setErrorMessage('Deskripsi masalah minimal 10 karakter.');
      return;
    }
    if (impactedPeople.trim().length < 2) {
      setErrorMessage('Pihak/orang terdampak minimal 2 karakter.');
      return;
    }
    if (impactedComponentText.trim().length < 2) {
      setErrorMessage('Perangkat/komponen terdampak minimal 2 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createTicketRequest(projectId, {
        title: title.trim(),
        description: description.trim(),
        impacted_people: impactedPeople.trim(),
        impacted_component_text: impactedComponentText.trim(),
        steps_tried: stepsTried.trim(),
        proposed_deadline: proposedDeadline || null,
        category_id: categoryId ? Number(categoryId) : null,
        component_id: componentId ? Number(componentId) : null,
      });

      const failedUploads: string[] = [];
      for (const file of selectedFiles) {
        try {
          await uploadTicketAttachmentRequest(projectId, created.id, file);
        } catch {
          failedUploads.push(file.name);
        }
      }

      queryClient.invalidateQueries({ queryKey: ['tickets', projectId] });
      navigate(`/projects/${projectId}/tickets/${created.id}`, {
        replace: true,
        state:
          failedUploads.length > 0
            ? {
                flashWarning: `Tiket ${created.ticket_code} berhasil dibuat, tetapi lampiran berikut gagal diunggah: ${failedUploads.join(', ')}. Anda dapat mengunggah ulang di halaman detail.`,
              }
            : {
                flashSuccess: `Tiket ${created.ticket_code} berhasil dibuat dengan status Open.`,
              },
      });
    } catch (err) {
      setErrorMessage(getErrorMessage(err, 'Gagal membuat tiket baru.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/projects/${projectId}/tickets`}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Buat Tiket Gangguan Teknis — {project.code}
          </h1>
          <p className="text-xs text-slate-500">
            Lengkapi informasi masalah wajib agar tim Resolver dan AI dapat menganalisis tiket secara akurat (D04, D17).
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
      >
        {errorMessage && (
          <AlertBanner variant="error">{errorMessage}</AlertBanner>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Judul Masalah * (5–200 karakter)
          </label>
          <input
            type="text"
            required
            minLength={5}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Sensor GPS terbaca di perangkat tetapi data tidak muncul di dashboard"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Deskripsi Masalah * (minimal 10 karakter — kondisi aktual &amp; hasil diharapkan)
          </label>
          <textarea
            rows={4}
            required
            minLength={10}
            maxLength={10000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Jelaskan kronologi gangguan, kondisi aktual yang terjadi, dan perilaku sistem yang diharapkan..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Pihak / Orang Terdampak * (D04)
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={255}
              value={impactedPeople}
              onChange={(e) => setImpactedPeople(e.target.value)}
              placeholder="Contoh: Tim Operasional Lapangan (5 orang)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Perangkat / Komponen Terdampak * (D04)
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={255}
              value={impactedComponentText}
              onChange={(e) => setImpactedComponentText(e.target.value)}
              placeholder="Contoh: Unit GPS Tracker & Modul Gateway MQTT"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Langkah Pengecekan yang Sudah Dicoba (Opsional)
          </label>
          <textarea
            rows={2}
            maxLength={5000}
            value={stepsTried}
            onChange={(e) => setStepsTried(e.target.value)}
            placeholder="Contoh: Sudah restart gateway dan cek kabel power, lampu indikator menyala normal..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Kategori Awal (Opsional)
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Biar ditinjau PM/AI</option>
              {activeCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Komponen Terdaftar (Opsional)
            </label>
            <select
              value={componentId}
              onChange={(e) => setComponentId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Pilih komponen...</option>
              {activeComponents.map((comp) => (
                <option key={comp.id} value={comp.id}>
                  {comp.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Deadline Usulan (Opsional — D05)
            </label>
            <input
              type="date"
              value={proposedDeadline}
              onChange={(e) => setProposedDeadline(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Deadline final akan ditetapkan PM/Resolver.
            </p>
          </div>
        </div>

        {/* Optional Image Attachments */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Lampiran Bukti Gambar (Opsional)
              </p>
              <p className="text-[11px] text-slate-500">
                PNG / JPEG / WEBP maks 5 MB per file. Hanya untuk bukti visual Resolver, tidak dianalisis AI (D16).
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
              <ImagePlus className="h-3.5 w-3.5" />
              Pilih Gambar
              <input
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFilePick}
                className="hidden"
              />
            </label>
          </div>

          {selectedFiles.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {selectedFiles.map((file, idx) => (
                <li
                  key={`${file.name}-${idx}`}
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs"
                >
                  <span className="truncate font-medium text-slate-700">
                    {file.name}{' '}
                    <span className="text-slate-400">
                      ({formatFileSize(file.size)})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedFiles((prev) =>
                        prev.filter((_, i) => i !== idx),
                      )
                    }
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Link
            to={`/projects/${projectId}/tickets`}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batal
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {submitting ? 'Mengirim Tiket...' : 'Kirim Tiket'}
          </button>
        </div>
      </form>
    </div>
  );
}
