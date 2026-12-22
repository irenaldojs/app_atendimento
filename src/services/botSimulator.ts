import {
  BotStage,
  ChatCategory,
  ChatConversation,
  ChatMessage,
  ChatStatus,
  FlowPriority,
  OrderRecord,
  PaymentMethod,
  QuickReplyOption,
  QuoteCardData,
  UserSession,
  Vehicle,
} from '../types/chat';
import { STAGE_LABEL_MAP } from './ordersApi';
import { guidedReply, guidedRoute } from './guidedFlows';

export type ClientRoute =
  | 'novo_orcamento'
  | 'efetuar_pedido'
  | 'status_pedido'
  | 'cancelar_pedido'
  | 'duvidas';

export interface SimulatedReplyResult {
  botMessage: Omit<ChatMessage, 'id' | 'timestamp'> | null;
  attendantMessage?: Omit<ChatMessage, 'id' | 'timestamp'>;
  nextStage: BotStage;
  nextCategory?: ChatCategory;
  nextStatus?: ChatStatus;
  nextTitle?: string;
  nextVehicleId?: string;
  nextVehicleLabel?: string;
  nextAttendant?: string;
  nextDeliveryAddress?: string;
  nextPaymentMethod?: PaymentMethod;
  nextApprovedTotal?: number;
  nextApprovedQuoteNumber?: string;
  nextOrderCode?: string;
  nextCancelOrderCode?: string;
  nextSelection?: string;
  nextNewVehicle?: Omit<Vehicle, 'id'>;
  nextPriority?: FlowPriority;
  nextPriorityReason?: string;
}

const DEFAULT_ROUTE_REPLIES: QuickReplyOption[] = [
  { id: 'qr-nav-orc', label: 'Novo orçamento', value: 'Novo orçamento' },
  { id: 'qr-nav-ped', label: 'Efetuar pedido', value: 'Efetuar pedido' },
  { id: 'qr-nav-sts', label: 'Status do pedido', value: 'Status do pedido' },
  { id: 'qr-nav-can', label: 'Cancelar/Devolução', value: 'Cancelar pedido' },
];

function getPendingQuotesFromChat(
  chat: ChatConversation
): { messageId: string; quote: QuoteCardData; total: number }[] {
  const result: { messageId: string; quote: QuoteCardData; total: number }[] = [];
  for (const m of chat.messages) {
    if (m.quote && m.quote.status === 'pendente') {
      const total = m.quote.items.reduce(
        (sum, item) => sum + item.qty * item.unitPrice,
        0
      );
      result.push({ messageId: m.id, quote: m.quote, total });
    }
  }
  return result;
}

export function buildRouteReply(
  route: ClientRoute,
  chat: ChatConversation,
  _session: UserSession,
  vehicles: Vehicle[],
  orders: OrderRecord[]
): SimulatedReplyResult {
  const guided = guidedRoute(route, chat, vehicles, orders);
  if (guided) return guided;

  return {
    botMessage: {
      chatId: chat.id,
      author: 'bot',
      authorName: 'Assistente RotaPeças',
      text: `Dúvidas e informações da ${chat.branch}. Selecione um tópico ou pergunte diretamente:`,
      quickReplies: [
        { id: 'qr-hor', label: 'Horário e endereço', value: 'Horário e endereço' },
        { id: 'qr-pag', label: 'Formas de pagamento', value: 'Formas de pagamento' },
        { id: 'qr-gar', label: 'Garantia e trocas', value: 'Garantia e trocas' },
        { id: 'qr-hum', label: 'Falar com atendente', value: 'Falar com atendente' },
      ],
    },
    nextStage: 'info_topic',
    nextCategory: 'informacoes',
    nextStatus: 'bot',
  };
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/**
 * Triggered immediately when the client clicks "Aprovar" on a quote card.
 * Checks if the client has registration + saved address, or asks to register/provide address.
 */
export function startApprovalCheckout(
  chat: ChatConversation,
  session: UserSession,
  quote: QuoteCardData
): SimulatedReplyResult & { botMessage: NonNullable<SimulatedReplyResult['botMessage']> } {
  const total = quote.items.reduce(
    (sum, item) => sum + item.qty * item.unitPrice,
    0
  );
  const registeredAddress = session.address || chat.customerAddress;
  const hasRegistration =
    !session.isAnonymous && Boolean(registeredAddress?.trim());

  if (hasRegistration && registeredAddress) {
    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Orçamento ${quote.quoteNumber} aprovado (${formatBRL(total)})! Localizei seu cadastro em nome de ${session.name}. O endereço de entrega é o mesmo do cadastro (${registeredAddress}) ou deseja receber em outro lugar?`,
        quickReplies: [
          {
            id: 'qr-addr-same',
            label: 'Sim, usar endereço do cadastro',
            value: 'Usar endereço do cadastro',
          },
          {
            id: 'qr-addr-other',
            label: 'Entregar em outro endereço',
            value: 'Entregar em outro endereço',
          },
          {
            id: 'qr-addr-pickup',
            label: 'Retirar na filial',
            value: 'Retirar no balcão da filial',
          },
        ],
      },
      nextStage: 'checkout_address_confirm',
      nextCategory: 'fechar_pedido',
      nextStatus: 'em_atendimento',
      nextApprovedTotal: total,
      nextApprovedQuoteNumber: quote.quoteNumber,
    };
  }

  return {
    botMessage: {
      chatId: chat.id,
      author: 'bot',
      authorName: 'Assistente RotaPeças',
      text: `Orçamento ${quote.quoteNumber} aprovado (${formatBRL(total)})! Vi que você ainda não possui cadastro completo com endereço salvo. Toque em "Fazer cadastro" para salvar seus dados ou digite abaixo o endereço completo de entrega (rua, número, bairro e cidade):`,
      quickReplies: [
        {
          id: 'qr-do-register',
          label: 'Fazer cadastro',
          value: '__OPEN_REGISTER__',
        },
        {
          id: 'qr-addr-pickup',
          label: 'Retirar na filial',
          value: 'Retirar no balcão da filial',
        },
      ],
    },
    nextStage: 'checkout_new_address',
    nextCategory: 'fechar_pedido',
    nextStatus: 'em_atendimento',
    nextApprovedTotal: total,
    nextApprovedQuoteNumber: quote.quoteNumber,
  };
}

export function createNewConversation(
  session: UserSession,
  indexNumber: number
): ChatConversation {
  const now = new Date().toISOString();
  const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const branch = session.branch;

  return {
    id,
    uid: session.uid,
    title: `Novo Atendimento #${indexNumber}`,
    customerName: session.isAnonymous ? undefined : session.name,
    customerPhone: session.contact,
    customerCity: session.city,
    companyName: session.companyName,
    origin: session.origin,
    category: 'geral',
    status: 'bot',
    branch,
    botStage: 'menu',
    unreadCount: 0,
    createdAt: now,
    updatedAt: now,
    messages: [
      {
        id: `msg-${Date.now()}`,
        chatId: id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Olá, ${session.name}. Iniciei um novo atendimento na ${branch}. Escolha uma opção abaixo ou descreva o que você precisa:`,
        timestamp: now,
        quickReplies: [
          { id: 'qr-orc', label: 'Orçamento', value: 'Orçamento' },
          { id: 'qr-fec', label: 'Fechar pedido', value: 'Fechar pedido' },
          { id: 'qr-ped', label: 'Status do pedido', value: 'Status do pedido' },
          { id: 'qr-inf', label: 'Dúvidas', value: 'Dúvidas' },
        ],
      },
    ],
  };
}

export function generateSimulatedReply(
  chat: ChatConversation,
  userText: string,
  session: UserSession,
  vehicles: Vehicle[],
  orders: OrderRecord[] = []
): SimulatedReplyResult {
  const normalized = userText.trim().toLowerCase();

  // If user is logged in as Attendant, simulate client acknowledgement in tests
  if (session.profileType === 'attendant') {
    return {
      botMessage: {
        chatId: chat.id,
        author: 'client',
        authorName: 'Cliente (Simulação)',
        text: 'Recebido! Vou conferir aqui e já respondo para confirmarmos.',
      },
      nextStage: chat.botStage,
      nextStatus: 'em_atendimento',
    };
  }

  // Global route switching works from ANY stage (even mid-quote or after closing an order)
  if (
    normalized === 'novo orçamento' ||
    normalized === 'novo orcamento' ||
    normalized === 'fazer outro orçamento' ||
    normalized === 'fazer outro orcamento'
  ) {
    return buildRouteReply('novo_orcamento', chat, session, vehicles, orders);
  }
  if (
    normalized === 'efetuar pedido' ||
    normalized === 'novo pedido' ||
    normalized === 'fazer outro pedido' ||
    normalized === 'fechar pedido'
  ) {
    return buildRouteReply('efetuar_pedido', chat, session, vehicles, orders);
  }
  if (
    normalized === 'status do pedido' ||
    normalized === 'ver status' ||
    normalized === 'meus pedidos' ||
    normalized === 'status pedido'
  ) {
    return buildRouteReply('status_pedido', chat, session, vehicles, orders);
  }
  if (
    normalized === 'cancelar pedido' ||
    normalized === 'cancelar um pedido' ||
    normalized === 'cancelar/devolução' || normalized === 'cancelar/devolucao'
  ) {
    return buildRouteReply('cancelar_pedido', chat, session, vehicles, orders);
  }
  if (
    normalized === 'dúvidas' ||
    normalized === 'duvidas' ||
    normalized === 'ajuda'
  ) {
    return buildRouteReply('duvidas', chat, session, vehicles, orders);
  }

  const senderLabel = session.isAnonymous ? session.contact : session.name;

  if (normalized === 'falar com atendente') {
    return {
      botMessage: {
        chatId: chat.id, author: 'bot', authorName: 'Assistente RotaPeças',
        text: 'Solicitação encaminhada. Aguarde o retorno de um atendente.',
      },
      attendantMessage: {
        chatId: chat.id,
        author: 'client',
        authorName: senderLabel,
        text: 'Cliente solicitou atendimento direto com um atendente.',
        visibility: 'attendant_only',
      },
      nextStage: 'human_handoff', nextStatus: 'aguardando',
    };
  }
  const guided = guidedReply(chat, userText, vehicles, orders, senderLabel);
  if (guided) return guided;

  // Checkout Stage 1: Confirm registered address or switch to new address
  if (chat.botStage === 'checkout_address_confirm') {
    const savedAddress = session.address || chat.customerAddress || '';
    const amount = chat.approvedQuoteTotal || 412.9;

    if (
      normalized.includes('outro endere') ||
      normalized.includes('outro local') ||
      normalized.includes('outro lugar')
    ) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Certo! Digite o endereço completo onde deseja receber o pedido (rua, número, bairro, complemento e cidade):',
        },
        nextStage: 'checkout_new_address',
        nextCategory: 'fechar_pedido',
      };
    }

    const chosenAddress =
      normalized.includes('retirar') || normalized.includes('balcão') || normalized.includes('balcao') || normalized.includes('filial')
        ? `Retirada no balcão (${chat.branch})`
        : normalized.includes('cadastro') || normalized.includes('mesmo') || normalized.includes('sim')
        ? savedAddress
        : userText.trim();

    const canUseBilledOrders = Boolean(
      (session.profileType === 'b2b' && session.billedOrdersEnabled) ||
        chat.billedOrdersEnabled
    );
    const paymentQuickReplies = [
      { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
      { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
      { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
      ...(canUseBilledOrders
        ? [{ id: 'qr-pay-billed', label: 'Faturado (Empresa)', value: 'Faturado' }]
        : []),
    ];

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Entrega confirmada: ${chosenAddress}. Agora escolha a forma de pagamento para o valor de ${formatBRL(amount)}:`,
        quickReplies: paymentQuickReplies,
      },
      nextStage: 'checkout_payment_method',
      nextCategory: 'fechar_pedido',
      nextDeliveryAddress: chosenAddress,
    };
  }

  // Checkout Stage 2: Collect new delivery address (or after registration completed)
  if (chat.botStage === 'checkout_new_address') {
    const amount = chat.approvedQuoteTotal || 412.9;
    const chosenAddress =
      normalized.includes('retirar') || normalized.includes('balcão') || normalized.includes('balcao') || normalized.includes('filial')
        ? `Retirada no balcão (${chat.branch})`
        : userText.trim();
    const canUseBilledOrders = Boolean(
      (session.profileType === 'b2b' && session.billedOrdersEnabled) ||
        chat.billedOrdersEnabled
    );
    const paymentQuickReplies = [
      { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
      { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
      { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
      ...(canUseBilledOrders
        ? [{ id: 'qr-pay-billed', label: 'Faturado (Empresa)', value: 'Faturado' }]
        : []),
    ];

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Endereço anotado: ${chosenAddress}. Qual será a forma de pagamento para o valor total de ${formatBRL(amount)}?`,
        quickReplies: paymentQuickReplies,
      },
      nextStage: 'checkout_payment_method',
      nextCategory: 'fechar_pedido',
      nextDeliveryAddress: chosenAddress,
    };
  }

  // Checkout Stage 3: Choose payment method (Pix, Cartão de Crédito, Dinheiro, or Faturado for enabled B2B)
  if (chat.botStage === 'checkout_payment_method') {
    const amount = chat.approvedQuoteTotal || 412.9;
    const delivery = chat.deliveryAddress || session.address || chat.branch;
    const orderCode = `#PDV-${Math.floor(4900 + Math.random() * 900)}`;
    const canUseBilledOrders = Boolean(
      (session.profileType === 'b2b' && session.billedOrdersEnabled) ||
        chat.billedOrdersEnabled
    );
    const paymentQuickReplies = [
      { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
      { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
      { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
      ...(canUseBilledOrders
        ? [{ id: 'qr-pay-billed', label: 'Faturado (Empresa)', value: 'Faturado' }]
        : []),
    ];

    if (
      normalized.includes('faturad') ||
      normalized.includes('fatura') ||
      normalized.includes('boleto')
    ) {
      if (canUseBilledOrders) {
        return {
          botMessage: {
            chatId: chat.id,
            author: 'bot',
            authorName: 'Assistente RotaPeças',
            text: `Pedido ${orderCode} registrado como Faturado (Empresa · ${formatBRL(amount)} · Entrega: ${delivery}).\nAntes do despacho, o pedido passa pelas etapas de Separação (Estoque), Conferência e verificação de Pendências, seguindo direto para expedição no seu faturamento corporativo.`,
            quickReplies: DEFAULT_ROUTE_REPLIES,
          },
          attendantMessage: {
            chatId: chat.id,
            author: 'system',
            authorName: 'Pedido Confirmado',
            text: `Pedido confirmado pelo cliente · ${orderCode}\nForma de pagamento: Faturado (Empresa) · Valor: ${formatBRL(amount)}\nEntrega: ${delivery}`,
            orderCardCode: orderCode,
            visibility: 'attendant_only',
          },
          nextStage: 'human_handoff',
          nextCategory: 'fechar_pedido',
          nextStatus: 'em_atendimento',
          nextPaymentMethod: 'faturado',
          nextOrderCode: orderCode,
          nextTitle: `Pedido ${orderCode} · Faturado`,
        };
      }

      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'A opção de pedido Faturado está disponível apenas para empresas com crédito previamente habilitado. Escolha uma das formas de pagamento disponíveis abaixo:',
          quickReplies: paymentQuickReplies,
        },
        nextStage: 'checkout_payment_method',
        nextCategory: 'fechar_pedido',
      };
    }

    if (normalized.includes('dinheiro') || normalized.includes('espécie') || normalized.includes('especie')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Pedido ${orderCode} registrado em Dinheiro (${formatBRL(amount)} · Entrega: ${delivery}).\nAntes do despacho, o pedido passa pelas etapas de Separação (Estoque), Conferência e verificação de Pendências. Você pode acompanhar aqui ou já iniciar outro orçamento:`,
          quickReplies: DEFAULT_ROUTE_REPLIES,
        },
        attendantMessage: {
          chatId: chat.id,
          author: 'system',
          authorName: 'Pedido Confirmado',
          text: `Pedido confirmado pelo cliente · ${orderCode}\nForma de pagamento: Dinheiro · Valor: ${formatBRL(amount)}\nEntrega: ${delivery}`,
          orderCardCode: orderCode,
          visibility: 'attendant_only',
        },
        nextStage: 'human_handoff',
        nextCategory: 'fechar_pedido',
        nextStatus: 'em_atendimento',
        nextPaymentMethod: 'dinheiro',
        nextOrderCode: orderCode,
        nextTitle: `Pedido ${orderCode} · Dinheiro`,
      };
    }

    if (normalized.includes('pix')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Pedido ${orderCode} registrado (Pix selecionado · ${formatBRL(amount)} · Entrega: ${delivery}).\nAntes de liberar o pagamento aqui no chat, seu pedido segue para Separação (Estoque), Conferência e verificação de Pendências. Enquanto isso, você pode acompanhar ou iniciar um novo orçamento:`,
          quickReplies: DEFAULT_ROUTE_REPLIES,
        },
        attendantMessage: {
          chatId: chat.id,
          author: 'system',
          authorName: 'Pedido Confirmado',
          text: `Pedido confirmado pelo cliente · ${orderCode}\nForma de pagamento: Pix · Valor: ${formatBRL(amount)}\nEntrega: ${delivery}`,
          orderCardCode: orderCode,
          visibility: 'attendant_only',
        },
        nextStage: 'human_handoff',
        nextCategory: 'fechar_pedido',
        nextStatus: 'em_atendimento',
        nextPaymentMethod: 'pix',
        nextOrderCode: orderCode,
        nextTitle: `Pedido ${orderCode} · Pix`,
      };
    }

    if (
      normalized.includes('crédito') ||
      normalized.includes('credito') ||
      normalized.includes('cartão') ||
      normalized.includes('cartao')
    ) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Pedido ${orderCode} registrado (Cartão de crédito selecionado · ${formatBRL(amount)} · Entrega: ${delivery}).\nAntes de liberar o pagamento aqui no chat, seu pedido segue para Separação (Estoque), Conferência e verificação de Pendências. Enquanto isso, você pode acompanhar ou iniciar um novo orçamento:`,
          quickReplies: DEFAULT_ROUTE_REPLIES,
        },
        attendantMessage: {
          chatId: chat.id,
          author: 'system',
          authorName: 'Pedido Confirmado',
          text: `Pedido confirmado pelo cliente · ${orderCode}\nForma de pagamento: Cartão de crédito · Valor: ${formatBRL(amount)}\nEntrega: ${delivery}`,
          orderCardCode: orderCode,
          visibility: 'attendant_only',
        },
        nextStage: 'human_handoff',
        nextCategory: 'fechar_pedido',
        nextStatus: 'em_atendimento',
        nextPaymentMethod: 'credito',
        nextOrderCode: orderCode,
        nextTitle: `Pedido ${orderCode} · Crédito`,
      };
    }

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: 'Escolha uma das formas de pagamento disponíveis para concluir seu pedido:',
        quickReplies: paymentQuickReplies,
      },
      nextStage: 'checkout_payment_method',
      nextCategory: 'fechar_pedido',
    };
  }

  // Handle menu stage or direct keyword triggers
  if (chat.botStage === 'menu') {
    if (normalized.includes('orç') || normalized.includes('orc')) {
      return buildRouteReply('novo_orcamento', chat, session, vehicles, orders);
    }

    if (normalized.includes('cancel') || normalized.includes('devolu')) {
      return buildRouteReply('cancelar_pedido', chat, session, vehicles, orders);
    }
    if (normalized.includes('fechar') || normalized.includes('aprovar') || normalized.includes('efetuar')) {
      return buildRouteReply('efetuar_pedido', chat, session, vehicles, orders);
    }
    if (normalized.includes('pedid') || normalized.includes('status')) {
      return buildRouteReply('status_pedido', chat, session, vehicles, orders);
    }

    if (normalized.includes('inform') || normalized.includes('dúvid') || normalized.includes('duvid')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Dúvidas e informações da ${chat.branch}. Selecione um tópico ou pergunte diretamente:`,
          quickReplies: [
            { id: 'qr-hor', label: 'Horário e endereço', value: 'Horário e endereço' },
            { id: 'qr-pag', label: 'Formas de pagamento', value: 'Formas de pagamento' },
            { id: 'qr-gar', label: 'Garantia e trocas', value: 'Garantia e trocas' },
            { id: 'qr-hum', label: 'Falar com atendente', value: 'Falar com atendente' },
          ],
        },
        nextStage: 'info_topic',
        nextCategory: 'informacoes',
        nextStatus: 'bot',
        nextTitle: 'Dúvidas Gerais',
      };
    }

    // Free-text requests are handled by the attendance team.
    return buildRouteReply('novo_orcamento', chat, session, vehicles, orders);
  }

  if (
    chat.botStage === 'choose_vehicle' ||
    chat.botStage === 'new_vehicle_plate' ||
    chat.botStage === 'describe_parts'
  ) {
    return buildRouteReply('novo_orcamento', chat, session, vehicles, orders);
  }

  if (chat.botStage === 'info_topic') {
    if (normalized.includes('horário') || normalized.includes('horario') || normalized.includes('endereço')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `${chat.branch}: Segunda a Sexta 08:00–18:00 · Sábado 08:00–13:00. Balcão de retirada rápida com estacionamento próprio. Precisa falar com um atendente?`,
          quickReplies: [
            { id: 'qr-to-hum', label: 'Falar com atendente', value: 'Falar com atendente' },
            { id: 'qr-to-orc', label: 'Pedir um orçamento', value: 'Quero fazer um orçamento' },
          ],
        },
        nextStage: 'human_handoff',
      };
    }

    if (normalized.includes('pagamento')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Aceitamos Pix (confirmação imediata no chat), cartão de débito e crédito em até 6x sem juros via link seguro. Oficinas B2B cadastradas contam com faturamento conforme limite aprovado.',
        },
        nextStage: 'human_handoff',
      };
    }

    if (normalized.includes('garantia') || normalized.includes('troca')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Peças novas têm garantia de fábrica de 90 dias a 1 ano (conforme fabricante). Trocas por incompatibilidade podem ser feitas em até 7 dias com embalagem intacta e nota.',
        },
        nextStage: 'human_handoff',
      };
    }
  }

  // Human handoff conversational follow-ups
  if (normalized.includes('orç') || normalized.includes('cotar') || normalized.includes('preço') || normalized.includes('quanto')) {
    return buildRouteReply('novo_orcamento', chat, session, vehicles, orders);
  }

  if (normalized.includes('pix') || normalized.includes('pagar') || normalized.includes('link') || normalized.includes('cartão') || normalized.includes('fechar') || normalized.includes('aprovado')) {
    return {
      botMessage: {
        chatId: chat.id,
        author: 'attendant',
        authorName: chat.assignedAttendant || 'Marcos Oliveira',
        text: 'Perfeito! Assim que você aprovar o orçamento acima ou confirmar o código do pedido no PDV, gero o link único de pagamento (Pix copia-e-cola ou cartão) válido por 30 minutos.',
      },
      nextStage: 'human_handoff',
      nextCategory: 'fechar_pedido',
      nextStatus: 'aguardando_pagamento',
    };
  }

  if (normalized.includes('obrigad') || normalized.includes('resolvido') || normalized.includes('valeu')) {
    return {
      botMessage: {
        chatId: chat.id,
        author: 'attendant',
        authorName: chat.assignedAttendant || 'Marcos Oliveira',
        text: 'Por nada! Qualquer nova peça ou dúvida técnica, este histórico permanece salvo na sua conta.',
      },
      nextStage: 'human_handoff',
      nextStatus: 'em_atendimento',
    };
  }

  return {
    botMessage: {
      chatId: chat.id,
      author: 'bot',
      authorName: 'Assistente RotaPeças',
      text: 'Recebi sua mensagem e encaminhei para um atendente responder em seguida.',
    },
    nextStage: 'human_handoff',
    nextStatus: 'aguardando',
  };
}
