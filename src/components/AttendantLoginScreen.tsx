import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Headset,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  fetchAttendantAuthStatus,
  loginAttendantAccount,
  setupInitialAttendantAccount,
} from '../services/authApi';
import { BRANCHES } from '../services/storage';
import type { UserSession } from '../types/chat';

interface AttendantLoginScreenProps {
  onAuthenticated: (user: UserSession, token: string) => void;
  onGoToClient: () => void;
}

export const AttendantLoginScreen: React.FC<AttendantLoginScreenProps> = ({
  onAuthenticated,
  onGoToClient,
}) => {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [requiresInitialSetup, setRequiresInitialSetup] = useState(false);

  // Shared / Login fields
  const [username, setUsername] = useState('atendente');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // First-run setup fields
  const [fullName, setFullName] = useState('Marcos Oliveira');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [branch, setBranch] = useState(BRANCHES[0]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      try {
        const status = await fetchAttendantAuthStatus();
        if (!active) return;
        setRequiresInitialSetup(status.requiresInitialSetup);
      } catch {
        if (!active) return;
        setError(
          'Não foi possível conectar ao servidor de autenticação. Tente recarregar.'
        );
      } finally {
        if (active) setLoadingStatus(false);
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Informe seu usuário corporativo e sua senha.');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await loginAttendantAccount(username.trim(), password);
      onAuthenticated(auth.user, auth.token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Usuário corporativo ou senha inválidos.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!fullName.trim() || !username.trim()) {
      setError('Preencha o nome do atendente e o usuário corporativo.');
      return;
    }
    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas digitadas não conferem.');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await setupInitialAttendantAccount({
        username: username.trim(),
        name: fullName.trim(),
        password,
        branch,
      });
      onAuthenticated(auth.user, auth.token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a configuração inicial.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#0B1120] text-slate-100 flex flex-col">
      {/* Top Corporate Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-slate-800/90 bg-slate-950/80 backdrop-blur-xs flex items-center justify-between gap-3">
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

        <button
          type="button"
          onClick={onGoToClient}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Portal do Cliente</span>
        </button>
      </header>

      {/* Main Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden">
          <div className="px-6 py-5 bg-slate-950/70 border-b border-slate-800 flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
              {requiresInitialSetup ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <Headset className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                {requiresInitialSetup
                  ? 'Configuração inicial'
                  : 'Área restrita da equipe'}
              </p>
              <h1 className="font-display text-lg font-bold text-white mt-0.5">
                {requiresInitialSetup
                  ? 'Definir senha do primeiro atendente'
                  : 'Entrar no painel de atendimento'}
              </h1>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {requiresInitialSetup
                  ? 'Crie a primeira credencial corporativa para proteger a fila de atendimentos, orçamentos e pedidos.'
                  : 'Acesso exclusivo para atendentes da empresa gerenciarem chats, orçamentos e despacho.'}
              </p>
            </div>
          </div>

          <div className="p-6">
            {loadingStatus ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Verificando acesso corporativo...
              </div>
            ) : requiresInitialSetup ? (
              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="attendant-setup-name"
                    className="block text-xs font-semibold text-slate-200 mb-1.5"
                  >
                    Nome do atendente
                  </label>
                  <input
                    id="attendant-setup-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setError('');
                    }}
                    placeholder="Ex.: Marcos Oliveira"
                    className="w-full h-11 px-3.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="attendant-setup-user"
                      className="block text-xs font-semibold text-slate-200 mb-1.5"
                    >
                      Usuário corporativo
                    </label>
                    <input
                      id="attendant-setup-user"
                      type="text"
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        setError('');
                      }}
                      placeholder="ex.: atendente"
                      autoComplete="username"
                      className="w-full h-11 px-3.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="attendant-setup-branch"
                      className="block text-xs font-semibold text-slate-200 mb-1.5"
                    >
                      Filial
                    </label>
                    <div className="relative">
                      <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <select
                        id="attendant-setup-branch"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="w-full h-11 pl-9 pr-3 text-xs bg-slate-950 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                      >
                        {BRANCHES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="attendant-setup-pass"
                    className="block text-xs font-semibold text-slate-200 mb-1.5"
                  >
                    Nova senha (mínimo 6 caracteres)
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="attendant-setup-pass"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError('');
                      }}
                      placeholder="Crie uma senha forte"
                      autoComplete="new-password"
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

                <div>
                  <label
                    htmlFor="attendant-setup-confirm"
                    className="block text-xs font-semibold text-slate-200 mb-1.5"
                  >
                    Confirmar senha
                  </label>
                  <input
                    id="attendant-setup-confirm"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setError('');
                    }}
                    placeholder="Repita a senha"
                    autoComplete="new-password"
                    className="w-full h-11 px-3.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                </div>

                {error && (
                  <p
                    className="text-xs font-medium text-rose-400 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2"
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
                  <UserCheck className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Configurando acesso...'
                      : 'Salvar senha e abrir atendimento'}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="attendant-username"
                    className="block text-xs font-semibold text-slate-200 mb-1.5"
                  >
                    Usuário corporativo
                  </label>
                  <input
                    id="attendant-username"
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setError('');
                    }}
                    placeholder="ex.: atendente"
                    autoComplete="username"
                    autoFocus
                    className="w-full h-11 px-3.5 text-sm bg-slate-950 border border-slate-700 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="attendant-password"
                    className="block text-xs font-semibold text-slate-200 mb-1.5"
                  >
                    Senha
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
                      placeholder="Digite sua senha corporativa"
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
                    className="text-xs font-medium text-rose-400 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2"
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
            )}

            <div className="mt-5 pt-4 border-t border-slate-800 flex items-center gap-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                Autenticação validada no servidor com sessão exclusiva em memória.
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
