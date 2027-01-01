import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Box,
  Cpu,
  Pencil,
  Plus,
  Save,
  Scale,
  Settings,
  Shield,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useParams } from 'react-router-dom';

import {
  addProjectMemberRequest,
  createProjectCategoryRequest,
  createProjectComponentRequest,
  getProjectAiContextRequest,
  getProjectDetailRequest,
  listProjectMembersRequest,
  removeProjectMemberRequest,
  updateProjectCategoryRequest,
  updateProjectComponentRequest,
  updateProjectMemberRequest,
  updateProjectRequest,
  updateSpkConfigRequest,
} from '@/api/projects';
import { listUsersRequest } from '@/api/users';
import { RoleBadge } from '@/components/RoleBadge';
import { AlertBanner, PageLoader } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';
import { getErrorMessage } from '@/lib/apiClient';
import type {
  ProblemCategoryResponse,
  ProjectComponentResponse,
  ProjectRole,
} from '@/types/api';

type SettingsTab = 'general' | 'members' | 'categories' | 'components' | 'spk';

export function ProjectSettingsPage() {
  const { projectId: projectIdParam } = useParams();
  const projectId = Number(projectIdParam);
  const { isPmAdmin, setActiveProjectId, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (Number.isInteger(projectId) && projectId > 0) {
      setActiveProjectId(projectId);
    }
  }, [projectId, setActiveProjectId]);

  const detailQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => getProjectDetailRequest(projectId),
    enabled: Number.isInteger(projectId) && projectId > 0,
  });

  const membersQuery = useQuery({
    queryKey: ['project', projectId, 'members'],
    queryFn: () => listProjectMembersRequest(projectId),
    enabled: Number.isInteger(projectId) && projectId > 0 && activeTab === 'members',
  });

  const allActiveUsersQuery = useQuery({
    queryKey: ['users', 'active-for-member-picker'],
    queryFn: () => listUsersRequest({ is_active: true }),
    enabled: isPmAdmin && activeTab === 'members',
  });

  const aiContextQuery = useQuery({
    queryKey: ['project', projectId, 'ai-context'],
    queryFn: () => getProjectAiContextRequest(projectId),
    enabled: Number.isInteger(projectId) && projectId > 0 && activeTab === 'general',
  });

  const detail = detailQuery.data;
  const canManage = Boolean(isPmAdmin || detail?.my_role === 'pm');

  // --- General form state ---
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projAiContext, setProjAiContext] = useState('');
  const [projActive, setProjActive] = useState(true);
  const [showAiPreview, setShowAiPreview] = useState(false);

  // --- SPK Config form state ---
  const [wUrgency, setWUrgency] = useState('0.4');
  const [wDeadline, setWDeadline] = useState('0.35');
  const [wEstimate, setWEstimate] = useState('0.25');
  const [thMedium, setThMedium] = useState('0.4');
  const [thHigh, setThHigh] = useState('0.7');

  useEffect(() => {
    if (!detail) return;
    setProjName(detail.name);
    setProjDesc(detail.description);
    setProjAiContext(detail.ai_context);
    setProjActive(detail.is_active);
    if (detail.spk_configuration) {
      setWUrgency(String(detail.spk_configuration.weight_urgency));
      setWDeadline(String(detail.spk_configuration.weight_workdays_to_deadline));
      setWEstimate(String(detail.spk_configuration.weight_max_estimated_days));
      setThMedium(String(detail.spk_configuration.threshold_medium));
      setThHigh(String(detail.spk_configuration.threshold_high));
    }
  }, [detail]);

  // --- Member add form state ---
  const [newMemberUserId, setNewMemberUserId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<ProjectRole>('resolver');
  const [newMemberLead, setNewMemberLead] = useState(false);

  // --- Category form state ---
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catEstDays, setCatEstDays] = useState('');
  const [editingCategory, setEditingCategory] =
    useState<ProblemCategoryResponse | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');
  const [editCatEstDays, setEditCatEstDays] = useState('');
  const [editCatActive, setEditCatActive] = useState(true);

  // --- Component form state ---
  const [compName, setCompName] = useState('');
  const [compDesc, setCompDesc] = useState('');
  const [editingComponent, setEditingComponent] =
    useState<ProjectComponentResponse | null>(null);
  const [editCompName, setEditCompName] = useState('');
  const [editCompDesc, setEditCompDesc] = useState('');
  const [editCompActive, setEditCompActive] = useState(true);

  const notifySuccess = (message: string) =>
    setFeedback({ type: 'success', message });
  const notifyError = (err: unknown, fallback: string) =>
    setFeedback({ type: 'error', message: getErrorMessage(err, fallback) });

  // Mutations
  const updateProjectMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateProjectRequest>[1]) =>
      updateProjectRequest(projectId, payload),
    onSuccess: async () => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      await refreshUser();
      notifySuccess('Informasi project & konteks AI berhasil disimpan.');
    },
    onError: (err) => notifyError(err, 'Gagal memperbarui informasi project.'),
  });

  const addMemberMutation = useMutation({
    mutationFn: (payload: Parameters<typeof addProjectMemberRequest>[1]) =>
      addProjectMemberRequest(projectId, payload),
    onSuccess: (added) => {
      queryClient.invalidateQueries({
        queryKey: ['project', projectId, 'members'],
      });
      setNewMemberUserId('');
      setNewMemberRole('resolver');
      setNewMemberLead(false);
      notifySuccess(`${added.user_full_name} berhasil ditambahkan ke project.`);
    },
    onError: (err) => notifyError(err, 'Gagal menambahkan anggota project.'),
  });

  const updateMemberMutation = useMutation({
    mutationFn: ({
      userId,
      role,
      isLead,
    }: {
      userId: number;
      role?: ProjectRole;
      isLead?: boolean;
    }) =>
      updateProjectMemberRequest(projectId, userId, {
        role,
        is_lead_resolver: isLead,
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({
        queryKey: ['project', projectId, 'members'],
      });
      notifySuccess(`Peran ${updated.user_full_name} berhasil diperbarui.`);
    },
    onError: (err) => notifyError(err, 'Gagal memperbarui peran anggota.'),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: number) => removeProjectMemberRequest(projectId, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['project', projectId, 'members'],
      });
      notifySuccess('Anggota berhasil dihapus dari project.');
    },
    onError: (err) => notifyError(err, 'Gagal menghapus anggota project.'),
  });

  const createCategoryMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createProjectCategoryRequest>[1]) =>
      createProjectCategoryRequest(projectId, payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setCatName('');
      setCatDesc('');
      setCatEstDays('');
      notifySuccess(`Kategori "${created.name}" berhasil ditambahkan.`);
    },
    onError: (err) => notifyError(err, 'Gagal menambahkan kategori.'),
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({
      categoryId,
      payload,
    }: {
      categoryId: number;
      payload: Parameters<typeof updateProjectCategoryRequest>[2];
    }) => updateProjectCategoryRequest(projectId, categoryId, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setEditingCategory(null);
      notifySuccess(`Kategori "${updated.name}" berhasil diperbarui.`);
    },
    onError: (err) => notifyError(err, 'Gagal memperbarui kategori.'),
  });

  const createComponentMutation = useMutation({
    mutationFn: (payload: Parameters<typeof createProjectComponentRequest>[1]) =>
      createProjectComponentRequest(projectId, payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setCompName('');
      setCompDesc('');
      notifySuccess(`Komponen "${created.name}" berhasil ditambahkan.`);
    },
    onError: (err) => notifyError(err, 'Gagal menambahkan komponen.'),
  });

  const updateComponentMutation = useMutation({
    mutationFn: ({
      componentId,
      payload,
    }: {
      componentId: number;
      payload: Parameters<typeof updateProjectComponentRequest>[2];
    }) => updateProjectComponentRequest(projectId, componentId, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      setEditingComponent(null);
      notifySuccess(`Komponen "${updated.name}" berhasil diperbarui.`);
    },
    onError: (err) => notifyError(err, 'Gagal memperbarui komponen.'),
  });

  const updateSpkMutation = useMutation({
    mutationFn: (payload: Parameters<typeof updateSpkConfigRequest>[1]) =>
      updateSpkConfigRequest(projectId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      notifySuccess('Konfigurasi bobot & ambang SPK TOPSIS berhasil disimpan.');
    },
    onError: (err) => notifyError(err, 'Gagal menyimpan konfigurasi SPK.'),
  });

  if (!Number.isInteger(projectId) || projectId <= 0) {
    return <AlertBanner variant="error">ID Project tidak valid.</AlertBanner>;
  }

  if (detailQuery.isLoading) {
    return <PageLoader message="Memuat pengaturan project..." />;
  }

  if (detailQuery.isError || !detail) {
    return (
      <AlertBanner variant="error">
        {getErrorMessage(detailQuery.error, 'Gagal memuat detail project.')}
      </AlertBanner>
    );
  }

  // Normalized SPK preview calculation
  const numWU = Number(wUrgency) || 0;
  const numWD = Number(wDeadline) || 0;
  const numWE = Number(wEstimate) || 0;
  const sumW = numWU + numWD + numWE;
  const pctU = sumW > 0 ? ((numWU / sumW) * 100).toFixed(1) : '0.0';
  const pctD = sumW > 0 ? ((numWD / sumW) * 100).toFixed(1) : '0.0';
  const pctE = sumW > 0 ? ((numWE / sumW) * 100).toFixed(1) : '0.0';
  const numThMed = Number(thMedium);
  const numThHigh = Number(thHigh);

  const memberUserIds = new Set((membersQuery.data ?? []).map((m) => m.user_id));
  const availableUsersToAdd = (allActiveUsersQuery.data ?? []).filter(
    (u) => !memberUserIds.has(u.id),
  );

  const tabs: {
    id: SettingsTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'general', label: 'Umum & Konteks AI', icon: Settings },
    { id: 'members', label: 'Anggota & Lead Resolver', icon: Users },
    { id: 'categories', label: 'Kategori Masalah', icon: Tag },
    { id: 'components', label: 'Komponen Project', icon: Cpu },
    { id: 'spk', label: 'Konfigurasi SPK TOPSIS', icon: Scale },
  ];

  const handleGeneralSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    updateProjectMutation.mutate({
      name: projName.trim(),
      description: projDesc.trim(),
      ai_context: projAiContext.trim(),
      is_active: projActive,
    });
  };

  const handleAddMemberSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsedUserId = Number(newMemberUserId);
    if (!Number.isInteger(parsedUserId) || parsedUserId <= 0) {
      setFeedback({ type: 'error', message: 'Pilih pengguna yang akan ditambahkan.' });
      return;
    }
    addMemberMutation.mutate({
      user_id: parsedUserId,
      role: newMemberRole,
      is_lead_resolver: newMemberRole === 'resolver' ? newMemberLead : false,
    });
  };

  const handleCreateCategorySubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const est = catEstDays.trim() ? Number(catEstDays) : null;
    if (est !== null && (Number.isNaN(est) || est <= 0 || est > 365)) {
      setFeedback({
        type: 'error',
        message: 'Referensi durasi default harus antara 0.1 hingga 365 hari.',
      });
      return;
    }
    createCategoryMutation.mutate({
      name: catName.trim(),
      description: catDesc.trim(),
      default_estimated_days: est,
    });
  };

  const handleEditCategorySubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;
    setFeedback(null);
    const est = editCatEstDays.trim() ? Number(editCatEstDays) : null;
    if (est !== null && (Number.isNaN(est) || est <= 0 || est > 365)) {
      setFeedback({
        type: 'error',
        message: 'Referensi durasi default harus antara 0.1 hingga 365 hari.',
      });
      return;
    }
    updateCategoryMutation.mutate({
      categoryId: editingCategory.id,
      payload: {
        name: editCatName.trim(),
        description: editCatDesc.trim(),
        default_estimated_days: est,
        is_active: editingCategory.is_fallback ? true : editCatActive,
      },
    });
  };

  const handleCreateComponentSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    createComponentMutation.mutate({
      name: compName.trim(),
      description: compDesc.trim(),
    });
  };

  const handleEditComponentSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!editingComponent) return;
    setFeedback(null);
    updateComponentMutation.mutate({
      componentId: editingComponent.id,
      payload: {
        name: editCompName.trim(),
        description: editCompDesc.trim(),
        is_active: editCompActive,
      },
    });
  };

  const handleSpkSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (sumW <= 0) {
      setFeedback({
        type: 'error',
        message: 'Minimal satu bobot kriteria SPK harus lebih besar dari 0.',
      });
      return;
    }
    if (
      Number.isNaN(numThMed) ||
      Number.isNaN(numThHigh) ||
      numThMed <= 0 ||
      numThHigh >= 1 ||
      numThMed >= numThHigh
    ) {
      setFeedback({
        type: 'error',
        message:
          'Ambang harus memenuhi 0 < threshold_medium < threshold_high < 1.',
      });
      return;
    }
    updateSpkMutation.mutate({
      weight_urgency: numWU,
      weight_workdays_to_deadline: numWD,
      weight_max_estimated_days: numWE,
      threshold_medium: numThMed,
      threshold_high: numThHigh,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
              {detail.code}
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Pengaturan Project — {detail.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {canManage
              ? 'Kelola konteks AI, keanggotaan, kategori masalah, komponen, dan parameter SPK TOPSIS.'
              : 'Mode lihat saja (read-only). Perubahan konfigurasi project hanya dapat dilakukan oleh PM.'}
          </p>
        </div>
        {detail.my_role && (
          <RoleBadge
            role={detail.my_role}
            isLeadResolver={detail.my_is_lead_resolver}
            size="md"
          />
        )}
      </div>

      {feedback && (
        <AlertBanner variant={feedback.type}>{feedback.message}</AlertBanner>
      )}

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 pb-px">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setFeedback(null);
              }}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GENERAL & AI CONTEXT */}
      {activeTab === 'general' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGeneralSubmit}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Kode Project
                </label>
                <input
                  type="text"
                  disabled
                  value={detail.code}
                  className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-sm text-slate-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Project *
                </label>
                <input
                  type="text"
                  required
                  disabled={!canManage}
                  minLength={2}
                  maxLength={150}
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Deskripsi Project
              </label>
              <textarea
                rows={3}
                disabled={!canManage}
                maxLength={4000}
                value={projDesc}
                onChange={(e) => setProjDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Konteks Teknis AI Khusus Project Ini (D18)
              </label>
              <textarea
                rows={4}
                disabled={!canManage}
                maxLength={8000}
                value={projAiContext}
                onChange={(e) => setProjAiContext(e.target.value)}
                placeholder="Ringkasan domain, perangkat keras, layanan software, dan aturan teknis khusus project ini..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Konteks ini hanya dikirim ke AI saat menganalisis tiket pada project{' '}
                <strong>{detail.code}</strong>, tanpa mencampur data project lain.
              </p>
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={projActive}
                onChange={(e) => setProjActive(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-60"
              />
              Project aktif
            </label>

            {canManage && (
              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={updateProjectMutation.isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {updateProjectMutation.isPending
                    ? 'Menyimpan...'
                    : 'Simpan Perubahan'}
                </button>
              </div>
            )}
          </form>

          {/* AI Context Preview Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Pratinjau Konteks AI Terisolasi (`GET /ai-context`)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAiPreview((prev) => !prev)}
                className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {showAiPreview ? 'Sembunyikan' : 'Lihat Payload Konteks'}
              </button>
            </div>
            {showAiPreview && aiContextQuery.data && (
              <pre className="mt-3 max-h-80 overflow-auto rounded-lg bg-slate-900 p-4 text-xs text-slate-100">
                {JSON.stringify(aiContextQuery.data, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MEMBERS & LEAD RESOLVER */}
      {activeTab === 'members' && (
        <div className="space-y-6">
          {canManage && (
            <form
              onSubmit={handleAddMemberSubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Tambah Anggota Project
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Satu user dapat memiliki role berbeda di tiap project (D01). Hanya role{' '}
                <strong>Resolver</strong> yang dapat ditunjuk sebagai Lead Resolver (D02, D07).
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Pengguna *
                  </label>
                  {isPmAdmin ? (
                    <select
                      required
                      value={newMemberUserId}
                      onChange={(e) => setNewMemberUserId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">-- Pilih user aktif --</option>
                      {availableUsersToAdd.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.full_name} ({u.email})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="number"
                      min={1}
                      required
                      value={newMemberUserId}
                      onChange={(e) => setNewMemberUserId(e.target.value)}
                      placeholder="Masukkan User ID"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  )}
                </div>

                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Role Project *
                  </label>
                  <select
                    value={newMemberRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as ProjectRole;
                      setNewMemberRole(nextRole);
                      if (nextRole !== 'resolver') setNewMemberLead(false);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="requester">Requester</option>
                    <option value="resolver">Resolver</option>
                    <option value="pm">PM</option>
                  </select>
                </div>

                <div className="flex items-end sm:col-span-2">
                  <label
                    className={`flex h-10 items-center gap-2 text-xs font-medium ${
                      newMemberRole === 'resolver'
                        ? 'text-slate-700'
                        : 'text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={newMemberRole !== 'resolver'}
                      checked={newMemberLead}
                      onChange={(e) => setNewMemberLead(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-40"
                    />
                    Lead Resolver
                  </label>
                </div>

                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={addMemberMutation.isPending}
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah
                  </button>
                </div>
              </div>
            </form>
          )}

          {membersQuery.isLoading ? (
            <PageLoader message="Memuat daftar anggota project..." />
          ) : membersQuery.isError ? (
            <AlertBanner variant="error">
              {getErrorMessage(membersQuery.error, 'Gagal memuat anggota project.')}
            </AlertBanner>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-3">Anggota</th>
                      <th className="px-4 py-3">Peran</th>
                      <th className="px-4 py-3">Izin Lead Resolver</th>
                      {canManage && <th className="px-4 py-3 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {membersQuery.data && membersQuery.data.length > 0 ? (
                      membersQuery.data.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">
                              {m.user_full_name}
                            </p>
                            <p className="text-xs text-slate-500">{m.user_email}</p>
                          </td>
                          <td className="px-4 py-3">
                            {canManage ? (
                              <select
                                value={m.role}
                                disabled={updateMemberMutation.isPending}
                                onChange={(e) => {
                                  const nextRole = e.target.value as ProjectRole;
                                  updateMemberMutation.mutate({
                                    userId: m.user_id,
                                    role: nextRole,
                                    isLead:
                                      nextRole === 'resolver'
                                        ? m.is_lead_resolver
                                        : false,
                                  });
                                }}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                              >
                                <option value="requester">Requester</option>
                                <option value="resolver">Resolver</option>
                                <option value="pm">PM</option>
                              </select>
                            ) : (
                              <RoleBadge
                                role={m.role}
                                isLeadResolver={m.is_lead_resolver}
                              />
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {m.role === 'resolver' ? (
                              canManage ? (
                                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={m.is_lead_resolver}
                                    disabled={updateMemberMutation.isPending}
                                    onChange={(e) =>
                                      updateMemberMutation.mutate({
                                        userId: m.user_id,
                                        isLead: e.target.checked,
                                      })
                                    }
                                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                  />
                                  {m.is_lead_resolver
                                    ? 'Lead Resolver (bisa assign tiket)'
                                    : 'Resolver biasa'}
                                </label>
                              ) : m.is_lead_resolver ? (
                                <RoleBadge role="resolver" isLeadResolver />
                              ) : (
                                <span className="text-xs text-slate-500">Tidak</span>
                              )
                            ) : (
                              <span className="text-xs text-slate-400">
                                Khusus role Resolver
                              </span>
                            )}
                          </td>
                          {canManage && (
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                disabled={removeMemberMutation.isPending}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Keluarkan ${m.user_full_name} dari project ${detail.code}?`,
                                    )
                                  ) {
                                    removeMemberMutation.mutate(m.user_id);
                                  }
                                }}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                title="Hapus dari project"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={canManage ? 4 : 3}
                          className="px-4 py-8 text-center text-sm text-slate-500"
                        >
                          Belum ada anggota terdaftar pada project ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CATEGORIES */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          {canManage && (
            <form
              onSubmit={handleCreateCategorySubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Tambah Kategori Masalah
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Referensi durasi default (hari) membantu AI menyusun rentang estimasi durasi (D22).
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Kategori *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Contoh: Jaringan & MQTT"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Deskripsi
                  </label>
                  <input
                    type="text"
                    maxLength={1000}
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="Cakupan gangguan yang masuk kategori ini"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Estimasi (Hari)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="365"
                    value={catEstDays}
                    onChange={(e) => setCatEstDays(e.target.value)}
                    placeholder="Opsional"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={createCategoryMutation.isPending}
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Ref. Durasi</th>
                    <th className="px-4 py-3">Status</th>
                    {canManage && <th className="px-4 py-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {cat.name}
                          </span>
                          {cat.is_fallback && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              <Shield className="h-3 w-3" />
                              Fallback AI (D15)
                            </span>
                          )}
                        </div>
                        {cat.description && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {cat.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {cat.default_estimated_days !== null
                          ? `${cat.default_estimated_days} hari`
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            cat.is_active
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {cat.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCategory(cat);
                              setEditCatName(cat.name);
                              setEditCatDesc(cat.description);
                              setEditCatEstDays(
                                cat.default_estimated_days !== null
                                  ? String(cat.default_estimated_days)
                                  : '',
                              );
                              setEditCatActive(cat.is_active);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: COMPONENTS */}
      {activeTab === 'components' && (
        <div className="space-y-6">
          {canManage && (
            <form
              onSubmit={handleCreateComponentSubmit}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Tambah Komponen Project
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Daftar perangkat keras/modul software yang relevan untuk klasifikasi komponen tiket (D13, D14).
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nama Komponen *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={compName}
                    onChange={(e) => setCompName(e.target.value)}
                    placeholder="Contoh: Sensor GPS / Gateway LoRa"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Deskripsi
                  </label>
                  <input
                    type="text"
                    maxLength={1000}
                    value={compDesc}
                    onChange={(e) => setCompDesc(e.target.value)}
                    placeholder="Fungsi singkat komponen dalam sistem"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="flex items-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={createComponentMutation.isPending}
                    className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    Tambah
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wider text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-3">Komponen</th>
                    <th className="px-4 py-3">Status</th>
                    {canManage && <th className="px-4 py-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.components.length > 0 ? (
                    detail.components.map((comp) => (
                      <tr key={comp.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 font-semibold text-slate-900">
                            <Box className="h-4 w-4 text-slate-400" />
                            {comp.name}
                          </div>
                          {comp.description && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {comp.description}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              comp.is_active
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {comp.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingComponent(comp);
                                setEditCompName(comp.name);
                                setEditCompDesc(comp.description);
                                setEditCompActive(comp.is_active);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Ubah
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={canManage ? 3 : 2}
                        className="px-4 py-8 text-center text-sm text-slate-500"
                      >
                        Belum ada komponen terdaftar pada project ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SPK CONFIG */}
      {activeTab === 'spk' && (
        <form
          onSubmit={handleSpkSubmit}
          className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Bobot Kriteria &amp; Ambang Prioritas SPK TOPSIS (D26, D27, D30)
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Backend menormalisasi ketiga bobot secara otomatis terhadap jumlah total bobot.
              Nilai skor TOPSIS berada pada rentang 0,00 sampai 1,00.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-800">
                  1. Urgensi Terverifikasi
                </label>
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  BENEFIT
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Skala 1–4; makin tinggi makin prioritas.
              </p>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                disabled={!canManage}
                value={wUrgency}
                onChange={(e) => setWUrgency(e.target.value)}
                className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-indigo-700">
                Proporsi ternormalisasi: <strong>{pctU}%</strong>
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-800">
                  2. Sisa Hari Kerja Deadline
                </label>
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  COST
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Hari kerja Senin–Jumat minus libur; makin sedikit makin prioritas.
              </p>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                disabled={!canManage}
                value={wDeadline}
                onChange={(e) => setWDeadline(e.target.value)}
                className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-indigo-700">
                Proporsi ternormalisasi: <strong>{pctD}%</strong>
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-800">
                  3. Estimasi Durasi Maksimum
                </label>
                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  BENEFIT
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Batas atas rentang estimasi (D44); makin lama makin prioritas.
              </p>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                disabled={!canManage}
                value={wEstimate}
                onChange={(e) => setWEstimate(e.target.value)}
                className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1.5 text-xs text-indigo-700">
                Proporsi ternormalisasi: <strong>{pctE}%</strong>
              </p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Ambang Pemetaan Label Prioritas (`low` / `medium` / `high`)
            </h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Ambang Medium (`threshold_medium`) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max="0.98"
                  required
                  disabled={!canManage}
                  value={thMedium}
                  onChange={(e) => setThMedium(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Skor &lt; {thMedium || '?'} → <strong>Low</strong>
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Ambang High (`threshold_high`) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.02"
                  max="0.99"
                  required
                  disabled={!canManage}
                  value={thHigh}
                  onChange={(e) => setThHigh(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm disabled:bg-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Skor &ge; {thHigh || '?'} → <strong>High</strong> (di antara keduanya →{' '}
                  <strong>Medium</strong>)
                </p>
              </div>
            </div>

            {/* Visual Threshold Bar */}
            {!Number.isNaN(numThMed) &&
              !Number.isNaN(numThHigh) &&
              numThMed > 0 &&
              numThHigh < 1 &&
              numThMed < numThHigh && (
                <div className="mt-4">
                  <div className="flex h-6 w-full overflow-hidden rounded-lg text-[11px] font-semibold">
                    <div
                      style={{ width: `${numThMed * 100}%` }}
                      className="flex items-center justify-center bg-emerald-100 text-emerald-800"
                    >
                      Low (&lt;{numThMed})
                    </div>
                    <div
                      style={{ width: `${(numThHigh - numThMed) * 100}%` }}
                      className="flex items-center justify-center bg-amber-100 text-amber-900"
                    >
                      Medium
                    </div>
                    <div
                      style={{ width: `${(1 - numThHigh) * 100}%` }}
                      className="flex items-center justify-center bg-red-100 text-red-800"
                    >
                      High (&ge;{numThHigh})
                    </div>
                  </div>
                </div>
              )}
          </div>

          {canManage && (
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={updateSpkMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {updateSpkMutation.isPending
                  ? 'Menyimpan...'
                  : 'Simpan Konfigurasi SPK'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* Modal Edit Kategori */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Ubah Kategori Masalah
              </h2>
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditCategorySubmit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Kategori *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={editCatName}
                  onChange={(e) => setEditCatName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deskripsi
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={editCatDesc}
                  onChange={(e) => setEditCatDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Referensi Durasi Default (Hari, kosongkan jika tidak ada)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="365"
                  value={editCatEstDays}
                  onChange={(e) => setEditCatEstDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={editCatActive}
                  disabled={editingCategory.is_fallback}
                  onChange={(e) => setEditCatActive(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 disabled:opacity-50"
                />
                <span>
                  Kategori aktif
                  {editingCategory.is_fallback && (
                    <span className="ml-1 text-xs text-slate-400">
                      (fallback &ldquo;Lainnya&rdquo; tidak dapat dinonaktifkan)
                    </span>
                  )}
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={updateCategoryMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Komponen */}
      {editingComponent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Ubah Komponen Project
              </h2>
              <button
                type="button"
                onClick={() => setEditingComponent(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditComponentSubmit} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Komponen *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={editCompName}
                  onChange={(e) => setEditCompName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Deskripsi
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={editCompDesc}
                  onChange={(e) => setEditCompDesc(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={editCompActive}
                  onChange={(e) => setEditCompActive(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Komponen aktif
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingComponent(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={updateComponentMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
