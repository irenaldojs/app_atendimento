import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FileBadge2,
  Headset,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import {
  FirebaseUserProfile,
  registerClientWithEmail,
  signInClientWithEmail,
  signInClientWithGoogle,
} from '../services/firebaseAuthService';
import {
  BRANCHES,
  formatCnpjInput,
  formatCpfInput,
  normalizeDocument,
  normalizePhone,
} from '../services/storage';
import type { EntryOrigin } from '../types/chat';

interface ClientLoginScreenProps {
  entryOrigin: EntryOrigin;
  originMessage: string;
  onAuthenticated: (profile: FirebaseUserProfile) => void;
  onGoToAttendant: () => void;
  onGoToAdmin: () => void;
}

export const ClientLoginScreen: React.FC<ClientLoginScreenProps> = ({
  entryOrigin,
  originMessage,
  onAuthenticated,
  onGoToAttendant,
  onGoToAdmin,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [accountType, setAccountType] = useState<'b2c' | 'b2b'>('b2c');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Registration fields
  const [name, setName] = useState('');
  const [documentInput, setDocumentInput] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('São Paulo - SP');
  const [address, setAddress] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [branch, setBranch] = useState(BRANCHES[0]);

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const profile = await signInClientWithGoogle(entryOrigin);
      onAuthenticated(profile);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha no login com Google.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSwitchAccountType = (nextType: 'b2c' | 'b2b') => {
    setAccountType(nextType);
    setDocumentInput('');
    setError('');
  };

  const handleDocumentChange = (raw: string) => {
    const formatted =
      accountType === 'b2b' ? formatCnpjInput(raw) : formatCpfInput(raw);
    setDocumentInput(formatted);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Informe seu e-mail e sua senha.');
      return;
    }

    if (authTab === 'login') {
      setSubmitting(true);
      try {
        const profile = await signInClientWithEmail(email.trim(), password);
        onAuthenticated(profile);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível entrar. Verifique e-mail e senha.'
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Registration validation
    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    const docDigits = normalizeDocument(documentInput);
    const expectedLen = accountType === 'b2b' ? 14 : 11;
    if (docDigits.length !== expectedLen) {
      setError(
        accountType === 'b2b'
          ? 'Informe um CNPJ válido com 14 dígitos.'
          : 'Informe um CPF válido com 11 dígitos.'
      );
      return;
    }
    const phoneDigits = normalizePhone(phone);
    if (phoneDigits.length < 10) {
      setError('Informe um telefone / WhatsApp com DDD válido.');
      return;
    }
    if (!name.trim() || !city.trim() || !address.trim()) {
      setError('Preencha nome, cidade e endereço de entrega.');
      return;
    }
    if (accountType === 'b2b' && !companyName.trim()) {
      setError('Informe o nome da oficina ou razão social.');
      return;
    }

    setSubmitting(true);
    try {
      const profile = await registerClientWithEmail({
        email: email.trim(),
        password,
        accountType,
        name: name.trim(),
        phone: phone.trim(),
        document: documentInput.trim(),
        city: city.trim(),
        address: address.trim(),
        companyName: accountType === 'b2b' ? companyName.trim() : undefined,
        branch,
        origin: entryOrigin,
      });
      onAuthenticated(profile);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir seu cadastro.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto p-4 sm:p-0 overflow-y-auto max-h-full">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-amber-700">{originMessage}</p>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Acesso do Cliente · CPF ou B2B
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Entre com sua conta <strong>Google</strong> em um clique ou use seu
            e-mail e senha para acompanhar orçamentos, veículos e pedidos.
          </p>
        </div>

        {/* Primary Google Sign-In */}
        <button
          type="button"
          disabled={googleLoading || submitting}
          onClick={() => void handleGoogleSignIn()}
          className="w-full h-11 px-4 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-300 text-slate-900 text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2.5 shadow-2xs cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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
            {googleLoading ? 'Conectando ao Google...' : 'Continuar com Google'}
          </span>
        </button>

        <div className="relative flex items-center gap-3">
          <div className="flex-1 h-px bg-slate-200" />
          <span className="text-[11px] font-medium text-slate-400">
            ou com e-mail e senha
          </span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        {/* Login vs Register Switcher */}
        <div
          role="tablist"
          aria-label="Modo de acesso do cliente"
          className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200"
        >
          <button
            type="button"
            role="tab"
            aria-selected={authTab === 'login'}
            onClick={() => {
              setAuthTab('login');
              setError('');
            }}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              authTab === 'login'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            Já tenho conta
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authTab === 'register'}
            onClick={() => {
              setAuthTab('register');
              setError('');
            }}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              authTab === 'register'
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            Criar conta CPF / B2B
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {authTab === 'register' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSwitchAccountType('b2c')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  accountType === 'b2c'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>Cliente · CPF</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchAccountType('b2b')}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                  accountType === 'b2b'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                <span>Empresa · CNPJ</span>
              </button>
            </div>
          )}

          <div>
            <label
              htmlFor="client-login-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              E-mail
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="client-login-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                placeholder="voce@exemplo.com"
                autoComplete="email"
                className="w-full h-11 pl-10 pr-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/15"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="client-login-password"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Senha {authTab === 'register' && '(mínimo 6 caracteres)'}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="client-login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                placeholder="Digite sua senha"
                autoComplete={
                  authTab === 'register' ? 'new-password' : 'current-password'
                }
                className="w-full h-11 pl-10 pr-10 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/15"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {authTab === 'register' && (
            <div className="pt-2 border-t border-slate-100 space-y-3">
              {accountType === 'b2b' && (
                <div>
                  <label
                    htmlFor="client-reg-company"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nome da oficina / razão social
                  </label>
                  <input
                    id="client-reg-company"
                    type="text"
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      setError('');
                    }}
                    placeholder="Ex.: Oficina Mecânica Alfa"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="client-reg-doc"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {accountType === 'b2b' ? 'CNPJ' : 'CPF'}
                  </label>
                  <div className="relative">
                    <FileBadge2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="client-reg-doc"
                      type="text"
                      inputMode="numeric"
                      value={documentInput}
                      onChange={(e) => handleDocumentChange(e.target.value)}
                      placeholder={
                        accountType === 'b2b'
                          ? '00.000.000/0001-00'
                          : '000.000.000-00'
                      }
                      maxLength={accountType === 'b2b' ? 18 : 14}
                      className="w-full h-10 pl-9 pr-3 text-xs font-mono bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="client-reg-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    WhatsApp / Telefone
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="client-reg-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setError('');
                      }}
                      placeholder="(11) 98765-4321"
                      className="w-full h-10 pl-9 pr-3 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="client-reg-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {accountType === 'b2b' ? 'Responsável' : 'Nome completo'}
                  </label>
                  <input
                    id="client-reg-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setError('');
                    }}
                    placeholder="Ex.: João Silva"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="client-reg-city"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Cidade
                  </label>
                  <input
                    id="client-reg-city"
                    type="text"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setError('');
                    }}
                    placeholder="São Paulo - SP"
                    className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="client-reg-address"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Endereço de entrega
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="client-reg-address"
                    type="text"
                    value={address}
                    onChange={(e) => {
                      setAddress(e.target.value);
                      setError('');
                    }}
                    placeholder="Rua, número e bairro"
                    className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="client-reg-branch"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Filial preferida
                </label>
                <select
                  id="client-reg-branch"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:border-slate-900"
                >
                  {BRANCHES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {error && (
            <p
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || googleLoading}
            className="w-full h-11 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>
              {submitting
                ? 'Autenticando...'
                : authTab === 'register'
                ? 'Criar conta e abrir chat'
                : 'Entrar no chat'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Corporate routes footer */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-xs">
          <button
            type="button"
            onClick={onGoToAttendant}
            className="inline-flex items-center gap-1.5 font-semibold text-amber-800 hover:text-amber-900 hover:underline cursor-pointer"
          >
            <Headset className="w-3.5 h-3.5" />
            <span>Atendente (/atendimento)</span>
          </button>

          <button
            type="button"
            onClick={onGoToAdmin}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin (/admin)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
