import React, { useState } from 'react';
import { Building2, Headset, MapPin, Phone, User, X } from 'lucide-react';
import {
  BRANCHES,
  formatPhoneDisplay,
  generateUidFromPhone,
  normalizePhone,
} from '../services/storage';
import { EntryOrigin, UserSession } from '../types/chat';

interface ClientLoginModalProps {
  initialSession: UserSession | null;
  entryOrigin: EntryOrigin;
  onClose: () => void;
  onConfirmLogin: (session: UserSession) => void;
}

export const ClientLoginModal: React.FC<ClientLoginModalProps> = ({
  initialSession,
  entryOrigin,
  onClose,
  onConfirmLogin,
}) => {
  const [accountType, setAccountType] = useState<'b2c' | 'b2b'>(
    initialSession?.profileType === 'b2b' ? 'b2b' : 'b2c'
  );
  const [name, setName] = useState(
    initialSession && !initialSession.isAnonymous ? initialSession.name : ''
  );
  const [phone, setPhone] = useState(initialSession?.contact ?? '');
  const [city, setCity] = useState(initialSession?.city ?? 'São Paulo - SP');
  const [address, setAddress] = useState(initialSession?.address ?? '');
  const [companyName, setCompanyName] = useState(
    initialSession?.companyName ?? ''
  );
  const [billedOrdersEnabled, setBilledOrdersEnabled] = useState<boolean>(
    Boolean(initialSession?.billedOrdersEnabled)
  );
  const [branch, setBranch] = useState(initialSession?.branch ?? BRANCHES[0]);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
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

    const formattedPhone = formatPhoneDisplay(phone);
    const uid = generateUidFromPhone(formattedPhone);

    onConfirmLogin({
      id: uid,
      uid,
      name: name.trim(),
      contact: formattedPhone,
      city: city.trim(),
      address: address.trim(),
      companyName: accountType === 'b2b' ? companyName.trim() : undefined,
      billedOrdersEnabled: accountType === 'b2b' ? billedOrdersEnabled : false,
      profileType: accountType,
      isAnonymous: false,
      origin: initialSession?.origin ?? entryOrigin,
      branch,
      loggedInAt: new Date().toISOString(),
    });
  };

  const handleQuickPreset = (preset: 'b2c' | 'b2b' | 'attendant') => {
    if (preset === 'attendant') {
      onConfirmLogin({
        id: 'uid_atendente_11999990001',
        uid: 'uid_atendente_11999990001',
        name: 'Marcos Oliveira',
        contact: '(11) 99999-0001',
        profileType: 'attendant',
        isAnonymous: false,
        origin: 'direto',
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      });
      return;
    }
    if (preset === 'b2c') {
      const uid = generateUidFromPhone('11987654321');
      onConfirmLogin({
        id: uid,
        uid,
        name: 'João Silva',
        contact: '(11) 98765-4321',
        city: 'São Paulo - SP',
        address: 'Rua das Oficinas, 420 - Mooca, São Paulo - SP',
        profileType: 'b2c',
        isAnonymous: false,
        origin: initialSession?.origin ?? entryOrigin,
        branch: BRANCHES[0],
        loggedInAt: new Date().toISOString(),
      });
    } else {
      const uid = generateUidFromPhone('11977665544');
      onConfirmLogin({
        id: uid,
        uid,
        name: 'Carlos Mendes',
        contact: '(11) 97766-5544',
        city: 'Campinas - SP',
        address: 'Av. Brasil, 1850 - Jardim Chapadão, Campinas - SP',
        companyName: 'Oficina Mecânica Alfa',
        billedOrdersEnabled: true,
        profileType: 'b2b',
        isAnonymous: false,
        origin: initialSession?.origin ?? entryOrigin,
        branch: BRANCHES[2],
        loggedInAt: new Date().toISOString(),
      });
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
              Entrar ou completar cadastro
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Se já tiver chat pelo telefone, você volta direto para ele.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de login"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAccountType('b2c')}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                accountType === 'b2c'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Cliente</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountType('b2b')}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                accountType === 'b2b'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Oficina B2B</span>
            </button>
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

              <label
                htmlFor="modal-billed-enabled"
                className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
              >
                <input
                  id="modal-billed-enabled"
                  type="checkbox"
                  checked={billedOrdersEnabled}
                  onChange={(e) => setBilledOrdersEnabled(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
                />
                <span className="text-xs leading-snug text-slate-700">
                  <strong className="font-semibold text-slate-900 block">
                    Pedido faturado previamente habilitado
                  </strong>
                  Libera a opção <strong>Faturado (Empresa)</strong> no fechamento de pedidos no chat.
                </span>
              </label>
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
            <p className="text-xs font-medium text-red-600" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
          >
            Salvar e entrar no chat
          </button>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-[11px] font-medium text-slate-500">
              Acessar conta de exemplo com cadastro e endereço:
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleQuickPreset('b2c')}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
              >
                João Silva · SP
              </button>
              <button
                type="button"
                onClick={() => handleQuickPreset('b2b')}
                className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-800 cursor-pointer"
              >
                Oficina Alfa · Faturado
              </button>
              <button
                type="button"
                onClick={() => handleQuickPreset('attendant')}
                className="col-span-2 min-h-[38px] px-3 py-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg text-amber-900 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Headset className="w-3.5 h-3.5" />
                <span>Atendente (Funcionário) → #atendente</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
