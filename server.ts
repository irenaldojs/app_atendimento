import { MAX_IMAGE_BYTES, MEDIA_TTL_MS } from './src/shared/mediaLimits.ts';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import https from 'https';
import path from 'path';
import {
  authenticateAttendant,
  authenticateOrRegisterClient,
  createAuthSession,
  getAttendantAuthStatus,
  getAuthSession,
  revokeAuthSession,
  setupInitialAttendant,
  loadOrdersFromDb,
  saveOrderToDb,
  clearOrdersFromDb,
  loadVehicleListsFromDb,
  saveVehicleListToDb,
  clearVehicleListsFromDb,
  cleanupExpiredMedia,
  deleteChatFromDb,
  getDbPath,
  getMediaRecord,
  getUploadsDir,
  initDatabase,
  loadChatsFromDb,
  resetChatsInDb,
  saveChatToDb,
  saveMediaRecord,
} from './db.ts';

type OrderStage =
  | 'fechar_pedido'
  | 'separar'
  | 'conferencia'
  | 'pendencias'
  | 'pagamento'
  | 'despacho'
  | 'rota'
  | 'entregue'
  | 'cancelado';

type ActorRole =
  | 'atendente'
  | 'estoque'
  | 'conferencia'
  | 'financeiro'
  | 'expedicao'
  | 'motorista'
  | 'cliente'
  | 'api_externa';

type EventSource = 'chat_atendente' | 'setor_api' | 'cliente_chat';

interface OrderTimelineEvent {
  id: string;
  orderCode: string;
  stage: OrderStage;
  sector: string;
  operator: string;
  actorRole: ActorRole;
  source: EventSource;
  note?: string;
  timestamp: string;
}

interface OrderItemRecord {
  code: string;
  description: string;
  brand: string;
  qty: number;
  unitPrice: number;
}

interface OrderRecord {
  orderCode: string;
  chatId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  quoteNumber?: string;
  items?: OrderItemRecord[];
  amount: number;
  paymentMethod?: 'pix' | 'credito' | 'dinheiro' | 'faturado';
  paymentStatus: 'pendente' | 'aguardando' | 'pago';
  stage: OrderStage;
  currentSector: string;
  currentResponsible: string;
  hasSeparated: boolean;
  hasConferred: boolean;
  pendencyChecked: boolean;
  requiresHumanIntervention: boolean;
  humanInterventionResolved: boolean;
  paymentReleased: boolean;
  pendingReason?: string;
  trackingCode?: string;
  updatedAt: string;
  createdAt: string;
  timeline: OrderTimelineEvent[];
  deliveryNearbyAt?: string;
}

interface VehicleRecord {
  id: string;
  plate?: string;
  brand: string;
  model: string;
  year: string;
  engine?: string;
  notes?: string;
  hasAirConditioning?: boolean;
  steering?: 'mecanica' | 'hidraulica' | 'eletrica';
  transmission?: 'manual' | 'automatico' | 'cvt';
  hasAbs?: boolean;
  doors?: 2 | 4;
}

interface ChatMessageRecord {
  id: string;
  chatId: string;
  author: 'client' | 'bot' | 'attendant' | 'system';
  authorName: string;
  text: string;
  timestamp: string;
  quickReplies?: { id: string; label: string; value: string }[];
  quote?: {
    quoteNumber: string;
    erpCode?: string;
    vehicleLabel?: string;
    validUntil: string;
    status: 'pendente' | 'aprovado' | 'alteracao' | 'recusado';
    items: {
      code: string;
      description: string;
      brand: string;
      qty: number;
      unitPrice: number;
    }[];
    notes?: string;
  };
  payment?: {
    orderCode: string;
    method: 'pix' | 'credito';
    amount: number;
    status: 'aguardando' | 'pago' | 'expirado';
    pixCode?: string;
    installments?: number;
    transactionId?: string;
    paidAt?: string;
    deliveryAddress?: string;
  };
  attachmentLabel?: string;
  audioUrl?: string;
  imageUrl?: string;
  orderEvent?: OrderTimelineEvent;
  orderCardCode?: string;
  visibility?: 'all' | 'client_only' | 'attendant_only';
}

interface ChatConversationRecord {
  id: string;
  uid: string;
  title: string;
  customerName?: string;
  customerPhone?: string;
  customerCity?: string;
  customerAddress?: string;
  deliveryAddress?: string;
  paymentMethod?: 'pix' | 'credito' | 'dinheiro' | 'faturado';
  approvedQuoteTotal?: number;
  approvedQuoteNumber?: string;
  orderCode?: string;
  orderStage?: OrderStage;
  syncedOrderEventIds?: string[];
  companyName?: string;
  billedOrdersEnabled?: boolean;
  origin?: 'whatsapp' | 'instagram' | 'facebook' | 'direto';
  category:
    | 'orcamento'
    | 'fechar_pedido'
    | 'pedido'
    | 'reclamacao'
    | 'informacoes'
    | 'cancelamento'
    | 'geral';
  status:
    | 'bot'
    | 'aguardando'
    | 'em_atendimento'
    | 'aguardando_cliente'
    | 'aguardando_pagamento'
    | 'aguardando_interno'
    | 'resolvido'
    | 'fechado';
  priority?: 'alta' | 'normal' | 'baixa';
  priorityReason?: string;
  returnedFromClosedQuote?: boolean;
  resolutionReason?: 'convertido' | 'perdido' | 'expirado' | 'concluido';
  humanContactStartedAt?: string;
  waitingSince?: string;
  autoCloseAt?: string;
  closedAt?: string;
  slaPaused?: boolean;
  slaStartedAt?: string;
  slaPausedAt?: string;
  isLocked?: boolean;
  originChatId?: string;
  originQuoteNumber?: string;
  convertedToChatId?: string;
  linkedOrderCode?: string;
  branch: string;
  vehicleId?: string;
  vehicleLabel?: string;
  botStage: string;
  flowSelection?: string;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
  assignedAttendant?: string;
  messages: ChatMessageRecord[];
}

interface UserSessionPayload {
  id?: string;
  uid: string;
  name?: string;
  contact: string;
  city?: string;
  address?: string;
  companyName?: string;
  billedOrdersEnabled?: boolean;
  profileType?: 'b2c' | 'b2b' | 'anon' | 'attendant';
  isAnonymous?: boolean;
  origin?: 'whatsapp' | 'instagram' | 'facebook' | 'direto';
  branch?: string;
}

const BRANCHES = [
  'Filial Centro · SP',
  'Filial Zona Leste · SP',
  'Filial Campinas · SP',
  'Filial ABC · Santo André',
];

const STAGE_LABEL_MAP: Record<OrderStage, string> = {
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

const STAGE_DEFAULT_SECTOR: Record<
  OrderStage,
  { sector: string; role: ActorRole; defaultOperator: string }
> = {
  fechar_pedido: {
    sector: 'Comercial · Chat',
    role: 'atendente',
    defaultOperator: 'Marcos Oliveira',
  },
  separar: {
    sector: 'Estoque · WMS',
    role: 'estoque',
    defaultOperator: 'Equipe Separação',
  },
  conferencia: {
    sector: 'Conferência · Balcão',
    role: 'conferencia',
    defaultOperator: 'Conferente Plantão',
  },
  pendencias: {
    sector: 'Pendências · Tratativa',
    role: 'atendente',
    defaultOperator: 'Marcos Oliveira',
  },
  pagamento: {
    sector: 'Financeiro · Checkout',
    role: 'financeiro',
    defaultOperator: 'Gateway RotaPeças',
  },
  despacho: {
    sector: 'Expedição · NF-e',
    role: 'expedicao',
    defaultOperator: 'Expedição Filial',
  },
  rota: {
    sector: 'Logística · Motorista',
    role: 'motorista',
    defaultOperator: 'Entregador Rota',
  },
  entregue: {
    sector: 'Entrega Concluída',
    role: 'motorista',
    defaultOperator: 'Entregador Rota',
  },
  cancelado: {
    sector: 'Cancelamento',
    role: 'atendente',
    defaultOperator: 'Marcos Oliveira',
  },
};

function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '');
}

function formatPhoneDisplay(raw: string): string {
  const digits = normalizePhone(raw);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return raw.trim();
}

function buildPixPayload(orderCode: string, amount: number): string {
  const cleanCode = orderCode.replace(/[^A-Z0-9]/gi, '');
  const cents = Math.round(amount * 100);
  return `00020126580014BR.GOV.BCB.PIX0136rotapecas-pix-${cleanCode.toLowerCase()}5204000053039865406${(cents / 100).toFixed(2)}5802BR5915ROTAPECAS AUTO6009SAO PAULO62120508${cleanCode}6304A1B2`;
}

const WAITING_TIMEOUT_MS = 15 * 60 * 1000;

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function minutesFromNow(mins: number): string {
  return new Date(Date.now() + mins * 60_000).toISOString();
}

function createInitialOrders(): OrderRecord[] {
  return [];
}

function createInitialVehicles(): Record<string, VehicleRecord[]> {
  return {
    uid_11987654321: [
      {
        id: 'veh-b2c-1',
        plate: 'GTR-8A14',
        brand: 'Volkswagen',
        model: 'Gol Highline',
        year: '2018',
        engine: '1.6 8V',
        notes: 'Uso diário',
      },
      {
        id: 'veh-b2c-2',
        plate: 'PQR-3C52',
        brand: 'Honda',
        model: 'HR-V EXL',
        year: '2021',
        engine: '1.8 FlexOne',
      },
    ],
    uid_11977665544: [
      {
        id: 'veh-b2b-1',
        plate: 'FGH-4J21',
        brand: 'Volkswagen',
        model: 'Saveiro Robust',
        year: '2021',
        engine: '1.6 MSI Flex',
      },
      {
        id: 'veh-b2b-2',
        plate: 'BRA-2E19',
        brand: 'Fiat',
        model: 'Ducato Cargo',
        year: '2020',
        engine: '2.3 MultiJet Diesel',
      },
    ],
  };
}

function createInitialChats(): ChatConversationRecord[] {
  return [
    {
      id: 'chat-att-5',
      uid: 'uid_11991230000',
      title: 'Cotação rápida · Correia dentada Onix',
      customerPhone: '(11) 99123-0000',
      origin: 'facebook',
      category: 'orcamento',
      status: 'bot',
      branch: BRANCHES[1],
      botStage: 'quote_parts',
      unreadCount: 1,
      createdAt: minutesAgo(12),
      updatedAt: minutesAgo(4),
      messages: [
        {
          id: 'm-att-5a',
          chatId: 'chat-att-5',
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Olá! Seu atendimento foi iniciado. Escolha uma opção ou informe a peça que procura:',
          timestamp: minutesAgo(12),
        },
        {
          id: 'm-att-5',
          chatId: 'chat-att-5',
          author: 'client',
          authorName: '(11) 99123-0000',
          text: 'Quanto sai o kit de correia dentada para Onix 1.0 2020?',
          timestamp: minutesAgo(4),
        },
      ],
    },
    {
      id: 'chat-att-4',
      uid: 'uid_11955443322',
      title: 'Dúvida · Compatibilidade de amortecedor',
      customerName: 'Maria Souza',
      customerPhone: '(11) 95544-3322',
      customerCity: 'Santo André - SP',
      origin: 'instagram',
      category: 'informacoes',
      status: 'aguardando',
      branch: BRANCHES[3],
      botStage: 'human_handoff',
      unreadCount: 1,
      createdAt: minutesAgo(16),
      updatedAt: minutesAgo(7),
      messages: [
        {
          id: 'm-att-4',
          chatId: 'chat-att-4',
          author: 'client',
          authorName: 'Maria Souza',
          text: 'Vocês aceitam troca se o amortecedor não servir no modelo 2019 e qual o horário de sábado?',
          timestamp: minutesAgo(8),
        },
        {
          id: 'm-att-4b',
          chatId: 'chat-att-4',
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Solicitação registrada na Fila. Em instantes um atendente iniciará seu atendimento.',
          timestamp: minutesAgo(7),
        },
      ],
    },
    {
      id: 'chat-att-1',
      uid: 'uid_11977665544',
      title: 'Lote Freios · Saveiro',
      customerName: 'Carlos Mendes',
      customerPhone: '(11) 97766-5544',
      customerCity: 'Campinas - SP',
      customerAddress: 'Av. Brasil, 1850 - Jardim Chapadão, Campinas - SP',
      companyName: 'Oficina Mecânica Alfa',
      origin: 'whatsapp',
      category: 'orcamento',
      status: 'em_atendimento',
      branch: BRANCHES[2],
      vehicleId: 'veh-b2b-1',
      vehicleLabel: 'VW Saveiro Robust 2021 · FGH-4J21',
      botStage: 'human_handoff',
      unreadCount: 1,
      assignedAttendant: 'Marcos Oliveira',
      humanContactStartedAt: minutesAgo(10),
      slaStartedAt: minutesAgo(10),
      createdAt: minutesAgo(18),
      updatedAt: minutesAgo(2),
      messages: [
        {
          id: 'm-att-1',
          chatId: 'chat-att-1',
          author: 'client',
          authorName: 'Carlos Mendes (Oficina Alfa)',
          text: 'Preciso cotar 2 jogos de pastilha dianteira e discos para Saveiro Robust 2021.',
          timestamp: minutesAgo(18),
        },
        {
          id: 'm-att-1a',
          chatId: 'chat-att-1',
          author: 'attendant',
          authorName: 'Marcos Oliveira',
          text: 'Bom dia, Carlos! Já estou consultando o estoque da Filial Campinas para a Saveiro Robust 2021. Prefere marca Cobreq/Fremax ou linha original VW?',
          timestamp: minutesAgo(10),
        },
        {
          id: 'm-att-1c',
          chatId: 'chat-att-1',
          author: 'client',
          authorName: 'Carlos Mendes (Oficina Alfa)',
          text: 'Pode cotar Cobreq com disco Fremax ventilado 256mm mesmo.',
          timestamp: minutesAgo(2),
        },
      ],
    },
    {
      id: 'chat-att-2',
      uid: 'uid_11966554433',
      title: 'Cotação Ducato · Auto Center Paulista',
      customerName: 'Fernanda Lima',
      customerPhone: '(11) 96655-4433',
      customerCity: 'São Paulo - SP',
      customerAddress: 'Rua Augusta, 910 - Consolação, São Paulo - SP',
      companyName: 'Auto Center Paulista',
      origin: 'whatsapp',
      category: 'orcamento',
      status: 'aguardando_cliente',
      branch: BRANCHES[0],
      vehicleLabel: 'Fiat Ducato 2020',
      botStage: 'human_handoff',
      unreadCount: 0,
      assignedAttendant: 'Marcos Oliveira',
      humanContactStartedAt: minutesAgo(19),
      waitingSince: minutesAgo(5),
      autoCloseAt: minutesFromNow(10),
      slaPaused: true,
      slaPausedAt: minutesAgo(5),
      createdAt: minutesAgo(25),
      updatedAt: minutesAgo(5),
      messages: [
        {
          id: 'm-att-2',
          chatId: 'chat-att-2',
          author: 'client',
          authorName: 'Fernanda Lima (Auto Center Paulista)',
          text: 'Olá, quero confirmar o orçamento para Ducato 2020 e fechar o pedido.',
          timestamp: minutesAgo(25),
        },
        {
          id: 'm-att-2b',
          chatId: 'chat-att-2',
          author: 'attendant',
          authorName: 'Marcos Oliveira',
          text: 'Segue a cotação atualizada da Ducato 2020. Aguardo sua aprovação para fecharmos:',
          timestamp: minutesAgo(5),
          quote: {
            quoteNumber: 'ORC-9045',
            erpCode: 'ERP-44210',
            validUntil: 'Hoje até 18:00',
            status: 'pendente',
            notes: 'Sujeito a separação e conferência física antes da liberação do pagamento.',
            items: [
              {
                code: 'GATES-K015',
                description: 'Kit Correia Dentada + Tensor',
                brand: 'Gates',
                qty: 1,
                unitPrice: 486.0,
              },
              {
                code: 'MOBIL-5W30',
                description: 'Óleo Sintético 5W30 (4 Litros)',
                brand: 'Mobil Super',
                qty: 1,
                unitPrice: 188.0,
              },
            ],
          },
        },
      ],
    },
    {
      id: 'chat-att-3',
      uid: 'uid_11987654321',
      title: 'Kit Freio Dianteiro · Gol 2018',
      customerName: 'João Silva',
      customerPhone: '(11) 98765-4321',
      customerCity: 'São Paulo - SP',
      customerAddress: 'Rua das Oficinas, 420 - Mooca, São Paulo - SP',
      origin: 'whatsapp',
      category: 'orcamento',
      status: 'aguardando_cliente',
      branch: BRANCHES[0],
      vehicleId: 'veh-b2c-1',
      vehicleLabel: 'VW Gol Highline 2018 · GTR-8A14',
      botStage: 'human_handoff',
      unreadCount: 0,
      assignedAttendant: 'Camila Santos',
      humanContactStartedAt: minutesAgo(22),
      waitingSince: minutesAgo(9),
      autoCloseAt: minutesFromNow(6),
      slaPaused: true,
      slaPausedAt: minutesAgo(9),
      createdAt: minutesAgo(30),
      updatedAt: minutesAgo(9),
      messages: [
        {
          id: 'm-att-3a',
          chatId: 'chat-att-3',
          author: 'client',
          authorName: 'João Silva',
          text: 'Olá! Preciso de pastilha e disco dianteiro para o meu Gol Highline 2018.',
          timestamp: minutesAgo(30),
        },
        {
          id: 'm-att-3b',
          chatId: 'chat-att-3',
          author: 'attendant',
          authorName: 'Camila Santos',
          text: 'Olá João! Preparei o orçamento abaixo para o seu Gol 2018. Ao aprovar, o pedido passa por separação, conferência e pendências antes de liberar o pagamento aqui no chat:',
          timestamp: minutesAgo(9),
          quote: {
            quoteNumber: 'ORC-9038',
            erpCode: 'ERP-44176',
            validUntil: 'Hoje até 18:00',
            status: 'pendente',
            notes: 'Peças originais com garantia de 90 dias.',
            items: [
              {
                code: 'COBREQ-N266',
                description: 'Jogo Pastilha Freio Dianteiro',
                brand: 'Cobreq',
                qty: 1,
                unitPrice: 128.9,
              },
              {
                code: 'FREMAX-BD3890',
                description: 'Par Disco de Freio Ventilado',
                brand: 'Fremax',
                qty: 1,
                unitPrice: 284.0,
              },
            ],
          },
        },
      ],
    },
    {
      id: 'chat-att-6',
      uid: 'uid_11944332211',
      title: 'Kit Embreagem · HB20 2020',
      customerName: 'Rafael Costa',
      customerPhone: '(11) 94433-2211',
      customerCity: 'São Paulo - SP',
      customerAddress: 'Rua Voluntários da Pátria, 1200 - Santana, São Paulo - SP',
      origin: 'whatsapp',
      category: 'orcamento',
      status: 'resolvido',
      resolutionReason: 'expirado',
      branch: BRANCHES[0],
      vehicleLabel: 'Hyundai HB20 1.0 2020',
      botStage: 'human_handoff',
      unreadCount: 0,
      assignedAttendant: 'Marcos Oliveira',
      humanContactStartedAt: minutesAgo(38),
      closedAt: minutesAgo(3),
      slaPaused: true,
      slaPausedAt: minutesAgo(3),
      createdAt: minutesAgo(42),
      updatedAt: minutesAgo(3),
      messages: [
        {
          id: 'm-att-6a',
          chatId: 'chat-att-6',
          author: 'client',
          authorName: 'Rafael Costa',
          text: 'Oi, vocês têm kit de embreagem Luk para HB20 1.0 2020?',
          timestamp: minutesAgo(42),
        },
        {
          id: 'm-att-6b',
          chatId: 'chat-att-6',
          author: 'attendant',
          authorName: 'Marcos Oliveira',
          text: 'Olá Rafael! Temos a pronta entrega. Segue o orçamento para sua aprovação:',
          timestamp: minutesAgo(18),
          quote: {
            quoteNumber: 'ORC-9021',
            erpCode: 'ERP-44095',
            validUntil: 'Hoje até 18:00',
            status: 'pendente',
            notes: 'Kit completo (platô, disco e rolamento).',
            items: [
              {
                code: 'LUK-620329900',
                description: 'Kit Embreagem Completo HB20 1.0',
                brand: 'LuK',
                qty: 1,
                unitPrice: 649.9,
              },
            ],
          },
        },
        {
          id: 'm-att-6c',
          chatId: 'chat-att-6',
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: 'Encerramos este atendimento por inatividade após 15 minutos de espera. Seu orçamento ORC-9021 continua salvo aqui! Se quiser continuar e comprar este orçamento, toque no botão abaixo para ter prioridade na aba Abertas; para um novo assunto, basta enviar uma mensagem para entrar novamente na Fila.',
          timestamp: minutesAgo(3),
          quickReplies: [
            {
              id: 'qr-reopen-buy-6',
              label: 'Continuar e comprar orçamento',
              value: '__RESUME_CLOSED_QUOTE__',
            },
            {
              id: 'qr-reopen-new-6',
              label: 'Novo atendimento',
              value: 'Novo orçamento',
            },
          ],
        },
      ],
    },
  ];
}

initDatabase();
// Pure in-memory store starting clean (no mocked conversations) for real Client <-> Attendant chat
let ordersStore: OrderRecord[] = [];
let chatsStore: ChatConversationRecord[] = [];
let vehiclesStore: Record<string, VehicleRecord[]> = {};
let typingStore: Record<string, { authorName: string; expiresAt: number }> = {};

function getLatestQuoteInChat(chat: ChatConversationRecord) {
  for (let i = chat.messages.length - 1; i >= 0; i--) {
    const q = chat.messages[i].quote;
    if (q) return q;
  }
  return undefined;
}

function isQuotePurchaseIntent(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === '__resume_closed_quote__') return true;
  const keywords = [
    'comprar',
    'continuar',
    'fechar orçamento',
    'fechar orcamento',
    'aprovar',
    'aprovo',
    'quero o orçamento',
    'quero o orcamento',
    'fechar pedido',
    'efetuar pedido',
    'vou levar',
    'vou ficar',
    'pode faturar',
    'seguir com o orçamento',
    'seguir com o orcamento',
    'retomar orçamento',
    'retomar orcamento',
    'aceito o orçamento',
    'aceito o orcamento',
  ];
  return keywords.some((kw) => normalized.includes(kw));
}

function closeChatByInactivityTimeout(chatIdx: number): ChatConversationRecord {
  const current = chatsStore[chatIdx];
  const now = new Date().toISOString();
  const latestQuote = getLatestQuoteInChat(current);

  const botCloseMessage: ChatMessageRecord = {
    id: `msg-timeout-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    chatId: current.id,
    author: 'bot',
    authorName: 'Assistente RotaPeças',
    text: latestQuote
      ? `Encerramos este atendimento por inatividade após 15 minutos de espera. Seu orçamento ${latestQuote.quoteNumber} continua salvo aqui! Se quiser continuar e comprar este orçamento, toque no botão abaixo para ter prioridade na aba Abertas; para um novo assunto, basta enviar uma mensagem para entrar novamente na Fila.`
      : 'Encerramos este atendimento por inatividade após 15 minutos de espera. Sempre que precisar, envie uma nova mensagem para entrar novamente na Fila de atendimento.',
    timestamp: now,
    quickReplies: latestQuote
      ? [
          {
            id: `qr-reopen-buy-${Date.now()}`,
            label: 'Continuar e comprar orçamento',
            value: '__RESUME_CLOSED_QUOTE__',
          },
          {
            id: `qr-reopen-new-${Date.now()}`,
            label: 'Novo atendimento',
            value: 'Novo orçamento',
          },
        ]
      : [
          {
            id: `qr-reopen-new-${Date.now()}`,
            label: 'Iniciar novo atendimento',
            value: 'Novo orçamento',
          },
        ],
  };

  const updated: ChatConversationRecord = {
    ...current,
    status: 'resolvido',
    resolutionReason: 'expirado',
    returnedFromClosedQuote: false,
    priorityReason: undefined,
    waitingSince: undefined,
    autoCloseAt: undefined,
    closedAt: now,
    slaPaused: true,
    slaPausedAt: now,
    updatedAt: now,
    messages: [...current.messages, botCloseMessage],
  };

  chatsStore[chatIdx] = updated;
  saveChatToDb(updated);
  return updated;
}

function expireWaitingChatsIfNeeded(): void {
  const nowMs = Date.now();
  for (let i = 0; i < chatsStore.length; i++) {
    const chat = chatsStore[i];
    if (chat.status !== 'aguardando_cliente') continue;
    const deadlineMs = chat.autoCloseAt
      ? new Date(chat.autoCloseAt).getTime()
      : chat.waitingSince
      ? new Date(chat.waitingSince).getTime() + WAITING_TIMEOUT_MS
      : null;
    if (deadlineMs !== null && deadlineMs <= nowMs) {
      closeChatByInactivityTimeout(i);
    }
  }
}

function normalizeLoadedChats(): void {
  for (let i = 0; i < chatsStore.length; i++) {
    const chat = chatsStore[i];
    let changed = false;
    const next = { ...chat };

    if (!next.humanContactStartedAt && next.status === 'em_atendimento') {
      const firstHuman = next.messages.find((m) => m.author === 'attendant');
      if (firstHuman) {
        next.humanContactStartedAt = firstHuman.timestamp;
        changed = true;
      }
    }

    if (next.status === 'aguardando_cliente' && !next.autoCloseAt) {
      const baseIso = next.waitingSince || next.slaPausedAt || next.updatedAt;
      const baseMs = new Date(baseIso).getTime();
      next.waitingSince = baseIso;
      next.autoCloseAt = new Date(baseMs + WAITING_TIMEOUT_MS).toISOString();
      changed = true;
    }

    if (changed) {
      chatsStore[i] = next;
      saveChatToDb(next);
    }
  }
  expireWaitingChatsIfNeeded();
}

normalizeLoadedChats();

function getActiveTyping(): Record<string, { authorName: string; expiresAt: number }> {
  const now = Date.now();
  const active: Record<string, { authorName: string; expiresAt: number }> = {};
  for (const [chatId, entry] of Object.entries(typingStore)) {
    if (entry.expiresAt > now) {
      active[chatId] = entry;
    } else {
      delete typingStore[chatId];
    }
  }
  return active;
}

function normalizeOrderCode(raw: string): string {
  const trimmed = decodeURIComponent(raw).trim();
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

function isValidStage(value: string): value is OrderStage {
  return (
    value === 'fechar_pedido' ||
    value === 'separar' ||
    value === 'conferencia' ||
    value === 'pendencias' ||
    value === 'pagamento' ||
    value === 'despacho' ||
    value === 'rota' ||
    value === 'entregue' ||
    value === 'cancelado'
  );
}

function ensureOrderCard(
  messages: ChatMessageRecord[], chatId: string, order: OrderRecord
): ChatMessageRecord[] {
  const code = order.orderCode.toLowerCase();
  const hasCard = messages.some(
    (m) => m.visibility !== 'attendant_only' && m.orderCardCode?.toLowerCase() === code
  );
  const legacy = (m: ChatMessageRecord) =>
    m.id.startsWith('msg-ord-') && m.orderEvent?.orderCode.toLowerCase() === code && !m.payment;
  const card: ChatMessageRecord = {
    id: `msg-order-card-${order.orderCode}`,
    chatId,
    author: 'system',
    authorName: 'Acompanhamento do pedido',
    text: `Acompanhamento do pedido ${order.orderCode}`,
    timestamp: order.createdAt,
    orderCardCode: order.orderCode,
  };
  let inserted = hasCard;
  const result: ChatMessageRecord[] = [];
  for (const msg of messages) {
    if (legacy(msg)) {
      if (!inserted) {
        result.push(card);
        inserted = true;
      }
      continue;
    }
    result.push(msg);
  }
  if (!inserted) result.push(card);
  return result;
}

function syncOrderEventsIntoServerChat(
  order: OrderRecord,
  events: OrderTimelineEvent[]
): void {
  const chatIdx = chatsStore.findIndex(
    (c) =>
      c.id === order.chatId ||
      (c.orderCode && c.orderCode.toLowerCase() === order.orderCode.toLowerCase())
  );
  if (chatIdx < 0) return;

  const chat = chatsStore[chatIdx];
  const syncedSet = new Set(chat.syncedOrderEventIds ?? []);
  let messages = ensureOrderCard(chat.messages, chat.id, order);

  // Mark existing PaymentCard as paid whenever order reaches paymentStatus === 'pago'
  if (order.paymentStatus === 'pago') {
    messages = messages.map((m) =>
      m.payment?.orderCode === order.orderCode && m.payment.status !== 'pago'
        ? {
            ...m,
            payment: {
              ...m.payment,
              status: 'pago',
              paidAt: m.payment.paidAt ?? order.updatedAt,
              transactionId:
                m.payment.transactionId ??
                `PG-${order.orderCode.replace(/[^A-Z0-9]/gi, '')}`,
            },
          }
        : m
    );
  }

  for (const evt of events) {
    if (syncedSet.has(evt.id)) continue;
    syncedSet.add(evt.id);

    const hasPaymentCard = messages.some((m) => m.payment?.orderCode === order.orderCode);
    const shouldAttachPaymentCard =
      evt.stage === 'pagamento' &&
      order.paymentReleased &&
      order.paymentStatus !== 'pago' &&
      order.paymentMethod !== 'dinheiro' &&
      order.paymentMethod !== 'faturado' &&
      !hasPaymentCard;
    if (!shouldAttachPaymentCard) continue;

    const method = order.paymentMethod === 'credito' ? 'credito' : 'pix';
    messages.push({
      id: `msg-payment-${order.orderCode}`,
      chatId: chat.id,
      author: 'system',
      authorName: 'Pagamento RotaPeças',
      text: `Pagamento liberado para o pedido ${order.orderCode}.`,
      timestamp: evt.timestamp,
      payment: {
        orderCode: order.orderCode, method, amount: order.amount,
        status: 'aguardando',
        pixCode: method === 'pix' ? buildPixPayload(order.orderCode, order.amount) : undefined,
        deliveryAddress: order.deliveryAddress,
      },
    });
  }

  if (order.deliveryNearbyAt && !messages.some((m) => m.id === `msg-near-delivery-${order.orderCode}`)) {
    messages.push({
      id: `msg-near-delivery-${order.orderCode}`,
      chatId: chat.id,
      author: 'system',
      authorName: 'Entrega RotaPeças',
      text: `Seu pedido ${order.orderCode} está próximo de chegar. Fique atento à entrega.`,
      timestamp: order.deliveryNearbyAt,
    });
  }

  const targetStatus: ChatConversationRecord['status'] =
    order.stage === 'entregue' || order.stage === 'cancelado'
      ? 'resolvido'
      : order.stage === 'pagamento' && order.paymentStatus !== 'pago'
      ? 'aguardando_pagamento'
      : 'em_atendimento';

  const targetCategory: ChatConversationRecord['category'] =
    order.stage === 'cancelado'
      ? 'cancelamento'
      : order.stage === 'separar' ||
        order.stage === 'conferencia' ||
        order.stage === 'despacho' ||
        order.stage === 'rota' ||
        order.stage === 'entregue'
      ? 'pedido'
      : 'fechar_pedido';

  chatsStore[chatIdx] = {
    ...chat,
    orderCode: order.orderCode,
    orderStage: order.stage,
    deliveryAddress: order.deliveryAddress || chat.deliveryAddress,
    paymentMethod: order.paymentMethod ?? chat.paymentMethod,
    approvedQuoteTotal: order.amount || chat.approvedQuoteTotal,
    approvedQuoteNumber: order.quoteNumber ?? chat.approvedQuoteNumber,
    category: targetCategory,
    status: targetStatus,
    syncedOrderEventIds: [...syncedSet],
    updatedAt: order.updatedAt,
    messages,
  };
  saveChatToDb(chatsStore[chatIdx]);
}

for (const order of [...ordersStore].reverse()) {
  const idx = chatsStore.findIndex((chat) => chat.id === order.chatId);
  if (idx < 0) continue;
  const chat = chatsStore[idx];
  const messages = ensureOrderCard(chat.messages, chat.id, order);
  if (JSON.stringify(messages) !== JSON.stringify(chat.messages)) {
    chatsStore[idx] = { ...chat, messages };
    saveChatToDb(chatsStore[idx]);
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.use(express.json());
  app.use('/api', (_req: Request, res: Response, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      storage: 'memory',
      dbPath: getDbPath(),
      chatsCount: chatsStore.length,
      ordersCount: ordersStore.length,
    });
  });

  // ==========================================================
  // AUTH (/atendimento corporate attendants & / B2B/CPF clients)
  // ==========================================================
  const extractBearerToken = (req: Request): string => {
    const header = req.headers.authorization;
    if (typeof header !== 'string') return '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : '';
  };

  app.get('/api/auth/attendant/status', (_req: Request, res: Response) => {
    res.json(getAttendantAuthStatus());
  });

  app.post('/api/auth/attendant/setup', (req: Request, res: Response) => {
    const body = req.body as {
      username?: string;
      name?: string;
      password?: string;
      branch?: string;
    };
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    const branch = typeof body?.branch === 'string' ? body.branch.trim() : undefined;

    if (!username || !name) {
      res.status(400).json({ error: 'Informe o nome e o usuário corporativo do atendente.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Defina uma senha com pelo menos 6 caracteres.' });
      return;
    }

    const user = setupInitialAttendant({ username, name, password, branch });
    if (!user) {
      res.status(409).json({
        error: 'O acesso corporativo já está configurado. Faça login com suas credenciais.',
      });
      return;
    }

    const authSession = createAuthSession(user);
    res.status(201).json(authSession);
  });

  app.post('/api/auth/attendant/login', (req: Request, res: Response) => {
    const body = req.body as { username?: string; password?: string };
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Usuário corporativo e senha são obrigatórios.' });
      return;
    }

    const status = getAttendantAuthStatus();
    if (status.requiresInitialSetup) {
      res.status(409).json({
        error: 'Configure a senha inicial do atendente antes de fazer login.',
        requiresInitialSetup: true,
      });
      return;
    }

    const user = authenticateAttendant(username, password);
    if (!user) {
      res.status(401).json({ error: 'Usuário corporativo ou senha inválidos.' });
      return;
    }

    const authSession = createAuthSession(user);
    res.json(authSession);
  });

  app.post('/api/auth/client/login', (req: Request, res: Response) => {
    const body = req.body as {
      accountType?: 'b2c' | 'b2b';
      document?: string;
      phone?: string;
      name?: string;
      city?: string;
      address?: string;
      companyName?: string;
      billedOrdersEnabled?: boolean;
      branch?: string;
      origin?: 'whatsapp' | 'instagram' | 'facebook' | 'direto';
    };

    const accountType = body?.accountType === 'b2b' ? 'b2b' : 'b2c';
    const result = authenticateOrRegisterClient({
      accountType,
      document: typeof body?.document === 'string' ? body.document : '',
      phone: typeof body?.phone === 'string' ? body.phone : '',
      name: typeof body?.name === 'string' ? body.name : undefined,
      city: typeof body?.city === 'string' ? body.city : undefined,
      address: typeof body?.address === 'string' ? body.address : undefined,
      companyName:
        typeof body?.companyName === 'string' ? body.companyName : undefined,
      billedOrdersEnabled: Boolean(body?.billedOrdersEnabled),
      branch: typeof body?.branch === 'string' ? body.branch : undefined,
      origin: body?.origin,
    });

    if (!result.user) {
      res.status(result.needsRegistration ? 422 : 400).json({
        error: result.error || 'Dados inválidos para acesso do cliente.',
        needsRegistration: Boolean(result.needsRegistration),
      });
      return;
    }

    const authSession = createAuthSession(result.user);
    res.json(authSession);
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    const user = getAuthSession(token);
    if (!user) {
      res.status(401).json({ error: 'Sessão inválida ou expirada.' });
      return;
    }
    res.json({ user });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    revokeAuthSession(token);
    res.json({ ok: true });
  });

  // ==========================================================
  // TEMPORARY AUDIO MEDIA (Disk + SQLite 24h TTL) & 15-MIN WAITING AUTO-CLOSE
  // ==========================================================
  setInterval(() => {
    cleanupExpiredMedia();
  }, 60 * 1000);

  setInterval(() => {
    expireWaitingChatsIfNeeded();
  }, 5 * 1000);

  app.post(
    '/api/chats/:chatId/audio',
    express.raw({
      type: ['audio/*', 'application/octet-stream'],
      limit: '10mb',
    }),
    (req: Request, res: Response) => {
      const chatId = decodeURIComponent(String(req.params.chatId));
      const buffer = req.body as Buffer;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        res.status(400).json({ error: 'Áudio vazio ou formato inválido.' });
        return;
      }

      const rawMime =
        (typeof req.headers['x-mime-type'] === 'string' &&
          req.headers['x-mime-type']) ||
        (typeof req.headers['content-type'] === 'string' &&
          req.headers['content-type'].split(';')[0]) ||
        'audio/webm';

      const ext = rawMime.includes('mp4')
        ? 'm4a'
        : rawMime.includes('ogg')
        ? 'ogg'
        : rawMime.includes('mpeg')
        ? 'mp3'
        : rawMime.includes('wav')
        ? 'wav'
        : 'webm';

      const id = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const filePath = path.join(getUploadsDir(), `${id}.${ext}`);
      fs.writeFileSync(filePath, buffer);

      const now = Date.now();
      const createdAt = new Date(now).toISOString();
      const expiresAt = new Date(now + MEDIA_TTL_MS).toISOString();

      saveMediaRecord({
        id,
        chatId,
        filePath,
        mimeType: rawMime,
        sizeBytes: buffer.length,
        expiresAt,
        createdAt,
      });

      res.status(201).json({
        id,
        url: `/api/media/${id}`,
        mimeType: rawMime,
        sizeBytes: buffer.length,
        expiresAt,
      });
    }
  );

  app.post(
    '/api/chats/:chatId/image',
    express.raw({
      type: ['image/*', 'application/octet-stream'],
      limit: MAX_IMAGE_BYTES,
    }),
    (req: Request, res: Response) => {
      const chatId = decodeURIComponent(String(req.params.chatId));
      const buffer = req.body as Buffer;
      if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        res.status(400).json({ error: 'Imagem vazia ou formato inválido.' });
        return;
      }

      const rawMime =
        (typeof req.headers['x-mime-type'] === 'string' &&
          req.headers['x-mime-type']) ||
        (typeof req.headers['content-type'] === 'string' &&
          req.headers['content-type'].split(';')[0]) ||
        'image/jpeg';

      const ext = rawMime.includes('png')
        ? 'png'
        : rawMime.includes('webp')
        ? 'webp'
        : rawMime.includes('gif')
        ? 'gif'
        : 'jpg';

      const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const filePath = path.join(getUploadsDir(), `${id}.${ext}`);
      fs.writeFileSync(filePath, buffer);

      const now = Date.now();
      const createdAt = new Date(now).toISOString();
      const expiresAt = new Date(now + MEDIA_TTL_MS).toISOString();

      saveMediaRecord({
        id,
        chatId,
        filePath,
        mimeType: rawMime,
        sizeBytes: buffer.length,
        expiresAt,
        createdAt,
      });

      res.status(201).json({
        id,
        url: `/api/media/${id}`,
        mimeType: rawMime,
        sizeBytes: buffer.length,
        expiresAt,
      });
    }
  );

  app.get('/api/media/:id', (req: Request, res: Response) => {
    const id = decodeURIComponent(String(req.params.id));
    const record = getMediaRecord(id);
    if (!record || !fs.existsSync(record.filePath)) {
      res.status(404).json({ error: 'Mídia não encontrada ou expirada (24h).' });
      return;
    }
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(record.filePath);
  });

  // ==========================================================
  // CHATS, MESSAGES, TYPING & VEHICLES (Server Memory Store)
  // ==========================================================
  app.get('/api/chats', (req: Request, res: Response) => {
    expireWaitingChatsIfNeeded();
    const uid = typeof req.query.uid === 'string' ? req.query.uid : undefined;
    const filtered = uid ? chatsStore.filter((c) => c.uid === uid) : chatsStore;
    res.json({ chats: filtered, typing: getActiveTyping() });
  });

  app.get('/api/chats/:chatId', (req: Request, res: Response) => {
    expireWaitingChatsIfNeeded();
    const chatId = decodeURIComponent(String(req.params.chatId));
    const found = chatsStore.find((c) => c.id === chatId);
    if (!found) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    res.json({ chat: found });
  });

  app.post('/api/chats/find-or-create', (req: Request, res: Response) => {
    const body = req.body as { session?: UserSessionPayload };
    const session = body?.session;
    if (!session || !session.uid || !session.contact) {
      res.status(400).json({ error: 'session.uid e session.contact são obrigatórios.' });
      return;
    }

    const normalizedTarget = normalizePhone(session.contact);
    const existingIndex = chatsStore.findIndex(
      (c) =>
        c.uid === session.uid ||
        (normalizedTarget.length >= 8 &&
          normalizePhone(c.customerPhone || '') === normalizedTarget)
    );

    if (existingIndex >= 0) {
      const existing = chatsStore[existingIndex];
      const updated: ChatConversationRecord = {
        ...existing,
        uid: session.uid,
        customerPhone: session.contact,
        customerName: session.isAnonymous
          ? existing.customerName
          : session.name || existing.customerName,
        customerCity: session.city || existing.customerCity,
        customerAddress: session.address || existing.customerAddress,
        companyName: session.companyName || existing.companyName,
        billedOrdersEnabled:
          typeof session.billedOrdersEnabled === 'boolean'
            ? session.billedOrdersEnabled
            : existing.billedOrdersEnabled,
      };
      chatsStore[existingIndex] = updated;
      saveChatToDb(updated);
      res.json({ chat: updated, created: false });
      return;
    }

    const now = new Date().toISOString();
    const chatId = `chat-${session.uid}-${Date.now().toString(36)}`;
    const greetingName =
      !session.isAnonymous && session.name ? session.name : 'visitante';
    const originText =
      session.origin === 'whatsapp'
        ? 'via WhatsApp'
        : session.origin === 'instagram'
        ? 'via Instagram'
        : session.origin === 'facebook'
        ? 'via Facebook'
        : '';

    const created: ChatConversationRecord = {
      id: chatId,
      uid: session.uid,
      title: session.isAnonymous
        ? `Atendimento ${formatPhoneDisplay(session.contact)}`
        : `Atendimento · ${session.name}`,
      customerName: session.isAnonymous ? undefined : session.name,
      customerPhone: session.contact,
      customerCity: session.city,
      customerAddress: session.address,
      companyName: session.companyName,
      billedOrdersEnabled: Boolean(session.billedOrdersEnabled),
      origin: session.origin || 'direto',
      category: 'orcamento',
      status: 'bot',
      branch: session.branch || BRANCHES[0],
      botStage: 'menu',
      unreadCount: 1,
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: `msg-${Date.now()}`,
          chatId,
          author: 'bot',
          authorName: 'Assistente RotaPeças',
          text: `Olá${greetingName !== 'visitante' ? `, ${greetingName}` : ''}! Seu atendimento ${originText ? `(${originText}) ` : ''}foi iniciado com o contato ${formatPhoneDisplay(session.contact)}. Escolha uma opção abaixo ou descreva a peça que procura:`,
          timestamp: now,
          quickReplies: [
            { id: 'qr-orc', label: 'Orçamento de peças', value: 'Orçamento' },
            { id: 'qr-fec', label: 'Fechar pedido', value: 'Fechar pedido' },
            { id: 'qr-ped', label: 'Status do pedido', value: 'Status do pedido' },
            { id: 'qr-inf', label: 'Dúvidas', value: 'Dúvidas' },
          ],
        },
      ],
    };

    chatsStore = [created, ...chatsStore];
    saveChatToDb(created);
    res.status(201).json({ chat: created, created: true });
  });

  app.patch('/api/chats/:chatId', (req: Request, res: Response) => {
    expireWaitingChatsIfNeeded();
    const chatId = decodeURIComponent(String(req.params.chatId));
    const idx = chatsStore.findIndex((c) => c.id === chatId);
    if (idx < 0) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const patch = req.body as Partial<ChatConversationRecord>;
    const current = chatsStore[idx];
    const now = new Date().toISOString();
    const nextStatus = patch.status ?? current.status;
    const isNowWaiting = nextStatus === 'aguardando_cliente';
    const isNowClosed = nextStatus === 'resolvido' || nextStatus === 'fechado';
    const isNowOpen = nextStatus === 'em_atendimento';
    const shouldPauseSla =
      nextStatus === 'aguardando_cliente' ||
      nextStatus === 'aguardando_pagamento' ||
      nextStatus === 'aguardando_interno' ||
      nextStatus === 'resolvido' ||
      nextStatus === 'fechado';
    const nextPriority =
      patch.priority ??
      (patch.returnedFromClosedQuote || current.returnedFromClosedQuote
        ? 'alta'
        : patch.category === 'fechar_pedido' ||
          patch.category === 'reclamacao' ||
          patch.category === 'cancelamento'
        ? 'alta'
        : patch.category === 'pedido'
        ? 'baixa'
        : current.priority);

    const updated: ChatConversationRecord = {
      ...current,
      ...patch,
      id: current.id,
      messages: current.messages,
      priority: nextPriority,
      humanContactStartedAt: isNowOpen
        ? patch.humanContactStartedAt || current.humanContactStartedAt || now
        : patch.humanContactStartedAt !== undefined
        ? patch.humanContactStartedAt
        : current.humanContactStartedAt,
      waitingSince: isNowWaiting
        ? patch.waitingSince || current.waitingSince || now
        : undefined,
      autoCloseAt: isNowWaiting
        ? patch.autoCloseAt ||
          current.autoCloseAt ||
          new Date(Date.now() + WAITING_TIMEOUT_MS).toISOString()
        : undefined,
      closedAt: isNowClosed ? patch.closedAt || current.closedAt || now : undefined,
      returnedFromClosedQuote:
        isNowWaiting || isNowClosed
          ? false
          : patch.returnedFromClosedQuote ?? current.returnedFromClosedQuote,
      priorityReason:
        isNowWaiting || isNowClosed
          ? undefined
          : patch.priorityReason !== undefined
          ? patch.priorityReason
          : current.priorityReason,
      slaPaused: shouldPauseSla,
      slaPausedAt: shouldPauseSla ? current.slaPausedAt || now : undefined,
      slaStartedAt: !shouldPauseSla ? current.slaStartedAt || now : current.slaStartedAt,
      updatedAt: patch.updatedAt || current.updatedAt,
    };
    chatsStore[idx] = updated;
    saveChatToDb(updated);
    res.json({ chat: updated });
  });

  app.post('/api/chats/:chatId/messages', (req: Request, res: Response) => {
    expireWaitingChatsIfNeeded();
    const chatId = decodeURIComponent(String(req.params.chatId));
    let idx = chatsStore.findIndex((c) => c.id === chatId);
    if (idx < 0) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }

    const body = req.body as {
      message?: ChatMessageRecord;
      chatPatch?: Partial<ChatConversationRecord>;
      incrementUnread?: boolean;
      reopenIntent?: 'resume_quote' | 'new_contact';
    };
    if (!body.message || !body.message.id || !body.message.text) {
      res.status(400).json({ error: 'Mensagem inválida.' });
      return;
    }

    // Golden Rule #1: If quote chat is locked/converted, route client message to the new Pedido chat
    if (
      body.message.author === 'client' &&
      chatsStore[idx].isLocked &&
      chatsStore[idx].convertedToChatId
    ) {
      const targetIdx = chatsStore.findIndex(
        (c) => c.id === chatsStore[idx].convertedToChatId
      );
      if (targetIdx >= 0) {
        idx = targetIdx;
      }
    }

    const current = chatsStore[idx];
    const now = body.message.timestamp || new Date().toISOString();
    const alreadyExists = current.messages.some((m) => m.id === body.message!.id);
    const messages: ChatMessageRecord[] = alreadyExists
      ? [...current.messages]
      : [...current.messages, { ...body.message, chatId: current.id }];

    const patch = body.chatPatch || {};
    const wasClosed =
      current.status === 'resolvido' || current.status === 'fechado';
    const latestQuote = getLatestQuoteInChat(current);

    let nextStatus: ChatConversationRecord['status'] =
      patch.status ?? current.status;
    let nextCategory: ChatConversationRecord['category'] =
      patch.category ?? current.category;
    let nextPriority = patch.priority ?? current.priority;
    let nextPriorityReason = patch.priorityReason ?? current.priorityReason;
    let nextReturnedFromClosedQuote =
      patch.returnedFromClosedQuote ?? current.returnedFromClosedQuote;
    let nextResolutionReason =
      patch.resolutionReason !== undefined
        ? patch.resolutionReason
        : current.resolutionReason;
    let nextAssignedAttendant =
      patch.assignedAttendant !== undefined
        ? patch.assignedAttendant
        : current.assignedAttendant;
    let nextHumanContactStartedAt =
      patch.humanContactStartedAt ?? current.humanContactStartedAt;
    let nextWaitingSince = current.waitingSince;
    let nextAutoCloseAt = current.autoCloseAt;
    let nextClosedAt = current.closedAt;
    let nextBotStage = patch.botStage ?? current.botStage;
    let reopenedTo: 'fila' | 'abertas' | undefined;

    if (body.message.author === 'attendant') {
      // First human contact moves Fila -> Abertas; sending a quote moves automatically -> Aguardando (15 min)
      nextHumanContactStartedAt = nextHumanContactStartedAt || now;
      nextAssignedAttendant = nextAssignedAttendant || body.message.authorName;
      nextClosedAt = undefined;
      nextResolutionReason = undefined;
      nextBotStage = patch.botStage ?? 'human_handoff';

      if (body.message.quote && !patch.status) {
        nextStatus = 'aguardando_cliente';
        nextWaitingSince = now;
        nextAutoCloseAt = new Date(Date.now() + WAITING_TIMEOUT_MS).toISOString();
        nextReturnedFromClosedQuote = false;
        nextPriorityReason = undefined;
      } else {
        nextStatus = patch.status ?? 'em_atendimento';
        if (nextStatus === 'aguardando_cliente') {
          nextWaitingSince = current.waitingSince || now;
          nextAutoCloseAt =
            current.autoCloseAt ||
            new Date(Date.now() + WAITING_TIMEOUT_MS).toISOString();
          nextReturnedFromClosedQuote = false;
          nextPriorityReason = undefined;
        } else {
          nextWaitingSince = undefined;
          nextAutoCloseAt = undefined;
        }
      }
    } else if (body.message.author === 'client') {
      if (wasClosed && !current.isLocked) {
        const wantsBuyQuote =
          Boolean(latestQuote) &&
          (body.reopenIntent === 'resume_quote' ||
            isQuotePurchaseIntent(body.message.text));

        nextResolutionReason = undefined;
        nextClosedAt = undefined;
        nextWaitingSince = undefined;
        nextAutoCloseAt = undefined;

        if (wantsBuyQuote && latestQuote) {
          // Rule: Customer returns from Encerradas wanting to buy/continue the quote -> Priority in Abertas!
          nextStatus = 'em_atendimento';
          nextCategory = 'fechar_pedido';
          nextPriority = 'alta';
          nextReturnedFromClosedQuote = true;
          nextPriorityReason = `Retorno de orçamento encerrado (${latestQuote.quoteNumber})`;
          nextBotStage = 'human_handoff';
          reopenedTo = 'abertas';

          messages.push({
            id: `msg-reopen-prio-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            chatId: current.id,
            author: 'bot',
            authorName: 'Assistente RotaPeças',
            text: `Atendimento retomado com prioridade na aba Abertas para concluir o orçamento ${latestQuote.quoteNumber}! Um atendente já recebeu o alerta prioritário. Se quiser adiantar, você também pode clicar em "Aprovar" no orçamento acima.`,
            timestamp: new Date(Date.now() + 20).toISOString(),
          });
        } else {
          // Rule: Customer contacts again after closure (general/new topic) -> Enters Fila!
          nextStatus = 'aguardando';
          nextAssignedAttendant = undefined;
          nextHumanContactStartedAt = undefined;
          nextPriority = 'normal';
          nextReturnedFromClosedQuote = false;
          nextPriorityReason = undefined;
          nextBotStage = 'human_handoff';
          reopenedTo = 'fila';

          messages.push({
            id: `msg-reopen-queue-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            chatId: current.id,
            author: 'bot',
            authorName: 'Assistente RotaPeças',
            text: latestQuote
              ? `Olá novamente! Como seu atendimento anterior foi encerrado, colocamos sua nova mensagem na Fila. Caso queira continuar e comprar o orçamento ${latestQuote.quoteNumber} com prioridade, toque no botão abaixo:`
              : 'Olá novamente! Como seu atendimento anterior foi encerrado, colocamos sua mensagem na Fila para um atendente iniciar um novo atendimento.',
            timestamp: new Date(Date.now() + 20).toISOString(),
            quickReplies: latestQuote
              ? [
                  {
                    id: `qr-jump-prio-${Date.now()}`,
                    label: `Comprar orçamento ${latestQuote.quoteNumber} (Prioridade)`,
                    value: '__RESUME_CLOSED_QUOTE__',
                  },
                ]
              : undefined,
          });
        }
      } else if (
        (current.status === 'aguardando_cliente' ||
          current.status === 'aguardando_pagamento') &&
        !patch.status
      ) {
        // Customer replied while in Aguardando -> reopens in Abertas with same attendant
        nextStatus = 'em_atendimento';
        nextWaitingSince = undefined;
        nextAutoCloseAt = undefined;
      } else if (patch.status === 'aguardando_cliente') {
        nextWaitingSince = current.waitingSince || now;
        nextAutoCloseAt =
          current.autoCloseAt ||
          new Date(Date.now() + WAITING_TIMEOUT_MS).toISOString();
      } else if (
        patch.status === 'em_atendimento' ||
        patch.status === 'bot' ||
        patch.status === 'aguardando'
      ) {
        nextWaitingSince = undefined;
        nextAutoCloseAt = undefined;
      }
    } else if (body.message.author === 'bot') {
      if (patch.status === 'aguardando_cliente') {
        nextWaitingSince = current.waitingSince || now;
        nextAutoCloseAt =
          current.autoCloseAt ||
          new Date(Date.now() + WAITING_TIMEOUT_MS).toISOString();
      }
    }

    const shouldPauseSla =
      nextStatus === 'aguardando_cliente' ||
      nextStatus === 'aguardando_pagamento' ||
      nextStatus === 'aguardando_interno' ||
      nextStatus === 'resolvido' ||
      nextStatus === 'fechado';

    const updated: ChatConversationRecord = {
      ...current,
      ...patch,
      id: current.id,
      category: nextCategory,
      status: nextStatus,
      priority: nextPriority,
      priorityReason: nextPriorityReason,
      returnedFromClosedQuote: nextReturnedFromClosedQuote,
      resolutionReason: nextResolutionReason,
      assignedAttendant: nextAssignedAttendant,
      humanContactStartedAt: nextHumanContactStartedAt,
      waitingSince: nextWaitingSince,
      autoCloseAt: nextAutoCloseAt,
      closedAt: nextClosedAt,
      botStage: nextBotStage,
      slaPaused: shouldPauseSla,
      slaPausedAt: shouldPauseSla ? current.slaPausedAt || now : undefined,
      slaStartedAt: !shouldPauseSla ? current.slaStartedAt || now : current.slaStartedAt,
      messages,
      unreadCount: body.incrementUnread
        ? current.unreadCount + 1
        : patch.unreadCount ?? current.unreadCount,
      updatedAt: now,
    };

    chatsStore[idx] = updated;
    saveChatToDb(updated);
    delete typingStore[current.id];
    res.status(201).json({ chat: updated, message: body.message, reopenedTo });
  });

  app.post('/api/chats/:chatId/expire-timeout', (req: Request, res: Response) => {
    const chatId = decodeURIComponent(String(req.params.chatId));
    const idx = chatsStore.findIndex((c) => c.id === chatId);
    if (idx < 0) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const updated = closeChatByInactivityTimeout(idx);
    res.json({ chat: updated });
  });

  app.post('/api/chats/:chatId/reopen', (req: Request, res: Response) => {
    const chatId = decodeURIComponent(String(req.params.chatId));
    const idx = chatsStore.findIndex((c) => c.id === chatId);
    if (idx < 0) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }
    const current = chatsStore[idx];
    const { intent, senderName } = (req.body || {}) as {
      intent?: 'resume_quote' | 'new_contact';
      senderName?: string;
    };
    const now = new Date().toISOString();
    const clientLabel = senderName || current.customerName || current.customerPhone || 'Cliente';
    const latestQuote = getLatestQuoteInChat(current);

    if (intent === 'resume_quote' && latestQuote) {
      const clientMsg: ChatMessageRecord = {
        id: `msg-cli-resume-${Date.now()}`,
        chatId: current.id,
        author: 'client',
        authorName: clientLabel,
        text: `Quero continuar e comprar o orçamento ${latestQuote.quoteNumber}.`,
        timestamp: now,
      };
      const botMsg: ChatMessageRecord = {
        id: `msg-bot-resume-${Date.now() + 1}`,
        chatId: current.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: `Atendimento retomado com prioridade na aba Abertas para o orçamento ${latestQuote.quoteNumber}! Um atendente já recebeu o alerta prioritário. Se preferir, você também pode aprovar o cartão do orçamento acima para confirmar endereço e pagamento.`,
        timestamp: new Date(Date.now() + 20).toISOString(),
      };
      const updated: ChatConversationRecord = {
        ...current,
        status: 'em_atendimento',
        category: 'fechar_pedido',
        priority: 'alta',
        returnedFromClosedQuote: true,
        priorityReason: `Retorno de orçamento encerrado (${latestQuote.quoteNumber})`,
        resolutionReason: undefined,
        closedAt: undefined,
        waitingSince: undefined,
        autoCloseAt: undefined,
        slaPaused: false,
        slaStartedAt: now,
        slaPausedAt: undefined,
        botStage: 'human_handoff',
        unreadCount: current.unreadCount + 1,
        updatedAt: now,
        messages: [...current.messages, clientMsg, botMsg],
      };
      chatsStore[idx] = updated;
      saveChatToDb(updated);
      res.json({ chat: updated });
      return;
    }

    const clientMsg: ChatMessageRecord = {
      id: `msg-cli-new-${Date.now()}`,
      chatId: current.id,
      author: 'client',
      authorName: clientLabel,
      text: 'Olá, gostaria de iniciar um novo atendimento.',
      timestamp: now,
    };
    const botMsg: ChatMessageRecord = {
      id: `msg-bot-new-${Date.now() + 1}`,
      chatId: current.id,
      author: 'bot',
      authorName: 'Assistente RotaPeças',
      text: 'Bem-vindo de volta! Seu contato entrou novamente na Fila. Em breve um atendente fará o primeiro contato.',
      timestamp: new Date(Date.now() + 20).toISOString(),
    };
    const updated: ChatConversationRecord = {
      ...current,
      status: 'aguardando',
      assignedAttendant: undefined,
      humanContactStartedAt: undefined,
      priority: 'normal',
      returnedFromClosedQuote: false,
      priorityReason: undefined,
      resolutionReason: undefined,
      closedAt: undefined,
      waitingSince: undefined,
      autoCloseAt: undefined,
      slaPaused: false,
      slaStartedAt: now,
      slaPausedAt: undefined,
      botStage: 'human_handoff',
      unreadCount: current.unreadCount + 1,
      updatedAt: now,
      messages: [...current.messages, clientMsg, botMsg],
    };
    chatsStore[idx] = updated;
    saveChatToDb(updated);
    res.json({ chat: updated });
  });

  // ==========================================================
  // FLOW LIFECYCLE: CONVERT QUOTE -> ORDER, COMPLAINT, RESOLVE
  // ==========================================================
  app.post(
    '/api/chats/:chatId/convert-to-order',
    (req: Request, res: Response) => {
      const chatId = decodeURIComponent(String(req.params.chatId));
      const idx = chatsStore.findIndex((c) => c.id === chatId);
      if (idx < 0) {
        res.status(404).json({ error: 'Conversa não encontrada.' });
        return;
      }

      const source = chatsStore[idx];
      if (source.convertedToChatId) {
        const existingOrderChat = chatsStore.find(
          (c) => c.id === source.convertedToChatId
        );
        if (existingOrderChat) {
          res.json({ closedQuoteChat: source, orderChat: existingOrderChat });
          return;
        }
      }

      const { operator } = (req.body || {}) as { operator?: string };
      const now = new Date().toISOString();
      const quoteMsg = [...source.messages].reverse().find((m) => m.quote);
      const quoteNumber =
        source.approvedQuoteNumber || quoteMsg?.quote?.quoteNumber;
      const newChatId = `chat-ped-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 5)}`;

      const closedQuoteChat: ChatConversationRecord = {
        ...source,
        status: 'fechado',
        resolutionReason: 'convertido',
        isLocked: true,
        slaPaused: true,
        slaPausedAt: now,
        convertedToChatId: newChatId,
        updatedAt: now,
        messages: [
          ...source.messages,
          {
            id: `msg-conv-${Date.now()}`,
            chatId: source.id,
            author: 'system',
            authorName: operator || 'Sistema RotaPeças',
            text: `Orçamento encerrado como Resolvido (Convertido em Pedido) e travado como Fechado (somente leitura). Nova chamada de Pedido aberta: ${newChatId}.`,
            timestamp: now,
          },
        ],
      };

      const copiedQuote = quoteMsg?.quote
        ? { ...quoteMsg.quote, status: 'aprovado' as const }
        : undefined;

      const orderChat: ChatConversationRecord = {
        id: newChatId,
        uid: source.uid,
        title: `Pedido · ${source.companyName || source.customerName || source.title}${
          quoteNumber ? ` (${quoteNumber})` : ''
        }`,
        customerName: source.customerName,
        customerPhone: source.customerPhone,
        customerCity: source.customerCity,
        customerAddress: source.customerAddress,
        deliveryAddress: source.deliveryAddress || source.customerAddress,
        approvedQuoteTotal: source.approvedQuoteTotal,
        approvedQuoteNumber: quoteNumber,
        companyName: source.companyName,
        origin: source.origin,
        category: 'fechar_pedido',
        status: 'aguardando',
        priority: 'alta',
        slaPaused: false,
        slaStartedAt: now,
        originChatId: source.id,
        originQuoteNumber: quoteNumber,
        branch: source.branch,
        vehicleId: source.vehicleId,
        vehicleLabel: source.vehicleLabel,
        botStage: 'human_handoff',
        unreadCount: 1,
        assignedAttendant: source.assignedAttendant,
        createdAt: now,
        updatedAt: now,
        messages: [
          {
            id: `msg-ord-open-${Date.now()}`,
            chatId: newChatId,
            author: 'system',
            authorName: operator || 'Sistema RotaPeças',
            text: `Chamada de Pedido (prioridade máxima) aberta automaticamente a partir do orçamento ${
              quoteNumber || source.id
            }.${source.vehicleLabel ? `\nVeículo: ${source.vehicleLabel}` : ''}`,
            timestamp: now,
            quote: copiedQuote,
          },
        ],
      };

      chatsStore[idx] = closedQuoteChat;
      chatsStore = [orderChat, ...chatsStore];
      saveChatToDb(closedQuoteChat);
      saveChatToDb(orderChat);
      res.status(201).json({ closedQuoteChat, orderChat });
    }
  );

  app.post(
    '/api/chats/:chatId/open-complaint',
    (req: Request, res: Response) => {
      const chatId = decodeURIComponent(String(req.params.chatId));
      const idx = chatsStore.findIndex((c) => c.id === chatId);
      if (idx < 0) {
        res.status(404).json({ error: 'Conversa não encontrada.' });
        return;
      }

      const source = chatsStore[idx];
      const { orderCode, reason, operator } = (req.body || {}) as {
        orderCode?: string;
        reason?: string;
        operator?: string;
      };
      const now = new Date().toISOString();
      const linkedCode = orderCode || source.orderCode;
      const complaintId = `chat-gar-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 5)}`;

      const complaintChat: ChatConversationRecord = {
        id: complaintId,
        uid: source.uid,
        title: `Garantia/Reclamação · ${
          linkedCode || source.companyName || source.customerName || source.title
        }`,
        customerName: source.customerName,
        customerPhone: source.customerPhone,
        customerCity: source.customerCity,
        customerAddress: source.customerAddress,
        companyName: source.companyName,
        origin: source.origin,
        category: 'reclamacao',
        status: 'aguardando',
        priority: 'alta',
        slaPaused: false,
        slaStartedAt: now,
        originChatId: source.id,
        linkedOrderCode: linkedCode,
        branch: source.branch,
        vehicleId: source.vehicleId,
        vehicleLabel: source.vehicleLabel,
        botStage: 'human_handoff',
        unreadCount: 1,
        createdAt: now,
        updatedAt: now,
        messages: [
          {
            id: `msg-gar-open-${Date.now()}`,
            chatId: complaintId,
            author: 'system',
            authorName: operator || 'Sistema RotaPeças',
            text: `Chamada de Reclamação / Garantia aberta vinculada ao pedido ${
              linkedCode || source.id
            } (sem reabrir o pedido original).${
              reason ? `\nMotivo: ${reason}` : ''
            }`,
            timestamp: now,
          },
        ],
      };

      chatsStore = [complaintChat, ...chatsStore];
      saveChatToDb(complaintChat);
      res.status(201).json({ sourceChat: source, complaintChat });
    }
  );

  app.post('/api/chats/:chatId/resolve', (req: Request, res: Response) => {
    const chatId = decodeURIComponent(String(req.params.chatId));
    const idx = chatsStore.findIndex((c) => c.id === chatId);
    if (idx < 0) {
      res.status(404).json({ error: 'Conversa não encontrada.' });
      return;
    }

    const { reason, note } = (req.body || {}) as {
      reason?: 'convertido' | 'perdido' | 'expirado' | 'concluido';
      note?: string;
    };
    const effectiveReason = reason || 'concluido';
    const now = new Date().toISOString();
    const current = chatsStore[idx];
    const isConverted = effectiveReason === 'convertido';

    const labelMap = {
      convertido: 'Convertido em Pedido',
      perdido: 'Não convertido / Perdido',
      expirado: 'Expirado por inatividade',
      concluido: 'Concluído',
    };

    const updated: ChatConversationRecord = {
      ...current,
      status: isConverted ? 'fechado' : 'resolvido',
      resolutionReason: effectiveReason,
      isLocked: isConverted ? true : current.isLocked,
      waitingSince: undefined,
      autoCloseAt: undefined,
      returnedFromClosedQuote: false,
      priorityReason: undefined,
      closedAt: now,
      slaPaused: true,
      slaPausedAt: now,
      updatedAt: now,
      messages: [
        ...current.messages,
        {
          id: `msg-res-${Date.now()}`,
          chatId: current.id,
          author: 'system',
          authorName: 'Sistema RotaPeças',
          text: `Atendimento encerrado: ${labelMap[effectiveReason]}.${
            note ? `\n${note}` : ''
          }`,
          timestamp: now,
        },
      ],
    };

    chatsStore[idx] = updated;
    saveChatToDb(updated);
    res.json({ chat: updated });
  });

  app.patch(
    '/api/chats/:chatId/messages/:messageId',
    (req: Request, res: Response) => {
      const chatId = decodeURIComponent(String(req.params.chatId));
      const messageId = decodeURIComponent(String(req.params.messageId));
      const idx = chatsStore.findIndex((c) => c.id === chatId);
      if (idx < 0) {
        res.status(404).json({ error: 'Conversa não encontrada.' });
        return;
      }

      const body = req.body as {
        messagePatch?: Partial<ChatMessageRecord>;
        chatPatch?: Partial<ChatConversationRecord>;
      };
      const current = chatsStore[idx];
      let updatedMessage: ChatMessageRecord | undefined;

      const messages = current.messages.map((m) => {
        if (m.id !== messageId) return m;
        updatedMessage = {
          ...m,
          ...(body.messagePatch || {}),
          id: m.id,
          chatId: m.chatId,
        };
        return updatedMessage;
      });

      const patch = body.chatPatch || {};
      const now = patch.updatedAt || new Date().toISOString();
      const reopenedToOpen = patch.status === 'em_atendimento';
      const updated: ChatConversationRecord = {
        ...current,
        ...patch,
        id: current.id,
        ...(reopenedToOpen
          ? {
              resolutionReason: undefined,
              closedAt: undefined,
              waitingSince: undefined,
              autoCloseAt: undefined,
              slaPaused: false,
              slaPausedAt: undefined,
              slaStartedAt: current.slaStartedAt || now,
            }
          : {}),
        messages,
        updatedAt: now,
      };
      chatsStore[idx] = updated;
      saveChatToDb(updated);
      res.json({ chat: updated, message: updatedMessage });
    }
  );

  app.post('/api/chats/:chatId/typing', (req: Request, res: Response) => {
    const chatId = decodeURIComponent(String(req.params.chatId));
    const { authorName } = (req.body || {}) as { authorName?: string | null };
    if (!authorName) {
      delete typingStore[chatId];
    } else {
      typingStore[chatId] = {
        authorName,
        expiresAt: Date.now() + 5000,
      };
    }
    res.json({ ok: true });
  });

  app.delete('/api/chats/:chatId', (req: Request, res: Response) => {
    const chatId = decodeURIComponent(String(req.params.chatId));
    chatsStore = chatsStore.filter((c) => c.id !== chatId);
    deleteChatFromDb(chatId);
    delete typingStore[chatId];
    res.json({ ok: true });
  });

  app.post('/api/chats/clear', (_req: Request, res: Response) => {
    chatsStore = [];
    resetChatsInDb([]);
    ordersStore = [];
    clearOrdersFromDb();
    vehiclesStore = {};
    clearVehicleListsFromDb();
    typingStore = {};
    res.json({ chats: [], orders: [] });
  });

  app.post('/api/chats/reset', (_req: Request, res: Response) => {
    chatsStore = createInitialChats();
    resetChatsInDb(chatsStore);
    ordersStore = createInitialOrders();
    clearOrdersFromDb();
    vehiclesStore = createInitialVehicles();
    clearVehicleListsFromDb();
    typingStore = {};
    res.json({ chats: chatsStore, orders: ordersStore });
  });

  app.get('/api/vehicles/:uid', (req: Request, res: Response) => {
    const uid = decodeURIComponent(String(req.params.uid));
    res.json({ vehicles: vehiclesStore[uid] ?? [] });
  });

  app.post('/api/vehicles/:uid', (req: Request, res: Response) => {
    const uid = decodeURIComponent(String(req.params.uid));
    const body = req.body as Partial<VehicleRecord>;
    if (!body.brand || !body.model || !body.year) {
      res.status(400).json({ error: 'brand, model e year são obrigatórios.' });
      return;
    }
    const created: VehicleRecord = {
      id: `veh-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      plate: body.plate ? body.plate.trim().toUpperCase() : undefined,
      brand: body.brand.trim(),
      model: body.model.trim(),
      year: body.year.trim(),
      engine: body.engine?.trim() || undefined,
      notes: body.notes?.trim() || undefined,
      hasAirConditioning:
        typeof body.hasAirConditioning === 'boolean'
          ? body.hasAirConditioning
          : undefined,
      steering:
        body.steering === 'mecanica' ||
        body.steering === 'hidraulica' ||
        body.steering === 'eletrica'
          ? body.steering
          : undefined,
      transmission:
        body.transmission === 'manual' ||
        body.transmission === 'automatico' ||
        body.transmission === 'cvt'
          ? body.transmission
          : undefined,
      hasAbs: typeof body.hasAbs === 'boolean' ? body.hasAbs : undefined,
      doors: body.doors === 2 || body.doors === 4 ? body.doors : undefined,
    };
    const next = [created, ...(vehiclesStore[uid] ?? [])];
    vehiclesStore[uid] = next;
    saveVehicleListToDb(uid, next);
    res.status(201).json({ vehicle: created, vehicles: next });
  });

  // ==========================================================
  // ORDERS PIPELINE (Server Memory Store + Auto Chat Sync)
  // ==========================================================
  app.get('/api/orders', (req: Request, res: Response) => {
    const chatId =
      typeof req.query.chatId === 'string' ? req.query.chatId : undefined;
    const filtered = chatId
      ? ordersStore.filter((o) => o.chatId === chatId)
      : ordersStore;
    res.json({ orders: filtered });
  });

  app.post('/api/orders/:orderCode/notify-near-delivery', (req: Request, res: Response) => {
    const code = normalizeOrderCode(String(req.params.orderCode));
    const idx = ordersStore.findIndex((o) => o.orderCode.toLowerCase() === code.toLowerCase());
    if (idx < 0) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const current = ordersStore[idx];
    if (current.stage !== 'rota') {
      res.status(400).json({ error: 'O pedido precisa estar em rota.' });
      return;
    }
    const updated = current.deliveryNearbyAt ? current : {
      ...current, deliveryNearbyAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    ordersStore[idx] = updated;
    saveOrderToDb(updated);
    syncOrderEventsIntoServerChat(updated, []);
    res.json({ order: updated });
  });

  app.get('/api/orders/:orderCode', (req: Request, res: Response) => {
    const code = normalizeOrderCode(String(req.params.orderCode));
    const found = ordersStore.find(
      (o) => o.orderCode.toLowerCase() === code.toLowerCase()
    );
    if (!found) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    res.json({ order: found });
  });

  app.post('/api/orders', (req: Request, res: Response) => {
    const body = req.body as Partial<OrderRecord> & {
      operator?: string;
      note?: string;
      source?: EventSource;
    };

    if (!body.chatId || !body.orderCode) {
      res.status(400).json({ error: 'chatId e orderCode são obrigatórios.' });
      return;
    }

    const orderCode = normalizeOrderCode(body.orderCode);
    const now = new Date().toISOString();
    const initialStage: OrderStage =
      body.stage && isValidStage(body.stage) ? body.stage : 'fechar_pedido';
    const stageInfo = STAGE_DEFAULT_SECTOR[initialStage];

    const existingIndex = ordersStore.findIndex(
      (o) => o.orderCode.toLowerCase() === orderCode.toLowerCase()
    );

    if (existingIndex >= 0) {
      const current = ordersStore[existingIndex];
      const updated: OrderRecord = {
        ...current,
        ...body,
        orderCode,
        updatedAt: now,
      };
      ordersStore[existingIndex] = updated;
      saveOrderToDb(updated);
      syncOrderEventsIntoServerChat(updated, []);
      res.json({ order: updated });
      return;
    }

    const createdEvent: OrderTimelineEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderCode,
      stage: initialStage,
      sector: body.currentSector || stageInfo.sector,
      operator: body.operator || stageInfo.defaultOperator,
      actorRole: stageInfo.role,
      source: body.source || 'chat_atendente',
      note:
        body.note ||
        `Pedido ${orderCode} aberto${body.quoteNumber ? ` a partir do orçamento ${body.quoteNumber}` : ''}.`,
      timestamp: now,
    };

    const created: OrderRecord = {
      orderCode,
      chatId: body.chatId,
      customerName: body.customerName || 'Cliente',
      customerPhone: body.customerPhone || '',
      deliveryAddress: body.deliveryAddress || 'Retirada no balcão',
      quoteNumber: body.quoteNumber,
      items: Array.isArray(body.items) ? body.items : undefined,
      amount: typeof body.amount === 'number' ? body.amount : 0,
      paymentMethod: body.paymentMethod,
      paymentStatus: body.paymentStatus || 'pendente',
      stage: initialStage,
      currentSector: createdEvent.sector,
      currentResponsible: createdEvent.operator,
      hasSeparated: initialStage === 'separar',
      hasConferred: false,
      pendencyChecked: false,
      requiresHumanIntervention: false,
      humanInterventionResolved: false,
      paymentReleased: false,
      trackingCode: body.trackingCode,
      createdAt: now,
      updatedAt: now,
      timeline: [createdEvent],
    };

    ordersStore = [created, ...ordersStore];
    saveOrderToDb(created);
    syncOrderEventsIntoServerChat(created, [createdEvent]);
    res.status(201).json({ order: created, event: createdEvent });
  });

  const handleStageTransition = (
    req: Request,
    res: Response,
    forcedSource?: EventSource
  ) => {
    const rawCode =
      (req.params.orderCode as string | undefined) ||
      (req.body?.orderCode as string | undefined) ||
      '';
    if (!rawCode) {
      res.status(400).json({ error: 'orderCode é obrigatório.' });
      return;
    }

    const code = normalizeOrderCode(rawCode);
    const idx = ordersStore.findIndex(
      (o) => o.orderCode.toLowerCase() === code.toLowerCase()
    );
    if (idx < 0) {
      res.status(404).json({ error: `Pedido ${code} não encontrado.` });
      return;
    }

    const {
      stage,
      sector,
      operator,
      actorRole,
      source,
      note,
      paymentStatus,
      paymentMethod,
      trackingCode,
      requiresHumanIntervention,
      pendencyOutcome,
    } = req.body as {
      stage?: string;
      sector?: string;
      operator?: string;
      actorRole?: ActorRole;
      source?: EventSource;
      note?: string;
      paymentStatus?: OrderRecord['paymentStatus'];
      paymentMethod?: OrderRecord['paymentMethod'];
      trackingCode?: string;
      requiresHumanIntervention?: boolean;
      pendencyOutcome?: 'sem_pendencia' | 'com_problema';
    };

    if (!stage || !isValidStage(stage)) {
      res.status(400).json({ error: 'Etapa de pedido inválida.' });
      return;
    }

    const now = new Date().toISOString();
    const current = ordersStore[idx];
    const effectiveSource: EventSource =
      forcedSource || source || 'chat_atendente';
    const effectiveRole: ActorRole =
      actorRole || STAGE_DEFAULT_SECTOR[stage].role;
    const defaults = STAGE_DEFAULT_SECTOR[stage];

    if (stage === 'conferencia' && !current.hasSeparated) {
      res.status(400).json({
        error:
          'O pedido precisa passar pela etapa Separar (Estoque) antes de ir para Conferência.',
      });
      return;
    }

    if (
      stage === 'pendencias' &&
      (!current.hasSeparated || !current.hasConferred)
    ) {
      res.status(400).json({
        error: 'Conclua Separar e Conferência antes de verificar Pendências.',
      });
      return;
    }

    if (stage === 'pagamento') {
      if (
        !current.hasSeparated ||
        !current.hasConferred ||
        !current.pendencyChecked
      ) {
        res.status(400).json({
          error:
            'Antes de liberar o pagamento ao cliente no chat, o pedido precisa passar por Separar, Conferir e Ver Pendências.',
        });
        return;
      }

      if (
        current.requiresHumanIntervention &&
        !current.humanInterventionResolved &&
        effectiveSource !== 'chat_atendente' &&
        effectiveRole !== 'atendente'
      ) {
        res.status(400).json({
          error:
            'Pendência aberta exige intervenção humana do atendente antes de liberar o pagamento no chat.',
        });
        return;
      }
    }

    if (stage === 'despacho' || stage === 'rota' || stage === 'entregue') {
      if (!current.paymentReleased) {
        res.status(400).json({
          error:
            'O pagamento ainda não foi liberado após separação, conferência e pendências.',
        });
        return;
      }
      if (
        current.paymentMethod !== 'dinheiro' &&
        current.paymentMethod !== 'faturado' &&
        current.paymentStatus !== 'pago' &&
        paymentStatus !== 'pago'
      ) {
        res.status(400).json({
          error:
            'Aguarde o cliente concluir o pagamento no chat antes de avançar para Despacho/Rota.',
        });
        return;
      }
    }

    const event: OrderTimelineEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderCode: current.orderCode,
      stage,
      sector: sector?.trim() || defaults.sector,
      operator: operator?.trim() || defaults.defaultOperator,
      actorRole: effectiveRole,
      source: effectiveSource,
      note: note?.trim() || undefined,
      timestamp: now,
    };

    const nextHasSeparated = current.hasSeparated || stage === 'separar';
    const nextHasConferred = current.hasConferred || stage === 'conferencia';
    const nextPendencyChecked =
      current.pendencyChecked || stage === 'pendencias';
    let nextRequiresHuman = current.requiresHumanIntervention;
    let nextHumanResolved = current.humanInterventionResolved;
    let nextPaymentReleased = current.paymentReleased;
    let nextStage: OrderStage = stage;
    let nextSector = event.sector;
    let nextOperator = event.operator;
    let nextPendingReason = current.pendingReason;
    const addedEvents: OrderTimelineEvent[] = [event];

    if (stage === 'pendencias') {
      const hasProblem =
        pendencyOutcome === 'com_problema' ||
        (pendencyOutcome !== 'sem_pendencia' &&
          requiresHumanIntervention !== false);

      if (!hasProblem) {
        nextRequiresHuman = false;
        nextHumanResolved = false;
        nextPendingReason = undefined;
        nextPaymentReleased = true;
        nextStage = 'pagamento';
        nextSector = STAGE_DEFAULT_SECTOR.pagamento.sector;
        nextOperator = 'Sistema RotaPeças (Automático)';

        const releaseTime = new Date(Date.now() + 10).toISOString();
        addedEvents.push({
          id: `evt-${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`,
          orderCode: current.orderCode,
          stage: 'pagamento',
          sector: STAGE_DEFAULT_SECTOR.pagamento.sector,
          operator: 'Sistema RotaPeças (Automático)',
          actorRole: 'financeiro',
          source: 'setor_api',
          note:
            current.paymentMethod === 'dinheiro'
              ? 'Verificação concluída sem pendências. Pagamento em Dinheiro liberado para despacho.'
              : current.paymentMethod === 'faturado'
              ? 'Verificação concluída sem pendências. Pedido Faturado (empresa) liberado para despacho.'
              : 'Verificação concluída sem pendências. Pagamento liberado ao cliente no chat.',
          timestamp: releaseTime,
        });
      } else {
        nextRequiresHuman = true;
        nextHumanResolved = false;
        nextPaymentReleased = false;
        nextPendingReason =
          event.note ||
          'Divergência encontrada na conferência. Aguardando intervenção humana do atendente.';
      }
    } else if (stage === 'pagamento') {
      if (
        current.requiresHumanIntervention &&
        !current.humanInterventionResolved
      ) {
        nextHumanResolved = true;
        nextRequiresHuman = false;
      }
      nextPendingReason = undefined;
      nextPaymentReleased = true;
    } else if (stage === 'separar' || stage === 'conferencia') {
      nextPendingReason = undefined;
    }

    const nextPaymentStatus: OrderRecord['paymentStatus'] =
      paymentStatus ??
      (nextStage === 'pagamento' &&
      (current.paymentMethod === 'dinheiro' ||
        current.paymentMethod === 'faturado')
        ? 'pago'
        : nextPaymentReleased && current.paymentStatus === 'pendente'
        ? 'aguardando'
        : current.paymentStatus);

    const updated: OrderRecord = {
      ...current,
      stage: nextStage,
      currentSector: nextSector,
      currentResponsible: nextOperator,
      hasSeparated: nextHasSeparated,
      hasConferred: nextHasConferred,
      pendencyChecked: nextPendencyChecked,
      requiresHumanIntervention: nextRequiresHuman,
      humanInterventionResolved: nextHumanResolved,
      paymentReleased: nextPaymentReleased,
      paymentStatus: nextPaymentStatus,
      paymentMethod: paymentMethod ?? current.paymentMethod,
      pendingReason: nextPendingReason,
      trackingCode: trackingCode || current.trackingCode,
      updatedAt: addedEvents[addedEvents.length - 1].timestamp,
      timeline: [...current.timeline, ...addedEvents],
    };

    ordersStore[idx] = updated;
    saveOrderToDb(updated);
    syncOrderEventsIntoServerChat(updated, addedEvents);
    res.json({
      order: updated,
      event: addedEvents[addedEvents.length - 1],
      events: addedEvents,
    });
  };

  app.post('/api/orders/:orderCode/transition', (req: Request, res: Response) =>
    handleStageTransition(req, res)
  );

  app.post(
    '/api/orders/:orderCode/run-prepayment-auto',
    (req: Request, res: Response) => {
      const code = normalizeOrderCode(String(req.params.orderCode));
      const idx = ordersStore.findIndex(
        (o) => o.orderCode.toLowerCase() === code.toLowerCase()
      );
      if (idx < 0) {
        res.status(404).json({ error: `Pedido ${code} não encontrado.` });
        return;
      }
      const current = ordersStore[idx];
      if (
        current.requiresHumanIntervention &&
        !current.humanInterventionResolved
      ) {
        res.status(400).json({
          error:
            'Existe uma pendência aguardando intervenção humana do atendente antes de liberar o pagamento.',
        });
        return;
      }

      const baseTime = Date.now();
      const added: OrderTimelineEvent[] = [];

      if (!current.hasSeparated) {
        added.push({
          id: `evt-${baseTime}-sep`,
          orderCode: current.orderCode,
          stage: 'separar',
          sector: 'Estoque · WMS',
          operator: 'API Estoque (WMS)',
          actorRole: 'estoque',
          source: 'setor_api',
          note: 'Peças localizadas e separadas no estoque.',
          timestamp: new Date(baseTime).toISOString(),
        });
      }
      if (!current.hasConferred) {
        added.push({
          id: `evt-${baseTime + 1}-conf`,
          orderCode: current.orderCode,
          stage: 'conferencia',
          sector: 'Conferência · Balcão',
          operator: 'API Conferência',
          actorRole: 'conferencia',
          source: 'setor_api',
          note: 'Conferência de código, marca e quantidade aprovada.',
          timestamp: new Date(baseTime + 20).toISOString(),
        });
      }
      if (!current.pendencyChecked) {
        added.push({
          id: `evt-${baseTime + 2}-pend`,
          orderCode: current.orderCode,
          stage: 'pendencias',
          sector: 'Pendências · Verificação',
          operator: 'Sistema RotaPeças (Automático)',
          actorRole: 'conferencia',
          source: 'setor_api',
          note: 'Verificação automática de pendências: nenhum problema identificado (sem intervenção humana).',
          timestamp: new Date(baseTime + 40).toISOString(),
        });
      }
      if (!current.paymentReleased) {
        added.push({
          id: `evt-${baseTime + 3}-pag`,
          orderCode: current.orderCode,
          stage: 'pagamento',
          sector: 'Financeiro · Checkout',
          operator: 'Sistema RotaPeças (Automático)',
          actorRole: 'financeiro',
          source: 'setor_api',
          note:
            current.paymentMethod === 'dinheiro'
              ? 'Pré-pagamento validado. Pedido em Dinheiro liberado para despacho.'
              : current.paymentMethod === 'faturado'
              ? 'Pré-pagamento validado. Pedido Faturado (empresa) liberado para despacho.'
              : 'Pré-pagamento validado. Tela de pagamento liberada ao cliente no chat.',
          timestamp: new Date(baseTime + 60).toISOString(),
        });
      }

      const updated: OrderRecord = {
        ...current,
        stage: 'pagamento',
        currentSector: 'Financeiro · Checkout',
        currentResponsible: 'Sistema RotaPeças (Automático)',
        hasSeparated: true,
        hasConferred: true,
        pendencyChecked: true,
        requiresHumanIntervention: false,
        paymentReleased: true,
        paymentStatus:
          current.paymentMethod === 'dinheiro' ||
          current.paymentMethod === 'faturado'
            ? 'pago'
            : 'aguardando',
        pendingReason: undefined,
        updatedAt: new Date(baseTime + 60).toISOString(),
        timeline: [...current.timeline, ...added],
      };

      ordersStore[idx] = updated;
    saveOrderToDb(updated);
      syncOrderEventsIntoServerChat(updated, added);
      res.json({ order: updated, events: added });
    }
  );

  app.post('/api/webhooks/sector-event', (req: Request, res: Response) =>
    handleStageTransition(req, res, 'setor_api')
  );

  app.post('/api/orders/reset', (_req: Request, res: Response) => {
    ordersStore = createInitialOrders();
    clearOrdersFromDb();
    res.json({ orders: ordersStore });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  const baseDir = import.meta.dirname || process.cwd();
  const keyPath = process.env.SSL_KEY_PATH || path.resolve(baseDir, 'certs/key.pem');
  const certPath = process.env.SSL_CERT_PATH || path.resolve(baseDir, 'certs/cert.pem');
  const useHttps =
    process.env.ENABLE_HTTPS === 'true' &&
    fs.existsSync(keyPath) &&
    fs.existsSync(certPath);

  if (useHttps) {
    https
      .createServer(
        {
          key: fs.readFileSync(keyPath),
          cert: fs.readFileSync(certPath),
        },
        app
      )
      .listen(port, '0.0.0.0', () => {
        console.log(`RotaPeças server listening on https://localhost:${port}`);
      });
  } else {
    app.listen(port, '0.0.0.0', () => {
      console.log(`RotaPeças server listening on http://localhost:${port}`);
    });
  }
}

startServer();
