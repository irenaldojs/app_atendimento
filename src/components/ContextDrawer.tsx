import React, { useState } from 'react';
import {
  CarFront,
  Plus,
  RotateCcw,
  Store,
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
  onResetDemo,
  onCloseDrawer,
}) => {
  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [plate, setPlate] = useState('');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [engine, setEngine] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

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
    <div className="h-full flex flex-col bg-white overflow-y-auto">
      <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <h2 className="font-display text-sm font-semibold text-slate-900">
          Detalhes do Atendimento
        </h2>
        {onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            aria-label="Fechar painel de detalhes"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-6 flex-1">
        {/* Session Profile Info */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <User className="w-3.5 h-3.5" />
            <span>Identificação</span>
          </div>
          <div className="space-y-1 text-sm">
            <div className="font-semibold text-slate-900">{session.name}</div>
            {session.companyName && (
              <div className="text-xs font-medium text-slate-700">
                {session.companyName}
              </div>
            )}
            <div className="text-xs text-slate-500">
              {PROFILE_LABEL[session.profileType]} · {session.contact}
            </div>
            <div className="text-xs text-slate-500 flex items-center gap-1.5 pt-0.5">
              <Store className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>{session.branch}</span>
            </div>
          </div>
        </section>

        {/* Active Chat Status */}
        {activeChat && (
          <section className="pt-5 border-t border-slate-200 space-y-3">
            <div className="text-xs font-semibold text-slate-500">
              Conversa selecionada
            </div>
            <div className="space-y-1.5">
              {(activeChat.companyName || activeChat.customerName) && (
                <div className="text-xs text-slate-600">
                  Cliente:{' '}
                  <span className="font-semibold text-slate-900">
                    {activeChat.companyName
                      ? activeChat.customerName
                        ? `${activeChat.companyName} (${activeChat.customerName})`
                        : activeChat.companyName
                      : activeChat.customerName}
                  </span>
                </div>
              )}
              {activeChat.customerPhone && (
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  Tel: {activeChat.customerPhone}
                </div>
              )}
              {activeChat.customerCity && (
                <div className="text-xs text-slate-600">
                  Cidade: <span className="font-medium">{activeChat.customerCity}</span>
                </div>
              )}
              {activeChat.origin && (
                <div className="text-xs text-slate-500">
                  Origem: <span className="capitalize">{activeChat.origin}</span> ·{' '}
                  <span className="font-mono text-[11px]">{activeChat.uid}</span>
                </div>
              )}
              <div className="text-sm font-medium text-slate-900 leading-snug pt-1">
                {activeChat.title}
              </div>
              {activeChat.vehicleLabel && (
                <div className="text-xs text-slate-600">
                  Veículo: <span className="font-medium">{activeChat.vehicleLabel}</span>
                </div>
              )}
              {(activeChat.deliveryAddress || activeChat.customerAddress) && (
                <div className="text-xs text-slate-600">
                  Entrega:{' '}
                  <span className="font-medium">
                    {activeChat.deliveryAddress || activeChat.customerAddress}
                  </span>
                </div>
              )}
              {activeChat.paymentMethod && (
                <div className="text-xs text-slate-600">
                  Pagamento:{' '}
                  <span className="font-medium">
                    {activeChat.paymentMethod === 'pix'
                      ? 'Pix'
                      : activeChat.paymentMethod === 'credito'
                      ? 'Cartão de crédito'
                      : 'Dinheiro'}
                  </span>
                </div>
              )}
              {activeChat.assignedAttendant && (
                <div className="text-xs text-slate-600">
                  Responsável:{' '}
                  <span className="font-medium">{activeChat.assignedAttendant}</span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="chat-category-select"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Tipo de atendimento
                </label>
                <select
                  id="chat-category-select"
                  value={activeChat.category}
                  onChange={(e) =>
                    onChangeChatCategory(e.target.value as ChatCategory)
                  }
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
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
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Status da conversa
                </label>
                <select
                  id="chat-status-select"
                  value={activeChat.status}
                  onChange={(e) => onChangeChatStatus(e.target.value as ChatStatus)}
                  className="w-full h-10 px-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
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
          <section className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                <CarFront className="w-3.5 h-3.5" />
                <span>Garagem ({vehicles.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setShowVehicleForm((v) => !v)}
                className="text-xs font-medium text-slate-700 hover:text-slate-900 flex items-center gap-1 px-2 py-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showVehicleForm ? 'Cancelar' : 'Adicionar'}</span>
              </button>
            </div>

            {showVehicleForm && (
              <form
                onSubmit={handleSaveVehicle}
                className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Placa (opcional)"
                    value={plate}
                    onChange={(e) => setPlate(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                  />
                  <input
                    type="text"
                    placeholder="Ano (2021)"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Marca (Fiat)"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Modelo (Argo)"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <input
                  type="text"
                  placeholder="Motorização (opcional, ex.: 1.3 Flex)"
                  value={engine}
                  onChange={(e) => setEngine(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  className="w-full h-9 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Salvar na garagem
                </button>
              </form>
            )}

            {vehicles.length === 0 ? (
              <p className="text-xs text-slate-500">
                Nenhum veículo cadastrado ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {vehicles.map((veh) => {
                  const isAttached = activeChat?.vehicleId === veh.id;
                  return (
                    <div
                      key={veh.id}
                      className="p-3 border border-slate-200 rounded-xl bg-slate-50/70 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {veh.brand} {veh.model}
                        </span>
                        {veh.plate && (
                          <span className="font-mono text-[11px] font-medium text-slate-700 shrink-0 tabular-nums">
                            {veh.plate}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {veh.year}
                        {veh.engine ? ` · ${veh.engine}` : ''}
                      </div>
                      {activeChat && (
                        <button
                          type="button"
                          onClick={() => onAttachVehicleToChat(veh)}
                          disabled={isAttached}
                          className={`mt-1 w-full h-8 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                            isAttached
                              ? 'bg-slate-900 text-white border-slate-900 cursor-default'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {isAttached ? 'Vinculado a esta conversa' : 'Vincular a este chat'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Reset Demo Data */}
        <section className="pt-5 border-t border-slate-200 space-y-2">
          <div className="text-xs font-semibold text-slate-500">
            Dados de demonstração
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full h-9 px-3 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar conversas iniciais</span>
            </button>
          ) : (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <p className="text-xs text-slate-600">
                Substituir histórico atual pelos chats de exemplo?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemo();
                    setConfirmReset(false);
                  }}
                  className="flex-1 h-8 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="flex-1 h-8 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-lg cursor-pointer"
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
