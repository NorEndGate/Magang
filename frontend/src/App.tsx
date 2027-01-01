import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';

import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppLayout } from '@/layouts/AppLayout';
import { AdminProjectsPage } from '@/pages/AdminProjectsPage';
import { AdminUsersPage } from '@/pages/AdminUsersPage';
import { ChangePasswordPage } from '@/pages/ChangePasswordPage';
import { HolidaysPage } from '@/pages/HolidaysPage';
import { HomeOverviewPage } from '@/pages/HomeOverviewPage';
import { LoginPage } from '@/pages/LoginPage';
import { PhasePlaceholderPage } from '@/pages/PhasePlaceholderPage';
import { ProjectSettingsPage } from '@/pages/ProjectSettingsPage';
import { TicketCreatePage } from '@/pages/TicketCreatePage';
import { TicketDetailPage } from '@/pages/TicketDetailPage';
import { TicketListPage } from '@/pages/TicketListPage';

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
                <Route path="/holidays" element={<HolidaysPage />} />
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
                  element={<TicketListPage />}
                />
                <Route
                  path="/projects/:projectId/tickets/new"
                  element={<TicketCreatePage />}
                />
                <Route
                  path="/projects/:projectId/tickets/:ticketId"
                  element={<TicketDetailPage />}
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
                  element={<ProjectSettingsPage />}
                />

                {/* PM Admin Only */}
                <Route element={<ProtectedRoute requirePmAdmin />}>
                  <Route path="/admin/projects" element={<AdminProjectsPage />} />
                  <Route path="/admin/users" element={<AdminUsersPage />} />
                  <Route
                    path="/admin/holidays"
                    element={<Navigate to="/holidays" replace />}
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
