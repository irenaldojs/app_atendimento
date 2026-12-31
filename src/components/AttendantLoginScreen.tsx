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
  FirebaseUserProfile,
  signInAttendantWithEmail,
} from '../services/firebaseAuthService';

interface AttendantLoginScreenProps {
  onAuthenticated: (profile: FirebaseUserProfile) => void;
  onGoToClient: () => void;
  onGoToAdmin: () => void;
}

export const AttendantLoginScreen: React.FC<AttendantLoginScreenProps> = ({
  onAuthenticated,
  onGoToClient,
  onGoToAdmin,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Informe seu e-mail corporativo e sua senha.');
      return;
    }

    setSubmitting(true);
    try {
      const profile = await signInAttendantWithEmail(email.trim(), password);
      onAuthenticated(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'E-mail corporativo ou senha inválidos.'
      );
    } finally {
      setSubmitting(false);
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
              RotaPeças · Atendimento
            </div>
            <div className="text-[11px] font-mono text-slate-400 truncate">
              /atendimento · Acesso corporativo
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onGoToAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">/admin</span>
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
              <Headset className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Área restrita da equipe
              </p>
              <h1 className="font-display text-lg font-bold text-white mt-0.5">
                Entrar no painel de atendimento
              </h1>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Acesso exclusivo por e-mail e senha corporativa para gerenciar
                filas, orçamentos, fotos e pedidos.
              </p>
            </div>
          </div>

          <div className="p-6">
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-4">
              <div>
                <label
                  htmlFor="attendant-email"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  E-mail do atendente
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="attendant-email"
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setError('');
                    }}
                    placeholder="atendente@rotapecas.com.br"
                    autoComplete="email"
                    autoFocus
                    className="w-full h-11 pl-10 pr-3.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="attendant-password"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Senha corporativa
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="attendant-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError('');
                    }}
                    placeholder="Digite sua senha"
                    autoComplete="current-password"
                    className="w-full h-11 pl-10 pr-10 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Ocultar senha' : 'Mostrar senha'
                    }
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
                disabled={submitting}
                className="w-full h-11 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {submitting ? 'Validando acesso...' : 'Entrar no atendimento'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-800 space-y-2 text-[11px] text-slate-400">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Contas de atendentes são criadas e controladas pelo
                  administrador em <span className="font-mono text-slate-300">/admin</span>.
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
