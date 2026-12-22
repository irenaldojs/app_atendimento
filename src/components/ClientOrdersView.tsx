import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileSpreadsheet,
  MapPin,
  MessageSquarePlus,
  Package,
  Plus,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  ORDER_PIPELINE_STAGES,
  STAGE_LABEL_MAP,
} from '../services/ordersApi';
import {
  ChatCategory,
  ChatMessage,
  OrderRecord,
  OrderStage,
  QuoteCardData,
} from '../types/chat';

export type OrderContextActionType =
  | 'compose'
  | 'duvida'
  | 'entrega'
  | 'cancelar'
  | 'garantia';

interface ClientOrdersViewProps {
  orders: OrderRecord[];
  chatMessages: ChatMessage[];
  onAttachOrderToChat: (
    order: OrderRecord,
    action: OrderContextActionType,
    category?: ChatCategory
  ) => void;
  onStartNewQuote: () => void;
  onCreateSampleOrder: () => Promise<void>;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStageIndex(stage: OrderStage): number {
  const idx = ORDER_PIPELINE_STAGES.findIndex((s) => s.id === stage);
  return idx >= 0 ? idx : 0;
}

function getPaymentLabel(order: OrderRecord): string {
  if (order.paymentMethod === 'pix') return 'Pix';
  if (order.paymentMethod === 'credito') return 'Cartão de crédito';
  if (order.paymentMethod === 'dinheiro') return 'Dinheiro';
  if (order.paymentMethod === 'faturado') return 'Faturado (Empresa)';
  return 'A definir';
}

function getPaymentStatusLabel(order: OrderRecord): string {
  if (order.paymentMethod === 'faturado') {
    return order.paymentStatus === 'pago'
      ? 'Faturado (liberado)'
      : 'Faturamento pendente';
  }
  if (order.paymentStatus === 'pago') return 'Pago';
  if (order.paymentReleased) return 'Liberado no chat';
  return 'Aguardando conferência';
}

export const ClientOrdersView: React.FC<ClientOrdersViewProps> = ({
  orders,
  chatMessages,
  onAttachOrderToChat,
  onStartNewQuote,
  onCreateSampleOrder,
}) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(
    null
  );
  const [creatingSample, setCreatingSample] = useState(false);

  const sortedOrders = useMemo(
    () =>
      [...orders].sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      ),
    [orders]
  );

  const counts = useMemo(() => {
    let active = 0;
    let done = 0;
    for (const o of sortedOrders) {
      if (o.stage === 'entregue' || o.stage === 'cancelado') {
        done += 1;
      } else {
        active += 1;
      }
    }
    return { all: sortedOrders.length, active, done };
  }, [sortedOrders]);

  const filteredOrders = useMemo(() => {
    if (filter === 'active') {
      return sortedOrders.filter(
        (o) => o.stage !== 'entregue' && o.stage !== 'cancelado'
      );
    }
    if (filter === 'done') {
      return sortedOrders.filter(
        (o) => o.stage === 'entregue' || o.stage === 'cancelado'
      );
    }
    return sortedOrders;
  }, [sortedOrders, filter]);

  const selectedOrder = useMemo(
    () =>
      selectedOrderCode
        ? sortedOrders.find((o) => o.orderCode === selectedOrderCode) ?? null
        : null,
    [sortedOrders, selectedOrderCode]
  );

  const matchedQuote = useMemo<QuoteCardData | null>(() => {
    if (!selectedOrder?.quoteNumber) return null;
    const msg = [...chatMessages]
      .reverse()
      .find(
        (m) =>
          m.quote &&
          m.quote.quoteNumber.toLowerCase() ===
            selectedOrder.quoteNumber!.toLowerCase()
      );
    return msg?.quote ?? null;
  }, [selectedOrder, chatMessages]);

  const handleCreateSample = async () => {
    if (creatingSample) return;
    setCreatingSample(true);
    try {
      await onCreateSampleOrder();
    } finally {
      setCreatingSample(false);
    }
  };

  // ==========================================================
  // ORDER DETAIL VIEW
  // ==========================================================
  if (selectedOrder) {
    const currentIdx = getStageIndex(selectedOrder.stage);
    const isCanceled = selectedOrder.stage === 'cancelado';
    const isDelivered = selectedOrder.stage === 'entregue';
    const isHumanInterventionNeeded =
      selectedOrder.requiresHumanIntervention &&
      !selectedOrder.humanInterventionResolved &&
      !isCanceled;
    const isAwaitingPayment =
      selectedOrder.stage === 'pagamento' &&
      selectedOrder.paymentReleased &&
      selectedOrder.paymentMethod !== 'dinheiro' &&
      selectedOrder.paymentMethod !== 'faturado' &&
      selectedOrder.paymentStatus !== 'pago';
    const orderItems =
      selectedOrder.items && selectedOrder.items.length > 0
        ? selectedOrder.items
        : matchedQuote?.items ?? [];

    return (
      <div className="w-full max-w-3xl flex-1 min-h-0 flex flex-col bg-white sm:border sm:border-slate-200 sm:rounded-2xl shadow-xs overflow-hidden">
        {/* Detail Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedOrderCode(null)}
              aria-label="Voltar para lista de pedidos"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <span className="font-mono tabular-nums">
                  {selectedOrder.orderCode}
                </span>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <span
                  className={
                    isCanceled
                      ? 'text-rose-700'
                      : isDelivered
                      ? 'text-emerald-700'
                      : isHumanInterventionNeeded || isAwaitingPayment
                      ? 'text-amber-700'
                      : 'text-slate-900'
                  }
                >
                  {STAGE_LABEL_MAP[selectedOrder.stage]}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Atualizado em {formatDateTime(selectedOrder.updatedAt)} ·{' '}
                {selectedOrder.currentSector}
              </div>
            </div>
          </div>

          <div className="font-mono text-sm sm:text-base font-bold text-slate-900 tabular-nums shrink-0">
            {formatBRL(selectedOrder.amount)}
          </div>
        </div>

        {/* Scrollable Details Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 chat-wallpaper">
          {/* Live alerts */}
          {selectedOrder.deliveryNearbyAt && !isDelivered && !isCanceled && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900">
              <Truck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Entrega próxima</div>
                <p className="text-emerald-800 mt-0.5">
                  O motorista sinalizou que seu pedido está chegando no endereço informado.
                </p>
              </div>
            </div>
          )}

          {isHumanInterventionNeeded && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-950">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Pendência em tratativa</div>
                <p className="text-amber-900 mt-0.5">
                  {selectedOrder.pendingReason ||
                    'Identificamos uma pendência na conferência. Fale com o atendente no chat para resolver rapidamente.'}
                </p>
              </div>
            </div>
          )}

          {isAwaitingPayment && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-xs text-amber-950">
              <CreditCard className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Pagamento liberado no chat</div>
                <p className="text-amber-900 mt-0.5">
                  Volte para a tela do chat para concluir o pagamento via{' '}
                  {getPaymentLabel(selectedOrder)} e liberar o despacho.
                </p>
              </div>
            </div>
          )}

          {/* 8-Stage Pipeline Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Andamento do pedido
              </h3>
              <span className="text-[11px] text-slate-500">
                Responsável: <strong className="text-slate-700">{selectedOrder.currentResponsible}</strong>
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
              {ORDER_PIPELINE_STAGES.map((stage, idx) => {
                const isCurrent = selectedOrder.stage === stage.id;
                const isCompleted =
                  !isCanceled &&
                  (isDelivered ? true : idx < currentIdx) &&
                  !(
                    stage.id === 'pendencias' &&
                    !isCurrent &&
                    !selectedOrder.timeline.some((e) => e.stage === 'pendencias')
                  );

                let barClass = 'bg-slate-200';
                let labelClass = 'text-slate-400';
                if (isCanceled && isCurrent) {
                  barClass = 'bg-rose-600';
                  labelClass = 'text-rose-700 font-semibold';
                } else if (isCurrent) {
                  barClass =
                    stage.id === 'pendencias'
                      ? 'bg-amber-500'
                      : stage.id === 'entregue'
                      ? 'bg-emerald-600'
                      : 'bg-slate-900';
                  labelClass =
                    stage.id === 'pendencias'
                      ? 'text-amber-800 font-semibold'
                      : stage.id === 'entregue'
                      ? 'text-emerald-800 font-semibold'
                      : 'text-slate-900 font-semibold';
                } else if (isCompleted) {
                  barClass = 'bg-emerald-500';
                  labelClass = 'text-emerald-700 font-medium';
                }

                return (
                  <div key={stage.id} className="min-w-0">
                    <div className={`h-1.5 rounded-full ${barClass} mb-1`} />
                    <div
                      className={`text-[10px] leading-tight truncate flex items-center gap-0.5 ${labelClass}`}
                      title={stage.label}
                    >
                      {isCompleted && !isCurrent && (
                        <Check className="w-2.5 h-2.5 shrink-0" />
                      )}
                      <span className="truncate">{stage.shortLabel}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Order Content: Status, Delivery Address, Payment & Parts */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-4 text-xs shadow-2xs">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <h3 className="font-semibold text-slate-900">Conteúdo do pedido</h3>
              <span
                className={`text-[11px] font-semibold ${
                  isCanceled
                    ? 'text-rose-700'
                    : isDelivered
                    ? 'text-emerald-700'
                    : isHumanInterventionNeeded || isAwaitingPayment
                    ? 'text-amber-700'
                    : 'text-slate-800'
                }`}
              >
                Status: {STAGE_LABEL_MAP[selectedOrder.stage]}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-600">
              <div className="space-y-0.5 sm:col-span-2">
                <div className="text-[11px] text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  <span>Endereço de entrega / retirada</span>
                </div>
                <div className="font-medium text-slate-900">
                  {selectedOrder.deliveryAddress}
                </div>
              </div>

              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-400 flex items-center gap-1">
                  <CreditCard className="w-3 h-3" />
                  <span>Forma de pagamento</span>
                </div>
                <div className="font-medium text-slate-900">
                  {getPaymentLabel(selectedOrder)}
                  <span className="text-slate-500 font-normal">
                    {' '}
                    · {getPaymentStatusLabel(selectedOrder)}
                  </span>
                </div>
              </div>

              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-400">Registrado em</div>
                <div className="font-mono text-slate-900 tabular-nums">
                  {formatDateTime(selectedOrder.createdAt)}
                </div>
              </div>

              {selectedOrder.quoteNumber && (
                <div className="space-y-0.5">
                  <div className="text-[11px] text-slate-400">Orçamento de origem</div>
                  <div className="font-mono font-medium text-slate-900">
                    {selectedOrder.quoteNumber}
                  </div>
                </div>
              )}

              {selectedOrder.trackingCode && (
                <div className="space-y-0.5">
                  <div className="text-[11px] text-slate-400">Código de rastreio</div>
                  <div className="font-mono font-medium text-slate-900">
                    {selectedOrder.trackingCode}
                  </div>
                </div>
              )}
            </div>

            {/* Parts & Values */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Peças do pedido
                  {orderItems.length > 0 ? ` (${orderItems.length})` : ''}
                </span>
                <span className="text-[11px] text-slate-400">Subtotal</span>
              </div>

              {orderItems.length > 0 ? (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {orderItems.map((item, index) => (
                    <div
                      key={`${item.code}-${index}`}
                      className="px-3 py-2.5 bg-slate-50/50 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-medium text-slate-900 leading-snug">
                          {item.description}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {item.code} · {item.brand} · {item.qty}×{' '}
                          {formatBRL(item.unitPrice)}
                        </div>
                      </div>
                      <div className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatBRL(item.qty * item.unitPrice)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-500">
                  Itens consolidados conforme orçamento aprovado no atendimento.
                </div>
              )}

              <div className="flex items-center justify-between pt-1.5 text-sm font-bold text-slate-900">
                <span>Total do pedido</span>
                <span className="font-mono tabular-nums">
                  {formatBRL(selectedOrder.amount)}
                </span>
              </div>
            </div>
          </section>

          {/* Timeline */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
            <h3 className="text-xs font-semibold text-slate-900">
              Histórico de atualizações ({selectedOrder.timeline.length})
            </h3>
            <ol className="space-y-3">
              {[...selectedOrder.timeline].reverse().map((evt, idx) => (
                <li
                  key={evt.id}
                  className="flex items-start gap-3 text-xs"
                >
                  <div
                    className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                      idx === 0
                        ? evt.stage === 'cancelado'
                          ? 'bg-rose-600'
                          : evt.stage === 'entregue'
                          ? 'bg-emerald-600'
                          : 'bg-slate-900'
                        : 'bg-slate-300'
                    }`}
                  />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {STAGE_LABEL_MAP[evt.stage]} · {evt.sector}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                        {formatDateTime(evt.timestamp)}
                      </span>
                    </div>
                    {evt.note && (
                      <p className="text-slate-600 leading-relaxed">{evt.note}</p>
                    )}
                    <div className="text-[11px] text-slate-400">
                      Operador: {evt.operator}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Scrollable Add-Context-to-Chat Action Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900">
                Adicionar este pedido ao chat para o atendente
              </div>
              <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                {selectedOrder.orderCode}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onAttachOrderToChat(selectedOrder, 'compose', 'pedido')
                }
                className="min-h-[40px] px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4 shrink-0" />
                <span>Anexar no chat e digitar</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onAttachOrderToChat(selectedOrder, 'duvida', 'pedido')
                }
                className="min-h-[40px] px-3 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>Tirar dúvida no chat</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onAttachOrderToChat(selectedOrder, 'entrega', 'pedido')
                }
                className="min-h-[38px] px-3 py-2 bg-white hover:bg-sky-50 border border-slate-200 text-slate-800 text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>Falar sobre entrega / prazo</span>
              </button>

              {isDelivered ? (
                <button
                  type="button"
                  onClick={() =>
                    onAttachOrderToChat(selectedOrder, 'garantia', 'reclamacao')
                  }
                  className="min-h-[38px] px-3 py-2 bg-white hover:bg-orange-50 border border-orange-200 text-orange-800 text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                  <span>Garantia / problema na peça</span>
                </button>
              ) : !isCanceled ? (
                <button
                  type="button"
                  onClick={() =>
                    onAttachOrderToChat(selectedOrder, 'cancelar', 'cancelamento')
                  }
                  className="min-h-[38px] px-3 py-2 bg-white hover:bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span>Alteração ou cancelamento</span>
                </button>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // ==========================================================
  // ORDERS LIST VIEW
  // ==========================================================
  return (
    <div className="w-full max-w-3xl flex-1 min-h-0 flex flex-col bg-white sm:border sm:border-slate-200 sm:rounded-2xl shadow-xs overflow-hidden">
      {/* Orders Header & Filter Bar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-bold text-slate-900">
              Meus Pedidos
            </h1>
            <p className="text-[11px] text-slate-500">
              Acompanhe o status em tempo real ou envie o pedido como contexto no chat.
            </p>
          </div>
          <button
            type="button"
            disabled={creatingSample}
            onClick={() => void handleCreateSample()}
            title="Registra um pedido simulado neste atendimento para testar a tela"
            className="min-h-[36px] px-3 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{creatingSample ? 'Criando...' : 'Pedido teste'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              { id: 'all', label: 'Todos', count: counts.all },
              { id: 'active', label: 'Em andamento', count: counts.active },
              { id: 'done', label: 'Finalizados', count: counts.done },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Orders List */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 chat-wallpaper">
        {filteredOrders.length === 0 ? (
          <div className="my-4 py-10 px-5 text-center max-w-sm mx-auto space-y-4 bg-white/95 border border-slate-200 rounded-2xl shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center mx-auto">
              <Package className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-slate-900">
                {sortedOrders.length === 0
                  ? 'Nenhum pedido registrado ainda'
                  : 'Nenhum pedido nesta aba'}
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                {sortedOrders.length === 0
                  ? 'Feche um orçamento no chat ou crie um pedido de teste para acompanhar todas as etapas por aqui.'
                  : 'Troque o filtro acima para visualizar os demais pedidos.'}
              </p>
            </div>
            {sortedOrders.length === 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onStartNewQuote}
                  className="w-full sm:w-auto min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Novo orçamento no chat</span>
                </button>
                <button
                  type="button"
                  disabled={creatingSample}
                  onClick={() => void handleCreateSample()}
                  className="w-full sm:w-auto min-h-[40px] px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creatingSample ? 'Criando...' : 'Criar pedido teste'}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          filteredOrders.map((order) => {
            const currentIdx = getStageIndex(order.stage);
            const isCanceled = order.stage === 'cancelado';
            const isDelivered = order.stage === 'entregue';
            const isHumanInterventionNeeded =
              order.requiresHumanIntervention &&
              !order.humanInterventionResolved &&
              !isCanceled;
            const isAwaitingPayment =
              order.stage === 'pagamento' &&
              order.paymentReleased &&
              order.paymentMethod !== 'dinheiro' &&
              order.paymentMethod !== 'faturado' &&
              order.paymentStatus !== 'pago';

            return (
              <article
                key={order.orderCode}
                className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3 hover:border-slate-300 transition-colors"
              >
                {/* Row 1: Order Code + Stage + Amount */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap text-sm">
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {order.orderCode}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          isCanceled
                            ? 'text-rose-700'
                            : isDelivered
                            ? 'text-emerald-700'
                            : isHumanInterventionNeeded || isAwaitingPayment
                            ? 'text-amber-700'
                            : 'text-slate-800'
                        }`}
                      >
                        {STAGE_LABEL_MAP[order.stage]}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {formatDateTime(order.createdAt)} · {getPaymentLabel(order)} ({getPaymentStatusLabel(order)})
                      {order.quoteNumber ? ` · ${order.quoteNumber}` : ''}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatBRL(order.amount)}
                  </div>
                </div>

                {/* Compact 8-Stage Progress Track */}
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-1">
                  {ORDER_PIPELINE_STAGES.map((stage, idx) => {
                    const isCurrent = order.stage === stage.id;
                    const isCompleted =
                      !isCanceled &&
                      (isDelivered ? true : idx < currentIdx) &&
                      !(
                        stage.id === 'pendencias' &&
                        !isCurrent &&
                        !order.timeline.some((e) => e.stage === 'pendencias')
                      );

                    let barClass = 'bg-slate-200';
                    let labelClass = 'text-slate-400';
                    if (isCanceled && isCurrent) {
                      barClass = 'bg-rose-600';
                      labelClass = 'text-rose-700 font-semibold';
                    } else if (isCurrent) {
                      barClass =
                        stage.id === 'pendencias'
                          ? 'bg-amber-500'
                          : stage.id === 'entregue'
                          ? 'bg-emerald-600'
                          : 'bg-slate-900';
                      labelClass =
                        stage.id === 'pendencias'
                          ? 'text-amber-800 font-semibold'
                          : stage.id === 'entregue'
                          ? 'text-emerald-800 font-semibold'
                          : 'text-slate-900 font-semibold';
                    } else if (isCompleted) {
                      barClass = 'bg-emerald-500';
                      labelClass = 'text-emerald-700 font-medium';
                    }

                    return (
                      <div key={stage.id} className="min-w-0">
                        <div className={`h-1.5 rounded-full ${barClass} mb-1`} />
                        <div
                          className={`text-[10px] leading-tight truncate ${labelClass}`}
                        >
                          {stage.shortLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Address & Contextual Status Notice */}
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{order.deliveryAddress}</span>
                </div>

                {order.deliveryNearbyAt && !isDelivered && !isCanceled && (
                  <div className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span>Entrega próxima — fique atento ao entregador.</span>
                  </div>
                )}

                {isHumanInterventionNeeded && (
                  <div className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {order.pendingReason || 'Pendência identificada — fale com o atendente.'}
                    </span>
                  </div>
                )}

                {isDelivered && (
                  <div className="text-[11px] font-medium text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Pedido entregue.</span>
                  </div>
                )}

                {/* Card Actions */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedOrderCode(order.orderCode)}
                    className="flex-1 min-h-[38px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Ver detalhes</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAttachOrderToChat(order, 'compose', 'pedido')
                    }
                    className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Levar ao chat</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
