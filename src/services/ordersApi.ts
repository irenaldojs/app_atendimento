import {
  ActorRole,
  ChatConversation,
  ChatMessage,
  EventSource,
  OrderRecord,
  OrderStage,
  OrderTimelineEvent,
  PaymentMethod,
} from '../types/chat';

export interface StageMeta {
  id: OrderStage;
  label: string;
  shortLabel: string;
  sector: string;
  ownerLabel: string;
  defaultRole: ActorRole;
  defaultOperator: string;
  defaultSource: EventSource;
}

export const ORDER_PIPELINE_STAGES: StageMeta[] = [
  {
    id: 'fechar_pedido',
    label: 'Fechar pedido',
    shortLabel: 'Fechar',
    sector: 'Comercial · Chat',
    ownerLabel: 'Atendente do chat',
    defaultRole: 'atendente',
    defaultOperator: 'Marcos Oliveira',
    defaultSource: 'chat_atendente',
  },
  {
    id: 'separar',
    label: 'Separar',
    shortLabel: 'Separar',
    sector: 'Estoque · WMS',
    ownerLabel: 'Setor Estoque (API)',
    defaultRole: 'estoque',
    defaultOperator: 'API Estoque (WMS)',
    defaultSource: 'setor_api',
  },
  {
    id: 'conferencia',
    label: 'Conferência',
    shortLabel: 'Conferência',
    sector: 'Conferência · Balcão',
    ownerLabel: 'Setor Conferência (API)',
    defaultRole: 'conferencia',
    defaultOperator: 'Conferente Juliano',
    defaultSource: 'setor_api',
  },
  {
    id: 'pendencias',
    label: 'Pendências',
    shortLabel: 'Pendências',
    sector: 'Pendências · Tratativa',
    ownerLabel: 'Atendente / Estoque',
    defaultRole: 'atendente',
    defaultOperator: 'Marcos Oliveira',
    defaultSource: 'chat_atendente',
  },
  {
    id: 'pagamento',
    label: 'Pagamento',
    shortLabel: 'Pagamento',
    sector: 'Financeiro · Checkout',
    ownerLabel: 'Financeiro / Cliente',
    defaultRole: 'financeiro',
    defaultOperator: 'Financeiro RotaPeças',
    defaultSource: 'setor_api',
  },
  {
    id: 'despacho',
    label: 'Despacho',
    shortLabel: 'Despacho',
    sector: 'Expedição · NF-e',
    ownerLabel: 'Setor Expedição (API)',
    defaultRole: 'expedicao',
    defaultOperator: 'API Expedição',
    defaultSource: 'setor_api',
  },
  {
    id: 'rota',
    label: 'Rota',
    shortLabel: 'Rota',
    sector: 'Logística · Motorista',
    ownerLabel: 'Motorista / Entrega (API)',
    defaultRole: 'motorista',
    defaultOperator: 'Entregador Rota',
    defaultSource: 'setor_api',
  },
  {
    id: 'entregue',
    label: 'Entregue',
    shortLabel: 'Entregue',
    sector: 'Entrega Concluída',
    ownerLabel: 'Motorista / Cliente',
    defaultRole: 'motorista',
    defaultOperator: 'Entregador Rota',
    defaultSource: 'setor_api',
  },
];

export const STAGE_LABEL_MAP: Record<OrderStage, string> = {
  fechar_pedido: 'Fechar pedido',
  separar: 'Separar',
  conferencia: 'Conferência',
  pendencias: 'Pendências',
  pagamento: 'Pagamento',
  despacho: 'Despacho',
  rota: 'Rota',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

export function buildPixPayload(orderCode: string, amount: number): string {
  const cleanCode = orderCode.replace(/[^A-Z0-9]/gi, '');
  const cents = Math.round(amount * 100);
  return `00020126580014BR.GOV.BCB.PIX0136rotapecas-pix-${cleanCode.toLowerCase()}5204000053039865406${(cents / 100).toFixed(2)}5802BR5915ROTAPECAS AUTO6009SAO PAULO62120508${cleanCode}6304A1B2`;
}

export async function fetchOrders(): Promise<OrderRecord[]> {
  try {
    const res = await fetch('/api/orders');
    if (!res.ok) return [];
    const data = (await res.json()) as { orders?: OrderRecord[] };
    return Array.isArray(data.orders) ? data.orders : [];
  } catch {
    return [];
  }
}

export async function createOrder(payload: {
  orderCode: string;
  chatId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  quoteNumber?: string;
  amount: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: 'pendente' | 'aguardando' | 'pago';
  stage?: OrderStage;
  operator?: string;
  note?: string;
  source?: EventSource;
}): Promise<{ order?: OrderRecord; event?: OrderTimelineEvent }> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('Falha ao registrar pedido na API.');
  }
  return (await res.json()) as { order: OrderRecord; event?: OrderTimelineEvent };
}

export async function transitionOrder(
  orderCode: string,
  payload: {
    stage: OrderStage;
    sector?: string;
    operator?: string;
    actorRole?: ActorRole;
    source?: EventSource;
    note?: string;
    paymentStatus?: 'pendente' | 'aguardando' | 'pago';
    paymentMethod?: PaymentMethod;
    trackingCode?: string;
    requiresHumanIntervention?: boolean;
    pendencyOutcome?: 'sem_pendencia' | 'com_problema';
  }
): Promise<{ order: OrderRecord; event: OrderTimelineEvent; events?: OrderTimelineEvent[] }> {
  const encoded = encodeURIComponent(orderCode);
  const res = await fetch(`/api/orders/${encoded}/transition`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao atualizar etapa do pedido.');
  }
  return (await res.json()) as {
    order: OrderRecord;
    event: OrderTimelineEvent;
    events?: OrderTimelineEvent[];
  };
}

export async function sendSectorWebhook(payload: {
  orderCode: string;
  stage: OrderStage;
  sector: string;
  operator: string;
  actorRole: ActorRole;
  note?: string;
  paymentStatus?: 'pendente' | 'aguardando' | 'pago';
  trackingCode?: string;
  requiresHumanIntervention?: boolean;
  pendencyOutcome?: 'sem_pendencia' | 'com_problema';
}): Promise<{ order: OrderRecord; event: OrderTimelineEvent; events?: OrderTimelineEvent[] }> {
  const res = await fetch('/api/webhooks/sector-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao enviar evento do setor via API.');
  }
  return (await res.json()) as {
    order: OrderRecord;
    event: OrderTimelineEvent;
    events?: OrderTimelineEvent[];
  };
}

export async function runPrePaymentAuto(
  orderCode: string
): Promise<{ order: OrderRecord; events: OrderTimelineEvent[] }> {
  const encoded = encodeURIComponent(orderCode);
  const res = await fetch(`/api/orders/${encoded}/run-prepayment-auto`, {
    method: 'POST',
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
      err.error || 'Falha ao executar fluxo automático pré-pagamento.'
    );
  }
  return (await res.json()) as {
    order: OrderRecord;
    events: OrderTimelineEvent[];
  };
}

export async function resetServerOrders(): Promise<OrderRecord[]> {
  try {
    const res = await fetch('/api/orders/reset', { method: 'POST' });
    if (!res.ok) return [];
    const data = (await res.json()) as { orders?: OrderRecord[] };
    return Array.isArray(data.orders) ? data.orders : [];
  } catch {
    return [];
  }
}

export type OrderStepAction =
  | 'separar'
  | 'conferencia'
  | 'pendencias_ok'
  | 'pendencias_problema'
  | 'resolver_pendencia'
  | 'despacho'
  | 'rota'
  | 'entregue';

export async function runOrderStepAction(
  order: OrderRecord,
  action: OrderStepAction,
  noteOverride?: string
): Promise<OrderRecord> {
  if (action === 'separar') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'separar',
      sector: 'Estoque · WMS',
      operator: 'API Estoque (WMS)',
      actorRole: 'estoque',
      note:
        noteOverride ||
        'Peças localizadas na prateleira e encaminhadas para conferência.',
    });
    return res.order;
  }

  if (action === 'conferencia') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'conferencia',
      sector: 'Conferência · Balcão',
      operator: 'Conferente Juliano',
      actorRole: 'conferencia',
      note:
        noteOverride ||
        'Conferência física de código, marca e quantidade concluída.',
    });
    return res.order;
  }

  if (action === 'pendencias_ok') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'pendencias',
      sector: 'Pendências · Verificação',
      operator: 'Sistema RotaPeças (Automático)',
      actorRole: 'conferencia',
      pendencyOutcome: 'sem_pendencia',
      requiresHumanIntervention: false,
      note:
        noteOverride ||
        (order.paymentMethod === 'dinheiro'
          ? 'Conferência aprovada sem pendências. Pedido em Dinheiro liberado para despacho.'
          : 'Conferência aprovada sem pendências. Tela de pagamento liberada no chat.'),
    });
    return res.order;
  }

  if (action === 'pendencias_problema') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'pendencias',
      sector: 'Pendências · Estoque',
      operator: 'Conferente Juliano',
      actorRole: 'conferencia',
      pendencyOutcome: 'com_problema',
      requiresHumanIntervention: true,
      note:
        noteOverride ||
        'Divergência de item/estoque detectada. Intervenção humana do atendente necessária antes do pagamento.',
    });
    return res.order;
  }

  if (action === 'resolver_pendencia') {
    const res = await transitionOrder(order.orderCode, {
      stage: 'pagamento',
      sector: 'Comercial · Chat',
      operator: 'Marcos Oliveira',
      actorRole: 'atendente',
      source: 'chat_atendente',
      note:
        noteOverride ||
        'Pendência tratada pelo atendente no chat. Pagamento liberado ao cliente.',
    });
    return res.order;
  }

  if (action === 'despacho') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'despacho',
      sector: 'Expedição · NF-e',
      operator: 'API Expedição',
      actorRole: 'expedicao',
      note:
        noteOverride ||
        'NF-e emitida e volume lacrado na doca de saída para entrega.',
    });
    return res.order;
  }

  if (action === 'rota') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'rota',
      sector: 'Logística · Motorista',
      operator: 'Rafael (Motoboy Express)',
      actorRole: 'motorista',
      note:
        noteOverride ||
        'Pedido coletado pelo entregador e em rota para o endereço informado.',
    });
    return res.order;
  }

  const res = await sendSectorWebhook({
    orderCode: order.orderCode,
    stage: 'entregue',
    sector: 'Entrega Concluída',
    operator: 'Rafael (Motoboy Express)',
    actorRole: 'motorista',
    note:
      noteOverride || 'Entrega finalizada e recebida pelo destinatário.',
  });
  return res.order;
}

export function syncOrdersIntoChats(
  chats: ChatConversation[],
  orders: OrderRecord[]
): { chats: ChatConversation[]; changed: boolean } {
  if (orders.length === 0) return { chats, changed: false };
  let changed = false;

  const nextChats = chats.map((chat) => {
    const matchingOrders = orders
      .filter(
        (o) =>
          o.chatId === chat.id ||
          (chat.orderCode &&
            o.orderCode.toLowerCase() === chat.orderCode.toLowerCase())
      )
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

    if (matchingOrders.length === 0) return chat;

    const syncedIds = new Set(chat.syncedOrderEventIds ?? []);
    const updatedSyncedIds = [...syncedIds];
    let baseMessages = chat.messages;
    const newMessages: ChatMessage[] = [];
    let chatMutated = false;

    for (const order of matchingOrders) {
      const hasUnpaidCardToMarkPaid =
        order.paymentStatus === 'pago' &&
        baseMessages.some(
          (m) =>
            m.payment?.orderCode === order.orderCode &&
            m.payment.status !== 'pago'
        );

      if (hasUnpaidCardToMarkPaid) {
        chatMutated = true;
        baseMessages = baseMessages.map((m) =>
          m.payment?.orderCode === order.orderCode &&
          m.payment.status !== 'pago'
            ? {
                ...m,
                payment: {
                  ...m.payment,
                  status: 'pago' as const,
                  paidAt: m.payment.paidAt ?? order.updatedAt,
                  transactionId:
                    m.payment.transactionId ??
                    `PG-${order.orderCode.replace(/[^A-Z0-9]/gi, '')}`,
                },
              }
            : m
        );
      }

      const unseenEvents = order.timeline.filter(
        (evt) => !syncedIds.has(evt.id)
      );
      if (unseenEvents.length === 0) continue;

      chatMutated = true;
      for (const evt of unseenEvents) {
        updatedSyncedIds.push(evt.id);

        // Avoid duplicating client checkout/payment messages if already recorded
        if (evt.source === 'cliente_chat') continue;

        const stageName = STAGE_LABEL_MAP[evt.stage];
        const sourceLabel =
          evt.source === 'setor_api' ? `${evt.sector} (via API)` : evt.sector;

        const hasExistingPaymentCard =
          baseMessages.some((m) => m.payment?.orderCode === order.orderCode) ||
          newMessages.some((m) => m.payment?.orderCode === order.orderCode);
        const shouldAttachPaymentCard =
          evt.stage === 'pagamento' &&
          order.paymentReleased &&
          order.paymentStatus !== 'pago' &&
          order.paymentMethod !== 'dinheiro' &&
          !hasExistingPaymentCard;

        const methodForCard: 'pix' | 'credito' =
          order.paymentMethod === 'credito' ? 'credito' : 'pix';

        const extraHumanHint =
          evt.stage === 'pendencias' &&
          order.stage === 'pendencias' &&
          order.requiresHumanIntervention
            ? '\nIntervenção humana do atendente necessária antes de liberar o pagamento.'
            : '';

        const extraPaymentHint = shouldAttachPaymentCard
          ? '\nPreencha os dados abaixo para concluir o pagamento e liberar o despacho.'
          : '';

        newMessages.push({
          id: `msg-ord-${evt.id}`,
          chatId: chat.id,
          author: evt.source === 'chat_atendente' ? 'attendant' : 'system',
          authorName: `${evt.operator} · ${sourceLabel}`,
          text: `Pedido ${order.orderCode} — ${stageName}.${
            evt.note ? `\n${evt.note}` : ''
          }${extraHumanHint}${extraPaymentHint}`,
          timestamp: evt.timestamp,
          orderEvent: evt,
          payment: shouldAttachPaymentCard
            ? {
                orderCode: order.orderCode,
                method: methodForCard,
                amount: order.amount || 412.9,
                status: 'aguardando',
                pixCode:
                  methodForCard === 'pix'
                    ? buildPixPayload(order.orderCode, order.amount || 412.9)
                    : undefined,
                deliveryAddress: order.deliveryAddress,
              }
            : undefined,
        });
      }
    }

    const latestOrder = matchingOrders[matchingOrders.length - 1];
    const targetStatus: ChatConversation['status'] =
      latestOrder.stage === 'entregue' || latestOrder.stage === 'cancelado'
        ? 'resolvido'
        : latestOrder.stage === 'pagamento' &&
          latestOrder.paymentStatus !== 'pago'
        ? 'aguardando_pagamento'
        : 'em_atendimento';

    const targetCategory: ChatConversation['category'] =
      latestOrder.stage === 'cancelado'
        ? 'cancelamento'
        : latestOrder.stage === 'separar' ||
          latestOrder.stage === 'conferencia' ||
          latestOrder.stage === 'despacho' ||
          latestOrder.stage === 'rota' ||
          latestOrder.stage === 'entregue'
        ? 'pedido'
        : 'fechar_pedido';

    const needsMetaSync =
      chat.orderCode !== latestOrder.orderCode ||
      chat.orderStage !== latestOrder.stage ||
      chat.status !== targetStatus ||
      chat.deliveryAddress !== latestOrder.deliveryAddress ||
      (latestOrder.paymentMethod &&
        chat.paymentMethod !== latestOrder.paymentMethod);

    if (!chatMutated && !needsMetaSync) {
      return chat;
    }

    changed = true;
    return {
      ...chat,
      orderCode: latestOrder.orderCode,
      orderStage: latestOrder.stage,
      deliveryAddress: latestOrder.deliveryAddress || chat.deliveryAddress,
      paymentMethod: latestOrder.paymentMethod ?? chat.paymentMethod,
      approvedQuoteTotal: latestOrder.amount || chat.approvedQuoteTotal,
      approvedQuoteNumber:
        latestOrder.quoteNumber ?? chat.approvedQuoteNumber,
      category: targetCategory,
      status: targetStatus,
      syncedOrderEventIds: updatedSyncedIds,
      updatedAt:
        newMessages.length > 0
          ? newMessages[newMessages.length - 1].timestamp
          : chat.updatedAt,
      messages: [...baseMessages, ...newMessages],
    };
  });

  return { chats: nextChats, changed };
}
