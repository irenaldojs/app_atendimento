import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Headset,
  Lock,
  Mail,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  FirebaseUserProfile,
  signInAdminWithEmail,
  signInAdminWithGoogle,
} from '../services/firebaseAuthService';

interface AdminLoginScreenProps {
  onAuthenticated: (profile: FirebaseUserProfile) => void;
  onGoToClient: () => void;
  onGoToAttendant: () => void;
}

export const AdminLoginScreen: React.FC<AdminLoginScreenProps> = ({
  onAuthenticated,
  onGoToClient,
  onGoToAttendant,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Informe seu e-mail e senha de administrador.');
      return;
    }

    setSubmitting(true);
    try {
      const profile = await signInAdminWithEmail(email.trim(), password);
      onAuthenticated(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível validar o acesso administrativo.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleBootstrap = async () => {
    setError('');
    setGoogleSubmitting(true);
    try {
      const profile = await signInAdminWithGoogle();
      onAuthenticated(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Falha no login Google administrativo.'
      );
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#0B1120] text-slate-100 flex flex-col">
      <header className="h-14 px-4 sm:px-6 border-b border-slate-800/90 bg-slate-950/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="font-display text-sm font-bold tracking-tight text-white truncate">
              RotaPeças · Administração
            </div>
            <div className="text-[11px] font-mono text-slate-400 truncate">
              /admin · Console gerencial exclusivo
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGoToAttendant}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <Headset className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">/atendimento</span>
          </button>
          <button
            type="button"
            onClick={onGoToClient}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Portal do Cliente</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-6 py-5 bg-slate-950/70 border-b border-slate-800 flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Acesso restrito · Administrador
              </p>
              <h1 className="font-display text-lg font-bold text-white mt-0.5">
                Entrar no painel administrativo
              </h1>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Exclusivo para gestão de relatórios, equipe de atendentes,
                clientes, reclamações e logs de auditoria.
              </p>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <form onSubmit={(e) => void handleEmailLogin(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  E-mail do administrador
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError('');
                    }}
                    placeholder="admin@rotapecas.com.br"
                    autoComplete="email"
                    autoFocus
                    className="w-full h-11 pl-10 pr-3.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError('');
                    }}
                    placeholder="Digite sua senha administrativa"
                    autoComplete="current-password"
                    className="w-full h-11 pl-10 pr-10 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  className="text-xs font-medium text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-lg px-3 py-2.5 leading-relaxed"
                  role="alert"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="w-full h-11 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {submitting
                    ? 'Validando credenciais...'
                    : 'Entrar com e-mail e senha'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="relative flex items-center gap-3">
              <div className="flex-1 h-px bg-slate-800" />
              <span className="text-[11px] font-medium text-slate-500">
                Primeiro acesso do proprietário
              </span>
              <div className="flex-1 h-px bg-slate-800" />
            </div>

            <button
              type="button"
              disabled={submitting || googleSubmitting}
              onClick={() => void handleGoogleBootstrap()}
              className="w-full h-11 px-4 bg-slate-950 hover:bg-slate-800 disabled:opacity-60 border border-slate-700 text-slate-100 text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              <span>
                {googleSubmitting
                  ? 'Verificando conta Google...'
                  : 'Entrar com Google (Proprietário)'}
              </span>
            </button>

            <p className="text-[11px] text-slate-400 leading-relaxed text-center">
              O login Google acima libera automaticamente o administrador
              proprietário (<span className="font-mono text-slate-300">{BOOTSTRAP_ADMIN_EMAIL}</span>) para criar novas contas de atendentes e admins por e-mail e senha.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
