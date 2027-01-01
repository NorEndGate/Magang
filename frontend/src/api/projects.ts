import { apiRequest } from '@/lib/apiClient';
import type {
  MembershipCreate,
  MembershipResponse,
  MembershipUpdate,
  ProblemCategoryCreate,
  ProblemCategoryResponse,
  ProblemCategoryUpdate,
  ProjectAiContextResponse,
  ProjectComponentCreate,
  ProjectComponentResponse,
  ProjectComponentUpdate,
  ProjectCreate,
  ProjectDetailResponse,
  ProjectSummaryResponse,
  ProjectUpdate,
  SpkConfigResponse,
  SpkConfigUpdate,
} from '@/types/api';

export function listProjectsRequest(): Promise<ProjectSummaryResponse[]> {
  return apiRequest<ProjectSummaryResponse[]>('/projects');
}

export function createProjectRequest(
  payload: ProjectCreate,
): Promise<ProjectDetailResponse> {
  return apiRequest<ProjectDetailResponse>('/projects', {
    method: 'POST',
    body: payload,
  });
}

export function getProjectDetailRequest(
  projectId: number,
): Promise<ProjectDetailResponse> {
  return apiRequest<ProjectDetailResponse>(`/projects/${projectId}`);
}

export function updateProjectRequest(
  projectId: number,
  payload: ProjectUpdate,
): Promise<ProjectSummaryResponse> {
  return apiRequest<ProjectSummaryResponse>(`/projects/${projectId}`, {
    method: 'PATCH',
    body: payload,
  });
}

// Members
export function listProjectMembersRequest(
  projectId: number,
): Promise<MembershipResponse[]> {
  return apiRequest<MembershipResponse[]>(`/projects/${projectId}/members`);
}

export function addProjectMemberRequest(
  projectId: number,
  payload: MembershipCreate,
): Promise<MembershipResponse> {
  return apiRequest<MembershipResponse>(`/projects/${projectId}/members`, {
    method: 'POST',
    body: payload,
  });
}

export function updateProjectMemberRequest(
  projectId: number,
  userId: number,
  payload: MembershipUpdate,
): Promise<MembershipResponse> {
  return apiRequest<MembershipResponse>(
    `/projects/${projectId}/members/${userId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

export function removeProjectMemberRequest(
  projectId: number,
  userId: number,
): Promise<void> {
  return apiRequest<void>(`/projects/${projectId}/members/${userId}`, {
    method: 'DELETE',
  });
}

// Categories
export function createProjectCategoryRequest(
  projectId: number,
  payload: ProblemCategoryCreate,
): Promise<ProblemCategoryResponse> {
  return apiRequest<ProblemCategoryResponse>(
    `/projects/${projectId}/categories`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function updateProjectCategoryRequest(
  projectId: number,
  categoryId: number,
  payload: ProblemCategoryUpdate,
): Promise<ProblemCategoryResponse> {
  return apiRequest<ProblemCategoryResponse>(
    `/projects/${projectId}/categories/${categoryId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

// Components
export function createProjectComponentRequest(
  projectId: number,
  payload: ProjectComponentCreate,
): Promise<ProjectComponentResponse> {
  return apiRequest<ProjectComponentResponse>(
    `/projects/${projectId}/components`,
    {
      method: 'POST',
      body: payload,
    },
  );
}

export function updateProjectComponentRequest(
  projectId: number,
  componentId: number,
  payload: ProjectComponentUpdate,
): Promise<ProjectComponentResponse> {
  return apiRequest<ProjectComponentResponse>(
    `/projects/${projectId}/components/${componentId}`,
    {
      method: 'PATCH',
      body: payload,
    },
  );
}

// SPK Config
export function getSpkConfigRequest(projectId: number): Promise<SpkConfigResponse> {
  return apiRequest<SpkConfigResponse>(`/projects/${projectId}/spk-config`);
}

export function updateSpkConfigRequest(
  projectId: number,
  payload: SpkConfigUpdate,
): Promise<SpkConfigResponse> {
  return apiRequest<SpkConfigResponse>(`/projects/${projectId}/spk-config`, {
    method: 'PUT',
    body: payload,
  });
}

// AI Context Preview
export function getProjectAiContextRequest(
  projectId: number,
): Promise<ProjectAiContextResponse> {
  return apiRequest<ProjectAiContextResponse>(`/projects/${projectId}/ai-context`);
}
