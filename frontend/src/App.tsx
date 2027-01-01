import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppLayout } from '@/layouts/AppLayout';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { HomeOverviewPage } from '@/pages/HomeOverviewPage';
import { LoginPage } from '@/pages/LoginPage';
import { PhasePlaceholderPage } from '@/pages/PhasePlaceholderPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route path="/" element={<HomeOverviewPage />} />
                <Route path="/account/password" element={<ChangePasswordPage />} />
                <Route
                  path="/notifications"
                  element={
                    <PhasePlaceholderPage
                      title="Pusat Notifikasi & Overdue"
                      phase="Fase 5"
                      description="Daftar notifikasi Overdue untuk PM, filter belum dibaca, tandai baca, dan tombol evaluasi overdue per project."
                    />
                  }
                />
                <Route
                  path="/projects/:projectId/tickets"
                  element={
                    <PhasePlaceholderPage
                      title="Daftar & Workflow Tiket Project"
                      phase="Fase 3"
                      description="Buat tiket baru, pencarian/filter, detail tiket, lampiran gambar, komentar kolaborasi, penugasan Resolver, transisi status, dan pembatalan."
                    />
                  }
                />
                <Route
                  path="/projects/:projectId/spk"
                  element={
                    <PhasePlaceholderPage
                      title="Ranking Antrean & Simulator SPK TOPSIS"
                      phase="Fase 4"
                      description="Ranking prioritas antrean TOPSIS beserta matriks X/R/Y/A+/A-/D+/D-/V dan simulator uji perhitungan manual."
                    />
                  }
                />
                <Route
                  path="/projects/:projectId/settings"
                  element={
                    <PhasePlaceholderPage
                      title="Pengaturan Project"
                      phase="Fase 2"
                      description="Konfigurasi konteks AI project, anggota & Lead Resolver, kategori masalah, komponen, serta bobot dan ambang SPK TOPSIS."
                    />
                  }
                />

                {/* PM Admin Only */}
                <Route element={<ProtectedRoute requirePmAdmin />}>
                  <Route
                    path="/admin/projects"
                    element={
                      <PhasePlaceholderPage
                        title="Manajemen Daftar Project"
                        phase="Fase 2"
                        description="Membuat dan mengelola daftar project multi-project beserta status aktif dan konteks AI."
                      />
                    }
                  />
                  <Route
                    path="/admin/users"
                    element={
                      <PhasePlaceholderPage
                        title="Manajemen Akun Pengguna"
                        phase="Fase 2"
                        description="Pembuatan akun pengguna oleh PM (tanpa registrasi mandiri), pengelolaan status aktif, hak PM Admin, dan reset password."
                      />
                    }
                  />
                  <Route
                    path="/admin/holidays"
                    element={
                      <PhasePlaceholderPage
                        title="Kalender Hari Libur Nasional"
                        phase="Fase 2"
                        description="Pengelolaan daftar hari libur nasional yang dipakai validasi deadline dan perhitungan hari kerja SPK TOPSIS."
                      />
                    }
                  />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
