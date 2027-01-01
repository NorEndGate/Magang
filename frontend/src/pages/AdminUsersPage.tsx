import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';

import {
  createUserRequest,
  listUsersRequest,
  updateUserRequest,
} from '@/api/users';
import { RoleBadge } from '@/components/RoleBadge';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';
import type { UserResponse } from '@/types/api';

type ActiveFilter = 'all' | 'active' | 'inactive';

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newIsPmAdmin, setNewIsPmAdmin] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal state
  const [editingUser, setEditingUser] = useState<UserResponse | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editIsPmAdmin, setEditIsPmAdmin] = useState(false);
  const [editIsActive, setEditIsActive] = useState(true);
  const [editResetPassword, setEditResetPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const isActiveParam =
    activeFilter === 'all' ? null : activeFilter === 'active';

  const usersQuery = useQuery({
    queryKey: ['users', search.trim(), activeFilter],
    queryFn: () =>
      listUsersRequest({
        search: search.trim() || undefined,
        is_active: isActiveParam,
      }),
  });

  const createMutation = useMutation({
    mutationFn: createUserRequest,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreateModal(false);
      setNewEmail('');
      setNewFullName('');
      setNewPassword('');
      setNewIsPmAdmin(false);
      setCreateError(null);
      setFeedback({
        type: 'success',
        message: `Akun ${created.full_name} (${created.email}) berhasil dibuat. User akan diminta mengganti password saat login pertama.`,
      });
    },
    onError: (err) => {
      setCreateError(getErrorMessage(err, 'Gagal membuat akun pengguna.'));
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: number;
      payload: Parameters<typeof updateUserRequest>[1];
    }) => updateUserRequest(userId, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setEditingUser(null);
      setEditResetPassword('');
      setEditError(null);
      setFeedback({
        type: 'success',
        message: `Data akun ${updated.full_name} berhasil diperbarui.`,
      });
    },
    onError: (err) => {
      setEditError(getErrorMessage(err, 'Gagal memperbarui akun pengguna.'));
    },
  });

  const openEditModal = (u: UserResponse) => {
    setEditingUser(u);
    setEditFullName(u.full_name);
    setEditIsPmAdmin(u.is_pm_admin);
    setEditIsActive(u.is_active);
    setEditResetPassword('');
    setEditError(null);
  };

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    setCreateError(null);
    if (newPassword.length < 8) {
      setCreateError('Password awal minimal 8 karakter.');
      return;
    }
    createMutation.mutate({
      email: newEmail.trim(),
      full_name: newFullName.trim(),
      password: newPassword,
      is_pm_admin: newIsPmAdmin,
    });
  };

  const handleEditSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!editingUser) return;
    setEditError(null);
    if (editResetPassword && editResetPassword.length < 8) {
      setEditError('Password reset minimal 8 karakter.');
      return;
    }
    updateMutation.mutate({
      userId: editingUser.id,
      payload: {
        full_name: editFullName.trim(),
        is_pm_admin: editIsPmAdmin,
        is_active: editIsActive,
        reset_password: editResetPassword ? editResetPassword : undefined,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Manajemen Akun Pengguna
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola akun pengguna yang dibuat oleh PM tanpa registrasi mandiri (D48).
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
          Buat Akun Baru
        </button>
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama atau email pengguna..."
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'active', label: 'Aktif' },
              { id: 'inactive', label: 'Nonaktif' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setActiveFilter(opt.id)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                activeFilter === opt.id
                  ? 'bg-white text-indigo-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {usersQuery.isLoading ? (
        <PageLoader message="Memuat daftar pengguna..." />
      ) : usersQuery.isError ? (
        <AlertBanner variant="error">
          {getErrorMessage(usersQuery.error, 'Gagal memuat daftar pengguna.')}
        </AlertBanner>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Hak Global</th>
                  <th className="px-4 py-3">Status Akun</th>
                  <th className="px-4 py-3">Keamanan Password</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersQuery.data && usersQuery.data.length > 0 ? (
                  usersQuery.data.map((u) => {
                    const isSelf = u.id === currentUser?.id;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {u.full_name}{' '}
                            {isSelf && (
                              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                Anda
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{u.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          {u.is_pm_admin ? (
                            <RoleBadge role="pm_admin" />
                          ) : (
                            <span className="text-xs text-slate-500">
                              Member Project
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {u.is_active ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                              <UserCheck className="h-3.5 w-3.5" />
                              Aktif
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                              <UserX className="h-3.5 w-3.5" />
                              Nonaktif
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {u.must_change_password ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                              <KeyRound className="h-3.5 w-3.5" />
                              Wajib ganti password
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                              Sudah diperbarui
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-sm text-slate-500"
                    >
                      Tidak ada pengguna yang sesuai dengan filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Buat Akun Baru */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Buat Akun Pengguna Baru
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
              Setelah dibuat, tambahkan user ke project melalui menu Pengaturan Project → Anggota.
            </p>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              {createError && (
                <AlertBanner variant="error">{createError}</AlertBanner>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="budi@axioma.local"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Password Awal * (minimal 8 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Masukkan password sementara"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={newIsPmAdmin}
                  onChange={(e) => setNewIsPmAdmin(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  <strong className="block text-slate-900">
                    Jadikan PM / Service Desk Admin
                  </strong>
                  Dapat mengelola seluruh user, project, dan kalender hari libur nasional.
                </span>
              </label>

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
                  {createMutation.isPending ? 'Menyimpan...' : 'Simpan Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit User */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Ubah Akun Pengguna
              </h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">{editingUser.email}</p>

            <form onSubmit={handleEditSubmit} className="mt-4 space-y-4">
              {editError && (
                <AlertBanner variant="error">{editError}</AlertBanner>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="space-y-2.5">
                <label className="flex items-center gap-2.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={editIsPmAdmin}
                    onChange={(e) => setEditIsPmAdmin(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  Hak akses PM / Service Desk Admin
                </label>

                <label className="flex items-center gap-2.5 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={editIsActive}
                    disabled={editingUser.id === currentUser?.id}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-50"
                  />
                  <span>
                    Akun aktif
                    {editingUser.id === currentUser?.id && (
                      <span className="ml-1 text-xs text-slate-400">
                        (tidak dapat menonaktifkan akun sendiri)
                      </span>
                    )}
                  </span>
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Reset Password (Opsional)
                </label>
                <input
                  type="password"
                  minLength={8}
                  maxLength={128}
                  value={editResetPassword}
                  onChange={(e) => setEditResetPassword(e.target.value)}
                  placeholder="Biarkan kosong jika tidak ingin reset"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Jika diisi, user wajib mengganti password saat login berikutnya.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {updateMutation.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
