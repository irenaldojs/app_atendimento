import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  PackageOpen,
  ShieldAlert,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  ORDER_PIPELINE_STAGES,
  OrderStepAction,
  runOrderStepAction,
  notifyNearDelivery,
  STAGE_LABEL_MAP,
} from '../services/ordersApi';
import { OrderRecord, OrderStage } from '../types/chat';

interface OrderChatCardProps {
  order: OrderRecord;
  mode?: 'client' | 'staff';
  onOrderUpdated?: (order: OrderRecord) => void;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function getStageIndex(stage: OrderStage): number {
  const idx = ORDER_PIPELINE_STAGES.findIndex((s) => s.id === stage);
  return idx >= 0 ? idx : 0;
}

export const OrderChatCard: React.FC<OrderChatCardProps> = ({
  order,
  mode = 'staff',
  onOrderUpdated,
}) => {
  const [busyAction, setBusyAction] = useState<OrderStepAction | 'notificar' | null>(null);
  const [error, setError] = useState('');

  const currentIdx = getStageIndex(order.stage);
  const isCanceled = order.stage === 'cancelado';
  const isDelivered = order.stage === 'entregue';
  const isAwaitingCustomerPayment =
    order.stage === 'pagamento' &&
    order.paymentReleased &&
    order.paymentMethod !== 'dinheiro' &&
    order.paymentMethod !== 'faturado' &&
    order.paymentStatus !== 'pago';
  const isHumanInterventionNeeded =
    order.requiresHumanIntervention &&
    !order.humanInterventionResolved &&
    !isCanceled;

  const triggerStep = async (action: OrderStepAction) => {
    setBusyAction(action);
    setError('');
    try {
      const updated = await runOrderStepAction(order, action);
      onOrderUpdated?.(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao avançar etapa do pedido.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleNotifyNearDelivery = async () => {
    setBusyAction('notificar');
    setError('');
    try {
      const updated = await notifyNearDelivery(order.orderCode);
      onOrderUpdated?.(updated);
    } catch {
      setError('Não foi possível notificar a entrega.');
    } finally {
      setBusyAction(null);
    }
  };

  const paymentLabel =
    order.paymentMethod === 'pix'
      ? 'Pix'
      : order.paymentMethod === 'credito'
      ? 'Cartão de crédito'
      : order.paymentMethod === 'dinheiro'
      ? 'Dinheiro'
      : order.paymentMethod === 'faturado'
      ? 'Faturado (Empresa)'
      : 'A definir';

  return (
    <div className="mt-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-3.5 space-y-3 text-xs text-slate-900 dark:text-slate-100">
      {/* Header: Order code, stage, amount */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono font-bold text-slate-900 dark:text-amber-300 tabular-nums">
              {order.orderCode}
            </span>
            <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
              ·
            </span>
            <span
              className={`font-semibold ${
                isCanceled
                  ? 'text-rose-700 dark:text-rose-300'
                  : isHumanInterventionNeeded
                  ? 'text-amber-700 dark:text-amber-300'
                  : isDelivered
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-slate-800 dark:text-slate-100'
              }`}
            >
              {STAGE_LABEL_MAP[order.stage]}
            </span>
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
            {order.currentResponsible} ({order.currentSector})
          </div>
        </div>
        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
          {formatBRL(order.amount)}
        </div>
      </div>

      {/* Compact 8-Stage Track scoped to THIS order */}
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

          let barClass = 'bg-slate-200 dark:bg-slate-700';
          let labelClass = 'text-slate-500 dark:text-slate-400';
          if (isCanceled && isCurrent) {
            barClass = 'bg-rose-600 dark:bg-rose-500';
            labelClass = 'text-rose-700 dark:text-rose-300 font-semibold';
          } else if (isCurrent) {
            barClass =
              stage.id === 'pendencias'
                ? 'bg-amber-500'
                : stage.id === 'entregue'
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : 'bg-slate-900 dark:bg-amber-400';
            labelClass =
              stage.id === 'pendencias'
                ? 'text-amber-800 dark:text-amber-300 font-semibold'
                : stage.id === 'entregue'
                ? 'text-emerald-800 dark:text-emerald-300 font-semibold'
                : 'text-slate-900 dark:text-amber-300 font-semibold';
          } else if (isCompleted) {
            barClass = 'bg-emerald-500';
            labelClass = 'text-emerald-700 dark:text-emerald-400 font-medium';
          }

          return (
            <div key={stage.id} className="min-w-0">
              <div className={`h-1.5 rounded-full ${barClass} mb-1`} />
              <div
                className={`text-[10px] leading-tight truncate flex items-center gap-0.5 ${labelClass}`}
                title={`${stage.label} · ${stage.ownerLabel}`}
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

      {/* Meta summary */}
      <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700 space-y-0.5">
        <div className="truncate">
          Pagamento:{' '}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {paymentLabel}
          </span>
          {' · '}
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {order.paymentStatus === 'pago'
              ? 'Pago'
              : order.paymentReleased
              ? 'Liberado no chat'
              : 'Aguardando conferência'}
          </span>
        </div>
        <div className="truncate text-slate-600 dark:text-slate-400">
          Entrega: {order.deliveryAddress}
        </div>
      </div>

      {error && (
        <div className="px-2.5 py-1.5 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 rounded-lg text-[11px] text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {mode === 'client' && order.deliveryNearbyAt && !isDelivered && !isCanceled && (
        <div className="text-emerald-700 dark:text-emerald-300 font-medium">
          Entrega próxima.
        </div>
      )}
      {/* Operational actions are available in the attendant view. */}
      {mode === 'staff' && (isCanceled ? (
        <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 rounded-lg text-[11px] font-medium text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Pedido cancelado no fluxo operacional.</span>
        </div>
      ) : isDelivered ? (
        <div className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 rounded-lg text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Pedido entregue com sucesso.</span>
        </div>
      ) : isHumanInterventionNeeded ? (
        <div className="space-y-2 p-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-lg">
          <div className="flex items-start gap-1.5 text-[11px] text-amber-900 dark:text-amber-200">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>
              {order.pendingReason ||
                'Pendência detectada. Resolva com o atendente antes de liberar o pagamento.'}
            </span>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => triggerStep('resolver_pendencia')}
            className="w-full min-h-[38px] px-3 py-1.5 bg-amber-700 hover:bg-amber-800 dark:bg-amber-500 dark:hover:bg-amber-400 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>
              {busyAction === 'resolver_pendencia'
                ? 'Liberando pagamento...'
                : 'Simular atendente: Resolver e liberar pagamento'}
            </span>
          </button>
        </div>
      ) : order.stage === 'fechar_pedido' ? (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => triggerStep('separar')}
          className="w-full min-h-[40px] px-3 py-2 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
        >
          <Boxes className="w-3.5 h-3.5 shrink-0" />
          <span>
            {busyAction === 'separar'
              ? 'Separando peças...'
              : 'Próximo passo: Separar peças (Estoque)'}
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : order.stage === 'separar' ? (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => triggerStep('conferencia')}
          className="w-full min-h-[40px] px-3 py-2 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
        >
          <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
          <span>
            {busyAction === 'conferencia'
              ? 'Conferindo itens...'
              : 'Próximo passo: Conferência'}
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : order.stage === 'conferencia' ? (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => triggerStep('pendencias_ok')}
            className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {busyAction === 'pendencias_ok'
                ? 'Liberando pagamento...'
                : order.paymentMethod === 'dinheiro' ||
                  order.paymentMethod === 'faturado'
                ? 'Sem pendências: Liberar despacho'
                : 'Sem pendências: Liberar tela de pagamento'}
            </span>
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => triggerStep('pendencias_problema')}
            className="w-full min-h-[38px] px-3 py-1.5 bg-white dark:bg-amber-950/50 hover:bg-amber-50 dark:hover:bg-amber-950/80 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {busyAction === 'pendencias_problema'
                ? 'Registrando pendência...'
                : 'Simular pendência (exige atendente)'}
            </span>
          </button>
        </div>
      ) : isAwaitingCustomerPayment ? (
        <div className="px-3 py-2.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 rounded-lg text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <CreditCard className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            Conclua o pagamento ({paymentLabel}) no cartão acima para aprovar e liberar o despacho.
          </span>
        </div>
      ) : order.stage === 'pagamento' ? (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => triggerStep('despacho')}
          className="w-full min-h-[40px] px-3 py-2 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
        >
          <PackageOpen className="w-3.5 h-3.5 shrink-0" />
          <span>
            {busyAction === 'despacho'
              ? 'Despachando...'
              : 'Próximo passo: Aprovar e Despachar (NF-e)'}
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : order.stage === 'despacho' ? (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => triggerStep('rota')}
          className="w-full min-h-[40px] px-3 py-2 bg-[#0F172A] hover:bg-slate-800 dark:bg-amber-400 dark:hover:bg-amber-300 disabled:opacity-50 text-white dark:text-slate-950 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
        >
          <Truck className="w-3.5 h-3.5 shrink-0" />
          <span>
            {busyAction === 'rota'
              ? 'Enviando para rota...'
              : 'Próximo passo: Sair para rota'}
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      ) : order.stage === 'rota' ? (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => triggerStep('entregue')}
          className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {busyAction === 'entregue'
              ? 'Finalizando...'
              : 'Próximo passo: Confirmar entregue'}
          </span>
        </button>
      ) : null)}
      {mode === 'staff' && order.stage === 'rota' && (
        order.deliveryNearbyAt ? (
          <div className="text-emerald-700 dark:text-emerald-300 font-medium">
            Cliente notificado sobre a entrega próxima.
          </div>
        ) : (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleNotifyNearDelivery()}
            className="w-full min-h-[40px] px-3 py-2 bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold rounded-lg cursor-pointer"
          >
            {busyAction === 'notificar'
              ? 'Notificando…'
              : 'Notificar cliente: entrega próxima'}
          </button>
        )
      )}
    </div>
  );
};
