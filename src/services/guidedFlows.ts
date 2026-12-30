import { formatVehicleLabel, formatVehicleShortLabel } from '../data/vehicleCatalog';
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

function handoff(
  chat: ChatConversation,
  category: 'orcamento' | 'fechar_pedido' | 'cancelamento',
  text: string,
  attendantSummary?: { authorName: string; text: string },
  extra: Partial<SimulatedReplyResult> = {}
) {
  return message(chat, text, 'human_handoff', undefined, {
    nextCategory: category,
    nextStatus: 'aguardando',
    attendantMessage: attendantSummary
      ? {
          chatId: chat.id,
          author: 'client',
          authorName: attendantSummary.authorName,
          text: attendantSummary.text,
          visibility: 'attendant_only',
        }
      : undefined,
    ...extra,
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

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function pendingQuotes(chat: ChatConversation) {
  return chat.messages.filter((m) => m.quote && m.quote.status !== 'recusado');
}

function recentSavedQuotes(chat: ChatConversation) {
  return pendingQuotes(chat).slice(-3).reverse();
}

function formatQuoteOptionLabel(
  chat: ChatConversation,
  msg: ChatConversation['messages'][number]
): string {
  const quote = msg.quote!;
  const total = quote.items.reduce(
    (sum, item) => sum + item.qty * item.unitPrice,
    0
  );
  const rawCar =
    quote.vehicleLabel?.trim() ||
    (chat.vehicleLabel && chat.vehicleLabel !== 'Sem veículo'
      ? chat.vehicleLabel.trim()
      : '');
  return rawCar
    ? `${quote.quoteNumber} · ${formatBRL(total)} · ${rawCar}`
    : `${quote.quoteNumber} · ${formatBRL(total)}`;
}

export function guidedRoute(
  route: ClientRoute, chat: ChatConversation, vehicles: Vehicle[], orders: OrderRecord[]
): SimulatedReplyResult | undefined {
  if (route === 'novo_orcamento') {
    return message(
      chat,
      'Selecione uma opção de veículo para o orçamento:',
      'quote_vehicle',
      [
        reply('vehicle-none', '1 - Sem informar veículo', 'vehicle-none'),
        {
          id: 'vehicle-new',
          label: '2 - Informar veículo',
          value: '__INLINE_ADD_VEHICLE__',
        },
        ...vehicles.map((v, idx) =>
          reply(
            'vehicle-' + v.id,
            `${idx + 3} - ${formatVehicleShortLabel(v)}`,
            'vehicle:' + v.id
          )
        ),
      ],
      { nextCategory: 'orcamento', nextTitle: 'Novo orçamento', nextSelection: '' }
    );
  }
  if (route === 'efetuar_pedido') {
    const quotes = recentSavedQuotes(chat);
    if (quotes.length > 0) {
      return message(
        chat,
        'Encontrei seus últimos orçamentos salvos. Selecione um para abrir e confirmar o pedido ou pedir alteração:',
        'order_choice',
        [
          ...quotes.map((m) => ({
            id: 'quote-' + m.id,
            label: formatQuoteOptionLabel(chat, m),
            value: '__OPEN_QUOTE__:' + m.id,
          })),
          { id: 'order-new-quote', label: 'Fazer novo orçamento', value: 'Novo orçamento' },
        ],
        { nextCategory: 'fechar_pedido', nextSelection: '' }
      );
    }

    return message(
      chat,
      'Antes de pedir precisamos fazer o orçamento. Escreva a lista do que você quer:',
      'quote_parts',
      undefined,
      {
        nextCategory: 'orcamento',
        nextTitle: 'Orçamento urgente (Pedido)',
        nextSelection: 'urgent_from_order',
        nextPriority: 'alta',
        nextPriorityReason: 'Urgência · Cliente quer efetuar pedido sem orçamento',
      }
    );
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
  chat: ChatConversation,
  input: string,
  vehicles: Vehicle[],
  orders: OrderRecord[],
  senderLabel = 'Cliente'
): SimulatedReplyResult | undefined {
  const command = input.startsWith(FLOW) ? input.slice(FLOW.length) : '';
  const stage = chat.botStage;
  if (stage === 'cancel_reason') return guidedRoute('cancelar_pedido', chat, vehicles, orders);
  if (stage === 'order_code') return guidedRoute('status_pedido', chat, vehicles, orders);

  if (stage === 'quote_vehicle') {
    const trimmed = input.trim().toLowerCase();
    const typedIndex = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;

    if (
      command === 'vehicle-new' ||
      typedIndex === 2 ||
      trimmed === 'informar veiculo' ||
      trimmed === 'informar veículo'
    ) {
      return message(
        chat,
        'Preencha os dados do veículo no formulário abaixo.',
        'quote_vehicle_details'
      );
    }

    const isNone =
      command === 'vehicle-none' ||
      typedIndex === 1 ||
      trimmed.includes('sem informar') ||
      trimmed === 'sem veiculo' ||
      trimmed === 'sem veículo';

    const vehicle = command.startsWith('vehicle:')
      ? vehicles.find((v) => v.id === command.slice(8))
      : !Number.isNaN(typedIndex) && typedIndex >= 3
        ? vehicles[typedIndex - 3]
        : undefined;

    if (!vehicle && !isNone) {
      return guidedRoute('novo_orcamento', chat, vehicles, orders);
    }
    const label = vehicle ? formatVehicleLabel(vehicle) : 'Sem veículo';
    return message(
      chat,
      'Informe a lista de peças que precisa cotar. Inclua códigos, quantidades ou detalhes se souber.',
      'quote_parts',
      undefined,
      {
        nextCategory: 'orcamento',
        nextVehicleId: vehicle?.id || '',
        nextVehicleLabel: label,
      }
    );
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
    const isUrgentFromOrder = chat.flowSelection === 'urgent_from_order';
    const vehicleInfo =
      chat.vehicleLabel && chat.vehicleLabel !== 'Sem veículo'
        ? chat.vehicleLabel.trim()
        : 'Não informado';
    const summaryText = [
      isUrgentFromOrder
        ? '[URGÊNCIA · QUER PEDIR] Solicitação de orçamento'
        : 'Solicitação de orçamento',
      `Veículo: ${vehicleInfo}`,
      `Peças solicitadas:\n${input.trim()}`,
    ].join('\n');
    return handoff(
      chat,
      'orcamento',
      isUrgentFromOrder
        ? 'Lista recebida! Encaminhei seu orçamento com urgência para o vendedor responder.'
        : 'Lista recebida. Aguarde, um atendente irá responder com o orçamento.',
      { authorName: senderLabel, text: summaryText },
      isUrgentFromOrder
        ? {
            nextPriority: 'alta',
            nextPriorityReason: 'Urgência · Cliente quer efetuar pedido sem orçamento',
            nextTitle: 'Orçamento urgente (Pedido)',
            nextSelection: '',
          }
        : { nextSelection: '' }
    );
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
    return handoff(
      chat,
      'fechar_pedido',
      'Pedido recebido. Aguarde o retorno do atendente para confirmar os detalhes.',
      {
        authorName: senderLabel,
        text: `Solicitação de pedido\n${input.trim()}`,
      }
    );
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
    const quote = chat.flowSelection
      ? pendingQuotes(chat).find((m) => m.id === chat.flowSelection)?.quote
      : undefined;
    const summaryText = quote
      ? `Alteração no orçamento ${quote.quoteNumber}\n${input.trim()}`
      : `Pedido solicitado pelo cliente\n${input.trim()}`;
    return handoff(
      chat,
      'fechar_pedido',
      'Solicitação recebida. Aguarde o atendente confirmar seu pedido ou as alterações.',
      { authorName: senderLabel, text: summaryText }
    );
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
    if (command === 'seller') {
      return handoff(
        chat,
        'cancelamento',
        'Solicitação encaminhada. Aguarde o retorno do vendedor.',
        {
          authorName: senderLabel,
          text: 'Cancelamento / Devolução\nCliente solicitou atendimento direto com o vendedor.',
        }
      );
    }
    const order = command.startsWith('return:') ? orders.find((o) => o.orderCode === command.slice(7) && o.stage !== 'cancelado') : undefined;
    if (!order) return guidedRoute('cancelar_pedido', chat, vehicles, orders);
    return message(chat, 'No pedido ' + order.orderCode + ', quais itens deseja cancelar ou devolver? Informe também as quantidades.', 'return_items', undefined, {
      nextCategory: 'cancelamento', nextSelection: order.orderCode,
    });
  }
  if (stage === 'return_items') {
    const orderCode = (chat.flowSelection || '').split('||')[0];
    return message(chat, 'Informe o motivo do cancelamento ou da devolução.', 'return_reason', undefined, {
      nextSelection: `${orderCode}||${input.trim()}`,
    });
  }
  if (stage === 'return_reason') {
    const [orderCode, itemsText] = (chat.flowSelection || '').split('||');
    const lines = [
      'Solicitação de cancelamento / devolução',
      orderCode ? `Pedido: ${orderCode}` : '',
      itemsText ? `Itens: ${itemsText}` : '',
      `Motivo: ${input.trim()}`,
    ].filter(Boolean);
    return handoff(
      chat,
      'cancelamento',
      'Solicitação do pedido ' + (orderCode || '') + ' encaminhada para análise. Aguarde o retorno do vendedor.',
      { authorName: senderLabel, text: lines.join('\n') }
    );
  }
  return undefined;
}
