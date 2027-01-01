import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { PageLoader } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';

interface ProtectedRouteProps {
  requirePmAdmin?: boolean;
}

export function ProtectedRoute({ requirePmAdmin = false }: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, isPmAdmin } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <PageLoader message="Memverifikasi sesi login..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (requirePmAdmin && !isPmAdmin) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
