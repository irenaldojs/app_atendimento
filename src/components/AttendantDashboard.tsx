import { ChatImage } from './ChatImage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  ArrowUpCircle,
  Ban,
  Bot,
  CarFront,
  CheckCheck,
  Clock,
  FileSpreadsheet,
  HelpCircle,
  ImagePlus,
  Info,
  Lock,
  LogOut,
  MessageSquare,
  MessageSquareText,
  Moon,
  PauseCircle,
  Play,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sun,
  TimerOff,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  addVehicleOnServer,
  appendChatMessage,
  clearAllServerData,
  convertQuoteChatToOrder,
  deleteChatOnServer,
  expireWaitingChatNow,
  fetchChats,
  fetchVehicles,
  openComplaintChat,
  patchChat,
  patchChatMessage,
  resetAllServerData,
  resolveChatWithReason,
  sendTypingStatus,
  subscribeChatMessages,
  subscribeStaffChats,
  TypingMap,
} from '../services/chatsApi';
import {
  compareChatsForBucket,
  formatCountdownMmSs,
  getFlowPriority,
  getQueueBucket,
  getRemainingWaitingMs,
  QUEUE_BUCKETS,
  RESOLUTION_LABEL,
} from '../services/flowMatrix';
import {
  findOrderCardMessageId,
  createOrder,
  fetchOrders,
  STAGE_LABEL_MAP,
  subscribeOrders,
  transitionOrder,
} from '../services/ordersApi';
import { uploadChatPhotoToFirebase } from '../services/firebaseMediaService';
import { BRANCHES } from '../services/storage';
import {
  ChatCategory,
  ChatConversation,
  ChatMessage,
  ChatStatus,
  OrderRecord,
  QueueBucket,
  UserSession,
  Vehicle,
} from '../types/chat';
import { formatVehicleLabel } from '../data/vehicleCatalog';
import { ContextDrawer } from './ContextDrawer';
import { OrderChatCard } from './OrderChatCard';
import { OrderWorkflowPanel } from './OrderWorkflowPanel';
import { PaymentCard } from './PaymentCard';
import { QuoteCard } from './QuoteCard';

interface AttendantDashboardProps {
  attendantSession?: UserSession;
  onBackToClient: () => void;
  onGoToAdmin?: () => void;
  onLogout: () => void;
}

const DEFAULT_ATTENDANT_SESSION: UserSession = {
  id: 'uid_atendente_11999990001',
  uid: 'uid_atendente_11999990001',
  name: 'Marcos Oliveira',
  contact: '(11) 99999-0001',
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
    textColor: 'text-amber-700 dark:text-amber-400',
    openBg: 'bg-white hover:bg-amber-50/70 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-amber-50 dark:bg-amber-950/45 ring-2 ring-inset ring-amber-500/60 dark:ring-amber-400/50',
    swatchColor: 'bg-amber-500',
  },
  fechar_pedido: {
    label: 'Fechar pedido',
    icon: ShoppingBag,
    textColor: 'text-emerald-700 dark:text-emerald-400',
    openBg: 'bg-white hover:bg-emerald-50/70 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-emerald-50 dark:bg-emerald-950/45 ring-2 ring-inset ring-emerald-500/60 dark:ring-emerald-400/50',
    swatchColor: 'bg-emerald-500',
  },
  pedido: {
    label: 'Status do pedido',
    icon: Truck,
    textColor: 'text-sky-700 dark:text-sky-400',
    openBg: 'bg-white hover:bg-sky-50/70 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-sky-50 dark:bg-sky-950/45 ring-2 ring-inset ring-sky-500/60 dark:ring-sky-400/50',
    swatchColor: 'bg-sky-500',
  },
  reclamacao: {
    label: 'Reclamação / Garantia',
    icon: AlertTriangle,
    textColor: 'text-orange-700 dark:text-orange-400',
    openBg: 'bg-white hover:bg-orange-50/70 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-orange-50 dark:bg-orange-950/45 ring-2 ring-inset ring-orange-500/60 dark:ring-orange-400/50',
    swatchColor: 'bg-orange-500',
  },
  informacoes: {
    label: 'Dúvidas',
    icon: HelpCircle,
    textColor: 'text-violet-700 dark:text-violet-400',
    openBg: 'bg-white hover:bg-violet-50/70 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-violet-50 dark:bg-violet-950/45 ring-2 ring-inset ring-violet-500/60 dark:ring-violet-400/50',
    swatchColor: 'bg-violet-500',
  },
  cancelamento: {
    label: 'Cancelamento',
    icon: Ban,
    textColor: 'text-rose-700 dark:text-rose-400',
    openBg: 'bg-white hover:bg-rose-50/70 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-rose-50 dark:bg-rose-950/45 ring-2 ring-inset ring-rose-500/60 dark:ring-rose-400/50',
    swatchColor: 'bg-rose-500',
  },
  geral: {
    label: 'Atendimento',
    icon: MessageSquare,
    textColor: 'text-slate-700 dark:text-slate-300',
    openBg: 'bg-white hover:bg-slate-100/80 dark:bg-slate-900/90 dark:hover:bg-slate-800/90',
    selectedBg: 'bg-slate-100 dark:bg-slate-800 ring-2 ring-inset ring-slate-400/70 dark:ring-slate-500',
    swatchColor: 'bg-slate-500',
  },
};

const OPEN_INTENT_FILTERS: {
  id: 'fechar_pedido' | 'orcamento' | 'reclamacao' | 'pedido' | 'informacoes';
  label: string;
}[] = [
  { id: 'fechar_pedido', label: 'Pedido' },
  { id: 'orcamento', label: 'Orçamento' },
  { id: 'reclamacao', label: 'Garantia' },
  { id: 'pedido', label: 'Status' },
  { id: 'informacoes', label: 'Ajuda' },
];

const STATUS_LABEL: Record<ChatStatus, string> = {
  bot: 'Somente bot',
  aguardando: 'Na fila (sem contato humano)',
  em_atendimento: 'Em atendimento humano',
  aguardando_cliente: 'Aguardando decisão do cliente',
  aguardando_pagamento: 'Aguardando pagamento',
  aguardando_interno: 'Aguardando retorno interno',
  resolvido: 'Encerrada',
  fechado: 'Fechada (somente leitura)',
};

const BUCKET_LABEL: Record<QueueBucket, string> = {
  fila: 'Fila',
  abertas: 'Abertas',
  aguardando: 'Aguardando',
  encerradas: 'Encerradas',
};

function isVisibleToAttendant(msg: ChatMessage): boolean {
  if (msg.author === 'bot') return false;
  if (msg.visibility === 'client_only') return false;
  return true;
}

function getLastAttendantMessage(chat: ChatConversation): ChatMessage | undefined {
  for (let i = chat.messages.length - 1; i >= 0; i -= 1) {
    if (isVisibleToAttendant(chat.messages[i])) {
      return chat.messages[i];
    }
  }
  return undefined;
}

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
  attendantSession,
  onBackToClient,
  onGoToAdmin,
  onLogout,
}) => {
  const ATTENDANT_SESSION = attendantSession ?? DEFAULT_ATTENDANT_SESSION;
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeChatId, setActiveChatId] = useState<string>('');
  const [activeVehicles, setActiveVehicles] = useState<Vehicle[]>([]);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const [showMobileDetails, setShowMobileDetails] = useState(false);
  const [rightPanelTab, setRightPanelTab] = useState<'workflow' | 'details'>('workflow');

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<QueueBucket | 'all'>('fila');
  const [intentFilter, setIntentFilter] = useState<ChatCategory | 'all'>('all');
  const [draftText, setDraftText] = useState('');
  const [typingMap, setTypingMap] = useState<TypingMap>({});
  const [selectedOrderCode, setSelectedOrderCode] = useState<string | null>(null);
  const [showBotMessages, setShowBotMessages] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('rotapecas_attendant_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'rotapecas_attendant_theme',
        darkMode ? 'dark' : 'light'
      );
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);
  const [pendingImages, setPendingImages] = useState<
    { id: string; file: File; previewUrl: string; name: string }[]
  >([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [isDraggingImage, setIsDraggingImage] = useState(false);

  const activeChatIdRef = useRef(activeChatId);
  activeChatIdRef.current = activeChatId;
  const typingPingRef = useRef<number>(0);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImagesRef = useRef(pendingImages);
  pendingImagesRef.current = pendingImages;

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

  // Real-time Firestore subscriptions for staff chats & orders (no aggressive polling)
  useEffect(() => {
    const unsubChats = subscribeStaffChats((serverChats) => {
      const currentActiveId = activeChatIdRef.current;
      const activeInServer = serverChats.find((c) => c.id === currentActiveId);
      if (activeInServer && activeInServer.unreadCount > 0) {
        patchChat(activeInServer.id, { unreadCount: 0 }).catch(() => {});
      }

      setChats((prevChats) => {
        const prevMessagesById = new Map(
          prevChats.map((c) => [c.id, c.messages])
        );
        return serverChats.map((c) => ({
          ...c,
          unreadCount:
            c.id === currentActiveId && c.unreadCount > 0 ? 0 : c.unreadCount,
          messages: prevMessagesById.get(c.id) ?? c.messages,
        }));
      });

      if (
        !currentActiveId ||
        !serverChats.some((c) => c.id === currentActiveId)
      ) {
        setActiveChatId(serverChats[0]?.id ?? '');
      }
    });

    const unsubOrders = subscribeOrders(null, (serverOrders) => {
      setOrders(serverOrders);
    });

    return () => {
      unsubChats();
      unsubOrders();
    };
  }, []);

  // Real-time Firestore subscription for the active chat's messages (including internal notes)
  useEffect(() => {
    if (!activeChatId) return;
    return subscribeChatMessages(activeChatId, true, (msgs) => {
      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChatId ? { ...c, messages: msgs } : c
        )
      );
    });
  }, [activeChatId]);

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

  const hiddenBotMessagesCount = useMemo(
    () =>
      activeChat
        ? activeChat.messages.filter((m) => !isVisibleToAttendant(m)).length
        : 0,
    [activeChat]
  );

  const activeVisibleMessages = useMemo(() => {
    if (!activeChat) return [];
    if (showBotMessages) return activeChat.messages;
    return activeChat.messages.filter(isVisibleToAttendant);
  }, [activeChat, showBotMessages]);

  const { orderCardsByMessageId, unattachedOrders } = useMemo(() => {
    const map = new Map<string, OrderRecord[]>();
    const unattached: OrderRecord[] = [];
    if (!activeChat || activeChatOrders.length === 0) {
      return { orderCardsByMessageId: map, unattachedOrders: unattached };
    }
    for (const ord of activeChatOrders) {
      const anchorMsgId = findOrderCardMessageId(activeVisibleMessages, ord.orderCode);
      if (anchorMsgId) {
        const list = map.get(anchorMsgId) ?? [];
        list.push(ord);
        map.set(anchorMsgId, list);
      } else {
        unattached.push(ord);
      }
    }
    return { orderCardsByMessageId: map, unattachedOrders: unattached };
  }, [activeChat, activeChatOrders, activeVisibleMessages]);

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

  const hasWaitingChats = useMemo(
    () => chats.some((c) => getQueueBucket(c) === 'aguardando'),
    [chats]
  );

  useEffect(() => {
    if (!hasWaitingChats) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasWaitingChats]);

  // Clear staged images when switching chats so photos are never sent to the wrong customer
  useEffect(() => {
    setPendingImages((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setMediaNotice('');
  }, [activeChatId]);

  useEffect(() => {
    return () => {
      pendingImagesRef.current.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, []);

  const stageImageFiles = (files: File[]) => {
    const validImages = files.filter(
      (f) =>
        f.type.startsWith('image/') ||
        (!f.type && /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(f.name))
    );
    if (validImages.length === 0) return false;
    setMediaNotice('');
    const staged = validImages.map((file, idx) => ({
      id: `pimg-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      name:
        file.name && file.name.trim()
          ? file.name
          : `foto-colada-${idx + 1}.png`,
    }));
    setPendingImages((prev) => [...prev, ...staged]);
    window.setTimeout(() => composerRef.current?.focus(), 0);
    return true;
  };

  const isImageFile = (f: File) =>
    f.type.startsWith('image/') ||
    (!f.type && /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(f.name));

  const extractClipboardImages = (clipboardData: DataTransfer | null): File[] => {
    if (!clipboardData) return [];
    const fromItems: File[] = [];
    if (clipboardData.items) {
      for (const item of Array.from(clipboardData.items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f && isImageFile(f)) fromItems.push(f);
        }
      }
    }
    if (fromItems.length > 0) return fromItems;
    if (clipboardData.files) {
      return Array.from(clipboardData.files).filter(isImageFile);
    }
    return [];
  };

  const activeChatLocked = Boolean(activeChat?.isLocked);

  // Allow Ctrl+V image paste anywhere inside the open attendant chat screen
  useEffect(() => {
    if (!activeChatId || activeChatLocked) return;
    const handleWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.isContentEditable)
      ) {
        return;
      }
      const images = extractClipboardImages(e.clipboardData);
      if (images.length > 0) {
        e.preventDefault();
        stageImageFiles(images);
      }
    };
    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [activeChatId, activeChatLocked]);

  const bucketCounts = useMemo(() => {
    const counts: Record<QueueBucket, number> = {
      fila: 0,
      abertas: 0,
      aguardando: 0,
      encerradas: 0,
    };
    for (const c of chats) {
      counts[getQueueBucket(c)] += 1;
    }
    return counts;
  }, [chats]);

  const openPriorityReturnsCount = useMemo(
    () =>
      chats.filter(
        (c) => getQueueBucket(c) === 'abertas' && Boolean(c.returnedFromClosedQuote)
      ).length,
    [chats]
  );

  const openCountsByCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of chats) {
      if (getQueueBucket(c) === 'encerradas') continue;
      counts[c.category] = (counts[c.category] ?? 0) + 1;
    }
    return counts;
  }, [chats]);

  const filteredChats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...chats]
      .sort((a, b) => compareChatsForBucket(a, b, filterTab))
      .filter((c) => {
        const bucket = getQueueBucket(c);
        if (filterTab !== 'all' && bucket !== filterTab) return false;
        if (intentFilter !== 'all') {
          if (bucket === 'encerradas' || c.category !== intentFilter) return false;
        }
        if (!q) return true;
        const lastMsg = getLastAttendantMessage(c)?.text.toLowerCase() ?? '';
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

  const activeBucketMeta = useMemo(
    () => QUEUE_BUCKETS.find((b) => b.id === filterTab) ?? null,
    [filterTab]
  );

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

  const handleConvertToOrder = async (chat: ChatConversation) => {
    try {
      const { closedQuoteChat, orderChat } = await convertQuoteChatToOrder(
        chat.id,
        ATTENDANT_SESSION.name
      );
      setChats((prev) => [
        orderChat,
        ...prev.map((c) => (c.id === closedQuoteChat.id ? closedQuoteChat : c)),
      ]);
      setActiveChatId(orderChat.id);
    } catch {
      // ignore transient error
    }
  };

  const handleOpenComplaint = async (chat: ChatConversation) => {
    try {
      const { complaintChat } = await openComplaintChat(chat.id, {
        orderCode: chat.orderCode || chat.linkedOrderCode,
        operator: ATTENDANT_SESSION.name,
      });
      setChats((prev) => [complaintChat, ...prev]);
      setActiveChatId(complaintChat.id);
    } catch {
      // ignore transient error
    }
  };

  const handleStartHumanAttendance = async (chat: ChatConversation) => {
    const now = new Date().toISOString();
    setChats((prev) =>
      prev.map((c) =>
        c.id === chat.id
          ? {
              ...c,
              status: 'em_atendimento',
              assignedAttendant: ATTENDANT_SESSION.name,
              humanContactStartedAt: c.humanContactStartedAt || now,
              botStage: 'human_handoff',
              updatedAt: now,
            }
          : c
      )
    );
    if (filterTab === 'fila') {
      setFilterTab('abertas');
    }
    try {
      const updated = await patchChat(chat.id, {
        status: 'em_atendimento',
        assignedAttendant: ATTENDANT_SESSION.name,
        humanContactStartedAt: chat.humanContactStartedAt || now,
        botStage: 'human_handoff',
        updatedAt: now,
      });
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      await refreshFromServer();
    }
  };

  const handleSimulate15MinTimeout = async (chat: ChatConversation) => {
    try {
      const updated = await expireWaitingChatNow(chat.id);
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      if (filterTab === 'aguardando') {
        setFilterTab('encerradas');
      }
    } catch {
      await refreshFromServer();
    }
  };

  const handleResolveFlow = async (
    chat: ChatConversation,
    reason: 'perdido' | 'expirado' | 'concluido'
  ) => {
    try {
      const updated = await resolveChatWithReason(chat.id, reason);
      setChats((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch {
      // ignore transient error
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

  const handleRemovePendingImage = (id: string) => {
    setPendingImages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const images = extractClipboardImages(e.clipboardData);
    if (images.length > 0) {
      e.preventDefault();
      stageImageFiles(images);
    }
  };

  const handleImageFileInputChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length > 0) {
      stageImageFiles(files);
    }
  };

  const handleChatDragOver = (e: React.DragEvent) => {
    if (!activeChat || activeChat.isLocked) return;
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      setIsDraggingImage(true);
    }
  };

  const handleChatDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) {
      setIsDraggingImage(false);
    }
  };

  const handleChatDrop = (e: React.DragEvent) => {
    setIsDraggingImage(false);
    if (!activeChat || activeChat.isLocked) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.some((f) => f.type.startsWith('image/'))) {
      e.preventDefault();
      stageImageFiles(files);
    }
  };

  const handleSendAttendantMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat || isUploadingImage) return;
    const text = draftText.trim();
    const imagesToSend = [...pendingImages];
    if (!text && imagesToSend.length === 0) return;

    const targetChatId = activeChat.id;
    const wasInFila = getQueueBucket(activeChat) === 'fila';
    const initialHumanStartedAt = activeChat.humanContactStartedAt;

    setDraftText('');
    setMediaNotice('');
    typingPingRef.current = 0;
    sendTypingStatus(targetChatId, null);

    // If photos were pasted/attached, compress & upload each one and send with optional caption
    if (imagesToSend.length > 0) {
      setIsUploadingImage(true);
      setPendingImages([]);
      try {
        for (let i = 0; i < imagesToSend.length; i++) {
          const item = imagesToSend[i];
          const uploaded = await uploadChatPhotoToFirebase(
            targetChatId,
            item.file
          );
          const optKB = Math.max(1, Math.round(uploaded.sizeBytes / 1024));

          const now = new Date().toISOString();
          const baseName = item.name.replace(/\.[^.]+$/, '') || 'foto-colada';
          const msg: ChatMessage = {
            id: `msg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            chatId: targetChatId,
            author: 'attendant',
            authorName: ATTENDANT_SESSION.name,
            text: i === 0 && text ? text : 'Foto enviada.',
            attachmentLabel: `${baseName}.jpg (${optKB} KB)`,
            imageUrl: uploaded.imageUrl,
            timestamp: now,
          };

          const { chat: updated } = await appendChatMessage(targetChatId, msg, {
            status: 'em_atendimento',
            assignedAttendant: ATTENDANT_SESSION.name,
            humanContactStartedAt: initialHumanStartedAt || now,
            botStage: 'human_handoff',
          });
          setChats((prev) =>
            prev.map((c) => (c.id === updated.id ? updated : c))
          );
          URL.revokeObjectURL(item.previewUrl);
        }

        if (wasInFila && filterTab === 'fila') {
          setFilterTab('abertas');
        }
      } catch (error) {
        // Restore text and un-revoked images on error? Re-stage failed items safely
        imagesToSend.forEach((item) => URL.revokeObjectURL(item.previewUrl));
        if (text) setDraftText(text);
        setMediaNotice(
          error instanceof Error && error.message === 'upload_failed'
            ? 'Não foi possível enviar a foto. Verifique a conexão e tente novamente.'
            : 'Não foi possível preparar a foto colada. Tente copiar novamente ou usar JPG/PNG.'
        );
      } finally {
        setIsUploadingImage(false);
      }
      return;
    }

    const now = new Date().toISOString();
    const msg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: targetChatId,
      author: 'attendant',
      authorName: ATTENDANT_SESSION.name,
      text,
      timestamp: now,
    };

    setChats((prev) =>
      prev.map((c) =>
        c.id === targetChatId
          ? {
              ...c,
              status: 'em_atendimento',
              assignedAttendant: ATTENDANT_SESSION.name,
              humanContactStartedAt: c.humanContactStartedAt || now,
              waitingSince: undefined,
              autoCloseAt: undefined,
              botStage: 'human_handoff',
              updatedAt: now,
              messages: [...c.messages, msg],
            }
          : c
      )
    );
    if (wasInFila && filterTab === 'fila') {
      setFilterTab('abertas');
    }

    try {
      const { chat: updated } = await appendChatMessage(targetChatId, msg, {
        status: 'em_atendimento',
        assignedAttendant: ATTENDANT_SESSION.name,
        humanContactStartedAt: initialHumanStartedAt || now,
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
      void handleSendAttendantMessage(e as unknown as React.FormEvent);
    }
  };

  const handleSendSampleErpQuote = async () => {
    if (!activeChat) return;
    const now = new Date().toISOString();
    const autoCloseAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    const quoteMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: activeChat.id,
      author: 'attendant',
      authorName: ATTENDANT_SESSION.name,
      text: 'Orçamento enviado para sua análise! Aguardo sua decisão para fecharmos o pedido:',
      timestamp: now,
      quote: {
        quoteNumber: `ORC-${Math.floor(9100 + Math.random() * 800)}`,
        erpCode: `ERP-${Math.floor(45000 + Math.random() * 4000)}`,
        vehicleLabel:
          activeChat.vehicleLabel && activeChat.vehicleLabel !== 'Sem veículo'
            ? activeChat.vehicleLabel
            : undefined,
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
              status: 'aguardando_cliente',
              assignedAttendant: ATTENDANT_SESSION.name,
              humanContactStartedAt: c.humanContactStartedAt || now,
              waitingSince: now,
              autoCloseAt,
              returnedFromClosedQuote: false,
              priorityReason: undefined,
              botStage: 'human_handoff',
              updatedAt: now,
              messages: [...c.messages, quoteMsg],
            }
          : c
      )
    );
    if (filterTab === 'fila' || filterTab === 'abertas') {
      setFilterTab('aguardando');
    }

    try {
      const { chat: updated } = await appendChatMessage(
        activeChat.id,
        quoteMsg,
        {
          category: 'orcamento',
          status: 'aguardando_cliente',
          assignedAttendant: ATTENDANT_SESSION.name,
          botStage: 'human_handoff',
        }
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
      items: quote?.items,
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
    const label = formatVehicleLabel(veh);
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

  const handleClearAllChats = async () => {
    const { chats: clearedChats, orders: clearedOrders } = await clearAllServerData();
    setChats(clearedChats);
    setOrders(clearedOrders);
    setActiveChatId('');
    setSelectedOrderCode(null);
    setTypingMap({});
    setActiveVehicles([]);
    setMobileView('list');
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
    <div
      className={`${
        darkMode ? 'dark' : ''
      } h-dvh flex flex-col bg-[#E2E8F0] dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden transition-colors`}
    >
      {/* Attendant Topbar */}
      <header className="h-14 sm:h-16 bg-[#0F172A] dark:bg-[#020617] border-b-2 border-amber-500/80 dark:border-amber-500/60 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 shadow-sm">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center shadow-xs">
            <CarFront className="w-5 h-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-white">
            RotaPeças · Atendente
          </span>
        </div>

        <div className="hidden md:flex items-center gap-2.5 text-xs text-slate-300 truncate">
          <span className="font-semibold text-white">
            {ATTENDANT_SESSION.name}
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-slate-300">{ATTENDANT_SESSION.branch}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            aria-pressed={darkMode}
            title={darkMode ? 'Ativar modo claro' : 'Ativar modo noturno'}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600/90 text-amber-300 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            {darkMode ? (
              <>
                <Sun className="w-4 h-4" />
                <span className="hidden sm:inline">Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4" />
                <span className="hidden sm:inline">Modo Noturno</span>
              </>
            )}
          </button>

          {onGoToAdmin && (
            <button
              type="button"
              onClick={onGoToAdmin}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-amber-300 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              <span className="hidden sm:inline">/admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={onBackToClient}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800/90 hover:bg-slate-700 border border-slate-600 text-slate-100 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <MessageSquareText className="w-4 h-4 text-sky-300" />
            <span className="hidden sm:inline">Tela do Cliente</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            title="Sair da conta de atendente"
            aria-label="Sair"
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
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
          } md:flex flex-col w-full md:w-80 lg:w-[356px] bg-[#E9EEF5] dark:bg-[#0F172A] border-r-2 border-slate-300 dark:border-slate-700/90 shrink-0 min-h-0`}
        >
          <div className="p-3.5 bg-white dark:bg-slate-900 border-b-2 border-slate-300 dark:border-slate-700/90 space-y-3 shrink-0 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Atendimentos
              </h1>
              <button
                type="button"
                onClick={() =>
                  setFilterTab((prev) => (prev === 'all' ? 'fila' : 'all'))
                }
                className={`text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filterTab === 'all'
                    ? 'text-amber-700 dark:text-amber-400 underline underline-offset-4'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Ver todas ({chats.length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar nome, empresa, telefone ou placa..."
                className="w-full h-10 pl-9 pr-3 text-xs bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 shadow-2xs focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25 transition-colors"
              />
            </div>

            {/* 4-Stage Operational Funnel Tabs */}
            <div
              role="tablist"
              aria-label="Etapas do atendimento"
              className="grid grid-cols-4 gap-1 p-1 bg-[#E2E8F0] dark:bg-slate-950 border border-slate-300 dark:border-slate-700/80 rounded-xl"
            >
              {QUEUE_BUCKETS.map((bucket) => {
                const isSelected = filterTab === bucket.id;
                const count = bucketCounts[bucket.id];
                const hasPriorityInOpen =
                  bucket.id === 'abertas' && openPriorityReturnsCount > 0;
                return (
                  <button
                    key={bucket.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setFilterTab(bucket.id);
                      if (bucket.id === 'encerradas') setIntentFilter('all');
                    }}
                    className={`py-1.5 px-1 rounded-lg transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 min-w-0 ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span
                      className={`font-mono text-sm font-bold leading-none tabular-nums ${
                        hasPriorityInOpen && !isSelected
                          ? 'text-rose-700 dark:text-rose-400'
                          : isSelected
                          ? 'text-white dark:text-slate-950'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {count}
                    </span>
                    <span className="text-[10px] font-semibold leading-tight whitespace-nowrap">
                      {bucket.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 1-Line Active Stage Rule Summary */}
            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {activeBucketMeta
                ? activeBucketMeta.ruleSummary
                : 'Exibindo todas as conversas ordenadas por etapa do turno e prioridade.'}
            </p>

            {/* Flow separation filters (with live open counts) */}
            <div className="grid grid-cols-2 gap-1.5">
              {OPEN_INTENT_FILTERS.map((item, idx) => {
                const visual = INTENT_VISUAL[item.id];
                const FilterIcon = visual.icon;
                const isSelected = intentFilter === item.id;
                const count = openCountsByCategory[item.id] ?? 0;
                const isLastOdd =
                  idx === OPEN_INTENT_FILTERS.length - 1 &&
                  OPEN_INTENT_FILTERS.length % 2 === 1;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setIntentFilter((prev) =>
                        prev === item.id ? 'all' : item.id
                      );
                      if (filterTab === 'encerradas') setFilterTab('all');
                    }}
                    className={`${
                      isLastOdd ? 'col-span-2' : ''
                    } min-h-[34px] px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-slate-900 dark:bg-slate-700 border-slate-900 dark:border-amber-400 text-white shadow-xs'
                        : 'bg-[#F8FAFC] dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80 hover:border-slate-400 dark:hover:border-slate-500'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <FilterIcon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-amber-300' : visual.textColor
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`font-mono text-[11px] tabular-nums shrink-0 ${
                        isSelected
                          ? 'text-amber-200'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {filteredChats.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400 bg-white/80 dark:bg-slate-900/70 border border-slate-300 dark:border-slate-700 rounded-xl space-y-2">
                {chats.length === 0 ? (
                  <>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Fila vazia (banco em memória pronto)
                    </div>
                    <p className="leading-relaxed">
                      Abra a tela do cliente no celular ou em outra aba, informe um telefone e envie uma mensagem para conversar em tempo real.
                    </p>
                  </>
                ) : (
                  <div>
                    Nenhum atendimento na aba{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {activeBucketMeta ? activeBucketMeta.label : 'selecionada'}
                    </span>
                    .
                  </div>
                )}
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isSelected = chat.id === activeChatId;
                const typingHereEntry = typingMap[chat.id];
                const isTypingHere =
                  Boolean(typingHereEntry) &&
                  typingHereEntry.authorName !== ATTENDANT_SESSION.name;
                const lastMessage = getLastAttendantMessage(chat);
                const bucket = getQueueBucket(chat);
                const isResolved = bucket === 'encerradas';
                const priority = getFlowPriority(chat);
                const remainingMs = getRemainingWaitingMs(chat, nowMs);
                const visual = INTENT_VISUAL[chat.category] ?? INTENT_VISUAL.geral;
                const IntentIcon = visual.icon;
                const { primaryTitle, isIdentified } = getQueueTitle(chat);

                const isUrgent =
                  !isResolved &&
                  (priority === 'alta' ||
                    Boolean(chat.priorityReason) ||
                    Boolean(chat.returnedFromClosedQuote));

                const rowBackground = isResolved
                  ? isSelected
                    ? 'bg-slate-200/90 dark:bg-slate-800 border-slate-400 dark:border-slate-500 ring-1 ring-slate-400/60'
                    : 'bg-slate-100/85 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800/70 border-slate-300/90 dark:border-slate-800'
                  : isUrgent && (bucket === 'abertas' || bucket === 'fila')
                  ? isSelected
                    ? 'bg-rose-100 dark:bg-rose-950/65 border-rose-400 dark:border-rose-500 ring-2 ring-inset ring-rose-500/40'
                    : 'bg-rose-50/90 hover:bg-rose-100/75 dark:bg-rose-950/35 dark:hover:bg-rose-950/55 border-rose-300 dark:border-rose-800/80'
                  : isSelected
                  ? `${visual.selectedBg} border-slate-400 dark:border-slate-500 shadow-xs`
                  : `${visual.openBg} border-slate-300/90 dark:border-slate-700/80 shadow-2xs`;

                return (
                  <div
                    key={chat.id}
                    className={`group relative rounded-xl border transition-all ${rowBackground}`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectChat(chat.id)}
                      className="w-full text-left px-3.5 py-3 pr-9 flex flex-col gap-1 cursor-pointer min-h-[72px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {primaryTitle}
                        </span>
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 shrink-0 tabular-nums">
                          {formatTime(chat.updatedAt)}
                        </span>
                      </div>

                      {isIdentified && (
                        <div className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                          {chat.title}
                        </div>
                      )}

                      {/* Unboxed Semantic Stage & Priority Line */}
                      <div className="flex items-center gap-1.5 text-[11px] truncate">
                        <IntentIcon
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isResolved ? 'text-slate-500 dark:text-slate-500' : visual.textColor
                          }`}
                        />
                        <span
                          className={`font-semibold shrink-0 ${
                            isResolved ? 'text-slate-600 dark:text-slate-400' : visual.textColor
                          }`}
                        >
                          {visual.label}
                        </span>
                        <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">·</span>

                        {bucket === 'fila' && isUrgent && (
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold truncate">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              {chat.priorityReason || 'Urgência · Prioridade alta'}
                            </span>
                          </span>
                        )}

                        {bucket === 'fila' && !isUrgent && (
                          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 font-medium truncate">
                            <Bot className="w-3 h-3 shrink-0" />
                            <span>
                              {chat.status === 'bot' ? 'Somente bot' : 'Aguardando 1º contato'}
                            </span>
                          </span>
                        )}

                        {bucket === 'abertas' && chat.returnedFromClosedQuote && (
                          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold truncate">
                            <ArrowUpCircle className="w-3 h-3 shrink-0" />
                            <span>Prioridade · Retorno orçamento</span>
                          </span>
                        )}

                        {bucket === 'abertas' && !chat.returnedFromClosedQuote && (
                          <span
                            className={`inline-flex items-center gap-1 truncate ${
                              isUrgent
                                ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                : 'text-emerald-700 dark:text-emerald-400 font-medium'
                            }`}
                          >
                            {isUrgent && (
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                            )}
                            <span className="truncate">
                              {isUrgent
                                ? chat.priorityReason || 'Urgência · Prioridade alta'
                                : chat.orderStage
                                ? `Etapa: ${STAGE_LABEL_MAP[chat.orderStage]}`
                                : 'Em contato humano'}
                            </span>
                          </span>
                        )}

                        {bucket === 'aguardando' && (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold font-mono tabular-nums truncate">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {remainingMs !== null
                                ? `Fecha em ${formatCountdownMmSs(remainingMs)}`
                                : STATUS_LABEL[chat.status]}
                            </span>
                          </span>
                        )}

                        {bucket === 'encerradas' && (
                          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 truncate">
                            {chat.status === 'fechado' && (
                              <Lock className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {chat.resolutionReason
                                ? RESOLUTION_LABEL[chat.resolutionReason]
                                : STATUS_LABEL[chat.status]}
                            </span>
                          </span>
                        )}
                      </div>

                      {(chat.originQuoteNumber || chat.linkedOrderCode) && (
                        <div className="text-[10px] font-mono text-slate-600 dark:text-slate-400 truncate">
                          Origem: {chat.linkedOrderCode || chat.originQuoteNumber}
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {isTypingHere ? (
                          <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 truncate">
                            Digitando...
                          </span>
                        ) : (
                          <span className="text-xs text-slate-600 dark:text-slate-400 truncate">
                            {lastMessage
                              ? `${
                                  lastMessage.author === 'attendant' ? 'Você: ' : ''
                                }${lastMessage.text}`
                              : 'Em triagem no bot...'}
                          </span>
                        )}

                        {chat.unreadCount > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 bg-amber-500 text-slate-950 text-[11px] font-bold rounded-md flex items-center justify-center shrink-0 tabular-nums">
                            {chat.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteChat(chat.id);
                      }}
                      aria-label={`Remover atendimento ${primaryTitle}`}
                      title="Remover atendimento"
                      className="absolute right-2 top-2.5 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-md text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Center Chat Area */}
        <main
          onDragOver={handleChatDragOver}
          onDragLeave={handleChatDragLeave}
          onDrop={handleChatDrop}
          className={`${
            mobileView === 'chat' ? 'flex' : 'hidden'
          } md:flex relative flex-1 flex-col bg-[#F1F5F9] dark:bg-[#0B1220] min-w-0 min-h-0 ${
            isDraggingImage ? 'ring-2 ring-inset ring-amber-500 bg-amber-50/30 dark:bg-amber-950/20' : ''
          }`}
        >
          {activeChat ? (
            <>
              <div className="bg-white dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700/90 px-3 sm:px-5 py-3 flex items-center justify-between gap-3 shrink-0 shadow-2xs">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    aria-label="Voltar para fila"
                    className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                      {getQueueTitle(activeChat).isIdentified
                        ? `${getQueueTitle(activeChat).primaryTitle} · ${activeChat.title}`
                        : activeChat.title}
                    </h2>
                    <div className="text-xs text-slate-600 dark:text-slate-400 truncate flex items-center gap-1.5">
                      <span
                        className={`font-semibold ${
                          getQueueBucket(activeChat) === 'encerradas'
                            ? 'text-slate-500 dark:text-slate-400'
                            : (INTENT_VISUAL[activeChat.category] ?? INTENT_VISUAL.geral).textColor
                        }`}
                      >
                        {(INTENT_VISUAL[activeChat.category] ?? INTENT_VISUAL.geral).label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate font-mono tabular-nums text-[11px]">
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
                  className="xl:hidden min-h-[42px] px-3 inline-flex items-center gap-1.5 border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
                >
                  <Info className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span className="hidden sm:inline">Etapas & Dados</span>
                </button>
              </div>

              {/* 4-Stage Lifecycle Context & Action Bar */}
              {(() => {
                const activeBucket = getQueueBucket(activeChat);
                const activeRemainingMs = getRemainingWaitingMs(activeChat, nowMs);
                return (
                  <div className="bg-[#E9EEF5] dark:bg-[#131D31] border-b-2 border-slate-300 dark:border-slate-700/90 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                    <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300 min-w-0">
                      <span
                        className={`font-bold ${
                          activeBucket === 'fila'
                            ? 'text-sky-700 dark:text-sky-400'
                            : activeBucket === 'abertas'
                            ? activeChat.returnedFromClosedQuote
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                            : activeBucket === 'aguardando'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {BUCKET_LABEL[activeBucket]}
                      </span>
                      <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                      <span className="truncate font-medium">
                        {STATUS_LABEL[activeChat.status]}
                        {activeChat.resolutionReason
                          ? ` — ${RESOLUTION_LABEL[activeChat.resolutionReason]}`
                          : ''}
                      </span>

                      {activeBucket !== 'encerradas' &&
                        (activeChat.returnedFromClosedQuote ||
                          Boolean(activeChat.priorityReason) ||
                          getFlowPriority(activeChat) === 'alta') && (
                          <>
                            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/80 border border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-300 font-semibold">
                              {activeChat.returnedFromClosedQuote ? (
                                <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {activeChat.priorityReason ||
                                  (activeChat.returnedFromClosedQuote
                                    ? 'Prioridade · Retorno de orçamento'
                                    : 'Urgência · Prioridade alta')}
                              </span>
                            </span>
                          </>
                        )}

                      {activeBucket === 'aguardando' && activeRemainingMs !== null && (
                        <>
                          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-800 dark:text-amber-400 tabular-nums">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Encerra pelo bot em {formatCountdownMmSs(activeRemainingMs)}
                            </span>
                          </span>
                        </>
                      )}

                      {(activeChat.originQuoteNumber || activeChat.linkedOrderCode) && (
                        <>
                          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                            Origem: {activeChat.linkedOrderCode || activeChat.originQuoteNumber}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeBucket === 'fila' && (
                        <button
                          type="button"
                          onClick={() => void handleStartHumanAttendance(activeChat)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs"
                        >
                          <Play className="w-3 h-3" />
                          <span>Iniciar atendimento</span>
                        </button>
                      )}

                      {activeBucket === 'abertas' && !activeChat.isLocked && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void handleChangeChatStatus('aguardando_cliente')
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <PauseCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            <span>Aguardar cliente (15 min)</span>
                          </button>

                          {activeChat.category === 'orcamento' && (
                            <button
                              type="button"
                              onClick={() => void handleConvertToOrder(activeChat)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-xs"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Converter em Pedido</span>
                            </button>
                          )}

                          {(activeChat.category === 'fechar_pedido' ||
                            activeChat.category === 'pedido') && (
                            <button
                              type="button"
                              onClick={() => void handleOpenComplaint(activeChat)}
                              className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-orange-50 dark:hover:bg-orange-950/60 border border-orange-300 dark:border-orange-700 text-orange-800 dark:text-orange-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              <span>Abrir Garantia</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              void handleResolveFlow(
                                activeChat,
                                activeChat.category === 'orcamento'
                                  ? 'perdido'
                                  : 'concluido'
                              )
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {activeChat.category === 'orcamento'
                              ? 'Encerrar (Perdido)'
                              : 'Encerrar'}
                          </button>
                        </>
                      )}

                      {activeBucket === 'aguardando' && !activeChat.isLocked && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleSimulate15MinTimeout(activeChat)}
                            title="Simula 15 minutos sem resposta e envia a mensagem de encerramento do bot"
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <TimerOff className="w-3.5 h-3.5" />
                            <span>Simular 15 min</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void handleChangeChatStatus('em_atendimento')
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Voltar para Abertas
                          </button>

                          {activeChat.category === 'orcamento' && (
                            <button
                              type="button"
                              onClick={() => void handleConvertToOrder(activeChat)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <ArrowRightLeft className="w-3 h-3" />
                              <span>Converter em Pedido</span>
                            </button>
                          )}
                        </>
                      )}

                      {activeBucket === 'encerradas' && !activeChat.isLocked && (
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          Novo contato entra na Fila · compra do orçamento reabre em Abertas com prioridade
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="relative flex-1 min-h-0 flex flex-col">
                <button
                  type="button"
                  onClick={() => setShowBotMessages((prev) => !prev)}
                  aria-pressed={showBotMessages}
                  title={
                    showBotMessages
                      ? 'Ocultar mensagens do Bot'
                      : 'Mostrar mensagens do Bot'
                  }
                  className={`absolute top-3 right-4 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border-2 text-xs font-semibold shadow-md backdrop-blur-sm transition-all cursor-pointer ${
                    showBotMessages
                      ? 'bg-sky-600 hover:bg-sky-700 border-sky-700 dark:border-sky-400 text-white'
                      : 'bg-white/95 dark:bg-slate-900/95 hover:bg-sky-50 dark:hover:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 ${
                      showBotMessages
                        ? 'bg-white/20 text-white'
                        : 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white'
                    }`}
                  >
                    <Bot className="w-3.5 h-3.5" strokeWidth={2.3} />
                  </span>
                  <span>Bot</span>
                  {hiddenBotMessagesCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${
                        showBotMessages
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {hiddenBotMessagesCount}
                    </span>
                  )}
                </button>

                <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-14 pb-5 space-y-4 chat-wallpaper">
                {activeVisibleMessages.length === 0 &&
                  unattachedOrders.length === 0 && (
                    <div className="my-6 max-w-md mx-auto bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 rounded-2xl p-5 text-center shadow-sm space-y-1.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        Cliente em triagem automática no bot
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        Assim que o cliente finalizar a seleção (ex.: veículo e lista de peças) ou enviar uma dúvida, o resumo formatado aparecerá aqui. Use o botão Bot acima se quiser acompanhar a triagem.
                      </p>
                    </div>
                  )}

                {activeVisibleMessages.map((msg, idx) => {
                  const prevMsg = activeVisibleMessages[idx - 1];
                  const showDayDivider =
                    !prevMsg ||
                    formatDayLabel(prevMsg.timestamp) !==
                      formatDayLabel(msg.timestamp);
                  const isAttendant = msg.author === 'attendant';
                  const isBot = msg.author === 'bot';
                  const isBotTriageClientMsg =
                    !isAttendant && !isBot && msg.visibility === 'client_only';
                  const orderCardsForMsg =
                    orderCardsByMessageId.get(msg.id) ?? [];

                  return (
                    <React.Fragment key={msg.id}>
                      {showDayDivider && (
                        <div className="flex items-center justify-center py-2">
                          <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 px-3 py-1 bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700 rounded-md shadow-xs">
                            {formatDayLabel(msg.timestamp)}
                          </span>
                        </div>
                      )}

                      <div
                        className={`flex flex-col ${
                          isAttendant ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="text-[11px] text-slate-700 dark:text-slate-300 mb-1 px-2 py-0.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-slate-300/80 dark:border-slate-700 flex items-center gap-1.5 shadow-2xs">
                          {isBot ? (
                            <span className="inline-flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-300">
                              <span className="w-4 h-4 rounded-md bg-gradient-to-br from-sky-500 to-indigo-600 text-white inline-flex items-center justify-center shadow-2xs shrink-0">
                                <Bot className="w-2.5 h-2.5" strokeWidth={2.4} />
                              </span>
                              <span>Bot</span>
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {msg.authorName}
                            </span>
                          )}
                          {isBotTriageClientMsg && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/80 text-sky-800 dark:text-sky-200 text-[10px] font-semibold">
                              Triagem bot
                            </span>
                          )}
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
                              ? 'bg-[#1E293B] dark:bg-sky-600 text-white rounded-br-sm shadow-sm'
                              : isBot
                                ? 'bg-sky-50 dark:bg-sky-950/90 border border-sky-300 dark:border-sky-700 text-slate-900 dark:text-sky-50 rounded-bl-sm shadow-sm'
                                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 rounded-bl-sm shadow-sm'
                          }`}
                        >
                          {msg.attachmentLabel && !msg.audioUrl && !msg.imageUrl && (
                            <div
                              className={`mb-2 px-2.5 py-1.5 rounded-lg text-xs font-mono ${
                                isAttendant
                                  ? 'bg-slate-800 dark:bg-sky-700/80 text-amber-300 dark:text-amber-200'
                                  : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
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
                                  isAttendant ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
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
                            <QuoteCard quote={msg.quote} />
                          )}

                          {msg.payment && (
                            <PaymentCard
                              payment={msg.payment}
                              mode="attendant"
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
                              <CheckCheck className="w-3.5 h-3.5 text-slate-300 dark:text-sky-100" />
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
                    <div className="w-full max-w-[94%] sm:max-w-[82%] lg:max-w-[76%] rounded-2xl rounded-bl-sm px-4 py-3 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 shadow-sm">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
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
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 mb-1 px-2 py-0.5 rounded-md bg-white/95 dark:bg-slate-900/95 border border-slate-300 dark:border-slate-700">
                      {activeTypingAuthor} está digitando
                    </div>
                    <div className="bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-2xl rounded-bl-sm px-4 py-3 inline-flex items-center gap-1.5 shadow-sm">
                      <span className="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-300 typing-dot" />
                      <span className="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-300 typing-dot" />
                      <span className="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-300 typing-dot" />
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
                </div>
              </div>

              {activeChat.isLocked ? (
                <div className="bg-[#E9EEF5] dark:bg-slate-900 border-t-2 border-slate-300 dark:border-slate-700 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-800 dark:text-slate-200 shrink-0">
                  <div className="flex items-center gap-2 font-medium">
                    <Lock className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" />
                    <span>
                      Atendimento <strong>Fechado (somente leitura)</strong>
                      {activeChat.resolutionReason === 'convertido'
                        ? ' — orçamento convertido em Pedido.'
                        : '.'}
                    </span>
                  </div>
                  {activeChat.convertedToChatId && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectChat(activeChat.convertedToChatId!)
                      }
                      className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-semibold cursor-pointer"
                    >
                      Abrir chamada de Pedido
                    </button>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleSendAttendantMessage}
                  className="bg-[#E9EEF5] dark:bg-slate-900 border-t-2 border-slate-300 dark:border-slate-700/90 p-3 sm:p-4 shrink-0 space-y-2.5"
                >
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={isUploadingImage}
                    onChange={handleImageFileInputChange}
                    className="hidden"
                    aria-hidden="true"
                  />

                  {mediaNotice && (
                    <div role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
                      {mediaNotice}
                    </div>
                  )}

                  {isUploadingImage && (
                    <div role="status" className="text-xs text-slate-700 dark:text-slate-300">
                      Otimizando e enviando foto ao cliente...
                    </div>
                  )}

                  {pendingImages.length > 0 && (
                    <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                      {pendingImages.map((img) => (
                        <div
                          key={img.id}
                          className="relative shrink-0 group rounded-lg border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 p-1"
                        >
                          <img
                            src={img.previewUrl}
                            alt={img.name}
                            className="h-16 w-16 object-cover rounded-md"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemovePendingImage(img.id)}
                            aria-label={`Remover ${img.name}`}
                            title="Remover foto"
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 hover:bg-rose-600 text-white flex items-center justify-center shadow-xs cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug shrink-0 pr-2">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {pendingImages.length === 1
                            ? '1 foto pronta para envio'
                            : `${pendingImages.length} fotos prontas para envio`}
                        </div>
                        <div>Adicione uma legenda opcional e aperte Enter.</div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSendSampleErpQuote}
                      title="Enviar cartão de orçamento formatado do ERP"
                      className="min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl border-2 border-amber-400 dark:border-amber-500/70 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/70 text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap shadow-2xs"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span className="hidden sm:inline">Enviar orçamento ERP</span>
                    </button>

                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => imageInputRef.current?.click()}
                      title="Anexar foto (ou cole com Ctrl+V)"
                      aria-label="Anexar foto"
                      className="min-h-[44px] min-w-[44px] px-2.5 flex items-center justify-center rounded-xl border-2 border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors shrink-0 cursor-pointer disabled:opacity-50 shadow-2xs"
                    >
                      <ImagePlus className="w-4 h-4" />
                    </button>

                    <textarea
                      ref={composerRef}
                      rows={1}
                      value={draftText}
                      onChange={(e) => handleComposerChange(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      onPaste={handleComposerPaste}
                      placeholder={
                        pendingImages.length > 0
                          ? 'Adicionar legenda (opcional)...'
                          : 'Responder ao cliente ou colar foto (Ctrl+V)...'
                      }
                      className="flex-1 h-11 py-2.5 px-3.5 text-sm leading-5 bg-white dark:bg-slate-950 border-2 border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 resize-none overflow-hidden shadow-2xs focus:outline-none focus:border-slate-900 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25 transition-colors"
                    />

                    <button
                      type="submit"
                      disabled={
                        isUploadingImage ||
                        (!draftText.trim() && pendingImages.length === 0)
                      }
                      aria-label="Enviar mensagem"
                      className="min-h-[44px] px-4 bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white dark:text-slate-950 dark:disabled:text-slate-500 text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:cursor-not-allowed shadow-xs"
                    >
                      <Send className="w-4 h-4" />
                      <span className="hidden sm:inline">Enviar</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto space-y-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {chats.length === 0
                  ? 'Aguardando conversas reais'
                  : 'Selecione um cliente na fila à esquerda'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {chats.length === 0
                  ? 'O banco em memória está limpo. Assim que um cliente abrir o chat no celular ou em outra aba, a conversa aparecerá automaticamente na Fila.'
                  : 'Escolha um atendimento na lista lateral para visualizar o histórico e responder ao cliente.'}
              </p>
            </div>
          )}
        </main>

        <aside className="hidden xl:flex xl:w-[350px] border-l-2 border-slate-300 dark:border-slate-700/90 bg-[#E9EEF5] dark:bg-[#0F172A] shrink-0 min-h-0 flex-col">
          <div className="p-2.5 border-b-2 border-slate-300 dark:border-slate-700/90 bg-white dark:bg-slate-900 shrink-0">
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#E2E8F0] dark:bg-slate-950 border border-slate-300 dark:border-slate-700/80 rounded-xl">
              <button
                type="button"
                onClick={() => setRightPanelTab('workflow')}
                className={`py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  rightPanelTab === 'workflow'
                    ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Etapas & Setores
              </button>
              <button
                type="button"
                onClick={() => setRightPanelTab('details')}
                className={`py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                  rightPanelTab === 'details'
                    ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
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
              onClearAllChats={handleClearAllChats}
              onResetDemo={handleResetDemo}
            />
          )}
        </aside>
      </div>

      {showMobileDetails && (
        <div
          className="fixed inset-0 z-50 xl:hidden flex justify-end bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setShowMobileDetails(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-[#E9EEF5] dark:bg-[#0F172A] border-l-2 border-slate-300 dark:border-slate-700 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-2.5 border-b-2 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0">
              <div className="flex-1 grid grid-cols-2 gap-1 p-1 bg-[#E2E8F0] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl">
                <button
                  type="button"
                  onClick={() => setRightPanelTab('workflow')}
                  className={`py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    rightPanelTab === 'workflow'
                      ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Etapas & Setores
                </button>
                <button
                  type="button"
                  onClick={() => setRightPanelTab('details')}
                  className={`py-1.5 px-2 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                    rightPanelTab === 'details'
                      ? 'bg-slate-900 dark:bg-amber-400 text-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Detalhes
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileDetails(false)}
                className="min-h-[36px] px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white cursor-pointer"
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
                onClearAllChats={handleClearAllChats}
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
