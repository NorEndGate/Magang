import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';

import { getHealthRequest } from '@/api/auth';
import { AlertBanner } from '@/components/StatusFeedback';
import { useAuth } from '@/contexts/AuthContext';
import { API_BASE_URL, getErrorMessage } from '@/lib/apiClient';

interface DemoAccount {
  label: string;
  roleSummary: string;
  email: string;
  password: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    label: 'PM / Service Desk Coordinator',
    roleSummary: 'PM Admin — Semua project',
    email: 'pm@axioma.local',
    password: 'AxiomaPM123!',
  },
  {
    label: 'Lead Resolver (IOT-MON)',
    roleSummary: 'Lead Resolver IOT-MON, Resolver CCTV-AI',
    email: 'lead.iot@axioma.local',
    password: 'AxiomaDemo123!',
  },
  {
    label: 'Resolver A',
    roleSummary: 'Resolver IOT-MON, Lead Resolver ERP-WH',
    email: 'resolver.a@axioma.local',
    password: 'AxiomaDemo123!',
  },
  {
    label: 'Requester A',
    roleSummary: 'Requester IOT-MON & CCTV-AI',
    email: 'requester.a@axioma.local',
    password: 'AxiomaDemo123!',
  },
];

export function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath =
    (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showDemoAccounts, setShowDemoAccounts] = useState(false);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: getHealthRequest,
    retry: false,
  });

  if (isAuthenticated) {
    return <Navigate to={fromPath} replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const cleanedEmail = email.trim();
    if (!cleanedEmail || !password) {
      setErrorMessage('Email dan password wajib diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await login({ email: cleanedEmail, password });
      if (user.must_change_password) {
        navigate('/account/password', { replace: true });
      } else {
        navigate(fromPath, { replace: true });
      }
    } catch (error) {
      setErrorMessage(getErrorMessage(error, 'Login gagal. Periksa kembali kredensial Anda.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        {/* Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Axioma Ticketing
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sistem Ticketing Multi-Project Berbantuan AI &amp; SPK TOPSIS
          </p>
          <p className="text-xs text-slate-500">PT Axioma Technology Indonesia</p>
        </div>

        {/* Backend status pill */}
        <div className="mb-4 flex justify-center">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
              healthQuery.isSuccess
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {healthQuery.isSuccess ? (
              <>
                <Wifi className="h-3.5 w-3.5" />
                Backend lokal aktif ({API_BASE_URL})
              </>
            ) : (
              <>
                <WifiOff className="h-3.5 w-3.5" />
                Backend lokal belum aktif ({API_BASE_URL})
              </>
            )}
          </span>
        </div>

        {/* Login Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
          <h2 className="text-lg font-semibold text-slate-900">Masuk ke Akun Anda</h2>
          <p className="mt-1 text-xs text-slate-500">
            Akun pengguna dibuat oleh Project Manager (PM). Tidak tersedia registrasi mandiri.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {errorMessage && (
              <AlertBanner variant="error">{errorMessage}</AlertBanner>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@axioma.local"
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {submitting ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          {/* Local Demo Account Helper (DEV mode only) */}
          {import.meta.env.DEV && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setShowDemoAccounts((prev) => !prev)}
                className="flex w-full items-center justify-between text-xs font-medium text-slate-600 hover:text-indigo-700"
              >
                <span>Bantuan Uji Lokal: Isi Akun Demo (`seed_demo`)</span>
                {showDemoAccounts ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
              {showDemoAccounts && (
                <div className="mt-3 space-y-2">
                  {DEMO_ACCOUNTS.map((account) => (
                    <button
                      key={account.email}
                      type="button"
                      onClick={() => {
                        setEmail(account.email);
                        setPassword(account.password);
                        setErrorMessage(null);
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-indigo-300 hover:bg-indigo-50/50"
                    >
                      <p className="text-xs font-semibold text-slate-800">
                        {account.label}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {account.email} · {account.roleSummary}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
