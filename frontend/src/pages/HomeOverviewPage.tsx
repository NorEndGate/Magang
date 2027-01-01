import { CheckCircle2, FolderKanban, Shield, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

import { RoleBadge } from '@/components/RoleBadge';
import { useAuth } from '@/contexts/AuthContext';

export function HomeOverviewPage() {
  const {
    user,
    activeProject,
    setActiveProjectId,
    isPmAdmin,
    canManageCurrentProject,
    canAssignCurrentProject,
    canUseSpkCurrentProject,
  } = useAuth();

  if (!user) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Selamat datang, {user.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Ringkasan sesi dan hak akses Anda pada Sistem Ticketing Multi-Project PT Axioma Technology Indonesia.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isPmAdmin && <RoleBadge role="pm_admin" size="md" />}
          {activeProject && (
            <RoleBadge
              role={activeProject.role}
              isLeadResolver={activeProject.is_lead_resolver}
              size="md"
            />
          )}
        </div>
      </div>

      {/* Info Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-slate-500">
            <UserCheck className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-semibold uppercase tracking-wider">Akun Aktif</span>
          </div>
          <p className="mt-3 text-base font-semibold text-slate-900">{user.full_name}</p>
          <p className="text-sm text-slate-500">{user.email}</p>
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <span>Status:</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
              {user.is_active ? 'Aktif' : 'Nonaktif'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-slate-500">
            <FolderKanban className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-semibold uppercase tracking-wider">Project Terpilih</span>
          </div>
          {activeProject ? (
            <>
              <p className="mt-3 text-base font-semibold text-slate-900">
                {activeProject.project_name}
              </p>
              <p className="text-sm text-slate-500">Kode: {activeProject.project_code}</p>
              <div className="mt-3">
                <RoleBadge
                  role={activeProject.role}
                  isLeadResolver={activeProject.is_lead_resolver}
                />
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-500">
              Belum ada project yang ditetapkan untuk akun Anda.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 text-slate-500">
            <Shield className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Hak Aksi (Project Aktif)
            </span>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-700">
            <li className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              Buat &amp; pantau tiket sesuai scope role
            </li>
            {canUseSpkCurrentProject && (
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Review, finalisasi SPK TOPSIS &amp; verifikasi AI
              </li>
            )}
            {canAssignCurrentProject && (
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Menugaskan 1 Resolver utama pada tiket
              </li>
            )}
            {canManageCurrentProject && (
              <li className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Kelola pengaturan project, kategori, komponen &amp; SPK
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* Membership Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Daftar Project Anda</h2>
            <p className="text-xs text-slate-500">
              Klik salah satu project untuk berpindah konteks kerja di sidebar (D01).
            </p>
          </div>
          {isPmAdmin && (
            <Link
              to="/admin/projects"
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Kelola Semua Project
            </Link>
          )}
        </div>

        {user.projects.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            Anda belum tergabung ke project mana pun. Hubungi PM untuk mendapatkan akses project.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {user.projects.map((project) => {
              const isSelected = activeProject?.project_id === project.project_id;
              return (
                <button
                  key={project.project_id}
                  type="button"
                  onClick={() => setActiveProjectId(project.project_id)}
                  className={`flex flex-col items-start rounded-lg border p-4 text-left transition-all ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {project.project_code}
                    </span>
                    <RoleBadge
                      role={project.role}
                      isLeadResolver={project.is_lead_resolver}
                    />
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-900">
                    {project.project_name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {isSelected ? 'Project aktif saat ini' : 'Klik untuk aktifkan'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Phase 3 Notice */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-xs text-indigo-900">
        <p className="font-semibold">Status Pengembangan Frontend — Fase 3 Aktif</p>
        <p className="mt-1 text-indigo-800">
          Seluruh alur Core Ticketing (buat tiket, pencarian &amp; filter, detail tiket, lampiran
          gambar ber-token, komentar kolaborasi, penugasan Resolver, transisi status, dan alur
          pembatalan) sudah aktif. Berikutnya <strong>Fase 4</strong> akan menambahkan Panel
          Rekomendasi AI &amp; Modul SPK TOPSIS, lalu Dashboard &amp; Notifikasi Overdue di{' '}
          <strong>Fase 5</strong>.
        </p>
      </div>
    </div>
  );
}
