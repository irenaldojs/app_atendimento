import React, { useState } from 'react';
import {
  CarFront,
  Plus,
  RotateCcw,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  ChatCategory,
  ChatConversation,
  ChatStatus,
  UserSession,
  Vehicle,
} from '../types/chat';

interface ContextDrawerProps {
  session: UserSession;
  activeChat: ChatConversation | null;
  vehicles: Vehicle[];
  onAddVehicle: (vehicle: Omit<Vehicle, 'id'>) => void;
  onAttachVehicleToChat: (vehicle: Vehicle) => void;
  onChangeChatStatus: (status: ChatStatus) => void;
  onChangeChatCategory: (category: ChatCategory) => void;
  onClearAllChats: () => void;
  onResetDemo: () => void;
  onCloseDrawer?: () => void;
}

const PROFILE_LABEL: Record<UserSession['profileType'], string> = {
  b2c: 'Cliente B2C',
  b2b: 'Oficina B2B',
  anon: 'Acesso sem login',
  attendant: 'Atendente da Filial',
};

const STATUS_OPTIONS: { value: ChatStatus; label: string }[] = [
  { value: 'bot', label: 'Fila · Somente bot' },
  { value: 'aguardando', label: 'Fila · Aguardando 1º contato' },
  { value: 'em_atendimento', label: 'Abertas · Em atendimento humano' },
  { value: 'aguardando_cliente', label: 'Aguardando · Decisão do cliente (15 min)' },
  { value: 'aguardando_pagamento', label: 'Aguardando · Pagamento' },
  { value: 'resolvido', label: 'Encerradas · Resolvido' },
  { value: 'fechado', label: 'Encerradas · Fechado' },
];

const CATEGORY_OPTIONS: { value: ChatCategory; label: string }[] = [
  { value: 'orcamento', label: 'Orçamento' },
  { value: 'fechar_pedido', label: 'Fechar pedido' },
  { value: 'pedido', label: 'Status do pedido' },
  { value: 'reclamacao', label: 'Reclamação / Garantia' },
  { value: 'informacoes', label: 'Dúvidas' },
  { value: 'cancelamento', label: 'Cancelamento' },
  { value: 'geral', label: 'Atendimento geral' },
];

export const ContextDrawer: React.FC<ContextDrawerProps> = ({
  session,
  activeChat,
  vehicles,
  onAddVehicle,
  onAttachVehicleToChat,
  onChangeChatStatus,
  onChangeChatCategory,
  onClearAllChats,
  onResetDemo,
  onCloseDrawer,
}) => {
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [plate, setPlate] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [engine, setEngine] = useState('');
  const [confirmAction, setConfirmAction] = useState<'clear' | 'demo' | null>(null);

  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand.trim() || !model.trim() || !year.trim()) return;
    onAddVehicle({
      plate: plate.trim() ? plate.trim().toUpperCase() : undefined,
      brand: brand.trim(),
      model: model.trim(),
      year: year.trim(),
      engine: engine.trim() || undefined,
    });
    setPlate('');
    setBrand('');
    setModel('');
    setYear('');
    setEngine('');
    setShowVehicleForm(false);
  };

  return (
    <div className="h-full flex flex-col bg-transparent overflow-y-auto">
      <div className="px-4 py-3 bg-white dark:bg-slate-900 border-b-2 border-slate-300 dark:border-slate-700/90 flex items-center justify-between gap-2 shrink-0">
        <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
          Detalhes do Atendimento
        </h2>
        {onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Fechar painel de detalhes"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-3 flex-1">
        {/* Session Profile Info */}
        <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 pb-2 border-b border-slate-200 dark:border-slate-800">
            <User className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Identificação</span>
          </div>
          <div className="space-y-1 text-sm">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              {session.name}
            </div>
            {session.companyName && (
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {session.companyName}
              </div>
            )}
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {PROFILE_LABEL[session.profileType]} · {session.contact}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5 pt-0.5">
              <Store className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
              <span>{session.branch}</span>
            </div>
          </div>
        </section>

        {/* Active Chat Status */}
        {activeChat && (
          <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 pb-2 border-b border-slate-200 dark:border-slate-800">
              Conversa selecionada
            </div>
            <div className="space-y-1.5">
              {(activeChat.companyName || activeChat.customerName) && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Cliente:{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {activeChat.companyName
                      ? activeChat.customerName
                        ? `${activeChat.companyName} (${activeChat.customerName})`
                        : activeChat.companyName
                      : activeChat.customerName}
                  </span>
                </div>
              )}
              {activeChat.customerPhone && (
                <div className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  Tel: {activeChat.customerPhone}
                </div>
              )}
              {activeChat.customerCity && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Cidade:{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {activeChat.customerCity}
                  </span>
                </div>
              )}
              {activeChat.origin && (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Origem: <span className="capitalize">{activeChat.origin}</span> ·{' '}
                  <span className="font-mono text-[11px]">{activeChat.uid}</span>
                </div>
              )}
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug pt-1">
                {activeChat.title}
              </div>
              {activeChat.vehicleLabel && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Veículo:{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {activeChat.vehicleLabel}
                  </span>
                </div>
              )}
              {(activeChat.deliveryAddress || activeChat.customerAddress) && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Entrega:{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {activeChat.deliveryAddress || activeChat.customerAddress}
                  </span>
                </div>
              )}
              {activeChat.paymentMethod && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Pagamento:{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {activeChat.paymentMethod === 'pix'
                      ? 'Pix'
                      : activeChat.paymentMethod === 'credito'
                      ? 'Cartão de crédito'
                      : activeChat.paymentMethod === 'faturado'
                      ? 'Faturado (Empresa)'
                      : 'Dinheiro'}
                  </span>
                </div>
              )}
              {activeChat.assignedAttendant && (
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Responsável:{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {activeChat.assignedAttendant}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div>
                <label
                  htmlFor="chat-category-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Tipo de atendimento
                </label>
                <select
                  id="chat-category-select"
                  value={activeChat.category}
                  onChange={(e) =>
                    onChangeChatCategory(e.target.value as ChatCategory)
                  }
                  className="w-full h-10 px-3 text-xs font-medium bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 shadow-2xs focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="chat-status-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Status da conversa
                </label>
                <select
                  id="chat-status-select"
                  value={activeChat.status}
                  onChange={(e) => onChangeChatStatus(e.target.value as ChatStatus)}
                  className="w-full h-10 px-3 text-xs font-medium bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 shadow-2xs focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>
        )}

        {/* Saved Garage */}
        {session.profileType !== 'anon' && (
          <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                <CarFront className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Garagem ({vehicles.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setShowVehicleForm((v) => !v)}
                className="text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showVehicleForm ? 'Cancelar' : 'Adicionar'}</span>
              </button>
            </div>

            {showVehicleForm && (
              <form
                onSubmit={handleSaveVehicle}
                className="p-3 bg-slate-100/80 dark:bg-slate-800/70 border border-slate-300 dark:border-slate-600 rounded-xl space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Placa (opcional)"
                    value={plate}
                    onChange={(e) => setPlate(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 font-mono uppercase focus:outline-none focus:border-slate-900 dark:focus:border-amber-400"
                  />
                  <input
                    type="text"
                    placeholder="Ano (2021)"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 tabular-nums focus:outline-none focus:border-slate-900 dark:focus:border-amber-400"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Marca (Fiat)"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-slate-900 dark:focus:border-amber-400"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Modelo (Argo)"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-slate-900 dark:focus:border-amber-400"
                    required
                  />
                </div>
                <input
                  type="text"
                  placeholder="Motorização (opcional, ex.: 1.3 Flex)"
                  value={engine}
                  onChange={(e) => setEngine(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-slate-900 dark:focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="w-full h-9 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 text-white dark:text-slate-950 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Salvar na garagem
                </button>
              </form>
            )}

            {vehicles.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum veículo cadastrado ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {vehicles.map((veh) => {
                  const isAttached = activeChat?.vehicleId === veh.id;
                  return (
                    <div
                      key={veh.id}
                      className="p-3 border border-slate-300 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {veh.brand} {veh.model}
                        </span>
                        {veh.plate && (
                          <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-amber-300 shrink-0 tabular-nums">
                            {veh.plate}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                        {veh.year}
                        {veh.engine ? ` · ${veh.engine}` : ''}
                      </div>
                      {activeChat && (
                        <button
                          type="button"
                          onClick={() => onAttachVehicleToChat(veh)}
                          disabled={isAttached}
                          className={`mt-1 w-full h-8 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                            isAttached
                              ? 'bg-[#0F172A] dark:bg-amber-400 text-white dark:text-slate-950 border-[#0F172A] dark:border-amber-400 cursor-default'
                              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {isAttached
                            ? 'Vinculado a esta conversa'
                            : 'Vincular a este chat'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* In-Memory Database Controls */}
        <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 pb-2 border-b border-slate-200 dark:border-slate-800">
            Banco em memória
          </div>
          {!confirmAction ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setConfirmAction('clear')}
                className="w-full h-9 px-3 border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/80 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar todas as conversas</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction('demo')}
                className="w-full h-9 px-3 border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Carregar conversas de exemplo</span>
              </button>
            </div>
          ) : (
            <div className="p-3 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl space-y-2.5">
              <p className="text-xs text-slate-700 dark:text-slate-200">
                {confirmAction === 'clear'
                  ? 'Apagar todas as conversas e pedidos da memória do servidor?'
                  : 'Substituir as conversas atuais pelos atendimentos de exemplo?'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (confirmAction === 'clear') {
                      onClearAllChats();
                    } else {
                      onResetDemo();
                    }
                    setConfirmAction(null);
                  }}
                  className="flex-1 h-8 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 text-white dark:text-slate-950 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="flex-1 h-8 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
