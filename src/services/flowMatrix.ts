import {
  ChatCategory,
  ChatConversation,
  ChatStatus,
  FlowPriority,
  QueueBucket,
  ResolutionReason,
} from '../types/chat';

export const WAITING_TIMEOUT_MS = 15 * 60 * 1000;

export interface FlowConfig {
  label: string;
  shortLabel: string;
  priority: FlowPriority;
  slaDescription: string;
}

export const FLOW_CONFIG: Record<ChatCategory, FlowConfig> = {
  orcamento: {
    label: 'Orçamento / Cotação',
    shortLabel: 'Orçamento',
    priority: 'normal',
    slaDescription: 'Entra na Fila → Abertas (humano) → Aguardando (15 min)',
  },
  fechar_pedido: {
    label: 'Pedido (Fechamento)',
    shortLabel: 'Pedido',
    priority: 'alta',
    slaDescription: 'Prioridade máxima em Abertas',
  },
  pedido: {
    label: 'Status de Pedido / Entrega',
    shortLabel: 'Status',
    priority: 'baixa',
    slaDescription: 'Consulta rápida',
  },
  reclamacao: {
    label: 'Reclamação / Garantia',
    shortLabel: 'Garantia',
    priority: 'alta',
    slaDescription: 'Fluxo sensível · prioridade alta',
  },
  cancelamento: {
    label: 'Devolução / Cancelamento',
    shortLabel: 'Devolução',
    priority: 'alta',
    slaDescription: 'Fluxo sensível · prioridade alta',
  },
  informacoes: {
    label: 'Ajuda / Dúvida Técnica',
    shortLabel: 'Ajuda',
    priority: 'normal',
    slaDescription: 'SLA padrão',
  },
  geral: {
    label: 'Atendimento Geral',
    shortLabel: 'Geral',
    priority: 'normal',
    slaDescription: 'SLA padrão',
  },
};

export interface QueueBucketMeta {
  id: QueueBucket;
  label: string;
  ruleSummary: string;
}

export const QUEUE_BUCKETS: QueueBucketMeta[] = [
  {
    id: 'fila',
    label: 'Fila',
    ruleSummary: 'Somente o bot respondeu neste turno — aguardando 1º contato humano.',
  },
  {
    id: 'abertas',
    label: 'Abertas',
    ruleSummary: 'Contato humano iniciado. Retornos para comprar orçamento ficam no topo com prioridade.',
  },
  {
    id: 'aguardando',
    label: 'Aguardando',
    ruleSummary: 'Resposta/orçamento enviado — o bot encerra automaticamente após 15 min sem retorno.',
  },
  {
    id: 'encerradas',
    label: 'Encerradas',
    ruleSummary: 'Encerradas após 15 min ou finalizadas. Novo contato entra na Fila; compra de orçamento reabre em Abertas.',
  },
];

export const RESOLUTION_LABEL: Record<ResolutionReason, string> = {
  convertido: 'Convertido em Pedido',
  perdido: 'Não convertido / Perdido',
  expirado: 'Encerrado após 15 min de espera',
  concluido: 'Concluído',
};

export const SLA_PAUSED_STATUSES: ReadonlySet<ChatStatus> = new Set([
  'aguardando_cliente',
  'aguardando_pagamento',
  'aguardando_interno',
  'resolvido',
  'fechado',
]);

export function isSlaPaused(status: ChatStatus): boolean {
  return SLA_PAUSED_STATUSES.has(status);
}

export function getQueueBucket(
  chat: Pick<ChatConversation, 'status'>
): QueueBucket {
  if (chat.status === 'resolvido' || chat.status === 'fechado') {
    return 'encerradas';
  }
  if (
    chat.status === 'aguardando_cliente' ||
    chat.status === 'aguardando_pagamento' ||
    chat.status === 'aguardando_interno'
  ) {
    return 'aguardando';
  }
  if (chat.status === 'em_atendimento') {
    return 'abertas';
  }
  return 'fila';
}

export function getFlowPriority(
  chat: Pick<ChatConversation, 'category' | 'priority' | 'returnedFromClosedQuote'>
): FlowPriority {
  if (chat.returnedFromClosedQuote) return 'alta';
  return chat.priority ?? FLOW_CONFIG[chat.category]?.priority ?? 'normal';
}

export function getPriorityRank(priority: FlowPriority): number {
  if (priority === 'alta') return 0;
  if (priority === 'normal') return 1;
  return 2;
}

export function getRemainingWaitingMs(
  chat: Pick<ChatConversation, 'status' | 'waitingSince' | 'autoCloseAt' | 'updatedAt'>,
  nowMs: number = Date.now()
): number | null {
  if (getQueueBucket(chat) !== 'aguardando') return null;
  if (chat.autoCloseAt) {
    return Math.max(0, new Date(chat.autoCloseAt).getTime() - nowMs);
  }
  if (chat.waitingSince) {
    return Math.max(
      0,
      new Date(chat.waitingSince).getTime() + WAITING_TIMEOUT_MS - nowMs
    );
  }
  return null;
}

export function formatCountdownMmSs(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function compareChatsForBucket(
  a: ChatConversation,
  b: ChatConversation,
  bucket: QueueBucket | 'all'
): number {
  const bucketOrder: Record<QueueBucket, number> = {
    fila: 0,
    abertas: 1,
    aguardando: 2,
    encerradas: 3,
  };

  if (bucket === 'all') {
    const bDiff = bucketOrder[getQueueBucket(a)] - bucketOrder[getQueueBucket(b)];
    if (bDiff !== 0) return bDiff;
  }

  // Inside Abertas, customers returning to buy a closed quote ALWAYS get top priority
  if (bucket === 'abertas' || bucket === 'all') {
    const returnDiff =
      Number(Boolean(b.returnedFromClosedQuote)) -
      Number(Boolean(a.returnedFromClosedQuote));
    if (returnDiff !== 0) return returnDiff;
  }

  // Inside Aguardando, sort by soonest auto-close deadline first
  if (bucket === 'aguardando') {
    const remA = getRemainingWaitingMs(a) ?? Number.MAX_SAFE_INTEGER;
    const remB = getRemainingWaitingMs(b) ?? Number.MAX_SAFE_INTEGER;
    if (remA !== remB) return remA - remB;
  }

  const prioDiff =
    getPriorityRank(getFlowPriority(a)) - getPriorityRank(getFlowPriority(b));
  if (prioDiff !== 0) return prioDiff;

  // Inside Fila, oldest waiting customer first (FIFO) unless higher priority
  if (bucket === 'fila') {
    return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
  }

  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}
