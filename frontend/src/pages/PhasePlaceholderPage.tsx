import { Hammer } from 'lucide-react';
import { Link } from 'react-router-dom';

interface PhasePlaceholderPageProps {
  title: string;
  phase: string;
  description: string;
}

export function PhasePlaceholderPage({
  title,
  phase,
  description,
}: PhasePlaceholderPageProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
        <Hammer className="h-5 w-5" />
      </div>
      <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
        Dijadwalkan di {phase}
      </span>
      <h1 className="mt-2 text-lg font-bold text-slate-900">{title}</h1>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{description}</p>
      <div className="mt-5">
        <Link
          to="/"
          className="inline-flex items-center rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Kembali ke Ringkasan
        </Link>
      </div>
    </div>
  );
}
