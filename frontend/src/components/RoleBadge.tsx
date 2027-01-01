import type { ProjectRole } from '@/types/api';

interface RoleBadgeProps {
  role: ProjectRole | 'pm_admin';
  isLeadResolver?: boolean;
  size?: 'sm' | 'md';
}

const ROLE_STYLES: Record<string, { label: string; className: string }> = {
  pm_admin: {
    label: 'PM Admin',
    className: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  pm: {
    label: 'PM',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  lead_resolver: {
    label: 'Lead Resolver',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  resolver: {
    label: 'Resolver',
    className: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  requester: {
    label: 'Requester',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

export function RoleBadge({
  role,
  isLeadResolver = false,
  size = 'sm',
}: RoleBadgeProps) {
  const key = role === 'resolver' && isLeadResolver ? 'lead_resolver' : role;
  const style = ROLE_STYLES[key] ?? {
    label: role,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  const sizeClass =
    size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs font-semibold';

  return (
    <span
      className={`inline-flex items-center rounded-full border font-medium ${sizeClass} ${style.className}`}
    >
      {style.label}
    </span>
  );
}
