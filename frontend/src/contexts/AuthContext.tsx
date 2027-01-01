import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { getMeRequest, loginRequest } from '@/api/auth';
import {
  ACTIVE_PROJECT_STORAGE_KEY,
  getStoredToken,
  setStoredToken,
  UNAUTHORIZED_EVENT,
} from '@/lib/apiClient';
import type {
  LoginRequest,
  ProjectMembershipBrief,
  UserMeResponse,
} from '@/types/api';

interface AuthContextValue {
  user: UserMeResponse | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  activeProjectId: number | null;
  activeProject: ProjectMembershipBrief | null;
  setActiveProjectId: (projectId: number | null) => void;
  login: (credentials: LoginRequest) => Promise<UserMeResponse>;
  logout: () => void;
  refreshUser: () => Promise<UserMeResponse | null>;
  isPmAdmin: boolean;
  isProjectPm: boolean;
  isProjectResolver: boolean;
  isProjectLeadResolver: boolean;
  isProjectRequester: boolean;
  canManageCurrentProject: boolean;
  canAssignCurrentProject: boolean;
  canUseSpkCurrentProject: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredProjectId(): number | null {
  try {
    const raw = window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredProjectId(projectId: number | null): void {
  try {
    if (projectId !== null) {
      window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, String(projectId));
    } else {
      window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    }
  } catch {
    // Abaikan error storage
  }
}

function resolveValidProjectId(
  projects: ProjectMembershipBrief[],
  preferredId: number | null,
): number | null {
  if (projects.length === 0) return null;
  if (preferredId !== null && projects.some((p) => p.project_id === preferredId)) {
    return preferredId;
  }
  return projects[0].project_id;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<UserMeResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [activeProjectId, setActiveProjectIdState] = useState<number | null>(() =>
    readStoredProjectId(),
  );

  const syncActiveProject = useCallback((projects: ProjectMembershipBrief[]) => {
    setActiveProjectIdState((current) => {
      const next = resolveValidProjectId(projects, current ?? readStoredProjectId());
      writeStoredProjectId(next);
      return next;
    });
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    writeStoredProjectId(null);
    setToken(null);
    setUser(null);
    setActiveProjectIdState(null);
    queryClient.clear();
  }, [queryClient]);

  const refreshUser = useCallback(async (): Promise<UserMeResponse | null> => {
    const currentToken = getStoredToken();
    if (!currentToken) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const me = await getMeRequest();
      setUser(me);
      syncActiveProject(me.projects);
      return me;
    } catch {
      logout();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [logout, syncActiveProject]);

  useEffect(() => {
    if (token) {
      void refreshUser();
    } else {
      setIsLoading(false);
    }
  }, [token, refreshUser]);

  useEffect(() => {
    const handleUnauthorized = () => {
      logout();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, [logout]);

  const login = useCallback(
    async (credentials: LoginRequest): Promise<UserMeResponse> => {
      const result = await loginRequest(credentials);
      setStoredToken(result.access_token);
      setToken(result.access_token);
      setUser(result.user);
      syncActiveProject(result.user.projects);
      setIsLoading(false);
      queryClient.clear();
      return result.user;
    },
    [queryClient, syncActiveProject],
  );

  const setActiveProjectId = useCallback(
    (projectId: number | null) => {
      if (projectId === null) {
        setActiveProjectIdState(null);
        writeStoredProjectId(null);
        return;
      }
      if (!user || user.projects.some((p) => p.project_id === projectId)) {
        setActiveProjectIdState(projectId);
        writeStoredProjectId(projectId);
      }
    },
    [user],
  );

  const activeProject = useMemo(() => {
    if (!user || activeProjectId === null) return null;
    return user.projects.find((p) => p.project_id === activeProjectId) ?? null;
  }, [user, activeProjectId]);

  const isPmAdmin = Boolean(user?.is_pm_admin);
  const isProjectPm = activeProject?.role === 'pm';
  const isProjectResolver = activeProject?.role === 'resolver';
  const isProjectLeadResolver = Boolean(
    activeProject?.role === 'resolver' && activeProject.is_lead_resolver,
  );
  const isProjectRequester = activeProject?.role === 'requester';

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isLoading,
      isAuthenticated: Boolean(user && token),
      activeProjectId,
      activeProject,
      setActiveProjectId,
      login,
      logout,
      refreshUser,
      isPmAdmin,
      isProjectPm,
      isProjectResolver,
      isProjectLeadResolver,
      isProjectRequester,
      canManageCurrentProject: isPmAdmin || isProjectPm,
      canAssignCurrentProject: isPmAdmin || isProjectPm || isProjectLeadResolver,
      canUseSpkCurrentProject: isPmAdmin || isProjectPm || isProjectResolver,
    }),
    [
      user,
      token,
      isLoading,
      activeProjectId,
      activeProject,
      setActiveProjectId,
      login,
      logout,
      refreshUser,
      isPmAdmin,
      isProjectPm,
      isProjectResolver,
      isProjectLeadResolver,
      isProjectRequester,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }
  return ctx;
}
