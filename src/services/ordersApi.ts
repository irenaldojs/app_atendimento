import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ActorRole,
  ChatMessage,
  EventSource,
  OrderRecord,
  OrderStage,
  OrderTimelineEvent,
  PaymentMethod,
  QuoteItem,
} from '../types/chat';
import { appendChatMessage } from './chatsApi';
import { recordAuditLog } from './firebaseAuthService';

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
    defaultOperator: 'Atendente RotaPeças',
    defaultSource: 'chat_atendente',
  },
  {
    id: 'separar',
    label: 'Separar',
    shortLabel: 'Separar',
    sector: 'Estoque · WMS',
    ownerLabel: 'Setor Estoque',
    defaultRole: 'estoque',
    defaultOperator: 'Equipe Estoque',
    defaultSource: 'setor_api',
  },
  {
    id: 'conferencia',
    label: 'Conferência',
    shortLabel: 'Conferência',
    sector: 'Conferência · Balcão',
    ownerLabel: 'Setor Conferência',
    defaultRole: 'conferencia',
    defaultOperator: 'Conferente',
    defaultSource: 'setor_api',
  },
  {
    id: 'pendencias',
    label: 'Pendências',
    shortLabel: 'Pendências',
    sector: 'Pendências · Tratativa',
    ownerLabel: 'Atendente / Estoque',
    defaultRole: 'atendente',
    defaultOperator: 'Atendente RotaPeças',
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
    ownerLabel: 'Setor Expedição',
    defaultRole: 'expedicao',
    defaultOperator: 'Expedição RotaPeças',
    defaultSource: 'setor_api',
  },
  {
    id: 'rota',
    label: 'Rota',
    shortLabel: 'Rota',
    sector: 'Logística · Motorista',
    ownerLabel: 'Motorista / Entrega',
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

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function sanitizeOrderCode(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40);
  return cleaned || `PED-${Date.now()}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function mapFirestoreOrder(
  orderCode: string,
  data: Record<string, unknown>
): OrderRecord {
  return {
    orderCode,
    chatId: typeof data.chatId === 'string' ? data.chatId : '',
    clientUid: typeof data.clientUid === 'string' ? data.clientUid : undefined,
    customerName:
      typeof data.customerName === 'string' ? data.customerName : 'Cliente',
    customerPhone:
      typeof data.customerPhone === 'string' ? data.customerPhone : '',
    deliveryAddress:
      typeof data.deliveryAddress === 'string' ? data.deliveryAddress : '',
    quoteNumber:
      typeof data.quoteNumber === 'string' ? data.quoteNumber : undefined,
    items: Array.isArray(data.items) ? (data.items as QuoteItem[]) : undefined,
    amount: typeof data.amount === 'number' ? data.amount : 0,
    paymentMethod: data.paymentMethod as PaymentMethod | undefined,
    paymentStatus:
      data.paymentStatus === 'pago' || data.paymentStatus === 'aguardando'
        ? data.paymentStatus
        : 'pendente',
    stage: (typeof data.stage === 'string'
      ? data.stage
      : 'fechar_pedido') as OrderStage,
    currentSector:
      typeof data.currentSector === 'string'
        ? data.currentSector
        : 'Comercial · Chat',
    currentResponsible:
      typeof data.currentResponsible === 'string'
        ? data.currentResponsible
        : 'Atendente RotaPeças',
    hasSeparated: Boolean(data.hasSeparated),
    hasConferred: Boolean(data.hasConferred),
    pendencyChecked: Boolean(data.pendencyChecked),
    requiresHumanIntervention: Boolean(data.requiresHumanIntervention),
    humanInterventionResolved: Boolean(data.humanInterventionResolved),
    paymentReleased: Boolean(data.paymentReleased),
    pendingReason:
      typeof data.pendingReason === 'string' ? data.pendingReason : undefined,
    trackingCode:
      typeof data.trackingCode === 'string' ? data.trackingCode : undefined,
    deliveryNearbyAt:
      typeof data.deliveryNearbyAt === 'string'
        ? data.deliveryNearbyAt
        : undefined,
    timeline: Array.isArray(data.timeline)
      ? (data.timeline as OrderTimelineEvent[])
      : [],
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export function buildPixPayload(orderCode: string, amount: number): string {
  const cleanCode = orderCode.replace(/[^A-Z0-9]/gi, '');
  const cents = Math.round(amount * 100);
  return `00020126580014BR.GOV.BCB.PIX0136rotapecas-pix-${cleanCode.toLowerCase()}5204000053039865406${(cents / 100).toFixed(2)}5802BR5915ROTAPECAS AUTO6009SAO PAULO62120508${cleanCode}6304A1B2`;
}

export async function fetchOrders(clientUid?: string): Promise<OrderRecord[]> {
  const current = auth.currentUser;
  if (!current) return [];
  const path = 'orders';
  try {
    const colRef = collection(db, 'orders');
    const q = clientUid
      ? query(colRef, where('clientUid', '==', clientUid), limit(50))
      : query(colRef, orderBy('updatedAt', 'desc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapFirestoreOrder(d.id, d.data() as Record<string, unknown>))
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeOrders(
  clientUid: string | null,
  onData: (orders: OrderRecord[]) => void
): Unsubscribe {
  const colRef = collection(db, 'orders');
  const q = clientUid
    ? query(colRef, where('clientUid', '==', clientUid), limit(50))
    : query(colRef, orderBy('updatedAt', 'desc'), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) =>
          mapFirestoreOrder(d.id, d.data() as Record<string, unknown>)
        )
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'orders');
    }
  );
}

export async function createOrder(payload: {
  orderCode: string;
  chatId: string;
  clientUid?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  quoteNumber?: string;
  items?: QuoteItem[];
  amount: number;
  paymentMethod?: PaymentMethod;
  paymentStatus?: 'pendente' | 'aguardando' | 'pago';
  stage?: OrderStage;
  operator?: string;
  note?: string;
  source?: EventSource;
}): Promise<{ order: OrderRecord; event?: OrderTimelineEvent }> {
  const current = auth.currentUser;
  if (!current) throw new Error('Usuário não autenticado.');

  const safeCode = sanitizeOrderCode(payload.orderCode);
  const path = `orders/${safeCode}`;

  // Resolve clientUid from chat document if caller is staff
  let clientUid = payload.clientUid || current.uid;
  try {
    const chatSnap = await getDoc(doc(db, 'chats', payload.chatId));
    if (chatSnap.exists() && typeof chatSnap.data().clientUid === 'string') {
      clientUid = chatSnap.data().clientUid as string;
    }
  } catch {
    // keep fallback
  }

  const nowIso = new Date().toISOString();
  const initialStage: OrderStage = payload.stage || 'fechar_pedido';
  const event: OrderTimelineEvent = {
    id: `ev_${Date.now()}`,
    orderCode: safeCode,
    stage: initialStage,
    sector: 'Comercial · Chat',
    operator: payload.operator || current.displayName || 'RotaPeças',
    actorRole: payload.source === 'cliente_chat' ? 'cliente' : 'atendente',
    source: payload.source || 'cliente_chat',
    note: payload.note || `Pedido ${safeCode} criado.`,
    timestamp: nowIso,
  };

  const docData = stripUndefined({
    orderCode: safeCode,
    chatId: payload.chatId,
    clientUid,
    customerName: (payload.customerName || 'Cliente').slice(0, 120),
    customerPhone: (payload.customerPhone || '').slice(0, 32),
    deliveryAddress: (payload.deliveryAddress || 'A confirmar').slice(0, 260),
    quoteNumber: payload.quoteNumber?.slice(0, 40),
    amount: Math.max(0, Number(payload.amount) || 0),
    paymentMethod: payload.paymentMethod,
    paymentStatus: payload.paymentStatus || 'pendente',
    stage: initialStage,
    currentSector: 'Comercial · Chat',
    currentResponsible: (payload.operator || 'Atendente RotaPeças').slice(0, 120),
    hasSeparated: false,
    hasConferred: false,
    pendencyChecked: false,
    requiresHumanIntervention: false,
    humanInterventionResolved: false,
    paymentReleased: false,
    items: Array.isArray(payload.items) ? payload.items.slice(0, 50) : undefined,
    timeline: [event],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'orders', safeCode), docData);
    await recordAuditLog({
      category: 'pedido',
      severity: 'info',
      action: 'Pedido registrado',
      target: safeCode,
      details: `Pedido ${safeCode} de ${docData.customerName} (R$ ${docData.amount.toFixed(2)}).`,
      actorName: payload.operator,
    });

    const snap = await getDoc(doc(db, 'orders', safeCode));
    return {
      order: mapFirestoreOrder(
        safeCode,
        (snap.data() || docData) as Record<string, unknown>
      ),
      event,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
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
): Promise<{
  order: OrderRecord;
  event: OrderTimelineEvent;
  events?: OrderTimelineEvent[];
}> {
  const safeCode = sanitizeOrderCode(orderCode);
  const path = `orders/${safeCode}`;
  const current = auth.currentUser;
  if (!current) throw new Error('Usuário não autenticado.');

  try {
    const ref = doc(db, 'orders', safeCode);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error(`Pedido ${safeCode} não encontrado.`);
    }
    const existing = mapFirestoreOrder(
      safeCode,
      snap.data() as Record<string, unknown>
    );
    const isClientActor = existing.clientUid === current.uid;

    const stageMeta = ORDER_PIPELINE_STAGES.find((s) => s.id === payload.stage);
    const nowIso = new Date().toISOString();
    let finalStage = payload.stage;
    let paymentReleased = existing.paymentReleased;
    let paymentStatus = payload.paymentStatus ?? existing.paymentStatus;
    let hasSeparated = existing.hasSeparated;
    let hasConferred = existing.hasConferred;
    let pendencyChecked = existing.pendencyChecked;
    let requiresHumanIntervention = existing.requiresHumanIntervention;
    let humanInterventionResolved = existing.humanInterventionResolved;
    let pendingReason = existing.pendingReason;

    if (payload.stage === 'separar') hasSeparated = true;
    if (payload.stage === 'conferencia') {
      hasSeparated = true;
      hasConferred = true;
    }
    if (payload.stage === 'pendencias') {
      pendencyChecked = true;
      if (payload.pendencyOutcome === 'com_problema' || payload.requiresHumanIntervention) {
        requiresHumanIntervention = true;
        humanInterventionResolved = false;
        pendingReason =
          payload.note ||
          'Divergência detectada na conferência. Aguardando tratativa.';
      } else {
        requiresHumanIntervention = false;
        humanInterventionResolved = true;
        if (
          existing.paymentMethod === 'dinheiro' ||
          existing.paymentMethod === 'faturado'
        ) {
          finalStage = 'despacho';
          paymentReleased = true;
        } else {
          finalStage = 'pagamento';
          paymentReleased = true;
          if (paymentStatus === 'pendente') paymentStatus = 'aguardando';
        }
      }
    }
    if (payload.stage === 'pagamento') {
      paymentReleased = true;
      requiresHumanIntervention = false;
      humanInterventionResolved = true;
      if (paymentStatus === 'pendente') paymentStatus = 'aguardando';
    }
    if (paymentStatus === 'pago' && finalStage === 'pagamento') {
      finalStage = 'despacho';
    }

    const event: OrderTimelineEvent = {
      id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      orderCode: safeCode,
      stage: finalStage,
      sector: payload.sector || stageMeta?.sector || existing.currentSector,
      operator: payload.operator || stageMeta?.defaultOperator || 'RotaPeças',
      actorRole: payload.actorRole || stageMeta?.defaultRole || 'atendente',
      source: payload.source || stageMeta?.defaultSource || 'chat_atendente',
      note:
        payload.note ||
        `Etapa atualizada para ${STAGE_LABEL_MAP[finalStage]}.`,
      timestamp: nowIso,
    };

    const nextTimeline = [...existing.timeline, event].slice(-50);

    const updateFields = isClientActor
      ? stripUndefined({
          paymentMethod: payload.paymentMethod ?? existing.paymentMethod,
          paymentStatus,
          stage: finalStage,
          currentSector: event.sector.slice(0, 80),
          timeline: nextTimeline,
          updatedAt: serverTimestamp(),
        })
      : stripUndefined({
          paymentMethod: payload.paymentMethod ?? existing.paymentMethod,
          paymentStatus,
          stage: finalStage,
          currentSector: event.sector.slice(0, 80),
          currentResponsible: event.operator.slice(0, 120),
          hasSeparated,
          hasConferred,
          pendencyChecked,
          requiresHumanIntervention,
          humanInterventionResolved,
          paymentReleased,
          pendingReason: pendingReason?.slice(0, 300),
          trackingCode: (payload.trackingCode ?? existing.trackingCode)?.slice(0, 80),
          timeline: nextTimeline,
          updatedAt: serverTimestamp(),
        });

    await updateDoc(ref, updateFields);

    // If payment was released for Pix/Cartão by staff, push priority payment card to chat
    if (
      !isClientActor &&
      paymentReleased &&
      !existing.paymentReleased &&
      (existing.paymentMethod === 'pix' || existing.paymentMethod === 'credito') &&
      paymentStatus !== 'pago' &&
      existing.chatId
    ) {
      const method = existing.paymentMethod;
      await appendChatMessage(existing.chatId, {
        id: `msg_pay_${safeCode}_${Date.now()}`,
        chatId: existing.chatId,
        author: 'bot',
        authorName: 'Financeiro RotaPeças',
        text: `Conferência concluída! Seu pagamento do pedido ${safeCode} está liberado abaixo.`,
        timestamp: new Date().toISOString(),
        visibility: 'all',
        payment: {
          orderCode: safeCode,
          method,
          amount: existing.amount,
          status: 'aguardando',
          pixCode:
            method === 'pix'
              ? buildPixPayload(safeCode, existing.amount)
              : undefined,
          deliveryAddress: existing.deliveryAddress,
        },
      });
    }

    await recordAuditLog({
      category: 'pedido',
      severity:
        finalStage === 'pendencias' || finalStage === 'cancelado'
          ? 'warning'
          : 'info',
      action: `Pedido ${safeCode} → ${STAGE_LABEL_MAP[finalStage]}`,
      target: safeCode,
      details: event.note || `Etapa alterada por ${event.operator}.`,
      actorName: event.operator,
    });

    const freshSnap = await getDoc(ref);
    const updatedOrder = mapFirestoreOrder(
      safeCode,
      freshSnap.data() as Record<string, unknown>
    );
    return { order: updatedOrder, event, events: [event] };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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
}): Promise<{
  order: OrderRecord;
  event: OrderTimelineEvent;
  events?: OrderTimelineEvent[];
}> {
  return transitionOrder(payload.orderCode, {
    ...payload,
    source: 'setor_api',
  });
}

export async function runPrePaymentAuto(
  orderCode: string
): Promise<{ order: OrderRecord; events: OrderTimelineEvent[] }> {
  const events: OrderTimelineEvent[] = [];
  const step1 = await sendSectorWebhook({
    orderCode,
    stage: 'separar',
    sector: 'Estoque · WMS',
    operator: 'Estoque RotaPeças',
    actorRole: 'estoque',
    note: 'Peças separadas automaticamente para conferência.',
  });
  events.push(step1.event);

  const step2 = await sendSectorWebhook({
    orderCode,
    stage: 'conferencia',
    sector: 'Conferência · Balcão',
    operator: 'Conferente',
    actorRole: 'conferencia',
    note: 'Itens conferidos sem divergência.',
  });
  events.push(step2.event);

  const step3 = await sendSectorWebhook({
    orderCode,
    stage: 'pendencias',
    sector: 'Pendências · Verificação',
    operator: 'Sistema RotaPeças',
    actorRole: 'conferencia',
    pendencyOutcome: 'sem_pendencia',
    requiresHumanIntervention: false,
    note: 'Conferência aprovada sem pendências. Próxima etapa liberada.',
  });
  events.push(step3.event);

  return { order: step3.order, events };
}

export async function resetServerOrders(): Promise<OrderRecord[]> {
  return fetchOrders();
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
      operator: 'Equipe Estoque',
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
      operator: 'Conferente',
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
      operator: 'Sistema RotaPeças',
      actorRole: 'conferencia',
      pendencyOutcome: 'sem_pendencia',
      requiresHumanIntervention: false,
      note:
        noteOverride ||
        (order.paymentMethod === 'dinheiro'
          ? 'Conferência aprovada sem pendências. Pedido em Dinheiro liberado para despacho.'
          : order.paymentMethod === 'faturado'
          ? 'Conferência aprovada sem pendências. Pedido Faturado (empresa) liberado para despacho.'
          : 'Conferência aprovada sem pendências. Tela de pagamento liberada no chat.'),
    });
    return res.order;
  }

  if (action === 'pendencias_problema') {
    const res = await sendSectorWebhook({
      orderCode: order.orderCode,
      stage: 'pendencias',
      sector: 'Pendências · Estoque',
      operator: 'Conferente',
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
      operator: auth.currentUser?.displayName || 'Atendente RotaPeças',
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
      operator: 'Expedição RotaPeças',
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
      operator: 'Entregador Rota',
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
    operator: 'Entregador Rota',
    actorRole: 'motorista',
    note: noteOverride || 'Entrega finalizada e recebida pelo destinatário.',
  });
  return res.order;
}

export function findOrderCardMessageId(
  messages: ChatMessage[],
  orderCode: string
): string | undefined {
  const target = orderCode.toLowerCase();
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].orderCardCode?.toLowerCase() === target) {
      return messages[i].id;
    }
  }
  return undefined;
}

export async function notifyNearDelivery(
  orderCode: string
): Promise<OrderRecord> {
  const safeCode = sanitizeOrderCode(orderCode);
  const path = `orders/${safeCode}`;
  try {
    const ref = doc(db, 'orders', safeCode);
    const nowIso = new Date().toISOString();
    await updateDoc(ref, {
      deliveryNearbyAt: nowIso,
      updatedAt: serverTimestamp(),
    });
    const snap = await getDoc(ref);
    const order = mapFirestoreOrder(
      safeCode,
      snap.data() as Record<string, unknown>
    );
    if (order.chatId) {
      await appendChatMessage(order.chatId, {
        id: `msg_near_${safeCode}_${Date.now()}`,
        chatId: order.chatId,
        author: 'system',
        authorName: 'Logística RotaPeças',
        text: `O entregador do pedido ${safeCode} está chegando ao seu endereço!`,
        timestamp: nowIso,
        visibility: 'all',
        orderCardCode: safeCode,
      });
    }
    return order;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
