import { ChatConversation, UserSession, Vehicle } from '../types/chat';

const SESSION_KEY = 'rotapecas_client_session_v3';
const ALL_CHATS_KEY = 'rotapecas_all_chats_v4';
const LEGACY_CHATS_KEY = 'rotapecas_all_chats_v3';
const VEHICLES_KEY_PREFIX = 'rotapecas_vehicles_v3_';

export const BRANCHES = [
  'Filial Centro · SP',
  'Filial Zona Leste · SP',
  'Filial Campinas · SP',
  'Filial ABC · Santo André',
];

export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatPhoneDisplay(raw: string): string {
  const digits = normalizePhone(raw);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return raw.trim();
}

export function normalizeDocument(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatCpfInput(raw: string): string {
  const d = normalizeDocument(raw).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function formatCnpjInput(raw: string): string {
  const d = normalizeDocument(raw).slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  }
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function generateUidFromPhone(phone: string): string {
  const digits = normalizePhone(phone);
  return digits ? `uid_${digits}` : `uid_${Date.now()}`;
}

export function loadSession(): UserSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserSession;
    // Never restore corporate attendant sessions from browser storage
    if (parsed?.profileType === 'attendant') {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: UserSession): void {
  if (session.profileType === 'attendant') {
    return;
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
}

export function loadVehicles(uid: string): Vehicle[] {
  const key = `${VEHICLES_KEY_PREFIX}${uid}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as Vehicle[];
  } catch {
    // ignore parse failures
  }
  const seeded = createSeedVehiclesForUid(uid);
  saveVehicles(uid, seeded);
  return seeded;
}

export function saveVehicles(uid: string, vehicles: Vehicle[]): void {
  const key = `${VEHICLES_KEY_PREFIX}${uid}`;
  localStorage.setItem(key, JSON.stringify(vehicles));
}

export function loadAllChats(): ChatConversation[] {
  try {
    if (localStorage.getItem(LEGACY_CHATS_KEY)) {
      localStorage.removeItem(LEGACY_CHATS_KEY);
    }
    const raw = localStorage.getItem(ALL_CHATS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ChatConversation[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // ignore parse failures
  }
  const seeded = createSeedAllChats();
  saveAllChats(seeded);
  return seeded;
}

export function saveAllChats(chats: ChatConversation[]): void {
  localStorage.setItem(ALL_CHATS_KEY, JSON.stringify(chats));
}

export function resetAllChats(): ChatConversation[] {
  const seeded = createSeedAllChats();
  saveAllChats(seeded);
  return seeded;
}

/**
 * Finds an existing chat for the user's UID (phone-based) or creates one automatically.
 * If the user logged in with identification (name/city/company), syncs that info to their chat.
 */
export function findOrCreateClientChat(session: UserSession): {
  chat: ChatConversation;
  allChats: ChatConversation[];
  created: boolean;
} {
  const allChats = loadAllChats();
  const normalizedTarget = normalizePhone(session.contact);

  const existingIndex = allChats.findIndex(
    (c) =>
      c.uid === session.uid ||
      (normalizedTarget.length >= 8 &&
        normalizePhone(c.customerPhone || '') === normalizedTarget)
  );

  if (existingIndex >= 0) {
    const existing = allChats[existingIndex];
    const updated: ChatConversation = {
      ...existing,
      uid: session.uid,
      customerPhone: session.contact,
      customerName: session.isAnonymous
        ? existing.customerName
        : session.name || existing.customerName,
      customerCity: session.city || existing.customerCity,
      customerAddress: session.address || existing.customerAddress,
      companyName: session.companyName || existing.companyName,
    };
    const nextChats = allChats.map((c, idx) =>
      idx === existingIndex ? updated : c
    );
    saveAllChats(nextChats);
    return { chat: updated, allChats: nextChats, created: false };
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

  const newChat: ChatConversation = {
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
    origin: session.origin,
    category: 'orcamento',
    status: 'bot',
    branch: session.branch || BRANCHES[0],
    botStage: 'menu',
    unreadCount: 0,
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

  const nextChats = [newChat, ...allChats];
  saveAllChats(nextChats);
  return { chat: newChat, allChats: nextChats, created: true };
}

function createSeedVehiclesForUid(uid: string): Vehicle[] {
  if (uid === 'uid_11987654321') {
    return [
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
    ];
  }
  if (uid === 'uid_11977665544') {
    return [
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
    ];
  }
  return [];
}

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function createSeedAllChats(): ChatConversation[] {
  return [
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
          id: 'm-att-1b',
          chatId: 'chat-att-1',
          author: 'attendant',
          authorName: 'Marcos Oliveira',
          text: 'Montei o orçamento para sua análise. Ao aprovar, confirmamos endereço e encaminhamos para separação e conferência:',
          timestamp: minutesAgo(2),
          quote: {
            quoteNumber: 'ORC-9042',
            erpCode: 'ERP-44180',
            validUntil: 'Hoje até 18:00',
            status: 'pendente',
            notes: 'Condição oficina · disponibilidade imediata para separação.',
            items: [
              {
                code: 'COBREQ-N266',
                description: 'Jogo Pastilha Freio Dianteiro',
                brand: 'Cobreq',
                qty: 2,
                unitPrice: 128.9,
              },
              {
                code: 'FREMAX-BD3890',
                description: 'Par Disco de Freio Ventilado 256mm',
                brand: 'Fremax',
                qty: 2,
                unitPrice: 284.0,
              },
            ],
          },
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
      status: 'em_atendimento',
      branch: BRANCHES[0],
      vehicleLabel: 'Fiat Ducato 2020',
      botStage: 'human_handoff',
      unreadCount: 1,
      assignedAttendant: 'Marcos Oliveira',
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
          text: 'Segue a cotação atualizada da Ducato 2020:',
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
      status: 'em_atendimento',
      branch: BRANCHES[0],
      vehicleId: 'veh-b2c-1',
      vehicleLabel: 'VW Gol Highline 2018 · GTR-8A14',
      botStage: 'human_handoff',
      unreadCount: 0,
      assignedAttendant: 'Camila Santos',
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
      unreadCount: 0,
      assignedAttendant: 'Marcos Oliveira',
      createdAt: minutesAgo(45),
      updatedAt: minutesAgo(16),
      messages: [
        {
          id: 'm-att-4',
          chatId: 'chat-att-4',
          author: 'client',
          authorName: 'Maria Souza',
          text: 'Vocês aceitam troca se a peça não servir no modelo 2019 e qual o horário de sábado?',
          timestamp: minutesAgo(16),
        },
      ],
    },
    {
      id: 'chat-att-5',
      uid: 'uid_11991230000',
      title: 'Cotação rápida · Correia dentada Onix',
      customerPhone: '(11) 99123-0000',
      origin: 'facebook',
      category: 'orcamento',
      status: 'aguardando',
      branch: BRANCHES[1],
      botStage: 'human_handoff',
      unreadCount: 0,
      createdAt: minutesAgo(60),
      updatedAt: minutesAgo(22),
      messages: [
        {
          id: 'm-att-5',
          chatId: 'chat-att-5',
          author: 'client',
          authorName: '(11) 99123-0000',
          text: 'Quanto sai o kit de correia dentada para Onix 1.0?',
          timestamp: minutesAgo(22),
        },
      ],
    },
  ];
}
