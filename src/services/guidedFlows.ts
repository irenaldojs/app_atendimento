import type { BotStage, ChatConversation, OrderRecord, QuickReplyOption, Vehicle } from '../types/chat';
import type { ClientRoute, SimulatedReplyResult } from './botSimulator';
import { STAGE_LABEL_MAP } from './ordersApi';

const FLOW = '__FLOW__:';
const reply = (id: string, label: string, command: string): QuickReplyOption => ({
  id, label, value: FLOW + command,
});

function message(
  chat: ChatConversation,
  text: string,
  nextStage: BotStage,
  options?: QuickReplyOption[],
  extra: Partial<SimulatedReplyResult> = {}
): SimulatedReplyResult {
  return {
    botMessage: {
      chatId: chat.id,
      author: 'bot',
      authorName: 'Assistente RotaPeças',
      text,
      quickReplies: options?.length ? options : undefined,
    },
    nextStage,
    nextStatus: 'bot',
    ...extra,
  };
}

function handoff(chat: ChatConversation, category: 'orcamento' | 'fechar_pedido' | 'cancelamento', text: string) {
  return message(chat, text, 'human_handoff', undefined, {
    nextCategory: category,
    nextStatus: 'aguardando',
  });
}

function dateKey(value: string | number): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

function dateFromInput(value: string): string {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';
  const [, day, month, year] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return '';
  return dateKey(Date.UTC(Number(year), Number(month) - 1, Number(day), 15));
}

function orderOptions(orders: OrderRecord[], action: string) {
  return orders.map((order) => reply(
    action + order.orderCode,
    order.orderCode + ' · ' + STAGE_LABEL_MAP[order.stage],
    action + order.orderCode
  ));
}

function recentOrders(orders: OrderRecord[], now = Date.now()) {
  return orders.filter((order) => {
    const age = now - new Date(order.createdAt).getTime();
    return age >= 0 && age <= 24 * 60 * 60 * 1000;
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function pendingQuotes(chat: ChatConversation) {
  return chat.messages.filter((m) => m.quote && m.quote.status !== 'recusado' && m.quote.status !== 'alteracao');
}

export function guidedRoute(
  route: ClientRoute, chat: ChatConversation, vehicles: Vehicle[], orders: OrderRecord[]
): SimulatedReplyResult | undefined {
  if (route === 'novo_orcamento') {
    return message(chat, 'Escolha um veículo da sua garagem, cadastre um novo ou continue sem veículo.', 'quote_vehicle', [
      ...vehicles.map((v) => reply('vehicle-' + v.id, [v.brand, v.model, v.year, v.plate].filter(Boolean).join(' · '), 'vehicle:' + v.id)),
      reply('vehicle-new', 'Cadastrar novo veículo', 'vehicle-new'),
      reply('vehicle-none', 'Sem veículo', 'vehicle-none'),
    ], { nextCategory: 'orcamento', nextTitle: 'Novo orçamento', nextSelection: '' });
  }
  if (route === 'efetuar_pedido') {
    const quotes = pendingQuotes(chat);
    return message(chat, quotes.length
      ? 'Escolha um orçamento salvo para efetuar o pedido, editar ou informar o pedido por texto.'
      : 'Não há orçamentos salvos nesta conversa. Você pode informar seu pedido por texto ou solicitar um novo orçamento.',
    'order_choice', [
      ...quotes.map((m) => reply('quote-' + m.id, 'Orçamento ' + m.quote!.quoteNumber, 'quote:' + m.id)),
      reply('order-manual', 'Efetuar pedido por texto', 'order-manual'),
      { id: 'order-new-quote', label: 'Novo orçamento', value: 'Novo orçamento' },
    ], { nextCategory: 'fechar_pedido', nextSelection: '' });
  }
  if (route === 'status_pedido') {
    return statusMenu(chat, recentOrders(orders));
  }
  if (route === 'cancelar_pedido') {
    const available = orders.filter((o) => o.stage !== 'cancelado');
    return message(chat, available.length
      ? 'Selecione o pedido que deseja cancelar ou devolver. Você também pode falar com o vendedor.'
      : 'Não encontrei pedidos disponíveis para selecionar. Se precisar, fale com o vendedor.',
    'return_choice', [
      ...orderOptions(available, 'return:'),
      reply('return-seller', 'Falar com o vendedor', 'seller'),
    ], { nextCategory: 'cancelamento', nextSelection: '' });
  }
  return undefined;
}

function statusMenu(chat: ChatConversation, orders: OrderRecord[]): SimulatedReplyResult {
  return message(chat, orders.length
    ? 'Escolha um pedido feito nas últimas 24 horas ou busque no histórico por data.'
    : 'Não há pedidos nas últimas 24 horas. Você pode buscar no histórico por data.',
  'status_choice', [
    ...orderOptions(orders, 'status:'),
    reply('status-date', 'Buscar histórico por data', 'status-date'),
  ], { nextCategory: 'pedido', nextSelection: '' });
}

export function guidedReply(
  chat: ChatConversation, input: string, vehicles: Vehicle[], orders: OrderRecord[]
): SimulatedReplyResult | undefined {
  const command = input.startsWith(FLOW) ? input.slice(FLOW.length) : '';
  const stage = chat.botStage;
  if (stage === 'cancel_reason') return guidedRoute('cancelar_pedido', chat, vehicles, orders);
  if (stage === 'order_code') return guidedRoute('status_pedido', chat, vehicles, orders);

  if (stage === 'quote_vehicle') {
    if (command === 'vehicle-new') {
      return message(chat, 'Informe marca, modelo e ano separados por vírgulas. A placa é opcional. Exemplo: Volkswagen, Gol, 2018, ABC1D23.', 'quote_vehicle_details');
    }
    const vehicle = command.startsWith('vehicle:') ? vehicles.find((v) => v.id === command.slice(8)) : undefined;
    if (!vehicle && command !== 'vehicle-none') return guidedRoute('novo_orcamento', chat, vehicles, orders);
    const label = vehicle ? [vehicle.brand, vehicle.model, vehicle.year, vehicle.plate].filter(Boolean).join(' · ') : 'Sem veículo';
    return message(chat, 'Informe a lista de peças que precisa cotar. Inclua códigos, quantidades ou detalhes se souber.', 'quote_parts', undefined, {
      nextCategory: 'orcamento', nextVehicleId: vehicle?.id || '', nextVehicleLabel: label,
    });
  }
  if (stage === 'quote_vehicle_details') {
    const [brand, model, year, plate] = input.split(',').map((part) => part.trim());
    if (!brand || !model || !/^\d{4}$/.test(year || '')) {
      return message(chat, 'Informe marca, modelo e ano separados por vírgulas. A placa é opcional.', stage);
    }
    return message(chat, 'Veículo informado. Agora envie a lista de peças que precisa cotar.', 'quote_parts', undefined, {
      nextCategory: 'orcamento', nextVehicleLabel: [brand, model, year, plate].filter(Boolean).join(' · '),
      nextNewVehicle: { brand, model, year, plate: plate || undefined },
    });
  }
  if (stage === 'quote_parts') {
    return handoff(chat, 'orcamento', 'Lista recebida. Aguarde, um atendente irá responder com o orçamento.');
  }
  if (stage === 'order_choice') {
    if (command.startsWith('quote:')) {
      const id = command.slice(6);
      const quote = pendingQuotes(chat).find((m) => m.id === id)?.quote;
      if (quote) return message(chat, 'Como deseja continuar com o orçamento ' + quote.quoteNumber + '?', 'order_quote_action', [
        { id: 'approve-' + id, label: 'Efetuar este pedido', value: '__APPROVE_QUOTE__:' + id },
        reply('edit-' + id, 'Editar orçamento', 'edit'),
      ], { nextCategory: 'fechar_pedido', nextSelection: id });
    }
    if (command === 'order-manual') return message(chat, 'Descreva por texto o pedido que deseja efetuar, com peças e quantidades.', 'order_manual');
    return handoff(chat, 'fechar_pedido', 'Pedido recebido. Aguarde o retorno do atendente para confirmar os detalhes.');
  }
  if (stage === 'order_quote_action') {
    if (command === 'edit') {
      const quote = pendingQuotes(chat).find((m) => m.id === chat.flowSelection)?.quote;
      return message(chat, 'Descreva as alterações desejadas no orçamento ' + (quote?.quoteNumber || 'selecionado') + '. O atendente fará a atualização.', 'order_manual');
    }
    return message(chat, 'Escolha uma ação para o orçamento selecionado.', stage, [
      { id: 'approve-current', label: 'Efetuar este pedido', value: '__APPROVE_QUOTE__:' + chat.flowSelection },
      reply('edit-current', 'Editar orçamento', 'edit'),
    ]);
  }
  if (stage === 'order_manual') {
    return handoff(chat, 'fechar_pedido', 'Solicitação recebida. Aguarde o atendente confirmar seu pedido ou as alterações.');
  }
  if (stage === 'status_choice') {
    if (command === 'status-date') return message(chat, 'Informe a data do pedido no formato DD/MM/AAAA.', 'status_date');
    const order = command.startsWith('status:') ? orders.find((o) => o.orderCode === command.slice(7)) : undefined;
    if (!order) return statusMenu(chat, recentOrders(orders));
    return message(chat,
      'Pedido ' + order.orderCode + '\nEtapa: ' + STAGE_LABEL_MAP[order.stage] +
      '\nSetor: ' + order.currentSector + '\nPagamento: ' + order.paymentStatus +
      '\nEntrega: ' + order.deliveryAddress,
      'status_choice', [reply('status-date', 'Buscar histórico por data', 'status-date')], { nextCategory: 'pedido' });
  }
  if (stage === 'status_date') {
    const date = dateFromInput(input);
    if (!date) return message(chat, 'Data inválida. Informe a data no formato DD/MM/AAAA.', stage);
    const found = orders.filter((o) => dateKey(o.createdAt) === date);
    return message(chat, found.length ? 'Pedidos encontrados nessa data. Escolha um para consultar.' : 'Nenhum pedido encontrado nessa data. Você pode buscar outra data.',
      'status_choice', [...orderOptions(found, 'status:'), reply('status-date', 'Buscar histórico por data', 'status-date')], { nextCategory: 'pedido' });
  }
  if (stage === 'return_choice') {
    if (command === 'seller') return handoff(chat, 'cancelamento', 'Solicitação encaminhada. Aguarde o retorno do vendedor.');
    const order = command.startsWith('return:') ? orders.find((o) => o.orderCode === command.slice(7) && o.stage !== 'cancelado') : undefined;
    if (!order) return guidedRoute('cancelar_pedido', chat, vehicles, orders);
    return message(chat, 'No pedido ' + order.orderCode + ', quais itens deseja cancelar ou devolver? Informe também as quantidades.', 'return_items', undefined, {
      nextCategory: 'cancelamento', nextSelection: order.orderCode,
    });
  }
  if (stage === 'return_items') return message(chat, 'Informe o motivo do cancelamento ou da devolução.', 'return_reason', undefined, { nextSelection: chat.flowSelection });
  if (stage === 'return_reason') {
    return handoff(chat, 'cancelamento', 'Solicitação do pedido ' + (chat.flowSelection || '') + ' encaminhada para análise. Aguarde o retorno do vendedor.');
  }
  return undefined;
}
