import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  CreditCard,
  PackageOpen,
  Play,
  PlusCircle,
  Send,
  ShieldAlert,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  ORDER_PIPELINE_STAGES,
  OrderStepAction,
  runOrderStepAction,
  runPrePaymentAuto,
  sendSectorWebhook,
  STAGE_LABEL_MAP,
  transitionOrder,
} from '../services/ordersApi';
import {
  ActorRole,
  ChatConversation,
  OrderRecord,
  OrderStage,
} from '../types/chat';

interface OrderWorkflowPanelProps {
  activeChat: ChatConversation | null;
  order: OrderRecord | null;
  orders?: OrderRecord[];
  onSelectOrder?: (orderCode: string) => void;
  attendantName: string;
  onCreateOrderForChat: () => Promise<void>;
  onOrderUpdated: (order: OrderRecord) => void;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface SectorActionDef {
  id: string;
  stage: OrderStage;
  label: string;
  sector: string;
  defaultOperator: string;
  actorRole: ActorRole;
  defaultNote: string;
  pendencyOutcome?: 'sem_pendencia' | 'com_problema';
  requiresHumanIntervention?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const EXTERNAL_SECTOR_ACTIONS: SectorActionDef[] = [
  {
    id: 'sec-separar',
    stage: 'separar',
    label: 'Estoque: Separar peças',
    sector: 'Estoque · WMS',
    defaultOperator: 'API Estoque (WMS)',
    actorRole: 'estoque',
    defaultNote:
      'Itens localizados na prateleira e encaminhados para conferência.',
    icon: Boxes,
  },
  {
    id: 'sec-conferencia',
    stage: 'conferencia',
    label: 'Conferência: Conferir itens',
    sector: 'Conferência · Balcão',
    defaultOperator: 'Conferente Juliano',
    actorRole: 'conferencia',
    defaultNote: 'Conferência física de código, marca e aplicação concluída.',
    icon: ClipboardCheck,
  },
  {
    id: 'sec-pendencia-ok',
    stage: 'pendencias',
    label: 'Pendências: Sem problema (libera pagamento)',
    sector: 'Pendências · Verificação',
    defaultOperator: 'Sistema RotaPeças (Automático)',
    actorRole: 'conferencia',
    pendencyOutcome: 'sem_pendencia',
    requiresHumanIntervention: false,
    defaultNote:
      'Nenhum problema encontrado na conferência. Pagamento liberado automaticamente ao cliente no chat.',
    icon: CheckCircle2,
  },
  {
    id: 'sec-pendencia-erro',
    stage: 'pendencias',
    label: 'Pendências: Com problema (intervenção humana)',
    sector: 'Pendências · Estoque',
    defaultOperator: 'Conferente Juliano',
    actorRole: 'conferencia',
    pendencyOutcome: 'com_problema',
    requiresHumanIntervention: true,
    defaultNote:
      'Divergência de aplicação ou falta parcial no estoque. Intervenção humana do atendente necessária antes do pagamento.',
    icon: AlertTriangle,
  },
  {
    id: 'sec-pagamento',
    stage: 'pagamento',
    label: 'Financeiro: Liberar pagamento',
    sector: 'Financeiro · API',
    defaultOperator: 'Sistema Financeiro',
    actorRole: 'financeiro',
    defaultNote:
      'Conferência e pendências aprovadas. Cobrança liberada para confirmação de pagamento.',
    icon: CreditCard,
  },
  {
    id: 'sec-despacho',
    stage: 'despacho',
    label: 'Expedição: Emitir NF e despachar',
    sector: 'Expedição · NF-e',
    defaultOperator: 'API Expedição',
    actorRole: 'expedicao',
    defaultNote: 'NF-e emitida e volume lacrado na doca de saída.',
    icon: PackageOpen,
  },
  {
    id: 'sec-rota',
    stage: 'rota',
    label: 'Motorista: Sair para entrega',
    sector: 'Logística · Motorista',
    defaultOperator: 'Rafael (Motoboy Express)',
    actorRole: 'motorista',
    defaultNote:
      'Pedido coletado pelo entregador e em rota para o endereço do cliente.',
    icon: Truck,
  },
  {
    id: 'sec-entregue',
    stage: 'entregue',
    label: 'Motorista: Confirmar entregue',
    sector: 'Entrega Concluída',
    defaultOperator: 'Rafael (Motoboy Express)',
    actorRole: 'motorista',
    defaultNote: 'Entrega recebida e assinada pelo destinatário.',
    icon: CheckCircle2,
  },
];

export const OrderWorkflowPanel: React.FC<OrderWorkflowPanelProps> = ({
  activeChat,
  order,
  orders = [],
  onSelectOrder,
  attendantName,
  onCreateOrderForChat,
  onOrderUpdated,
}) => {
  const [operatorInput, setOperatorInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [showWebhookDocs, setShowWebhookDocs] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  if (!activeChat) {
    return (
      <div className="p-3.5">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-600 dark:text-slate-400 shadow-2xs">
          Selecione um atendimento para gerenciar o fluxo do pedido.
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
        <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-3">
          <div className="space-y-1">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Fluxo do Pedido (8 etapas)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Este atendimento ainda não possui um pedido aberto. Antes do
              pagamento, todo pedido passa por Separar, Conferir e Ver
              Pendências.
            </p>
          </div>

          <button
            type="button"
            disabled={creating}
            onClick={async () => {
              setCreating(true);
              try {
                await onCreateOrderForChat();
              } finally {
                setCreating(false);
              }
            }}
            className="w-full min-h-[42px] px-4 py-2 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:bg-slate-400 dark:disabled:bg-slate-700 text-white dark:text-slate-950 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>
              {creating ? 'Abrindo pedido...' : 'Abrir pedido em Fechar pedido'}
            </span>
          </button>
        </div>

        <div className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Etapas configuradas na API
          </div>
          <ol className="divide-y divide-slate-200 dark:divide-slate-800 text-xs text-slate-700 dark:text-slate-300">
            {ORDER_PIPELINE_STAGES.map((st, idx) => (
              <li
                key={st.id}
                className="py-1.5 flex items-center justify-between gap-2"
              >
                <span className="font-medium">
                  <span className="font-mono text-slate-500 dark:text-slate-400 mr-1 tabular-nums">
                    {idx + 1}.
                  </span>
                  {st.label}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {st.ownerLabel}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  const isCanceled = order.stage === 'cancelado';
  const isPostPaymentReady =
    order.paymentReleased &&
    (order.paymentMethod === 'dinheiro' ||
      order.paymentMethod === 'faturado' ||
      order.paymentStatus === 'pago');

  const isActionDisabled = (action: SectorActionDef): boolean => {
    if (submitting || isCanceled) return true;
    if (action.stage === 'conferencia') return !order.hasSeparated;
    if (action.stage === 'pendencias')
      return !order.hasSeparated || !order.hasConferred;
    if (action.stage === 'pagamento')
      return (
        !order.hasSeparated ||
        !order.hasConferred ||
        !order.pendencyChecked ||
        (order.requiresHumanIntervention && !order.humanInterventionResolved)
      );
    if (
      action.stage === 'despacho' ||
      action.stage === 'rota' ||
      action.stage === 'entregue'
    ) {
      return !isPostPaymentReady;
    }
    return false;
  };

  const runAttendantTransition = async (
    stage: OrderStage,
    defaultNote: string,
    extra?: {
      paymentStatus?: 'pendente' | 'aguardando' | 'pago';
      pendencyOutcome?: 'sem_pendencia' | 'com_problema';
      requiresHumanIntervention?: boolean;
    }
  ) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await transitionOrder(order.orderCode, {
        stage,
        sector: 'Comercial · Chat',
        operator: operatorInput.trim() || attendantName,
        actorRole: 'atendente',
        source: 'chat_atendente',
        note: noteInput.trim() || defaultNote,
        paymentStatus: extra?.paymentStatus,
        pendencyOutcome: extra?.pendencyOutcome,
        requiresHumanIntervention: extra?.requiresHumanIntervention,
      });
      onOrderUpdated(res.order);
      setNoteInput('');
      setConfirmCancel(false);
      setFeedback({
        type: 'ok',
        text: `Atendente atualizou ${order.orderCode} para ${STAGE_LABEL_MAP[res.order.stage]}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao atualizar etapa.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const runExternalSectorWebhook = async (action: SectorActionDef) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await sendSectorWebhook({
        orderCode: order.orderCode,
        stage: action.stage,
        sector: action.sector,
        operator: operatorInput.trim() || action.defaultOperator,
        actorRole: action.actorRole,
        note: noteInput.trim() || action.defaultNote,
        pendencyOutcome: action.pendencyOutcome,
        requiresHumanIntervention: action.requiresHumanIntervention,
        paymentStatus:
          action.stage === 'pagamento' &&
          (order.paymentMethod === 'dinheiro' ||
            order.paymentMethod === 'faturado')
            ? 'pago'
            : undefined,
      });
      onOrderUpdated(res.order);
      setNoteInput('');
      setFeedback({
        type: 'ok',
        text: `API ${action.sector} moveu ${order.orderCode} para ${STAGE_LABEL_MAP[res.order.stage]}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao disparar webhook do setor.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAutoPrePayment = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await runPrePaymentAuto(order.orderCode);
      onOrderUpdated(res.order);
      setFeedback({
        type: 'ok',
        text: `Fluxo automático concluído: ${order.orderCode} passou por Separar, Conferir e Sem Pendências — pagamento liberado no chat!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível concluir o pré-pagamento automático.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStepAction = async (action: OrderStepAction, label: string) => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const updated = await runOrderStepAction(
        order,
        action,
        noteInput.trim() || undefined
      );
      onOrderUpdated(updated);
      setNoteInput('');
      setFeedback({
        type: 'ok',
        text: `${order.orderCode}: ${label} concluído (${STAGE_LABEL_MAP[updated.stage]}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Erro ao avançar etapa do pedido.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const sampleWebhookPayload = JSON.stringify(
    {
      orderCode: order.orderCode,
      stage: 'pendencias',
      sector: 'Pendências · Verificação',
      operator: 'Sistema Estoque',
      actorRole: 'conferencia',
      pendencyOutcome: 'sem_pendencia',
      requiresHumanIntervention: false,
      note: 'Conferência sem pendências. Pagamento liberado.',
    },
    null,
    2
  );

  const prePaymentChecks = [
    { label: 'Separar', done: order.hasSeparated, warn: false },
    { label: 'Conferir', done: order.hasConferred, warn: false },
    {
      label: 'Pendências',
      done: order.pendencyChecked && !order.requiresHumanIntervention,
      warn: order.requiresHumanIntervention && !order.humanInterventionResolved,
    },
    { label: 'Pagamento', done: order.paymentReleased, warn: false },
  ];

  return (
    <div className="p-3.5 space-y-3 overflow-y-auto flex-1">
      {/* Multiple Orders Selector when chat has 2+ orders */}
      {orders.length > 1 && onSelectOrder && (
        <section className="p-3 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Pedidos neste chat ({orders.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {orders.map((ord) => {
              const selected = ord.orderCode === order.orderCode;
              return (
                <button
                  key={ord.orderCode}
                  type="button"
                  onClick={() => onSelectOrder(ord.orderCode)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-[#0F172A] dark:bg-amber-400 border-[#0F172A] dark:border-amber-400 text-white dark:text-slate-950'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {ord.orderCode}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Order Summary */}
      <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-1.5">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <span className="font-mono text-sm font-bold text-slate-900 dark:text-amber-300 tabular-nums">
            {order.orderCode}
          </span>
          <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {formatBRL(order.amount)}
          </span>
        </div>
        <div className="text-xs text-slate-800 dark:text-slate-100 font-semibold pt-0.5">
          Etapa atual: {STAGE_LABEL_MAP[order.stage]}
        </div>
        <div className="text-[11px] text-slate-600 dark:text-slate-400">
          Setor: {order.currentSector} · Resp.: {order.currentResponsible}
        </div>
        <div className="text-[11px] text-slate-600 dark:text-slate-400">
          Entrega: {order.deliveryAddress}
        </div>
        <div className="text-[11px] text-slate-600 dark:text-slate-400">
          Pagamento:{' '}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {order.paymentMethod === 'pix'
              ? 'Pix'
              : order.paymentMethod === 'credito'
              ? 'Cartão de crédito'
              : order.paymentMethod === 'dinheiro'
              ? 'Dinheiro'
              : order.paymentMethod === 'faturado'
              ? 'Faturado (Empresa)'
              : 'A definir'}
          </span>{' '}
          · Status:{' '}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {order.paymentStatus === 'pago'
              ? order.paymentMethod === 'faturado'
                ? 'Faturado (liberado)'
                : 'Pago'
              : order.paymentReleased
              ? 'Liberado no chat'
              : 'Bloqueado (pré-pagamento)'}
          </span>
        </div>
      </section>

      {/* Pre-payment verification gate */}
      {!isCanceled && (
        <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 pb-1.5 border-b border-slate-200 dark:border-slate-800">
            Trava pré-pagamento
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {prePaymentChecks.map((item) => (
              <div
                key={item.label}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                  item.warn
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    : item.done
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                    : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-400'
                }`}
              >
                {item.warn ? (
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Check
                    className={`w-3.5 h-3.5 shrink-0 ${
                      item.done
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                )}
                <span className="truncate">{item.label}</span>
              </div>
            ))}
          </div>

          {order.requiresHumanIntervention &&
            !order.humanInterventionResolved && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl space-y-2.5">
                <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-semibold">
                      Intervenção humana necessária
                    </div>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                      {order.pendingReason ||
                        'Foi detectado um problema na etapa de Pendências. Resolva com o cliente antes de liberar o pagamento.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    runAttendantTransition(
                      'pagamento',
                      'Pendência tratada pelo atendente no chat. Pagamento liberado ao cliente.'
                    )
                  }
                  className="w-full min-h-[38px] px-3 py-1.5 bg-amber-700 hover:bg-amber-800 dark:bg-amber-500 dark:hover:bg-amber-400 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Resolver pendência e liberar pagamento</span>
                </button>
              </div>
            )}

          {!order.paymentReleased && !order.requiresHumanIntervention && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleAutoPrePayment}
              className="w-full min-h-[40px] px-3 py-2 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 shrink-0" />
              <span>
                Liberar pagamento (Separar → Conferir → Pendências)
              </span>
            </button>
          )}

          {order.stage === 'fechar_pedido' && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStepAction('separar', 'Separação')}
              className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <Boxes className="w-3.5 h-3.5 shrink-0" />
              <span>Avançar passo: Separar peças</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {order.stage === 'separar' && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStepAction('conferencia', 'Conferência')}
              className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Avançar passo: Conferência</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {order.stage === 'conferencia' && (
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  handleStepAction('pendencias_ok', 'Conferência sem pendências')
                }
                className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Sem pendências: Liberar tela de pagamento</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  handleStepAction('pendencias_problema', 'Pendência registrada')
                }
                className="w-full min-h-[38px] px-3 py-1.5 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Apontar pendência (intervenção humana)</span>
              </button>
            </div>
          )}

          {order.stage === 'pagamento' &&
            order.paymentMethod !== 'dinheiro' &&
            order.paymentMethod !== 'faturado' &&
            order.paymentStatus !== 'pago' && (
              <div className="px-3 py-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-xl text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <CreditCard className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Aguardando cliente preencher e confirmar o pagamento no cartão
                  dentro do chat.
                </span>
              </div>
            )}

          {order.stage === 'pagamento' && isPostPaymentReady && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStepAction('despacho', 'Despacho')}
              className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <PackageOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Avançar passo: Aprovar e Despachar</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {order.stage === 'despacho' && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStepAction('rota', 'Rota')}
              className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span>Avançar passo: Sair para rota</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {order.stage === 'rota' && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleStepAction('entregue', 'Entrega concluída')}
              className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Avançar passo: Confirmar entregue</span>
            </button>
          )}
        </section>
      )}

      {/* Optional Operator + Observation Note */}
      <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          Dados para a próxima movimentação
        </div>
        <input
          type="text"
          value={operatorInput}
          onChange={(e) => setOperatorInput(e.target.value)}
          placeholder={`Responsável (padrão: ${attendantName} ou setor)`}
          className="w-full h-9 px-3 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-2xs focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25"
        />
        <textarea
          rows={2}
          value={noteInput}
          onChange={(e) => setNoteInput(e.target.value)}
          placeholder="Observação para o chat / histórico (ex.: falta 1 coxim, NF-e emitida...)"
          className="w-full p-2.5 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 resize-none shadow-2xs focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25"
        />
      </section>

      {feedback && (
        <div
          className={`px-3 py-2.5 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Section 1: Chat Attendant Controls */}
      <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <UserCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>Atendente do Chat (via API)</span>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          <button
            type="button"
            disabled={submitting || isCanceled}
            onClick={() =>
              runAttendantTransition(
                'fechar_pedido',
                'Pedido conferido pelo atendente no chat e encaminhado para separação.'
              )
            }
            className="min-h-[38px] px-3 py-1.5 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer"
          >
            <span>Confirmar Fechar pedido</span>
            <Send className="w-3.5 h-3.5 shrink-0" />
          </button>

          <button
            type="button"
            disabled={
              submitting ||
              isCanceled ||
              !order.hasSeparated ||
              !order.hasConferred
            }
            onClick={() =>
              runAttendantTransition(
                'pendencias',
                'Atendente sinalizou pendência para validação com o cliente antes do pagamento.',
                {
                  pendencyOutcome: 'com_problema',
                  requiresHumanIntervention: true,
                }
              )
            }
            title={
              !order.hasSeparated || !order.hasConferred
                ? 'Execute Separar e Conferência primeiro'
                : undefined
            }
            className="min-h-[38px] px-3 py-1.5 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 disabled:opacity-45 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-semibold rounded-lg flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Sinalizar Pendência (intervenção humana)</span>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          </button>

          <button
            type="button"
            disabled={
              submitting ||
              isCanceled ||
              !order.hasSeparated ||
              !order.hasConferred ||
              !order.pendencyChecked
            }
            onClick={() =>
              runAttendantTransition(
                'pagamento',
                'Cobrança liberada no chat para conclusão do pagamento.'
              )
            }
            title={
              !order.pendencyChecked
                ? 'Passe por Separar, Conferir e Ver Pendências antes'
                : undefined
            }
            className="min-h-[38px] px-3 py-1.5 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-45 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg flex items-center justify-between gap-2 cursor-pointer disabled:cursor-not-allowed"
          >
            <span>Solicitar Pagamento no chat</span>
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
          </button>

          {!confirmCancel ? (
            <button
              type="button"
              disabled={submitting || isCanceled}
              onClick={() => setConfirmCancel(true)}
              className="min-h-[38px] px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 disabled:opacity-45 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold rounded-lg flex items-center justify-between gap-2 cursor-pointer"
            >
              <span>Cancelar pedido</span>
              <XCircle className="w-3.5 h-3.5 shrink-0" />
            </button>
          ) : (
            <div className="p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-lg space-y-2">
              <div className="text-[11px] font-semibold text-rose-900 dark:text-rose-200">
                Confirmar cancelamento de {order.orderCode}?
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    runAttendantTransition(
                      'cancelado',
                      'Pedido cancelado pelo atendente conforme solicitação.'
                    )
                  }
                  className="flex-1 h-8 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-md cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCancel(false)}
                  className="flex-1 h-8 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-md cursor-pointer"
                >
                  Voltar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Other Sectors via Webhook API */}
      <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Outros Setores (Webhook API)
          </div>
          <button
            type="button"
            onClick={() => setShowWebhookDocs((v) => !v)}
            className="text-[11px] font-semibold text-slate-700 dark:text-amber-300 hover:text-slate-900 dark:hover:text-amber-200 flex items-center gap-1 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{showWebhookDocs ? 'Ocultar JSON' : 'Ver endpoint'}</span>
          </button>
        </div>

        {showWebhookDocs && (
          <div className="p-2.5 bg-slate-950 border border-slate-700 text-slate-100 rounded-lg text-[10px] font-mono space-y-1.5 overflow-x-auto">
            <div className="text-amber-300">
              POST /api/webhooks/sector-event
            </div>
            <pre className="whitespace-pre-wrap break-all leading-relaxed">
              {sampleWebhookPayload}
            </pre>
          </div>
        )}

        <div className="grid grid-cols-1 gap-1.5">
          {EXTERNAL_SECTOR_ACTIONS.map((action) => {
            const Icon = action.icon;
            const isCurrent = order.stage === action.stage;
            const disabled = isActionDisabled(action);
            return (
              <button
                key={action.id}
                type="button"
                disabled={disabled}
                onClick={() => runExternalSectorWebhook(action)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                  disabled
                    ? 'opacity-45 bg-slate-100 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-500 cursor-not-allowed'
                    : isCurrent
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-400 dark:border-amber-500 text-slate-900 dark:text-amber-200 font-semibold cursor-pointer'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer'
                }`}
              >
                <span className="truncate">{action.label}</span>
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isCurrent && !disabled
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Timeline History */}
      <section className="p-3.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl shadow-2xs space-y-2.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 pb-1.5 border-b border-slate-200 dark:border-slate-800">
          Histórico de passagens ({order.timeline.length})
        </div>
        <div className="space-y-2">
          {[...order.timeline].reverse().map((evt) => (
            <div
              key={evt.id}
              className="p-2.5 bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 rounded-lg space-y-1 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {STAGE_LABEL_MAP[evt.stage]}
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatTime(evt.timestamp)}
                </span>
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                {evt.operator} · {evt.sector} ·{' '}
                <span className="font-semibold">
                  {evt.source === 'setor_api'
                    ? 'Setor API'
                    : evt.source === 'cliente_chat'
                    ? 'Cliente Chat'
                    : 'Atendente'}
                </span>
              </div>
              {evt.note && (
                <div className="text-slate-600 dark:text-slate-400 leading-snug">
                  {evt.note}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
