import { ChatImage } from './ChatImage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  CarFront,
  CheckCheck,
  FileSpreadsheet,
  HelpCircle,
  Info,
  LogOut,
  MessageSquare,
  MessageSquareText,
  Search,
  Send,
  ShoppingBag,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  addVehicleOnServer,
  appendChatMessage,
  deleteChatOnServer,
  fetchChats,
  fetchVehicles,
  patchChat,
  patchChatMessage,
  resetAllServerData,
  sendTypingStatus,
  TypingMap,
} from '../services/chatsApi';
import {
  createOrder,
  fetchOrders,
  STAGE_LABEL_MAP,
  transitionOrder,
} from '../services/ordersApi';
import { BRANCHES } from '../services/storage';
import {
  ChatCategory,
  ChatConversation,
  ChatMessage,
  ChatStatus,
  OrderRecord,
  QuoteCardData,
  UserSession,
  Vehicle,
} from '../types/chat';
import { ContextDrawer } from './ContextDrawer';
import { OrderChatCard } from './OrderChatCard';
import { OrderWorkflowPanel } from './OrderWorkflowPanel';
import { PaymentCard } from './PaymentCard';
import { QuoteCard } from './QuoteCard';

interface AttendantDashboardProps {
  onBackToClient: () => void;
  onLogout: () => void;
}

const ATTENDANT_SESSION: UserSession = {
  id: 'attendant-marcos',
  uid: 'attendant_marcos',
  name: 'Marcos Oliveira',
  contact: 'marcos.balcao@rotapecas.com.br',
  profileType: 'attendant',
  isAnonymous: false,
  origin: 'direto',
  branch: BRANCHES[0],
  loggedInAt: new Date().toISOString(),
};

const INTENT_VISUAL: Record<
  ChatCategory,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    textColor: string;
    openBg: string;
    selectedBg: string;
    swatchColor: string;
  }
> = {
  orcamento: {
    label: 'Orçamento',
    icon: FileSpreadsheet,
    textColor: 'text-amber-700',
    openBg: 'bg-amber-50/45 hover:bg-amber-50/85',
    selectedBg: 'bg-amber-100/80',
    swatchColor: 'bg-amber-500',
  },
  fechar_pedido: {
    label: 'Fechar pedido',
    icon: ShoppingBag,
    textColor: 'text-emerald-700',
    openBg: 'bg-emerald-50/45 hover:bg-emerald-50/85',
    selectedBg: 'bg-emerald-100/80',
    swatchColor: 'bg-emerald-500',
  },
  pedido: {
    label: 'Status do pedido',
    icon: Truck,
    textColor: 'text-sky-700',
    openBg: 'bg-sky-50/50 hover:bg-sky-50/90',
    selectedBg: 'bg-sky-100/80',
    swatchColor: 'bg-sky-500',
  },
  informacoes: {
    label: 'Dúvidas',
    icon: HelpCircle,
    textColor: 'text-violet-700',
    openBg: 'bg-violet-50/45 hover:bg-violet-50/85',
    selectedBg: 'bg-violet-100/80',
    swatchColor: 'bg-violet-500',
  },
  cancelamento: {
    label: 'Cancelamento',
    icon: Ban,
    textColor: 'text-rose-700',
    openBg: 'bg-rose-50/45 hover:bg-rose-50/80',
    selectedBg: 'bg-rose-100/75',
    swatchColor: 'bg-rose-500',
  },
  geral: {
    label: 'Atendimento',
    icon: MessageSquare,
    textColor: 'text-slate-600',
    openBg: 'bg-white hover:bg-slate-50',
    selectedBg: 'bg-slate-100',
    swatchColor: 'bg-slate-400',
  },
};

const OPEN_INTENT_FILTERS: {
  id: 'orcamento' | 'fechar_pedido' | 'pedido' | 'informacoes';
  label: string;
}[] = [
  { id: 'orcamento', label: 'Orçamento' },
  { id: 'fechar_pedido', label: 'Fechar pedido' },
  { id: 'pedido', label: 'Status' },
  { id: 'informacoes', label: 'Dúvidas' },
];

const STATUS_LABEL: Record<ChatStatus, string> = {
  bot: 'Bot',
  aguardando: 'Na fila',
  em_atendimento: 'Em atendimento',
  aguardando_pagamento: 'Aguardando pagamento',
  resolvido: 'Resolvido',
};

function getQueueTitle(chat: ChatConversation): {
  primaryTitle: string;
  isIdentified: boolean;
} {
  if (chat.companyName?.trim()) {
    return { primaryTitle: chat.companyName.trim(), isIdentified: true };
  }
  if (chat.customerName?.trim()) {
    return { primaryTitle: chat.customerName.trim(), isIdentified: true };
  }
  return { primaryTitle: chat.title, isIdentified: false };
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();
  const diffDays = Math.round((today - target) / 86_400_000);
  if (diffDays === 0) return 'Hoje';
  if (diffDays === 1) return 'Ontem';
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const AttendantDashboard: React.FC<AttendantDashboardProps> = ({
  onBackToClient,
  onLogout,
}) => {
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>('');
  const [activeVehicles, setActiveVehicles] = useState<Vehicle[]>([]);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [showMobileDetails, setShowMobileDetails] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<'workflow' | 'details'>('workflow');

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'resolved'>('all');
  const [intentFilter, setIntentFilter] = useState<ChatCategory | 'all'>('all');
  const [draftText, setDraftText] = useState('');
  const [typingMap, setTypingMap] = useState<TypingMap>({});
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(null);

  const activeChatIdRef = useRef(activeChatId);
  activeChatIdRef.current = activeChatId;
  const typingPingRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const refreshFromServer = async () => {
    const [{ chats: serverChats, typing }, serverOrders] = await Promise.all([
      fetchChats(),
      fetchOrders(),
    ]);
    setOrders(serverOrders);
    setTypingMap(typing);

    const currentActiveId = activeChatIdRef.current;
    const activeInServer = serverChats.find((c) => c.id === currentActiveId);

    if (activeInServer && activeInServer.unreadCount > 0) {
      patchChat(activeInServer.id, { unreadCount: 0 }).catch(() => {});
    }

    const normalizedChats = activeInServer && activeInServer.unreadCount > 0
      ? serverChats.map((c) =>
          c.id === activeInServer.id ? { ...c, unreadCount: 0 } : c
        )
      : serverChats;

    setChats(normalizedChats);
    if (!currentActiveId || !normalizedChats.some((c) => c.id === currentActiveId)) {
      setActiveChatId(normalizedChats[0]?.id ?? '');
    }
  };

  useEffect(() => {
    let cancelled = false;

    const pull = async () => {
      const [{ chats: serverChats, typing }, serverOrders] = await Promise.all([
        fetchChats(),
        fetchOrders(),
      ]);
      if (cancelled) return;
      setOrders(serverOrders);
      setTypingMap(typing);

      const currentActiveId = activeChatIdRef.current;
      const activeInServer = serverChats.find((c) => c.id === currentActiveId);
      if (activeInServer && activeInServer.unreadCount > 0) {
        patchChat(activeInServer.id, { unreadCount: 0 }).catch(() => {});
      }

      const normalizedChats =
        activeInServer && activeInServer.unreadCount > 0
          ? serverChats.map((c) =>
              c.id === activeInServer.id ? { ...c, unreadCount: 0 } : c
            )
          : serverChats;

      setChats(normalizedChats);
      if (!currentActiveId || !normalizedChats.some((c) => c.id === currentActiveId)) {
        setActiveChatId(normalizedChats[0]?.id ?? '');
      }
    };

    pull();
    const intervalId = window.setInterval(pull, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, []);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const activeChatOrders = useMemo(() => {
    if (!activeChat) return [];
    return orders
      .filter(
        (o) =>
          o.chatId === activeChat.id ||
          (activeChat.orderCode &&
            o.orderCode.toLowerCase() === activeChat.orderCode.toLowerCase())
      )
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );
  }, [orders, activeChat]);

  const activeOrder = useMemo(() => {
    if (activeChatOrders.length === 0) return null;
    if (selectedOrderCode) {
      const picked = activeChatOrders.find(
        (o) => o.orderCode === selectedOrderCode
      );
      if (picked) return picked;
    }
    return activeChatOrders[activeChatOrders.length - 1];
  }, [activeChatOrders, selectedOrderCode]);

  const { orderCardsByMessageId, unattachedOrders } = useMemo(() => {
    const map = new Map<string, OrderRecord[]>();
    const unattached: OrderRecord[] = [];
    if (!activeChat || activeChatOrders.length === 0) {
      return { orderCardsByMessageId: map, unattachedOrders: unattached };
    }
    for (const ord of activeChatOrders) {
      let anchorMsgId: string | null = null;
      for (let i = activeChat.messages.length - 1; i >= 0; i--) {
        const m = activeChat.messages[i];
        if (
          m.orderEvent?.orderCode.toLowerCase() === ord.orderCode.toLowerCase() ||
          m.payment?.orderCode.toLowerCase() === ord.orderCode.toLowerCase() ||
          m.text.toLowerCase().includes(ord.orderCode.toLowerCase())
        ) {
          anchorMsgId = m.id;
          break;
        }
      }
      if (anchorMsgId) {
        const list = map.get(anchorMsgId) ?? [];
        list.push(ord);
        map.set(anchorMsgId, list);
      } else {
        unattached.push(ord);
      }
    }
    return { orderCardsByMessageId: map, unattachedOrders: unattached };
  }, [activeChat, activeChatOrders]);

  useEffect(() => {
    if (!activeChat?.uid) {
      setActiveVehicles([]);
      return;
    }
    let cancelled = false;
    fetchVehicles(activeChat.uid).then((list) => {
      if (!cancelled) setActiveVehicles(list);
    });
    return () => {
      cancelled = true;
    };
  }, [activeChat?.uid]);

  const activeTypingEntry = activeChat ? typingMap[activeChat.id] : undefined;
  const activeTypingAuthor =
    activeTypingEntry && activeTypingEntry.authorName !== ATTENDANT_SESSION.name
      ? activeTypingEntry.authorName
      : null;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.id, activeChat?.messages.length, activeTypingAuthor]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...chats]
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      )
      .filter((c) => {
        if (filterTab === 'active' && c.status === 'resolvido') return false;
        if (filterTab === 'resolved' && c.status !== 'resolvido') return false;
        if (intentFilter !== 'all') {
          if (c.status === 'resolvido' || c.category !== intentFilter) return false;
        }
        if (!q) return true;
        const lastMsg = c.messages[c.messages.length - 1]?.text.toLowerCase() ?? '';
        return (
          c.title.toLowerCase().includes(q) ||
          (c.customerName?.toLowerCase().includes(q) ?? false) ||
          (c.companyName?.toLowerCase().includes(q) ?? false) ||
          (c.customerPhone?.toLowerCase().includes(q) ?? false) ||
          (c.customerCity?.toLowerCase().includes(q) ?? false) ||
          (c.vehicleLabel?.toLowerCase().includes(q) ?? false) ||
          lastMsg.includes(q)
        );
      });
  }, [chats, filterTab, intentFilter, searchQuery]);

  const handleSelectChat = (chatId: string) => {
    setActiveChatId(chatId);
    setSelectedOrderCode(null);
    setMobileView('chat');
    const target = chats.find((c) => c.id === chatId);
    if (target && target.unreadCount > 0) {
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c))
      );
      patchChat(chatId, { unreadCount: 0 }).catch(() => {});
    }
  };

  const handleDeleteChat = (chatId: string) => {
    setChats((prev) => {
      const remaining = prev.filter((c) => c.id !== chatId);
      if (activeChatId === chatId) {
        setActiveChatId(remaining[0]?.id ?? '');
        if (remaining.length === 0) setMobileView('list');
      }
      return remaining;
    });
    deleteChatOnServer(chatId).catch(() => {});
  };

  const handleComposerChange = (value: string) => {
    setDraftText(value);
    if (!activeChat) return;
    if (!value.trim()) {
      typingPingRef.current = 0;
      sendTypingStatus(activeChat.id, null);
      return;
    }
    const now = Date.now();
    if (now - typingPingRef.current > 2000) {
      typingPingRef.current = now;
      sendTypingStatus(activeChat.id, ATTENDANT_SESSION.name);
    }
  };

  const handleSendAttendantMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat || !draftText.trim()) return;
    const text = draftText.trim();
    setDraftText('');
    typingPingRef.current = 0;
    sendTypingStatus(activeChat.id, null);

    const now = new Date().toISOString();
    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: activeChat.id,
      author: 'attendant',
      authorName: ATTENDANT_SESSION.name,
      text,
      timestamp: now,
    };

    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? {
              ...c,
              status: 'em_atendimento',
              assignedAttendant: ATTENDANT_SESSION.name,
              botStage: 'human_handoff',
              updatedAt: now,
              messages: [...c.messages, msg],
            }
          : c
      )
    );

    try {
      const { chat: updated } = await appendChatMessage(activeChat.id, msg, {
        status: 'em_atendimento',
        assignedAttendant: ATTENDANT_SESSION.name,
        botStage: 'human_handoff',
      });
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendAttendantMessage(e as unknown as React.FormEvent);
    }
  };

  const handleSendSampleErpQuote = async () => {
    if (!activeChat) return;
    const now = new Date().toISOString();
    const quoteMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: activeChat.id,
      author: 'attendant',
      authorName: ATTENDANT_SESSION.name,
      text: 'Orçamento exportado do ERP e formatado para aprovação:',
      timestamp: now,
      quote: {
        quoteNumber: `ORC-${Math.floor(9100 + Math.random() * 800)}`,
        erpCode: `ERP-${Math.floor(45000 + Math.random() * 4000)}`,
        validUntil: 'Válido por 48 horas',
        status: 'pendente',
        notes: 'Peças disponíveis na filial para retirada ou entrega hoje.',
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
    };

    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? {
              ...c,
              category: 'orcamento',
              status: 'em_atendimento',
              assignedAttendant: ATTENDANT_SESSION.name,
              botStage: 'human_handoff',
              updatedAt: now,
              messages: [...c.messages, quoteMsg],
            }
          : c
      )
    );

    try {
      const { chat: updated } = await appendChatMessage(
        activeChat.id,
        quoteMsg,
        {
          category: 'orcamento',
          status: 'em_atendimento',
          assignedAttendant: ATTENDANT_SESSION.name,
          botStage: 'human_handoff',
        }
      );
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleQuoteAction = async (
    chatId: string,
    messageId: string,
    action: QuoteCardData['status']
  ) => {
    const targetChat = chats.find((c) => c.id === chatId);
    const targetMsg = targetChat?.messages.find((m) => m.id === messageId);
    if (!targetMsg?.quote) return;

    const updatedQuote = { ...targetMsg.quote, status: action };
    const chatPatch: Partial<ChatConversation> = {
      ...(action === 'aprovado'
        ? { category: 'fechar_pedido', status: 'aguardando_pagamento' }
        : {}),
    };

    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              ...chatPatch,
              messages: c.messages.map((m) =>
                m.id === messageId ? { ...m, quote: updatedQuote } : m
              ),
            }
          : c
      )
    );

    try {
      const { chat: updated } = await patchChatMessage(
        chatId,
        messageId,
        { quote: updatedQuote },
        chatPatch
      );
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleConfirmPayment = async (
    chatId: string,
    messageId: string,
    details: { installments?: number; transactionId: string }
  ) => {
    const targetChat = chats.find((c) => c.id === chatId);
    const targetMsg = targetChat?.messages.find((m) => m.id === messageId);
    const pay = targetMsg?.payment;
    if (!targetChat || !pay || pay.status === 'pago') return;

    const now = new Date().toISOString();
    const deliveryLabel =
      pay.deliveryAddress || targetChat.deliveryAddress || targetChat.branch;
    const methodLabel =
      pay.method === 'pix'
        ? 'Pix'
        : `Cartão de crédito (${details.installments || 1}x)`;

    const updatedPayment = {
      ...pay,
      status: 'pago' as const,
      installments: details.installments ?? pay.installments,
      transactionId: details.transactionId,
      paidAt: now,
    };

    const confirmationMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: targetChat.id,
      author: 'attendant',
      authorName: targetChat.assignedAttendant || ATTENDANT_SESSION.name,
      text: `Pagamento confirmado via ${methodLabel}! Pedido ${pay.orderCode} (Comprovante ${details.transactionId}) liberado na ${targetChat.branch}.\nEntrega / Retirada: ${deliveryLabel}.`,
      timestamp: now,
    };

    const chatPatch: Partial<ChatConversation> = {
      category: 'fechar_pedido',
      status: 'em_atendimento',
      orderStage: 'pagamento',
      botStage: 'human_handoff',
    };

    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              ...chatPatch,
              updatedAt: now,
              messages: [
                ...c.messages.map((m) =>
                  m.id === messageId ? { ...m, payment: updatedPayment } : m
                ),
                confirmationMsg,
              ],
            }
          : c
      )
    );

    try {
      await patchChatMessage(
        chatId,
        messageId,
        { payment: updatedPayment },
        chatPatch
      );
      await appendChatMessage(chatId, confirmationMsg, chatPatch);
      await transitionOrder(pay.orderCode, {
        stage: 'pagamento',
        sector: 'Financeiro · Checkout',
        operator: ATTENDANT_SESSION.name,
        actorRole: 'atendente',
        source: 'chat_atendente',
        paymentStatus: 'pago',
        note: `Pagamento confirmado (${details.transactionId}).`,
      });
    } catch {
      // refresh below reconciles state
    } finally {
      await refreshFromServer();
    }
  };

  const handleOrderUpdated = (updatedOrder: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.orderCode === updatedOrder.orderCode);
      return exists
        ? prev.map((o) =>
            o.orderCode === updatedOrder.orderCode ? updatedOrder : o
          )
        : [updatedOrder, ...prev];
    });
    refreshFromServer().catch(() => {});
  };

  const handleCreateOrderForChat = async () => {
    if (!activeChat) return;
    const latestQuoteMsg = [...activeChat.messages]
      .reverse()
      .find((m) => m.quote);
    const quote = latestQuoteMsg?.quote;
    const quoteTotal = quote
      ? quote.items.reduce((sum, item) => sum + item.qty * item.unitPrice, 0)
      : activeChat.approvedQuoteTotal || 412.9;
    const orderCode =
      activeChat.orderCode || `#PDV-${Math.floor(4900 + Math.random() * 900)}`;

    const res = await createOrder({
      orderCode,
      chatId: activeChat.id,
      customerName: activeChat.companyName || activeChat.customerName || activeChat.title,
      customerPhone: activeChat.customerPhone || '',
      deliveryAddress:
        activeChat.deliveryAddress ||
        activeChat.customerAddress ||
        `Retirada no balcão (${activeChat.branch})`,
      quoteNumber: quote?.quoteNumber || activeChat.approvedQuoteNumber,
      amount: quoteTotal,
      paymentMethod: activeChat.paymentMethod,
      paymentStatus: 'pendente',
      stage: 'fechar_pedido',
      operator: ATTENDANT_SESSION.name,
      source: 'chat_atendente',
      note: `Pedido ${orderCode} aberto pelo atendente no chat para seguir separação e conferência.`,
    });

    if (res.order) {
      handleOrderUpdated(res.order);
    }
  };

  const handleAddVehicle = async (vehicleData: Omit<Vehicle, 'id'>) => {
    if (!activeChat) return;
    try {
      const updated = await addVehicleOnServer(activeChat.uid, vehicleData);
      setActiveVehicles(updated);
    } catch {
      // ignore transient error
    }
  };

  const handleAttachVehicleToChat = async (veh: Vehicle) => {
    if (!activeChat) return;
    const label = `${veh.brand} ${veh.model} ${veh.year}${veh.plate ? ` · ${veh.plate}` : ''}`;
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeChat.id
          ? { ...c, vehicleId: veh.id, vehicleLabel: label }
          : c
      )
    );
    try {
      const updated = await patchChat(activeChat.id, {
        vehicleId: veh.id,
        vehicleLabel: label,
      });
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleChangeChatStatus = async (status: ChatStatus) => {
    if (!activeChat) return;
    setChats((prev) =>
      prev.map((c) => (c.id === activeChat.id ? { ...c, status } : c))
    );
    try {
      const updated = await patchChat(activeChat.id, { status });
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleChangeChatCategory = async (category: ChatCategory) => {
    if (!activeChat) return;
    setChats((prev) =>
      prev.map((c) => (c.id === activeChat.id ? { ...c, category } : c))
    );
    try {
      const updated = await patchChat(activeChat.id, { category });
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleResetDemo = async () => {
    const { chats: resetChats, orders: resetOrders } = await resetAllServerData();
    setChats(resetChats);
    setOrders(resetOrders);
    setActiveChatId(resetChats[0]?.id ?? '');
    setSelectedOrderCode(null);
    setTypingMap({});
    if (resetChats[0]?.uid) {
      fetchVehicles(resetChats[0].uid).then(setActiveVehicles);
    } else {
      setActiveVehicles([]);
    }
  };

  return (
    <div className="h-dvh flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {/* Attendant Topbar */}
      <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center">
            <CarFront className="w-5 h-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            RotaPeças · Atendente
          </span>
        </div>

        <div className="hidden md:flex items-center gap-3 text-xs text-slate-600 truncate">
          <span className="font-semibold text-slate-900">
            {ATTENDANT_SESSION.name}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span>{ATTENDANT_SESSION.branch}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBackToClient}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <MessageSquareText className="w-4 h-4" />
            <span className="hidden sm:inline">Tela do Cliente</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title="Sair da conta de atendente"
            aria-label="Sair"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Attendant Queue Sidebar */}
        <aside
          className={`${
            mobileView === 'list' ? 'flex' : 'hidden'
          } md:flex flex-col w-full md:w-80 lg:w-[350px] bg-white border-r border-slate-200 shrink-0 min-h-0`}
        >
          <div className="p-3.5 border-b border-slate-200 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-sm font-bold text-slate-900">
                Fila de Atendimento ({chats.length})
              </h1>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar nome, empresa, telefone ou placa..."
                className="w-full h-10 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'active', label: 'Abertas' },
                  { id: 'resolved', label: 'Resolvidas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilterTab(tab.id);
                    if (tab.id === 'resolved') setIntentFilter('all');
                  }}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    filterTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Color separation filters for open customers */}
            <div className="grid grid-cols-2 gap-1.5">
              {OPEN_INTENT_FILTERS.map((item) => {
                const visual = INTENT_VISUAL[item.id];
                const isSelected = intentFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIntentFilter((prev) =>
                        prev === item.id ? 'all' : item.id
                      );
                      if (filterTab === 'resolved') setFilterTab('active');
                    }}
                    className={`min-h-[32px] px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-medium flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? `${visual.selectedBg} border-slate-400 text-slate-900`
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-2 h-2 rounded-full shrink-0 ${visual.swatchColor}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70">
            {filteredChats.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Nenhum atendimento encontrado com este filtro.
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isSelected = chat.id === activeChatId;
                const typingHereEntry = typingMap[chat.id];
                const isTypingHere =
                  Boolean(typingHereEntry) &&
                  typingHereEntry.authorName !== ATTENDANT_SESSION.name;
                const lastMessage = chat.messages[chat.messages.length - 1];
                const isResolved = chat.status === 'resolvido';
                const visual = INTENT_VISUAL[chat.category] ?? INTENT_VISUAL.geral;
                const IntentIcon = visual.icon;
                const { primaryTitle, isIdentified } = getQueueTitle(chat);

                const rowBackground = isResolved
                  ? isSelected
                    ? 'bg-slate-100'
                    : 'bg-slate-50/50 hover:bg-slate-100/70'
                  : isSelected
                  ? visual.selectedBg
                  : visual.openBg;

                return (
                  <div
                    key={chat.id}
                    className={`group relative transition-colors ${rowBackground}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectChat(chat.id)}
                      className="w-full text-left px-4 py-3.5 pr-10 flex flex-col gap-1 cursor-pointer min-h-[72px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {primaryTitle}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                          {formatTime(chat.updatedAt)}
                        </span>
                      </div>

                      {isIdentified && (
                        <div className="text-xs font-medium text-slate-700 truncate">
                          {chat.title}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 text-[11px] truncate">
                        <IntentIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isResolved ? 'text-slate-400' : visual.textColor
                          }`}
                        />
                        <span
                          className={`font-semibold shrink-0 ${
                            isResolved ? 'text-slate-500' : visual.textColor
                          }`}
                        >
                          {visual.label}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-500 truncate">
                          {chat.orderStage
                            ? `Etapa: ${STAGE_LABEL_MAP[chat.orderStage]}`
                            : STATUS_LABEL[chat.status]}
                          {chat.customerCity ? ` · ${chat.customerCity}` : ''}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {isTypingHere ? (
                          <span className="text-xs font-medium text-amber-700 truncate">
                            Digitando...
                          </span>
                        ) : (
                          <span className="text-xs text-slate-600 truncate">
                            {lastMessage
                              ? `${
                                  lastMessage.author === 'attendant' ? 'Você: ' : ''
                                }${lastMessage.text}`
                              : 'Sem mensagens'}
                          </span>
                        )}

                        {chat.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 bg-slate-900 text-white text-[11px] font-semibold rounded-md flex items-center justify-center shrink-0 tabular-nums">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>

                    {chats.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteChat(chat.id);
                        }}
                        aria-label={`Remover atendimento ${primaryTitle}`}
                        title="Remover atendimento"
                        className="absolute right-2 top-3 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-white transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Chat Area */}
        <main
          className={`${
            mobileView === 'chat' ? 'flex' : 'hidden'
          } md:flex flex-1 flex-col bg-slate-50 min-w-0 min-h-0`}
        >
          {activeChat ? (
            <>
              <div className="bg-white border-b border-slate-200 px-3 sm:px-5 py-3 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Voltar para fila"
                    className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                      {getQueueTitle(activeChat).isIdentified
                        ? `${getQueueTitle(activeChat).primaryTitle} · ${activeChat.title}`
                        : activeChat.title}
                    </h2>
                    <div className="text-xs text-slate-500 truncate flex items-center gap-1.5">
                      <span
                        className={`font-semibold ${
                          activeChat.status === 'resolvido'
                            ? 'text-slate-500'
                            : (INTENT_VISUAL[activeChat.category] ?? INTENT_VISUAL.geral).textColor
                        }`}
                      >
                        {(INTENT_VISUAL[activeChat.category] ?? INTENT_VISUAL.geral).label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {activeChat.customerPhone || activeChat.branch}
                        {activeChat.customerCity ? ` · ${activeChat.customerCity}` : ''}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowMobileDetails(true)}
                  aria-label="Abrir etapas e detalhes do cliente"
                  className="xl:hidden min-h-[44px] px-3 inline-flex items-center gap-1.5 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-xs font-medium text-slate-700 cursor-pointer shrink-0"
                >
                  <Info className="w-4 h-4" />
                  <span className="hidden sm:inline">Etapas & Dados</span>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
                {activeChat.messages.map((msg, idx) => {
                  const prevMsg = activeChat.messages[idx - 1];
                  const showDayDivider =
                    !prevMsg ||
                    formatDayLabel(prevMsg.timestamp) !==
                      formatDayLabel(msg.timestamp);
                  const isAttendant = msg.author === 'attendant';
                  const orderCardsForMsg =
                    orderCardsByMessageId.get(msg.id) ?? [];

                  return (
                    <React.Fragment key={msg.id}>
                      {showDayDivider && (
                        <div className="flex items-center justify-center py-2">
                          <span className="text-[11px] font-medium text-slate-500 px-3 py-1 bg-slate-200/60 rounded-md">
                            {formatDayLabel(msg.timestamp)}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex flex-col ${
                          isAttendant ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="text-[11px] text-slate-500 mb-1 px-1 flex items-center gap-1.5">
                          <span className="font-medium text-slate-600">
                            {msg.authorName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatTime(msg.timestamp)}
                          </span>
                        </div>

                        <div
                          className={`${
                            msg.payment ||
                            msg.quote ||
                            orderCardsForMsg.length > 0
                              ? 'w-full max-w-[94%] sm:max-w-[82%] lg:max-w-[76%]'
                              : 'max-w-[90%] sm:max-w-[78%] lg:max-w-[68%]'
                          } rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            isAttendant
                              ? 'bg-slate-900 text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm shadow-xs'
                          }`}
                        >
                          {msg.attachmentLabel && !msg.audioUrl && !msg.imageUrl && (
                            <div
                              className={`mb-2 px-2.5 py-1.5 rounded-lg text-xs font-mono ${
                                isAttendant
                                  ? 'bg-slate-800 text-amber-300'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              Anexo: {msg.attachmentLabel}
                            </div>
                          )}
                          {msg.imageUrl && (
                            <ChatImage key={msg.imageUrl} url={msg.imageUrl} label={msg.attachmentLabel} />
                          )}
                          {msg.imageUrl && <div className="mb-2 text-[10px] opacity-75">Imagem temporária (expira em 24h)</div>}
                          {msg.audioUrl && (
                            <div className="mb-2">
                              <audio
                                controls
                                preload="none"
                                src={msg.audioUrl}
                                className="h-9 max-w-[250px]"
                              />
                              <div
                                className={`text-[10px] mt-0.5 ${
                                  isAttendant ? 'text-slate-300' : 'text-slate-400'
                                }`}
                              >
                                Áudio temporário (expira em 24h)
                              </div>
                            </div>
                          )}

                          <p className="whitespace-pre-wrap break-words">
                            {msg.text}
                          </p>

                          {msg.quote && (
                            <QuoteCard
                              quote={msg.quote}
                              onAction={(action) =>
                                handleQuoteAction(activeChat.id, msg.id, action)
                              }
                            />
                          )}

                          {msg.payment && (
                            <PaymentCard
                              payment={msg.payment}
                              onConfirmPayment={(details) =>
                                handleConfirmPayment(
                                  activeChat.id,
                                  msg.id,
                                  details
                                )
                              }
                            />
                          )}

                          {orderCardsForMsg.map((ord) => (
                            <OrderChatCard
                              key={ord.orderCode}
                              order={ord}
                              onOrderUpdated={handleOrderUpdated}
                            />
                          ))}

                          {isAttendant && (
                            <div className="mt-1 flex justify-end">
                              <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}

                {unattachedOrders.map((ord) => (
                  <div
                    key={ord.orderCode}
                    className="flex flex-col items-start"
                  >
                    <div className="w-full max-w-[94%] sm:max-w-[82%] lg:max-w-[76%] rounded-2xl rounded-bl-sm px-4 py-3 bg-white border border-slate-200 shadow-xs">
                      <div className="text-xs font-semibold text-slate-900">
                        Acompanhamento do pedido {ord.orderCode}
                      </div>
                      <OrderChatCard
                        order={ord}
                        onOrderUpdated={handleOrderUpdated}
                      />
                    </div>
                  </div>
                ))}

                {activeTypingAuthor && (
                  <div className="flex flex-col items-start" aria-live="polite">
                    <div className="text-[11px] text-slate-500 mb-1 px-1">
                      {activeTypingAuthor} está digitando
                    </div>
                    <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 inline-flex items-center gap-1.5 shadow-xs">
                      <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                      <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                      <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleSendAttendantMessage}
                className="bg-white border-t border-slate-200 p-3 sm:p-4 shrink-0"
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSendSampleErpQuote}
                    title="Enviar cartão de orçamento formatado do ERP"
                    className="min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span className="hidden sm:inline">Enviar orçamento ERP</span>
                  </button>

                  <textarea
                    rows={1}
                    value={draftText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Responder ao cliente..."
                    className="flex-1 h-11 py-2.5 px-3.5 text-sm leading-5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 resize-none overflow-hidden focus:outline-none focus:ring-2 focus:ring-slate-900 focus:bg-white"
                  />

                  <button
                    type="submit"
                    disabled={!draftText.trim()}
                    aria-label="Enviar mensagem"
                    className="min-h-[44px] px-4 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Send className="w-4 h-4" />
                    <span className="hidden sm:inline">Enviar</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              Selecione um cliente na fila à esquerda.
            </div>
          )}
        </main>

        <aside className="hidden xl:flex xl:w-84 border-l border-slate-200 bg-white shrink-0 min-h-0 flex-col">
          <div className="p-2 border-b border-slate-200 bg-slate-50 shrink-0">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setRightPanelTab('workflow')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  rightPanelTab === 'workflow'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Etapas & Setores
              </button>
              <button
                type="button"
                onClick={() => setRightPanelTab('details')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  rightPanelTab === 'details'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Detalhes
              </button>
            </div>
          </div>

          {rightPanelTab === 'workflow' ? (
            <OrderWorkflowPanel
              activeChat={activeChat}
              order={activeOrder}
              orders={activeChatOrders}
              onSelectOrder={setSelectedOrderCode}
              attendantName={ATTENDANT_SESSION.name}
              onCreateOrderForChat={handleCreateOrderForChat}
              onOrderUpdated={handleOrderUpdated}
            />
          ) : (
            <ContextDrawer
              session={ATTENDANT_SESSION}
              activeChat={activeChat}
              vehicles={activeVehicles}
              onAddVehicle={handleAddVehicle}
              onAttachVehicleToChat={handleAttachVehicleToChat}
              onChangeChatStatus={handleChangeChatStatus}
              onChangeChatCategory={handleChangeChatCategory}
              onResetDemo={handleResetDemo}
            />
          )}
        </aside>
      </div>

      {showMobileDetails && (
        <div
          className="fixed inset-0 z-50 xl:hidden flex justify-end bg-slate-950/40 backdrop-blur-xs"
          onClick={() => setShowMobileDetails(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-white shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
              <div className="flex-1 grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setRightPanelTab('workflow')}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    rightPanelTab === 'workflow'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Etapas & Setores
                </button>
                <button
                  type="button"
                  onClick={() => setRightPanelTab('details')}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    rightPanelTab === 'details'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Detalhes
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileDetails(false)}
                className="min-h-[36px] px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            {rightPanelTab === 'workflow' ? (
              <OrderWorkflowPanel
                activeChat={activeChat}
                order={activeOrder}
                orders={activeChatOrders}
                onSelectOrder={setSelectedOrderCode}
                attendantName={ATTENDANT_SESSION.name}
                onCreateOrderForChat={handleCreateOrderForChat}
                onOrderUpdated={handleOrderUpdated}
              />
            ) : (
              <ContextDrawer
                session={ATTENDANT_SESSION}
                activeChat={activeChat}
                vehicles={activeVehicles}
                onAddVehicle={handleAddVehicle}
                onAttachVehicleToChat={handleAttachVehicleToChat}
                onChangeChatStatus={handleChangeChatStatus}
                onChangeChatCategory={handleChangeChatCategory}
                onResetDemo={handleResetDemo}
                onCloseDrawer={() => setShowMobileDetails(false)}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
