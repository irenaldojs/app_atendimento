import {
  BotStage,
  ChatCategory,
  ChatConversation,
  ChatMessage,
  ChatStatus,
  OrderRecord,
  PaymentMethod,
  QuickReplyOption,
  QuoteCardData,
  UserSession,
  Vehicle,
} from '../types/chat';
import { STAGE_LABEL_MAP } from './ordersApi';

export type ClientRoute =
  | 'novo_orcamento'
  | 'efetuar_pedido'
  | 'status_pedido'
  | 'cancelar_pedido'
  | 'duvidas';

export interface SimulatedReplyResult {
  botMessage: Omit<ChatMessage, 'id' | 'timestamp'>;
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
}

const DEFAULT_ROUTE_REPLIES: QuickReplyOption[] = [
  { id: 'qr-nav-orc', label: 'Novo orçamento', value: 'Novo orçamento' },
  { id: 'qr-nav-ped', label: 'Efetuar pedido', value: 'Efetuar pedido' },
  { id: 'qr-nav-sts', label: 'Status do pedido', value: 'Status do pedido' },
  { id: 'qr-nav-can', label: 'Cancelar pedido', value: 'Cancelar pedido' },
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
  if (route === 'novo_orcamento') {
    const vehicleQuickReplies: QuickReplyOption[] = vehicles
      .slice(0, 3)
      .map((v) => ({
        id: `veh-${v.id}`,
        label: v.plate
          ? `${v.model} (${v.plate})`
          : `${v.brand} ${v.model} (${v.year})`,
        value: v.plate
          ? `Veículo ${v.plate} - ${v.brand} ${v.model} ${v.year}`
          : `Veículo ${v.brand} ${v.model} ${v.year}`,
      }));

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text:
          vehicles.length > 0
            ? 'Vamos abrir um novo orçamento! Seus pedidos anteriores continuam em andamento normalmente.\nPara qual veículo da sua garagem é esta cotação?'
            : 'Vamos abrir um novo orçamento! Seus pedidos anteriores continuam em andamento normalmente.\nInforme marca, modelo e ano do veículo (a placa é opcional), ou toque em "Orçar sem veículo".',
        quickReplies: [
          ...vehicleQuickReplies,
          { id: 'qr-new-veh', label: 'Informar veículo', value: 'Informar veículo' },
          { id: 'qr-no-veh', label: 'Orçar sem veículo', value: 'Orçar sem veículo' },
        ],
      },
      nextStage: 'choose_vehicle',
      nextCategory: 'orcamento',
      nextStatus: 'bot',
    };
  }

  if (route === 'efetuar_pedido') {
    const pendingQuotes = getPendingQuotesFromChat(chat);
    if (pendingQuotes.length > 0) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text:
            pendingQuotes.length === 1
              ? `Você tem o orçamento ${pendingQuotes[0].quote.quoteNumber} (${formatBRL(pendingQuotes[0].total)}) pronto para virar pedido. Deseja aprová-lo agora ou montar um novo orçamento?`
              : `Você tem ${pendingQuotes.length} orçamentos em aberto. Escolha qual deseja aprovar para efetuar o pedido ou inicie um novo orçamento:`,
          quickReplies: [
            ...pendingQuotes.slice(-3).map((pq) => ({
              id: `qr-appr-${pq.messageId}`,
              label: `Aprovar ${pq.quote.quoteNumber} · ${formatBRL(pq.total)}`,
              value: `__APPROVE_QUOTE__:${pq.messageId}`,
            })),
            { id: 'qr-new-orc-alt', label: 'Novo orçamento', value: 'Novo orçamento' },
          ],
        },
        nextStage: 'menu',
        nextCategory: 'fechar_pedido',
        nextStatus: 'em_atendimento',
      };
    }

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: 'Você ainda não tem um orçamento pendente para fechar. Toque em "Novo orçamento" ou digite o nome da peça para gerarmos uma cotação rápida antes de efetuar o pedido:',
        quickReplies: [
          { id: 'qr-to-orc-1', label: 'Novo orçamento', value: 'Novo orçamento' },
          { id: 'qr-quick-freio', label: 'Cotar pastilha e disco', value: 'Jogo de pastilha e disco de freio dianteiro' },
          { id: 'qr-quick-oleo', label: 'Cotar kit óleo e filtros', value: 'Kit revisão com óleo 5W30 e filtros' },
        ],
      },
      nextStage: 'describe_parts',
      nextCategory: 'fechar_pedido',
      nextStatus: 'bot',
    };
  }

  if (route === 'status_pedido') {
    if (orders.length > 0) {
      const summaryLines = orders
        .slice(-5)
        .reverse()
        .map(
          (o) =>
            `• ${o.orderCode} — ${STAGE_LABEL_MAP[o.stage]} (${formatBRL(o.amount)})`
        )
        .join('\n');

      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Seus pedidos neste atendimento:\n${summaryLines}\n\nToque em um pedido abaixo para ver os detalhes ou mude de fluxo quando quiser:`,
          quickReplies: [
            ...orders.slice(-3).reverse().map((o) => ({
              id: `qr-st-${o.orderCode}`,
              label: `Ver ${o.orderCode} · ${STAGE_LABEL_MAP[o.stage]}`,
              value: o.orderCode,
            })),
            { id: 'qr-st-new-orc', label: 'Novo orçamento', value: 'Novo orçamento' },
          ],
        },
        nextStage: 'order_code',
        nextCategory: 'pedido',
        nextStatus: 'bot',
      };
    }

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: 'Ainda não há pedidos registrados neste atendimento. Digite um código (ex.: #PDV-4912) ou inicie um novo orçamento para fazer seu primeiro pedido:',
        quickReplies: [
          { id: 'qr-no-ord-orc', label: 'Novo orçamento', value: 'Novo orçamento' },
          { id: 'qr-no-ord-ped', label: 'Efetuar pedido', value: 'Efetuar pedido' },
        ],
      },
      nextStage: 'order_code',
      nextCategory: 'pedido',
      nextStatus: 'bot',
    };
  }

  if (route === 'cancelar_pedido') {
    const cancelable = orders.filter(
      (o) => o.stage !== 'entregue' && o.stage !== 'cancelado'
    );
    if (cancelable.length > 0) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Qual pedido em andamento você deseja cancelar? (Ou digite o código e o motivo abaixo.)',
          quickReplies: [
            ...cancelable.slice(-3).reverse().map((o) => ({
              id: `qr-can-${o.orderCode}`,
              label: `Cancelar ${o.orderCode} (${STAGE_LABEL_MAP[o.stage]})`,
              value: `Cancelar ${o.orderCode}`,
            })),
            { id: 'qr-can-back', label: 'Voltar para Status', value: 'Status do pedido' },
          ],
        },
        nextStage: 'cancel_reason',
        nextCategory: 'cancelamento',
        nextStatus: 'bot',
      };
    }

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: 'Não há pedidos em andamento disponíveis para cancelamento neste chat. Se precisar, informe o código do pedido ou escolha outra opção:',
        quickReplies: DEFAULT_ROUTE_REPLIES.slice(0, 3),
      },
      nextStage: 'cancel_reason',
      nextCategory: 'cancelamento',
      nextStatus: 'bot',
    };
  }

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
): SimulatedReplyResult {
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

function buildDynamicQuote(userText: string, vehicleLabel?: string): QuoteCardData {
  const lower = userText.toLowerCase();
  const quoteNum = `ORC-${Math.floor(9100 + Math.random() * 800)}`;
  const erpCode = `ERP-${Math.floor(45000 + Math.random() * 4000)}`;

  if (lower.includes('óleo') || lower.includes('oleo') || lower.includes('filtro') || lower.includes('revisão') || lower.includes('revisao')) {
    return {
      quoteNumber: quoteNum,
      erpCode,
      validUntil: 'Válido por 48 horas',
      status: 'pendente',
      notes: vehicleLabel
        ? `Kit de revisão compatível com ${vehicleLabel}.`
        : 'Compatibilidade confirmada pelo especialista de balcão.',
      items: [
        {
          code: 'MOBIL-5W30',
          description: 'Óleo Sintético 5W30 API SP (4 Litros)',
          brand: 'Mobil Super',
          qty: 1,
          unitPrice: 188.0,
        },
        {
          code: 'MANN-W712',
          description: 'Filtro de Óleo Blindado',
          brand: 'Mann-Filter',
          qty: 1,
          unitPrice: 44.9,
        },
        {
          code: 'MAHLE-LX19',
          description: 'Filtro de Ar do Motor',
          brand: 'Mahle',
          qty: 1,
          unitPrice: 59.5,
        },
      ],
    };
  }

  if (lower.includes('amortecedor') || lower.includes('suspensão') || lower.includes('suspensao') || lower.includes('pivô') || lower.includes('pivo')) {
    return {
      quoteNumber: quoteNum,
      erpCode,
      validUntil: 'Válido por 48 horas',
      status: 'pendente',
      notes: 'Sugerimos incluir o kit batente e coifa para preservar a garantia.',
      items: [
        {
          code: 'COFAP-GP328',
          description: 'Par Amortecedor Dianteiro Turbogás',
          brand: 'Cofap',
          qty: 1,
          unitPrice: 638.0,
        },
        {
          code: 'AXIOS-LT402',
          description: 'Kit Batente e Coxim Superior (Par)',
          brand: 'Monroe Axios',
          qty: 1,
          unitPrice: 164.0,
        },
      ],
    };
  }

  if (lower.includes('correia') || lower.includes('vela') || lower.includes('bobina')) {
    return {
      quoteNumber: quoteNum,
      erpCode,
      validUntil: 'Válido por 48 horas',
      status: 'pendente',
      notes: 'Disponível para retirada imediata ou entrega na região.',
      items: [
        {
          code: 'GATES-K015',
          description: 'Kit Correia Dentada + Tensor Rolamento',
          brand: 'Gates',
          qty: 1,
          unitPrice: 312.0,
        },
        {
          code: 'NGK-BKR6E',
          description: 'Jogo de Velas de Ignição (4 un.)',
          brand: 'NGK',
          qty: 1,
          unitPrice: 118.5,
        },
      ],
    };
  }

  return {
    quoteNumber: quoteNum,
    erpCode,
    validUntil: 'Válido por 48 horas',
    status: 'pendente',
    notes: vehicleLabel
      ? `Orçamento calculado para ${vehicleLabel}.`
      : 'Valores sujeitos a conferência de chassi ou etiqueta antes do faturamento.',
    items: [
      {
        code: 'BOSCH-0986',
        description: `Peça Solicitada (${userText.slice(0, 34).trim() || 'Item Automotivo'})`,
        brand: 'Bosch / Original',
        qty: 1,
        unitPrice: 245.0,
      },
      {
        code: 'ACESS-012',
        description: 'Kit Fixação / Vedação Complementar',
        brand: 'Sabó',
        qty: 1,
        unitPrice: 42.0,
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
    normalized === 'cancelar um pedido'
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

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Entrega confirmada: ${chosenAddress}. Agora escolha a forma de pagamento para o valor de ${formatBRL(amount)}:`,
        quickReplies: [
          { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
          { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
          { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
        ],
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

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Endereço anotado: ${chosenAddress}. Qual será a forma de pagamento para o valor total de ${formatBRL(amount)}?`,
        quickReplies: [
          { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
          { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
          { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
        ],
      },
      nextStage: 'checkout_payment_method',
      nextCategory: 'fechar_pedido',
      nextDeliveryAddress: chosenAddress,
    };
  }

  // Checkout Stage 3: Choose payment method (Pix, Cartão de Crédito, or Dinheiro)
  if (chat.botStage === 'checkout_payment_method') {
    const amount = chat.approvedQuoteTotal || 412.9;
    const delivery = chat.deliveryAddress || session.address || chat.branch;
    const orderCode = `#PDV-${Math.floor(4900 + Math.random() * 900)}`;

    if (normalized.includes('dinheiro') || normalized.includes('espécie') || normalized.includes('especie')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'attendant',
          authorName: chat.assignedAttendant || 'Marcos Oliveira',
          text: `Pedido ${orderCode} registrado em Dinheiro (${formatBRL(amount)} · Entrega: ${delivery}).\nAntes do despacho, o pedido passa pelas etapas de Separação (Estoque), Conferência e verificação de Pendências. Você pode acompanhar aqui ou já iniciar outro orçamento:`,
          quickReplies: DEFAULT_ROUTE_REPLIES,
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
        text: 'Escolha uma das três formas de pagamento disponíveis para concluir seu pedido:',
        quickReplies: [
          { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
          { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
          { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
        ],
      },
      nextStage: 'checkout_payment_method',
      nextCategory: 'fechar_pedido',
    };
  }

  // Handle menu stage or direct keyword triggers
  if (chat.botStage === 'menu') {
    if (normalized.includes('orç') || normalized.includes('orc')) {
      const vehicleQuickReplies = vehicles.slice(0, 3).map((v) => ({
        id: `veh-${v.id}`,
        label: v.plate ? `${v.model} (${v.plate})` : `${v.brand} ${v.model} (${v.year})`,
        value: v.plate
          ? `Veículo ${v.plate} - ${v.brand} ${v.model} ${v.year}`
          : `Veículo ${v.brand} ${v.model} ${v.year}`,
      }));

      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text:
            vehicles.length > 0
              ? 'Perfeito, vamos preparar seu orçamento. Para qual veículo da sua garagem é esta cotação?'
              : 'Perfeito, vamos preparar seu orçamento. Informe marca, modelo e ano do veículo (a placa é opcional), ou escolha "Orçar sem veículo" para descrever a peça diretamente.',
          quickReplies: [
            ...vehicleQuickReplies,
            { id: 'qr-new-veh', label: 'Informar veículo', value: 'Informar veículo' },
            { id: 'qr-no-veh', label: 'Orçar sem veículo', value: 'Orçar sem veículo' },
          ],
        },
        nextStage: 'choose_vehicle',
        nextCategory: 'orcamento',
        nextStatus: 'bot',
        nextTitle: 'Novo Orçamento',
      };
    }

    if (normalized.includes('fechar') || normalized.includes('aprovar')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'attendant',
          authorName: 'Marcos Oliveira · Filial',
          text: 'Perfeito! Para fechar seu pedido no PDV, informe o número do orçamento aprovado ou os itens confirmados para gerarmos o link de pagamento (Pix ou cartão).',
        },
        nextStage: 'human_handoff',
        nextCategory: 'fechar_pedido',
        nextStatus: 'aguardando_pagamento',
        nextTitle: 'Fechar Pedido',
        nextAttendant: 'Marcos Oliveira',
      };
    }

    if (normalized.includes('pedid') || normalized.includes('status')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Informe o código do pedido (ex.: #4821) para consultar o status, orçamento aprovado ou link de pagamento.',
          quickReplies: [
            { id: 'qr-p1', label: 'Consultar #4821', value: '#4821' },
            { id: 'qr-p2', label: 'Consultar #4839', value: '#4839' },
          ],
        },
        nextStage: 'order_code',
        nextCategory: 'pedido',
        nextStatus: 'bot',
        nextTitle: 'Status do Pedido',
      };
    }

    if (normalized.includes('cancel')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Certo. Informe o número do pedido ou orçamento e o motivo do cancelamento para encaminharmos ao atendente responsável.',
        },
        nextStage: 'cancel_reason',
        nextCategory: 'cancelamento',
        nextStatus: 'bot',
        nextTitle: 'Solicitação de Cancelamento',
      };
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

    // Free text in menu stage: treat as direct parts inquiry and route smartly
    const quote = buildDynamicQuote(userText, chat.vehicleLabel);
    return {
      botMessage: {
        chatId: chat.id,
        author: 'attendant',
        authorName: 'Marcos Oliveira · Filial',
        text: `Recebi sua solicitação ("${userText.slice(0, 60)}"). Já consultei no ERP e montei uma cotação preliminar para você avaliar:`,
        quote,
      },
      nextStage: 'human_handoff',
      nextCategory: 'orcamento',
      nextStatus: 'em_atendimento',
      nextTitle: `Orçamento · ${userText.slice(0, 26)}`,
      nextAttendant: 'Marcos Oliveira',
    };
  }

  if (chat.botStage === 'choose_vehicle') {
    if (
      normalized.includes('nova placa') ||
      normalized.includes('informar veículo') ||
      normalized.includes('informar veiculo') ||
      normalized.includes('outro veículo') ||
      normalized.includes('outro veiculo')
    ) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Digite a marca, modelo e ano do veículo (ex.: Fiat Argo 1.3 2022). A placa é opcional — se quiser, pode informar junto.',
        },
        nextStage: 'new_vehicle_plate',
      };
    }

    if (normalized.includes('sem veículo') || normalized.includes('sem veiculo')) {
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Combinado. Descreva as peças que você procura (nome, código da etiqueta ou detalhes). A compatibilidade final será confirmada pelo atendente.',
          quickReplies: [
            { id: 'qr-ex1', label: 'Pastilha e disco de freio', value: 'Pastilha e disco de freio dianteiro' },
            { id: 'qr-ex2', label: 'Kit troca de óleo e filtros', value: 'Kit troca de óleo 5W30 e filtros' },
          ],
        },
        nextStage: 'describe_parts',
        nextVehicleLabel: 'Sem veículo vinculado',
      };
    }

    const matchedVehicle = vehicles.find(
      (v) =>
        (v.plate && normalized.includes(v.plate.toLowerCase())) ||
        normalized.includes(v.model.toLowerCase())
    );
    const vehicleLabel = matchedVehicle
      ? `${matchedVehicle.brand} ${matchedVehicle.model} ${matchedVehicle.year}${matchedVehicle.plate ? ` · ${matchedVehicle.plate}` : ''}`
      : userText.replace(/^Veículo\s+/i, '');

    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Veículo selecionado: ${vehicleLabel}. Agora descreva as peças ou envie o código/foto da peça para encaminharmos ao balcão.`,
        quickReplies: [
          { id: 'qr-p-freio', label: 'Pastilha e disco dianteiro', value: 'Jogo de pastilha e disco de freio dianteiro' },
          { id: 'qr-p-oleo', label: 'Kit revisão óleo e filtros', value: 'Kit revisão com óleo 5W30 e filtros' },
          { id: 'qr-p-susp', label: 'Amortecedores dianteiros', value: 'Par de amortecedores dianteiros e kit batente' },
        ],
      },
      nextStage: 'describe_parts',
      nextVehicleId: matchedVehicle?.id,
      nextVehicleLabel: vehicleLabel,
      nextTitle: `Orçamento · ${matchedVehicle ? matchedVehicle.model : vehicleLabel.slice(0, 22)}`,
    };
  }

  if (chat.botStage === 'new_vehicle_plate') {
    const vehicleLabel = userText.trim();
    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Dados do veículo anotados (${vehicleLabel}). Quais peças você precisa cotar para ele?`,
      },
      nextStage: 'describe_parts',
      nextVehicleLabel: vehicleLabel,
      nextTitle: `Orçamento · ${vehicleLabel.slice(0, 22)}`,
    };
  }

  if (chat.botStage === 'describe_parts') {
    const quote = buildDynamicQuote(userText, chat.vehicleLabel);
    return {
      botMessage: {
        chatId: chat.id,
        author: 'attendant',
        authorName: 'Marcos Oliveira · Filial',
        text: `Resumo recebido do bot. Olá ${session.name}, verifiquei no ERP para ${chat.vehicleLabel || 'sua solicitação'} e já montei o orçamento abaixo:`,
        quote,
      },
      nextStage: 'human_handoff',
      nextStatus: 'em_atendimento',
      nextAttendant: 'Marcos Oliveira',
    };
  }

  if (chat.botStage === 'order_code') {
    const codeMatch = userText.match(/(?:#?[A-Z]{2,5}-)?#?\d{3,6}/i);
    const rawCode = codeMatch ? codeMatch[0] : '';
    const foundOrder = rawCode
      ? orders.find(
          (o) =>
            o.orderCode.toLowerCase().includes(rawCode.replace(/^#/, '').toLowerCase())
        )
      : orders[orders.length - 1];

    if (foundOrder) {
      const payLabel =
        foundOrder.paymentStatus === 'pago'
          ? 'Pago'
          : foundOrder.paymentReleased
          ? 'Aguardando pagamento no chat'
          : 'Aguardando conferência';
      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Status do pedido ${foundOrder.orderCode}:\n• Etapa atual: ${STAGE_LABEL_MAP[foundOrder.stage]}\n• Setor: ${foundOrder.currentSector} (${foundOrder.currentResponsible})\n• Valor: ${formatBRL(foundOrder.amount)} · Pagamento: ${payLabel}\n• Entrega: ${foundOrder.deliveryAddress}`,
          quickReplies: DEFAULT_ROUTE_REPLIES,
        },
        nextStage: 'human_handoff',
        nextCategory: 'pedido',
        nextStatus: 'em_atendimento',
      };
    }

    const code = rawCode ? (rawCode.startsWith('#') ? rawCode : `#${rawCode}`) : 'informado';
    return {
      botMessage: {
        chatId: chat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Não localizei o pedido ${code} neste atendimento. Se quiser, abra um novo orçamento ou escolha outra opção abaixo:`,
        quickReplies: DEFAULT_ROUTE_REPLIES,
      },
      nextStage: 'human_handoff',
      nextCategory: 'pedido',
      nextStatus: 'em_atendimento',
    };
  }

  if (chat.botStage === 'cancel_reason') {
    const codeMatch = userText.match(/#?(?:PDV-)?\d{3,6}/i);
    const rawDigits = codeMatch ? codeMatch[0].replace(/[^0-9]/g, '') : '';
    const foundOrder = rawDigits
      ? orders.find(
          (o) =>
            o.orderCode.includes(rawDigits) &&
            o.stage !== 'entregue' &&
            o.stage !== 'cancelado'
        )
      : undefined;

    if (foundOrder) {
      const isConfirmed =
        normalized.includes('confirmar') ||
        normalized === 'sim';
      if (isConfirmed) {
        return {
          botMessage: {
            chatId: chat.id,
            author: 'attendant',
            authorName: chat.assignedAttendant || 'Camila Santos · Filial',
            text: `Pedido ${foundOrder.orderCode} cancelado conforme sua solicitação. O cartão do pedido na conversa já foi atualizado para Cancelado.`,
            quickReplies: DEFAULT_ROUTE_REPLIES,
          },
          nextStage: 'human_handoff',
          nextCategory: 'cancelamento',
          nextStatus: 'em_atendimento',
          nextCancelOrderCode: foundOrder.orderCode,
        };
      }

      return {
        botMessage: {
          chatId: chat.id,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Confirma o cancelamento do pedido ${foundOrder.orderCode} (${STAGE_LABEL_MAP[foundOrder.stage]} · ${formatBRL(foundOrder.amount)})?`,
          quickReplies: [
            {
              id: `qr-conf-can-${foundOrder.orderCode}`,
              label: `Confirmar cancelamento ${foundOrder.orderCode}`,
              value: `Confirmar cancelamento ${foundOrder.orderCode}`,
            },
            { id: 'qr-keep-ord', label: 'Voltar para Status', value: 'Status do pedido' },
          ],
        },
        nextStage: 'cancel_reason',
        nextCategory: 'cancelamento',
      };
    }

    return {
      botMessage: {
        chatId: chat.id,
        author: 'attendant',
        authorName: 'Camila Santos · Filial',
        text: `Registrei sua solicitação de cancelamento ("${userText.slice(0, 80)}"). Já encaminhei para análise na ${chat.branch}. Escolha outra opção se desejar continuar:`,
        quickReplies: DEFAULT_ROUTE_REPLIES,
      },
      nextStage: 'human_handoff',
      nextStatus: 'aguardando',
      nextAttendant: 'Camila Santos',
    };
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
    const quote = buildDynamicQuote(userText, chat.vehicleLabel);
    return {
      botMessage: {
        chatId: chat.id,
        author: 'attendant',
        authorName: chat.assignedAttendant || 'Marcos Oliveira',
        text: 'Montei um novo cartão de orçamento atualizado com os itens solicitados:',
        quote,
      },
      nextStage: 'human_handoff',
      nextStatus: 'em_atendimento',
      nextAttendant: chat.assignedAttendant || 'Marcos Oliveira',
    };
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
      author: 'attendant',
      authorName: chat.assignedAttendant || 'Marcos Oliveira',
      text: `Anotado! Estou verificando "${userText.slice(0, 50)}" no estoque da ${chat.branch}. Você pode escolher uma das opções abaixo para mudar de fluxo a qualquer momento:`,
      quickReplies: DEFAULT_ROUTE_REPLIES,
    },
    nextStage: 'human_handoff',
    nextStatus: 'em_atendimento',
    nextAttendant: chat.assignedAttendant || 'Marcos Oliveira',
  };
}
