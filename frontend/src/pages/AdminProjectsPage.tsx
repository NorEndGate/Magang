import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  FolderKanban,
  Plus,
  Settings,
  Ticket,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { createProjectRequest, listProjectsRequest } from '@/api/projects';
import { RoleBadge } from '@/components/RoleBadge';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';

export function AdminProjectsPage() {
  const { activeProjectId, setActiveProjectId, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [aiContext, setAiContext] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: listProjectsRequest,
  });

  const createMutation = useMutation({
    mutationFn: createProjectRequest,
    onSuccess: async (created) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      await refreshUser();
      setActiveProjectId(created.id);
      setShowCreateModal(false);
      setCode('');
      setName('');
      setDescription('');
      setAiContext('');
      setCreateError(null);
      setSuccessMessage(
        `Project [${created.code}] ${created.name} berhasil dibuat dengan kategori default & konfigurasi SPK awal.`,
      );
    },
    onError: (err) => {
      setCreateError(getErrorMessage(err, 'Gagal membuat project baru.'));
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setCreateError(null);
    createMutation.mutate({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      description: description.trim(),
      ai_context: aiContext.trim(),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Manajemen Daftar Project
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Buat dan kelola project multi-project beserta konteks AI terisolasi (D14, D18).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreateModal(true);
            setCreateError(null);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          Buat Project Baru
        </button>
      </div>

      {successMessage && (
        <AlertBanner variant="success">{successMessage}</AlertBanner>
      )}

      {projectsQuery.isLoading ? (
        <PageLoader message="Memuat daftar project..." />
      ) : projectsQuery.isError ? (
        <AlertBanner variant="error">
          {getErrorMessage(projectsQuery.error, 'Gagal memuat daftar project.')}
        </AlertBanner>
      ) : projectsQuery.data && projectsQuery.data.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projectsQuery.data.map((project) => {
            const isSelected = activeProjectId === project.id;
            return (
              <div
                key={project.id}
                className={`flex flex-col justify-between rounded-xl border bg-white p-5 shadow-xs transition-all ${
                  isSelected
                    ? 'border-indigo-400 ring-1 ring-indigo-300'
                    : 'border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                        {project.code}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          project.is_active
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {project.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    {project.my_role && (
                      <RoleBadge
                        role={project.my_role}
                        isLeadResolver={project.my_is_lead_resolver}
                      />
                    )}
                  </div>

                  <h2 className="mt-3 text-base font-semibold text-slate-900">
                    {project.name}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                    {project.description || 'Belum ada deskripsi project.'}
                  </p>

                  {project.ai_context && (
                    <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-700">Konteks AI: </span>
                      <span className="line-clamp-2">{project.ai_context}</span>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                  <Link
                    to={`/projects/${project.id}/settings`}
                    onClick={() => setActiveProjectId(project.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    Pengaturan
                  </Link>
                  <Link
                    to={`/projects/${project.id}/tickets`}
                    onClick={() => setActiveProjectId(project.id)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Ticket className="h-3.5 w-3.5" />
                    Tiket
                  </Link>
                  {!isSelected ? (
                    <button
                      type="button"
                      onClick={() => setActiveProjectId(project.id)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                      Aktifkan di Sidebar
                    </button>
                  ) : (
                    <div className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Project Aktif
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Belum ada project. Klik <strong>Buat Project Baru</strong> untuk memulai.
        </div>
      )}

      {/* Modal Buat Project */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Buat Project Baru
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Backend otomatis menyiapkan kategori default (termasuk fallback &ldquo;Lainnya&rdquo;)
              dan konfigurasi bobot SPK awal.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {createError && (
                <AlertBanner variant="error">{createError}</AlertBanner>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Kode Project *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={20}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="IOT-MON"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-indigo-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-slate-500">
                    2–20 karakter: A-Z, 0-9, -, _
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Project *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="IoT Monitoring Sensor Lapangan"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deskripsi Project
                </label>
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ringkasan ruang lingkup proyek hardware & software..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Konteks Teknis AI (Terisolasi per Project — D18)
                </label>
                <textarea
                  rows={3}
                  maxLength={8000}
                  value={aiContext}
                  onChange={(e) => setAiContext(e.target.value)}
                  placeholder="Arsitektur singkat, protokol komunikasi (mis. MQTT/REST), dan konteks domain yang membantu AI menganalisis tiket project ini saja..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Membuat...' : 'Buat Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
