import React, { useState } from 'react';
import {
  Building2,
  FileBadge2,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  profileToUserSession,
  updateOwnClientProfile,
} from '../services/firebaseAuthService';
import {
  BRANCHES,
  formatCnpjInput,
  formatCpfInput,
  normalizeDocument,
  normalizePhone,
} from '../services/storage';
import type { EntryOrigin, UserSession } from '../types/chat';

interface ClientLoginModalProps {
  initialSession: UserSession | null;
  entryOrigin: EntryOrigin;
  onClose: () => void;
  onConfirmLogin: (session: UserSession) => void;
}

export const ClientLoginModal: React.FC<ClientLoginModalProps> = ({
  initialSession,
  onClose,
  onConfirmLogin,
}) => {
  const [accountType, setAccountType] = useState<'b2c' | 'b2b'>(
    initialSession?.profileType === 'b2b' ? 'b2b' : 'b2c'
  );
  const [documentInput, setDocumentInput] = useState(
    initialSession?.document ?? ''
  );
  const [name, setName] = useState(
    initialSession && !initialSession.isAnonymous ? initialSession.name : ''
  );
  const [phone, setPhone] = useState(
    initialSession?.contact && !initialSession.contact.includes('@')
      ? initialSession.contact
      : ''
  );
  const [city, setCity] = useState(initialSession?.city ?? 'São Paulo - SP');
  const [address, setAddress] = useState(initialSession?.address ?? '');
  const [companyName, setCompanyName] = useState(
    initialSession?.companyName ?? ''
  );
  const [branch, setBranch] = useState(initialSession?.branch ?? BRANCHES[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleDocumentChange = (raw: string) => {
    const formatted =
      accountType === 'b2b' ? formatCnpjInput(raw) : formatCpfInput(raw);
    setDocumentInput(formatted);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialSession?.uid) {
      setError('Faça login primeiro para atualizar seu cadastro.');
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

    const digits = normalizePhone(phone);
    if (digits.length < 10) {
      setError('Informe um telefone com DDD válido (mínimo 10 dígitos).');
      return;
    }
    if (!name.trim()) {
      setError('Informe seu nome para identificar seu atendimento.');
      return;
    }
    if (!city.trim()) {
      setError('Informe sua cidade.');
      return;
    }
    if (!address.trim()) {
      setError('Informe o endereço completo para entregas.');
      return;
    }
    if (accountType === 'b2b' && !companyName.trim()) {
      setError('Informe o nome da oficina ou empresa.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const updatedProfile = await updateOwnClientProfile(initialSession.uid, {
        name: name.trim(),
        phone: phone.trim(),
        document: documentInput.trim(),
        documentType: accountType === 'b2b' ? 'cnpj' : 'cpf',
        accountType,
        city: city.trim(),
        address: address.trim(),
        companyName: accountType === 'b2b' ? companyName.trim() : undefined,
        branch,
      });
      onConfirmLogin(profileToUserSession(updatedProfile));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar os dados do cliente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Cadastro do cliente (CPF ou B2B)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Complete ou atualize seus dados de contato e endereço de entrega.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de cadastro"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setAccountType('b2c');
                setDocumentInput('');
              }}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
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
              onClick={() => {
                setAccountType('b2b');
                setDocumentInput('');
              }}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                accountType === 'b2b'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Oficina B2B · CNPJ</span>
            </button>
          </div>

          <div>
            <label
              htmlFor="modal-document"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              {accountType === 'b2b' ? 'CNPJ (obrigatório)' : 'CPF (obrigatório)'}
            </label>
            <div className="relative">
              <FileBadge2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-document"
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
                className="w-full h-11 pl-9 pr-3 text-sm font-mono bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="modal-phone"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Telefone / WhatsApp (obrigatório)
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-phone"
                type="tel"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setError('');
                }}
                placeholder="(11) 98765-4321"
                className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="modal-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Nome completo
              </label>
              <input
                id="modal-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                placeholder="Ex.: João Silva"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>

            <div>
              <label
                htmlFor="modal-city"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Cidade
              </label>
              <input
                id="modal-city"
                type="text"
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setError('');
                }}
                placeholder="Ex.: São Paulo - SP"
                className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="modal-address"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Endereço de entrega cadastrado
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="modal-address"
                type="text"
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setError('');
                }}
                placeholder="Rua, número, bairro"
                className="w-full h-11 pl-9 pr-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                required
              />
            </div>
          </div>

          {accountType === 'b2b' && (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="modal-company"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nome da oficina / empresa
                </label>
                <input
                  id="modal-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex.: Oficina Mecânica Alfa"
                  className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  required
                />
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-semibold text-slate-900 block">
                    Faturamento B2B:{' '}
                    {initialSession?.billedOrdersEnabled
                      ? 'Habilitado'
                      : 'Aguardando aprovação'}
                  </strong>
                  <span>
                    A liberação da modalidade Faturado (Empresa) é controlada
                    pelo administrador da loja.
                  </span>
                </div>
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="modal-branch"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Filial preferida
            </label>
            <select
              id="modal-branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full h-11 px-3 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              {BRANCHES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-11 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {submitting ? 'Salvando no Firebase...' : 'Salvar e continuar no chat'}
          </button>
        </form>
      </div>
    </div>
  );
};
