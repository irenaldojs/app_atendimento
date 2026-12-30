import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  FileBadge2,
  Headset,
  MapPin,
  Phone,
  User,
} from 'lucide-react';
import { ClientAuthError, loginClientAccount } from '../services/authApi';
import {
  BRANCHES,
  formatCnpjInput,
  formatCpfInput,
  normalizeDocument,
  normalizePhone,
} from '../services/storage';
import type { EntryOrigin, UserSession } from '../types/chat';

interface ClientLoginScreenProps {
  entryOrigin: EntryOrigin;
  originMessage: string;
  onAuthenticated: (user: UserSession, token: string) => void;
  onGoToAttendant: () => void;
  onSimulateOriginLink: (origin: EntryOrigin) => void;
}

export const ClientLoginScreen: React.FC<ClientLoginScreenProps> = ({
  entryOrigin,
  originMessage,
  onAuthenticated,
  onGoToAttendant,
  onSimulateOriginLink,
}) => {
  const [accountType, setAccountType] = useState<'b2c' | 'b2b'>('b2c');
  const [documentInput, setDocumentInput] = useState('');
  const [phone, setPhone] = useState('');
  const [showFullRegistration, setShowFullRegistration] = useState(false);

  const [name, setName] = useState('');
  const [city, setCity] = useState('São Paulo - SP');
  const [address, setAddress] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [billedOrdersEnabled, setBilledOrdersEnabled] = useState(false);
  const [branch, setBranch] = useState(BRANCHES[0]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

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

  const submitClientAuth = async (override?: {
    accountType: 'b2c' | 'b2b';
    document: string;
    phone: string;
    name?: string;
    city?: string;
    address?: string;
    companyName?: string;
    billedOrdersEnabled?: boolean;
    branch?: string;
  }) => {
    setError('');
    const targetType = override?.accountType ?? accountType;
    const rawDoc = override?.document ?? documentInput;
    const rawPhone = override?.phone ?? phone;
    const docDigits = normalizeDocument(rawDoc);
    const phoneDigits = normalizePhone(rawPhone);

    const expectedLen = targetType === 'b2b' ? 14 : 11;
    if (docDigits.length !== expectedLen) {
      setError(
        targetType === 'b2b'
          ? 'Informe um CNPJ válido com 14 dígitos.'
          : 'Informe um CPF válido com 11 dígitos.'
      );
      return;
    }

    if (phoneDigits.length < 10) {
      setError('Informe um telefone / WhatsApp com DDD válido (mínimo 10 dígitos).');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await loginClientAccount({
        accountType: targetType,
        document: rawDoc,
        phone: rawPhone,
        name: override?.name ?? (showFullRegistration ? name : undefined),
        city: override?.city ?? (showFullRegistration ? city : undefined),
        address:
          override?.address ?? (showFullRegistration ? address : undefined),
        companyName:
          override?.companyName ??
          (showFullRegistration && targetType === 'b2b'
            ? companyName
            : undefined),
        billedOrdersEnabled:
          override?.billedOrdersEnabled ??
          (targetType === 'b2b' ? billedOrdersEnabled : false),
        branch: override?.branch ?? branch,
        origin: entryOrigin,
      });
      onAuthenticated(auth.user, auth.token);
    } catch (err) {
      if (err instanceof ClientAuthError && err.needsRegistration) {
        setShowFullRegistration(true);
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível entrar. Verifique seus dados.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitClientAuth();
  };

  const handleQuickDemoClient = (preset: 'b2c' | 'b2b') => {
    if (preset === 'b2c') {
      setAccountType('b2c');
      setDocumentInput('321.654.987-00');
      setPhone('(11) 98765-4321');
      void submitClientAuth({
        accountType: 'b2c',
        document: '321.654.987-00',
        phone: '(11) 98765-4321',
      });
    } else {
      setAccountType('b2b');
      setDocumentInput('12.345.678/0001-90');
      setPhone('(11) 97766-5544');
      void submitClientAuth({
        accountType: 'b2b',
        document: '12.345.678/0001-90',
        phone: '(11) 97766-5544',
      });
    }
  };

  return (
    <div className="w-full max-w-md mx-auto p-4 sm:p-0 overflow-y-auto max-h-full">
      <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-amber-700">{originMessage}</p>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Acesso do Cliente · CPF ou B2B
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Identifique-se com seu <strong>CPF</strong> (Pessoa Física) ou{' '}
            <strong>CNPJ</strong> (Oficina / Empresa B2B) para abrir seu chat de
            orçamentos e pedidos.
          </p>
        </div>

        {/* Account Type Switcher: CPF vs B2B */}
        <div
          role="tablist"
          aria-label="Tipo de conta do cliente"
          className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl border border-slate-200"
        >
          <button
            type="button"
            role="tab"
            aria-selected={accountType === 'b2c'}
            onClick={() => handleSwitchAccountType('b2c')}
            className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              accountType === 'b2c'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>Cliente · CPF</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={accountType === 'b2b'}
            onClick={() => handleSwitchAccountType('b2b')}
            className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              accountType === 'b2b'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Empresa B2B · CNPJ</span>
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-3.5">
          {/* CPF or CNPJ */}
          <div>
            <label
              htmlFor="client-login-document"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {accountType === 'b2b'
                ? 'CNPJ da empresa / oficina'
                : 'CPF do cliente'}
            </label>
            <div className="relative">
              <FileBadge2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="client-login-document"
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
                className="w-full h-11 pl-10 pr-3.5 text-sm font-mono bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/15"
                autoFocus
                required
              />
            </div>
          </div>

          {/* Phone / WhatsApp */}
          <div>
            <label
              htmlFor="client-login-phone"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Telefone / WhatsApp com DDD
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="client-login-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError('');
                }}
                placeholder="(11) 98765-4321"
                className="w-full h-11 pl-10 pr-3.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/15"
                required
              />
            </div>
          </div>

          {/* First-access registration fields */}
          {showFullRegistration && (
            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Dados do primeiro acesso
              </div>

              {accountType === 'b2b' && (
                <div>
                  <label
                    htmlFor="client-login-company"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nome da oficina / razão social
                  </label>
                  <input
                    id="client-login-company"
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
                    htmlFor="client-login-name"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {accountType === 'b2b'
                      ? 'Nome do responsável'
                      : 'Nome completo'}
                  </label>
                  <input
                    id="client-login-name"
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
                    htmlFor="client-login-city"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Cidade
                  </label>
                  <input
                    id="client-login-city"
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
                  htmlFor="client-login-address"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Endereço de entrega
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="client-login-address"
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
                  htmlFor="client-login-branch"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Filial preferida
                </label>
                <select
                  id="client-login-branch"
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

              {accountType === 'b2b' && (
                <label
                  htmlFor="client-login-billed"
                  className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
                >
                  <input
                    id="client-login-billed"
                    type="checkbox"
                    checked={billedOrdersEnabled}
                    onChange={(e) => setBilledOrdersEnabled(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 cursor-pointer"
                  />
                  <span className="text-xs leading-snug text-slate-700">
                    <strong className="font-semibold text-slate-900 block">
                      Faturamento B2B habilitado
                    </strong>
                    Libera a forma de pagamento Faturado (Empresa) no chat.
                  </span>
                </label>
              )}
            </div>
          )}

          {error && (
            <p
              className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>
              {submitting
                ? 'Validando acesso...'
                : showFullRegistration
                ? 'Concluir cadastro e entrar'
                : 'Entrar no chat'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {!showFullRegistration && (
            <button
              type="button"
              onClick={() => setShowFullRegistration(true)}
              className="w-full text-center text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Primeiro acesso? Preencher cadastro completo
            </button>
          )}
        </form>

        {/* Quick demo client accounts */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="text-[11px] font-medium text-slate-500">
            Contas de teste cadastradas:
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleQuickDemoClient('b2c')}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
            >
              João Silva · CPF
            </button>
            <button
              type="button"
              onClick={() => handleQuickDemoClient('b2b')}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
            >
              Oficina Alfa · B2B
            </button>
          </div>
        </div>

        {/* Campaign origin simulation + Corporate /atendimento link */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSimulateOriginLink('whatsapp')}
              className="px-2.5 py-1 text-[11px] font-medium bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-md cursor-pointer"
            >
              Via WhatsApp
            </button>
            <button
              type="button"
              onClick={() => onSimulateOriginLink('instagram')}
              className="px-2.5 py-1 text-[11px] font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-md cursor-pointer"
            >
              Via Instagram
            </button>
          </div>

          <button
            type="button"
            onClick={onGoToAttendant}
            className="inline-flex items-center gap-1.5 font-semibold text-amber-800 hover:text-amber-900 hover:underline cursor-pointer"
          >
            <Headset className="w-3.5 h-3.5" />
            <span>Atendente (/atendimento)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
