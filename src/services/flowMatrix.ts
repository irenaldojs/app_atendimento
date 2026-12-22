import {
  ChatCategory,
  ChatConversation,
  ChatStatus,
  FlowPriority,
  ResolutionReason,
} from '../types/chat';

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
    slaDescription: 'Roda em Novo/Aberto · pausa em Aguardando Cliente',
  },
  fechar_pedido: {
    label: 'Pedido (Fechamento)',
    shortLabel: 'Pedido',
    priority: 'alta',
    slaDescription: 'Prioridade máxima em Novo/Aberto',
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
    slaDescription: 'Pausa em Aguardando Cliente ou Fornecedor/Interno',
  },
  cancelamento: {
    label: 'Devolução / Cancelamento',
    shortLabel: 'Devolução',
    priority: 'alta',
    slaDescription: 'Fluxo sensível · pausa em Aguardando Cliente/Interno',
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

export const RESOLUTION_LABEL: Record<ResolutionReason, string> = {
  convertido: 'Convertido em Pedido',
  perdido: 'Não convertido / Perdido',
  expirado: 'Expirado por inatividade',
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

export function getFlowPriority(chat: Pick<ChatConversation, 'category' | 'priority'>): FlowPriority {
  return chat.priority ?? FLOW_CONFIG[chat.category]?.priority ?? 'normal';
}

export function getPriorityRank(priority: FlowPriority): number {
  if (priority === 'alta') return 0;
  if (priority === 'normal') return 1;
  return 2;
}
