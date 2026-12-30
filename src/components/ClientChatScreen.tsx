import { BrowserCamera } from './BrowserCamera';
import { ChatImage } from './ChatImage';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Ban,
  Bot,
  Camera,
  CarFront,
  Check,
  CheckCheck,
  FileSpreadsheet,
  FileText,
  Headset,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Mic,
  Package,
  Paperclip,
  PencilLine,
  Phone,
  Send,
  ShoppingBag,
  Square,
  Truck,
  X,
} from 'lucide-react';
import {
  buildRouteReply,
  ClientRoute,
  generateSimulatedReply,
  startApprovalCheckout,
} from '../services/botSimulator';
import {
  addVehicleOnServer,
  appendChatMessage,
  fetchChats,
  fetchVehicles,
  findOrCreateChat,
  patchChat,
  patchChatMessage,
  reopenClosedChat,
  sendTypingStatus,
} from '../services/chatsApi';
import {
  createOrder,
  findOrderCardMessageId,
  fetchOrders,
  STAGE_LABEL_MAP,
  transitionOrder,
} from '../services/ordersApi';
import {
  BRANCHES,
  formatPhoneDisplay,
  generateUidFromPhone,
  normalizePhone,
} from '../services/storage';
import {
  ChatCategory,
  ChatConversation,
  ChatMessage,
  EntryOrigin,
  OrderRecord,
  OrderStage,
  PaymentMethod,
  QuoteCardData,
  QuoteItem,
  UserSession,
  Vehicle,
} from '../types/chat';
import { compressImageToMax1MB } from '../services/imageOptimization';
import { MAX_IMAGE_BYTES } from '../shared/mediaLimits';
import {
  formatVehicleFeatures,
  formatVehicleLabel,
} from '../data/vehicleCatalog';
import { ClientLoginModal } from './ClientLoginModal';
import { ClientLoginScreen } from './ClientLoginScreen';
import { ClientOrdersView, OrderContextActionType } from './ClientOrdersView';
import { OrderChatCard } from './OrderChatCard';
import { PaymentCard } from './PaymentCard';
import { QuoteCard } from './QuoteCard';
import { VehicleForm } from './VehicleForm';

interface ClientChatScreenProps {
  session: UserSession | null;
  entryOrigin: EntryOrigin;
  onStartSession: (session: UserSession, token?: string) => void;
  onLogout: () => void;
  onOpenAttendant: () => void;
  onSimulateOriginLink: (origin: EntryOrigin) => void;
}

function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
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

const ORIGIN_MESSAGE: Record<EntryOrigin, string> = {
  whatsapp: 'Acesso via WhatsApp',
  instagram: 'Você acessou pelo link do Instagram',
  facebook: 'Você acessou pelo link do Facebook',
  direto: 'Canal direto de atendimento',
};

const EXPLICIT_ROUTE_KEYWORDS = new Set([
  'novo orçamento',
  'novo orcamento',
  'fazer outro orçamento',
  'fazer outro orcamento',
  'efetuar pedido',
  'novo pedido',
  'fazer outro pedido',
  'fechar pedido',
  'status do pedido',
  'ver status',
  'meus pedidos',
  'status pedido',
  'cancelar pedido',
  'cancelar um pedido',
  'cancelar/devolução',
  'cancelar/devolucao',
  'dúvidas',
  'duvidas',
  'ajuda',
]);

export const ClientChatScreen: React.FC<ClientChatScreenProps> = ({
  session,
  entryOrigin,
  onStartSession,
  onLogout,
  onOpenAttendant,
  onSimulateOriginLink,
}) => {
  const [activeChat, setActiveChat] = useState<ChatConversation | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [draftText, setDraftText] = useState('');
  const [botTypingAuthor, setBotTypingAuthor] = useState<string | null>(null);
  const [remoteTypingAuthor, setRemoteTypingAuthor] = useState<string | null>(null);

  // Login modal, View toggle & Garage drawer
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showGarageDrawer, setShowGarageDrawer] = useState(false);
  const [clientView, setClientView] = useState<'chat' | 'orders'>('chat');
  const [hasUnreadOrderUpdate, setHasUnreadOrderUpdate] = useState(false);
  const lastSeenOrderSignaturesRef = useRef<Record<string, string> | null>(null);
  const [attachedOrderContext, setAttachedOrderContext] =
    useState<OrderRecord | null>(null);
  const [showInlineVehicleForm, setShowInlineVehicleForm] = useState(false);
  const [savingInlineVehicle, setSavingInlineVehicle] = useState(false);
  const [savingGarageVehicle, setSavingGarageVehicle] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mediaNotice, setMediaNotice] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [showBrowserCamera, setShowBrowserCamera] = useState(false);
  const [reopeningQuote, setReopeningQuote] = useState(false);
  const [reviewQuoteMsgId, setReviewQuoteMsgId] = useState<string | null>(null);
  const [showQuoteAlterInput, setShowQuoteAlterInput] = useState(false);
  const [quoteAlterText, setQuoteAlterText] = useState('');
  const [submittingQuoteAlter, setSubmittingQuoteAlter] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);
  const typingPingRef = useRef<number>(0);
  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = activeChat?.id ?? null;

  const typingAuthor = botTypingAuthor || remoteTypingAuthor;

  const getOrdersForChat = (
    allOrders: OrderRecord[],
    chat: ChatConversation
  ): OrderRecord[] =>
    allOrders
      .filter(
        (o) =>
          o.chatId === chat.id ||
          (chat.orderCode &&
            o.orderCode.toLowerCase() === chat.orderCode.toLowerCase())
      )
      .sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      );

  const getCustomerOrders = (allOrders: OrderRecord[], chat: ChatConversation) =>
    allOrders.filter((order) =>
      order.chatId === chat.id ||
      (normalizePhone(order.customerPhone).length >= 8 &&
        normalizePhone(order.customerPhone) === normalizePhone(chat.customerPhone || '')) ||
      (chat.orderCode && order.orderCode.toLowerCase() === chat.orderCode.toLowerCase())
    );

  const refreshFromServer = async () => {
    const [chatRes, fetchedOrders] = await Promise.all([
      fetchChats(session?.uid),
      fetchOrders(),
    ]);
    setOrders(fetchedOrders);
    const currentId = activeChatIdRef.current;
    if (currentId) {
      const updated = chatRes.chats.find((c) => c.id === currentId);
      if (updated) {
        setActiveChat(updated);
      }
      const typingEntry = chatRes.typing[currentId];
      const clientLabel = session
        ? session.isAnonymous
          ? formatPhoneDisplay(session.contact)
          : session.name
        : '';
      if (typingEntry && typingEntry.authorName !== clientLabel) {
        setRemoteTypingAuthor(typingEntry.authorName);
      } else {
        setRemoteTypingAuthor(null);
      }
    }
  };

  useEffect(() => {
    if (!session) {
      setActiveChat(null);
      setVehicles([]);
      setOrders([]);
      setRemoteTypingAuthor(null);
      setClientView('chat');
      setAttachedOrderContext(null);
      return;
    }

    let cancelled = false;

    const initSessionOnServer = async () => {
      try {
        const [{ chat }, fetchedVehicles, fetchedOrders] = await Promise.all([
          findOrCreateChat(session),
          fetchVehicles(session.uid),
          fetchOrders(),
        ]);
        if (cancelled) return;

        setVehicles(fetchedVehicles);
        setOrders(fetchedOrders);

        // If user just completed registration while bot was waiting for an address
        const savedAddress = session.address || chat.customerAddress;
        if (
          chat.botStage === 'checkout_new_address' &&
          !session.isAnonymous &&
          savedAddress
        ) {
          const now = new Date().toISOString();
          const amount = chat.approvedQuoteTotal || 412.9;
          const canUseBilled = Boolean(
            (session.profileType === 'b2b' && session.billedOrdersEnabled) ||
              chat.billedOrdersEnabled
          );
          const nextBotMsg: ChatMessage = {
            id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            chatId: chat.id,
            author: 'bot',
            authorName: 'Assistente RotaPeças',
            text: `Cadastro concluído, ${session.name}! Endereço salvo para entrega: ${savedAddress}. Agora escolha a forma de pagamento para o valor de ${formatBRL(amount)}:`,
            timestamp: now,
            quickReplies: [
              { id: 'qr-pay-pix', label: 'Pix', value: 'Pix' },
              { id: 'qr-pay-cred', label: 'Cartão de crédito', value: 'Cartão de crédito' },
              { id: 'qr-pay-cash', label: 'Dinheiro', value: 'Dinheiro' },
              ...(canUseBilled
                ? [{ id: 'qr-pay-billed', label: 'Faturado (Empresa)', value: 'Faturado' }]
                : []),
            ],
          };
          const res = await appendChatMessage(chat.id, nextBotMsg, {
            botStage: 'checkout_payment_method',
            deliveryAddress: savedAddress,
          });
          if (!cancelled) setActiveChat(res.chat);
        } else {
          setActiveChat(chat);
        }
      } catch {
        // leave empty if server momentarily unreachable
      }
    };

    initSessionOnServer();

    return () => {
      cancelled = true;
    };
  }, [session]);

  // Poll server memory every 1.2s so Attendant messages, quotes, and sector updates appear live
  useEffect(() => {
    if (!session) return;
    let cancelled = false;

    const pull = async () => {
      const [chatRes, fetchedOrders] = await Promise.all([
        fetchChats(session.uid),
        fetchOrders(),
      ]);
      if (cancelled) return;
      setOrders(fetchedOrders);
      const currentId = activeChatIdRef.current;
      if (currentId) {
        const updated = chatRes.chats.find((c) => c.id === currentId);
        if (updated) {
          setActiveChat(updated);
        }
        const typingEntry = chatRes.typing[currentId];
        const clientLabel = session.isAnonymous
          ? formatPhoneDisplay(session.contact)
          : session.name;
        if (typingEntry && typingEntry.authorName !== clientLabel) {
          setRemoteTypingAuthor(typingEntry.authorName);
        } else {
          setRemoteTypingAuthor(null);
        }
      }
    };

    const intervalId = window.setInterval(pull, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [session]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeChat?.messages.length, typingAuthor]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const sendMessage = async (
    text: string,
    attachmentLabel?: string,
    chatOverride?: ChatConversation,
    audioUrl?: string,
    imageUrl?: string,
    command?: string
  ) => {
    const targetChat = chatOverride ?? activeChat;
    if (!session || !targetChat) return;
    const clean = text.trim();
    if (!clean && !attachmentLabel && !audioUrl && !imageUrl) return;

    const now = new Date().toISOString();
    const senderLabel = session.isAnonymous
      ? formatPhoneDisplay(session.contact)
      : session.name;
    const normalized = clean.toLowerCase();
    const isExplicitRoute = EXPLICIT_ROUTE_KEYWORDS.has(normalized);
    const isInfoFaqClick =
      targetChat.botStage === 'info_topic' &&
      (normalized.includes('horário') ||
        normalized.includes('horario') ||
        normalized.includes('endereço') ||
        normalized.includes('pagamento') ||
        normalized.includes('garantia') ||
        normalized.includes('troca') ||
        normalized === 'falar com atendente');
    const isTriageInput =
      isExplicitRoute ||
      Boolean(command?.startsWith('__FLOW__:')) ||
      isInfoFaqClick ||
      (targetChat.botStage !== 'human_handoff' &&
        targetChat.botStage !== 'info_topic');

    const clientMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: targetChat.id,
      author: 'client',
      authorName: senderLabel,
      text: clean || `Anexo enviado: ${attachmentLabel}`,
      attachmentLabel,
      audioUrl,
      imageUrl,
      visibility: isTriageInput ? 'client_only' : 'all',
      timestamp: now,
    };

    const optimisticChat: ChatConversation = {
      ...targetChat,
      updatedAt: now,
      messages: [...targetChat.messages, clientMsg],
    };
    setActiveChat(optimisticChat);
    void sendTypingStatus(targetChat.id, null);

    let reopenedTo: 'fila' | 'abertas' | undefined;
    try {
      const saved = await appendChatMessage(
        targetChat.id,
        clientMsg,
        undefined,
        true
      );
      reopenedTo = saved.reopenedTo;
      setActiveChat(saved.chat);
    } catch {
      if (imageUrl || audioUrl) {
        setActiveChat(targetChat);
        setMediaNotice('A mídia foi enviada, mas não foi possível registrar a mensagem. Tente novamente.');
        return;
      }
      // Keep optimistic UI for text messages.
    }

    // Server already appended the bot reopen confirmation (Fila or Priority Abertas)
    if (reopenedTo) {
      return;
    }

    // If the conversation is already handed off to a REAL attendant and the user
    // sent a regular message (not an explicit route switch), do NOT trigger the bot —
    // let the attendant respond directly from the Attendant session!
    if (targetChat.botStage === 'human_handoff' && !isExplicitRoute) {
      return;
    }

    const targetOrders = getCustomerOrders(orders, optimisticChat);
    const reply = generateSimulatedReply(
      optimisticChat,
      command || clean || attachmentLabel || '',
      session,
      vehicles,
      targetOrders
    );

    let selectedVehicleId = reply.nextVehicleId;
    if (reply.nextNewVehicle) {
      try {
        const savedVehicles = await addVehicleOnServer(session.uid, reply.nextNewVehicle);
        setVehicles(savedVehicles);
        selectedVehicleId = savedVehicles[0]?.id;
      } catch {
        setMediaNotice('Não foi possível salvar o veículo. Tente informar os dados novamente.');
        return;
      }
    }

    const replyMessage = reply.botMessage;
    if (!replyMessage) {
      setBotTypingAuthor(null);
      try {
        const queued = await patchChat(targetChat.id, {
          category: reply.nextCategory ?? targetChat.category,
          status: reply.nextStatus ?? targetChat.status,
          botStage: reply.nextStage,
          title: reply.nextTitle ?? targetChat.title,
          priority: reply.nextPriority ?? targetChat.priority,
          priorityReason: reply.nextPriorityReason ?? targetChat.priorityReason,
        });
        setActiveChat(queued);
      } catch {
        setMediaNotice('Não foi possível encaminhar a solicitação ao atendente. Tente novamente.');
      }
      return;
    }

    setBotTypingAuthor(replyMessage.authorName);

    const delay = 850 + Math.floor(Math.random() * 450);
    const timerId = window.setTimeout(async () => {
      const replyNow = new Date().toISOString();
      const botMsg: ChatMessage = {
        ...replyMessage,
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: replyNow,
      };

      const chatPatch: Partial<ChatConversation> = {
        title: reply.nextTitle ?? targetChat.title,
        category: reply.nextCategory ?? targetChat.category,
        status: reply.nextStatus ?? targetChat.status,
        botStage: reply.nextStage,
        priority: reply.nextPriority ?? targetChat.priority,
        priorityReason: reply.nextPriorityReason ?? targetChat.priorityReason,
        vehicleId: selectedVehicleId ?? targetChat.vehicleId,
        flowSelection: reply.nextSelection ?? targetChat.flowSelection,
        vehicleLabel: reply.nextVehicleLabel ?? targetChat.vehicleLabel,
        assignedAttendant:
          reply.nextAttendant ?? targetChat.assignedAttendant,
        deliveryAddress:
          reply.nextDeliveryAddress ?? targetChat.deliveryAddress,
        paymentMethod: reply.nextPaymentMethod ?? targetChat.paymentMethod,
        approvedQuoteTotal:
          reply.nextApprovedTotal ?? targetChat.approvedQuoteTotal,
        approvedQuoteNumber:
          reply.nextApprovedQuoteNumber ?? targetChat.approvedQuoteNumber,
        orderCode: reply.nextOrderCode ?? targetChat.orderCode,
        orderStage: reply.nextOrderCode
          ? 'fechar_pedido'
          : targetChat.orderStage,
      };

      try {
        if (reply.attendantMessage) {
          const attendantSummaryMsg: ChatMessage = {
            ...reply.attendantMessage,
            id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-att`,
            attachmentLabel: reply.attendantMessage.attachmentLabel ?? attachmentLabel,
            audioUrl: reply.attendantMessage.audioUrl ?? audioUrl,
            imageUrl: reply.attendantMessage.imageUrl ?? imageUrl,
            visibility: 'attendant_only',
            timestamp: replyNow,
          };
          await appendChatMessage(targetChat.id, attendantSummaryMsg, undefined, true);
        }
        const savedBot = await appendChatMessage(
          targetChat.id,
          botMsg,
          chatPatch
        );
        setActiveChat(savedBot.chat);
      } catch {
        // ignore transient error
      } finally {
        setBotTypingAuthor(null);
      }

      if (reply.nextOrderCode && reply.nextPaymentMethod) {
        const orderCode = reply.nextOrderCode;
        const payMethod = reply.nextPaymentMethod;
        const matchedQuote = [...targetChat.messages]
          .reverse()
          .find(
            (m) =>
              m.quote &&
              (!chatPatch.approvedQuoteNumber ||
                m.quote.quoteNumber.toLowerCase() ===
                  chatPatch.approvedQuoteNumber.toLowerCase())
          )?.quote;
        const fallbackQuote = [...targetChat.messages]
          .reverse()
          .find((m) => Boolean(m.quote))?.quote;
        const sourceQuote = matchedQuote ?? fallbackQuote;

        try {
          const { order } = await createOrder({
            orderCode,
            chatId: targetChat.id,
            customerName: senderLabel,
            customerPhone: session.contact,
            deliveryAddress:
              chatPatch.deliveryAddress ||
              session.address ||
              targetChat.branch,
            quoteNumber: chatPatch.approvedQuoteNumber ?? sourceQuote?.quoteNumber,
            items: sourceQuote?.items,
            amount: chatPatch.approvedQuoteTotal || 412.9,
            paymentMethod: payMethod,
            paymentStatus: 'pendente',
            stage: 'fechar_pedido',
            source: 'cliente_chat',
            operator: senderLabel,
            note:
              payMethod === 'dinheiro'
                ? 'Pedido fechado em Dinheiro. Aguardando separação, conferência e pendências antes do despacho.'
                : payMethod === 'faturado'
                ? 'Pedido fechado como Faturado (Empresa). Aguardando separação, conferência e pendências antes do despacho.'
                : `Pedido fechado (${payMethod === 'pix' ? 'Pix' : 'Crédito'}). Aguardando separação, conferência e verificação de pendências antes de liberar o pagamento.`,
          });
          if (order) {
            setOrders((prev) => [
              order,
              ...prev.filter((o) => o.orderCode !== order.orderCode),
            ]);
          }
          await refreshFromServer();
        } catch {
          // ignore offline error
        }
      }

      if (reply.nextCancelOrderCode) {
        try {
          const { order } = await transitionOrder(reply.nextCancelOrderCode, {
            stage: 'cancelado',
            sector: 'Cancelamento · Chat',
            operator: senderLabel,
            actorRole: 'cliente',
            source: 'cliente_chat',
            note: 'Pedido cancelado pelo cliente via chat.',
          });
          setOrders((prev) =>
            prev.map((o) => (o.orderCode === order.orderCode ? order : o))
          );
          await refreshFromServer();
        } catch {
          // ignore offline error
        }
      }
    }, delay);

    timersRef.current.push(timerId);
  };

  const ROUTE_LABELS: Record<ClientRoute, string> = {
    novo_orcamento: 'Novo orçamento',
    efetuar_pedido: 'Efetuar pedido',
    status_pedido: 'Status do pedido',
    cancelar_pedido: 'Cancelar/Devolução',
    duvidas: 'Dúvidas',
  };

  const handleReopenClosedQuote = async () => {
    if (!activeChat || !session || reopeningQuote) return;
    setReopeningQuote(true);
    try {
      const senderLabel = session.isAnonymous
        ? formatPhoneDisplay(session.contact)
        : session.name;
      const reopened = await reopenClosedChat(
        activeChat.id,
        'resume_quote',
        senderLabel
      );
      setActiveChat(reopened);
    } catch {
      setMediaNotice(
        'Não foi possível retomar o orçamento agora. Tente novamente.'
      );
    } finally {
      setReopeningQuote(false);
    }
  };

  const handleSwitchRoute = async (route: ClientRoute) => {
    setClientView('chat');
    setAttachedOrderContext(null);
    setShowInlineVehicleForm(false);
    if (!session || !activeChat) return;

    const now = new Date().toISOString();
    const senderLabel = session.isAnonymous
      ? formatPhoneDisplay(session.contact)
      : session.name;

    const clientMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: activeChat.id,
      author: 'client',
      authorName: senderLabel,
      text: ROUTE_LABELS[route],
      visibility: 'client_only',
      timestamp: now,
    };

    const updatedWithClient: ChatConversation = {
      ...activeChat,
      updatedAt: now,
      messages: [...activeChat.messages, clientMsg],
    };
    setActiveChat(updatedWithClient);

    const targetOrders = getCustomerOrders(orders, updatedWithClient);
    const reply = buildRouteReply(
      route,
      updatedWithClient,
      session,
      vehicles,
      targetOrders
    );

    try {
      const savedClient = await appendChatMessage(activeChat.id, clientMsg, undefined, true);
      const patch: Partial<ChatConversation> = {
        category: reply.nextCategory ?? activeChat.category,
        status: reply.nextStatus ?? activeChat.status,
        botStage: reply.nextStage,
        title: reply.nextTitle ?? activeChat.title,
        flowSelection: reply.nextSelection ?? activeChat.flowSelection,
        priority: reply.nextPriority ?? activeChat.priority,
        priorityReason: reply.nextPriorityReason ?? activeChat.priorityReason,
      };
      if (!reply.botMessage) {
        const queued = await patchChat(activeChat.id, patch);
        setActiveChat(queued);
      } else {
        const botMsg: ChatMessage = {
          ...reply.botMessage,
          id: `msg-${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date(Date.now() + 20).toISOString(),
        };
        const savedBot = await appendChatMessage(savedClient.chat.id, botMsg, patch);
        setActiveChat(savedBot.chat);
        if (reply.nextStage === 'quote_parts') {
          window.setTimeout(() => composerRef.current?.focus(), 80);
        }
      }
    } catch {
      setMediaNotice('Não foi possível atualizar o atendimento. Tente novamente.');
    }
    setBotTypingAuthor(null);
  };

  const handleComposerChange = (value: string) => {
    setDraftText(value);
    if (!session || !activeChat) return;
    const now = Date.now();
    if (value.trim() && now - typingPingRef.current > 2000) {
      typingPingRef.current = now;
      const senderLabel = session.isAnonymous
        ? formatPhoneDisplay(session.contact)
        : session.name;
      void sendTypingStatus(activeChat.id, senderLabel);
    } else if (!value.trim()) {
      void sendTypingStatus(activeChat.id, null);
    }
  };

  const sendOrderContextMessageToAttendant = async (
    order: OrderRecord,
    bodyText: string,
    category: ChatCategory = 'pedido'
  ) => {
    if (!session || !activeChat) return;
    const now = new Date().toISOString();
    const senderLabel = session.isAnonymous
      ? formatPhoneDisplay(session.contact)
      : session.name;

    const header = `[Contexto · Pedido ${order.orderCode} · Etapa: ${STAGE_LABEL_MAP[order.stage]} · ${formatBRL(order.amount)}]`;
    const fullText = `${header}\n${bodyText.trim()}`;

    const clientMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: activeChat.id,
      author: 'client',
      authorName: senderLabel,
      text: fullText,
      timestamp: now,
    };

    const optimisticChat: ChatConversation = {
      ...activeChat,
      updatedAt: now,
      orderCode: order.orderCode,
      linkedOrderCode: order.orderCode,
      orderStage: order.stage,
      category,
      botStage: 'human_handoff',
      messages: [...activeChat.messages, clientMsg],
    };
    setActiveChat(optimisticChat);
    void sendTypingStatus(activeChat.id, null);

    try {
      const saved = await appendChatMessage(
        activeChat.id,
        clientMsg,
        {
          orderCode: order.orderCode,
          linkedOrderCode: order.orderCode,
          orderStage: order.stage,
          category,
          botStage: 'human_handoff',
        },
        true
      );
      setActiveChat(saved.chat);
    } catch {
      setMediaNotice(
        'Não foi possível enviar o contexto do pedido agora. Tente novamente.'
      );
    }
  };

  const handleAttachOrderToChat = (
    order: OrderRecord,
    action: OrderContextActionType,
    category?: ChatCategory
  ) => {
    if (action === 'compose') {
      setAttachedOrderContext(order);
      setClientView('chat');
      window.setTimeout(() => {
        composerRef.current?.focus();
      }, 80);
      return;
    }

    const intentMap: Record<Exclude<OrderContextActionType, 'compose'>, string> = {
      duvida: `Olá! Gostaria de tirar uma dúvida sobre o pedido ${order.orderCode}.`,
      entrega: `Olá! Quero acompanhar o prazo e a entrega do pedido ${order.orderCode}${order.deliveryAddress ? ` (endereço: ${order.deliveryAddress})` : ''}.`,
      cancelar: `Olá! Preciso solicitar alteração ou cancelamento do pedido ${order.orderCode}.`,
      garantia: `Olá! Preciso de atendimento sobre garantia ou troca de peça do pedido ${order.orderCode}.`,
    };

    setAttachedOrderContext(null);
    setClientView('chat');
    void sendOrderContextMessageToAttendant(
      order,
      intentMap[action],
      category ?? 'pedido'
    );
  };

  const handleCreateSampleOrder = async () => {
    if (!session || !activeChat) return;
    const isBilledCompany = Boolean(
      (session.profileType === 'b2b' && session.billedOrdersEnabled) ||
        activeChat.billedOrdersEnabled
    );
    const sampleTemplates: Array<{
      stage: OrderStage;
      amount: number;
      paymentMethod: PaymentMethod;
      paymentStatus: 'pendente' | 'aguardando' | 'pago';
      quoteNumber: string;
      items: QuoteItem[];
      note: string;
    }> = [
      {
        stage: 'separar',
        amount: 412.9,
        paymentMethod: isBilledCompany ? 'faturado' : 'pix',
        paymentStatus: isBilledCompany ? 'pago' : 'aguardando',
        quoteNumber: 'ORC-2041',
        items: [
          {
            code: 'PD-1420',
            description: 'Pastilha de Freio Dianteira Cerâmica',
            brand: 'Cobreq',
            qty: 1,
            unitPrice: 189.9,
          },
          {
            code: 'BD-5520',
            description: 'Jogo de Discos de Freio Ventilados',
            brand: 'Fremax',
            qty: 1,
            unitPrice: 223.0,
          },
        ],
        note: isBilledCompany
          ? 'Pedido teste Faturado (Empresa) registrado para validar detalhes e contexto no chat.'
          : 'Pedido teste registrado pelo cliente para validar a lista e o envio de contexto no chat.',
      },
      {
        stage: 'rota',
        amount: 689.5,
        paymentMethod: 'credito',
        paymentStatus: 'pago',
        quoteNumber: 'ORC-2042',
        items: [
          {
            code: 'HG-31180',
            description: 'Amortecedor Dianteiro Pressurizado',
            brand: 'Nakata',
            qty: 2,
            unitPrice: 289.0,
          },
          {
            code: 'KB-402',
            description: 'Kit Batente e Coifa Dianteira',
            brand: 'Axios',
            qty: 1,
            unitPrice: 111.5,
          },
        ],
        note: 'Pedido teste já em rota de entrega com motorista da filial.',
      },
      {
        stage: 'entregue',
        amount: 245.0,
        paymentMethod: 'pix',
        paymentStatus: 'pago',
        quoteNumber: 'ORC-2038',
        items: [
          {
            code: 'OL-5W30',
            description: 'Óleo Sintético 5W30 SN 1L',
            brand: 'Mobil',
            qty: 4,
            unitPrice: 46.5,
          },
          {
            code: 'PSL-145',
            description: 'Filtro de Óleo Blindado',
            brand: 'Tecfil',
            qty: 1,
            unitPrice: 29.0,
          },
          {
            code: 'ARL-8834',
            description: 'Filtro de Ar do Motor',
            brand: 'Tecfil',
            qty: 1,
            unitPrice: 30.0,
          },
        ],
        note: 'Pedido teste concluído e entregue ao cliente.',
      },
      {
        stage: 'conferencia',
        amount: 538.4,
        paymentMethod: isBilledCompany ? 'faturado' : 'dinheiro',
        paymentStatus: 'pendente',
        quoteNumber: 'ORC-2045',
        items: [
          {
            code: 'KTB-789',
            description: 'Kit Correia Dentada + Tensor',
            brand: 'Dayco',
            qty: 1,
            unitPrice: 348.9,
          },
          {
            code: 'UB-0642',
            description: "Bomba d'Água com Junta",
            brand: 'Urba',
            qty: 1,
            unitPrice: 189.5,
          },
        ],
        note: 'Pedido teste em conferência de código e quantidade no balcão.',
      },
    ];
    const currentCustomerOrders = getCustomerOrders(orders, activeChat);
    const tpl = sampleTemplates[currentCustomerOrders.length % sampleTemplates.length];
    const code = `#PDV-${Math.floor(1000 + Math.random() * 8999)}`;
    const customerName = session.isAnonymous
      ? formatPhoneDisplay(session.contact)
      : session.name;
    const deliveryAddress =
      session.address ||
      activeChat.deliveryAddress ||
      activeChat.customerAddress ||
      'Av. das Nações Unidas, 1420 · São Paulo/SP';

    try {
      const { order } = await createOrder({
        orderCode: code,
        chatId: activeChat.id,
        customerName,
        customerPhone: activeChat.customerPhone || session.contact,
        deliveryAddress,
        quoteNumber: tpl.quoteNumber,
        items: tpl.items,
        amount: tpl.amount,
        paymentMethod: tpl.paymentMethod,
        paymentStatus: tpl.paymentStatus,
        stage: tpl.stage,
        operator: 'Protótipo RotaPeças',
        note: tpl.note,
        source: 'cliente_chat',
      });
      if (order) {
        setOrders((prev) => [
          order,
          ...prev.filter((o) => o.orderCode !== order.orderCode),
        ]);
      }
      await refreshFromServer();
    } catch {
      setMediaNotice('Não foi possível criar o pedido teste agora.');
    }
  };

  const dispatchComposerText = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    setDraftText('');
    if (attachedOrderContext) {
      const targetOrder =
        orders.find((o) => o.orderCode === attachedOrderContext.orderCode) ??
        attachedOrderContext;
      setAttachedOrderContext(null);
      void sendOrderContextMessageToAttendant(targetOrder, clean, 'pedido');
      return;
    }
    void sendMessage(clean);
  };

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim()) return;
    dispatchComposerText(draftText);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!draftText.trim()) return;
      dispatchComposerText(draftText);
    }
  };

  const stopAudioRecording = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleToggleAudioRecording = async () => {
    if (isRecording) {
      stopAudioRecording();
      return;
    }
    if (!activeChat) return;
    setMediaNotice('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMediaNotice('A gravação de áudio não está disponível neste navegador.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordChunksRef.current, { type: mimeType });
        recordChunksRef.current = [];
        if (blob.size === 0 || !activeChatIdRef.current) return;

        try {
          const res = await fetch(
            `/api/chats/${encodeURIComponent(activeChatIdRef.current)}/audio`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
                'X-Mime-Type': mimeType.split(';')[0],
              },
              body: blob,
            }
          );
          if (!res.ok) throw new Error('upload_failed');
          const data = (await res.json()) as {
            url: string;
            sizeBytes: number;
          };
          const kb = Math.max(1, Math.round(data.sizeBytes / 1024));
          void sendMessage(
            'Áudio enviado (disponível por 24h).',
            `audio_${kb}KB`,
            undefined,
            data.url
          );
        } catch {
          setMediaNotice('Não foi possível enviar o áudio. Tente gravar novamente.');
        }
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setMediaNotice('Não foi possível acessar o microfone. Verifique a permissão de gravação.');
    }
  };

  const handleSelectedFile = async (file: File, source: 'file' | 'camera') => {
    if (!activeChatIdRef.current) return;
    setMediaNotice('');
    const chatId = activeChatIdRef.current;
    const text =
      source === 'camera'
        ? 'Enviei uma foto tirada pela câmera.'
        : 'Enviei um arquivo para análise.';

    const isImage = file.type.startsWith('image/') ||
      (!file.type && /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name));
    if (isImage) {
      setIsUploadingImage(true);
      try {
        const optimized = await compressImageToMax1MB(file);
        if (optimized.size === 0 || optimized.size > MAX_IMAGE_BYTES) {
          throw new Error('image_too_large');
        }
        const optKB = Math.max(1, Math.round(optimized.size / 1024));
        const res = await fetch(
          `/api/chats/${encodeURIComponent(chatId)}/image`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              'X-Mime-Type': optimized.type || 'image/webp',
            },
            body: optimized,
          }
        );
        if (!res.ok) throw new Error('upload_failed');
        const data = (await res.json()) as { url: string };
        void sendMessage(
          text,
          `${file.name.replace(/\.[^.]+$/, '')}.${optimized.type.includes('webp') ? 'webp' : 'jpg'} (${optKB} KB)`,
          undefined,
          undefined,
          data.url
        );
        return;
      } catch (error) {
        setMediaNotice(
          error instanceof Error && error.message === 'upload_failed'
            ? 'Não foi possível enviar a foto. Verifique a conexão e tente novamente.'
            : 'Não foi possível preparar a foto. Tente uma foto em JPG ou PNG.'
        );
      } finally {
        setIsUploadingImage(false);
      }
      return;
    }
    const sizeKB = Math.max(1, Math.round(file.size / 1024));
    const sizeLabel =
      sizeKB >= 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${sizeKB} KB`;
    void sendMessage(text, `${file.name} (${sizeLabel})`);
  };

  const handleFileSelected = (
    e: React.ChangeEvent<HTMLInputElement>,
    source: 'file' | 'camera'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void handleSelectedFile(file, source);
  };

  const handleQuoteAction = async (
    messageId: string,
    action: QuoteCardData['status']
  ) => {
    if (!activeChat || !session) return;
    const targetMsg = activeChat.messages.find((m) => m.id === messageId);
    const quote = targetMsg?.quote;
    if (!quote) return;

    const updatedQuote: QuoteCardData = { ...quote, status: action };

    if (action === 'aprovado') {
      const now = new Date().toISOString();
      const senderLabel = session.isAnonymous
        ? formatPhoneDisplay(session.contact)
        : session.name;
      const wasClosed =
        activeChat.status === 'resolvido' || activeChat.status === 'fechado';
      const openPatch: Partial<ChatConversation> = wasClosed
        ? {
            category: 'fechar_pedido',
            status: 'em_atendimento',
            priority: 'alta',
            returnedFromClosedQuote: true,
            priorityReason: `Retorno de orçamento encerrado (${quote.quoteNumber})`,
          }
        : {
            category: 'fechar_pedido',
            status: 'em_atendimento',
          };

      try {
        await patchChatMessage(
          activeChat.id,
          messageId,
          { quote: updatedQuote },
          openPatch
        );

        const clientMsg: ChatMessage = {
          id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          chatId: activeChat.id,
          author: 'client',
          authorName: senderLabel,
          text: `Aprovo o orçamento ${quote.quoteNumber}.`,
          timestamp: now,
        };

        const afterClient = await appendChatMessage(
          activeChat.id,
          clientMsg,
          openPatch,
          true
        );
        setActiveChat(afterClient.chat);

        const reply = startApprovalCheckout(afterClient.chat, session, quote);
        setBotTypingAuthor(reply.botMessage.authorName);

        const timerId = window.setTimeout(async () => {
          const replyNow = new Date().toISOString();
          const botMsg: ChatMessage = {
            ...reply.botMessage,
            id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: replyNow,
          };

          const savedBot = await appendChatMessage(afterClient.chat.id, botMsg, {
            category: reply.nextCategory ?? afterClient.chat.category,
            status: reply.nextStatus ?? afterClient.chat.status,
            botStage: reply.nextStage,
            deliveryAddress:
              reply.nextDeliveryAddress ?? afterClient.chat.deliveryAddress,
            paymentMethod:
              reply.nextPaymentMethod ?? afterClient.chat.paymentMethod,
            approvedQuoteTotal:
              reply.nextApprovedTotal ?? afterClient.chat.approvedQuoteTotal,
            approvedQuoteNumber:
              reply.nextApprovedQuoteNumber ??
              afterClient.chat.approvedQuoteNumber,
          });
          setActiveChat(savedBot.chat);
          setBotTypingAuthor(null);
        }, 700);

        timersRef.current.push(timerId);
      } catch {
        // ignore transient errors
      }
      return;
    }

    try {
      const updated = await patchChatMessage(
        activeChat.id,
        messageId,
        { quote: updatedQuote },
        {
          status: action === 'alteracao' ? 'em_atendimento' : activeChat.status,
        }
      );
      setActiveChat(updated.chat);

      const feedbackText =
        action === 'alteracao'
          ? 'Gostaria de pedir uma alteração neste orçamento.'
          : 'Vou recusar este orçamento por enquanto.';

      void sendMessage(feedbackText, undefined, updated.chat);
    } catch {
      // ignore transient errors
    }
  };

  const handleSubmitQuoteAlteration = async (
    messageId: string,
    alterationText: string
  ) => {
    if (!activeChat || !session || submittingQuoteAlter) return;
    const clean = alterationText.trim();
    if (!clean) return;
    const targetMsg = activeChat.messages.find((m) => m.id === messageId);
    const quote = targetMsg?.quote;
    if (!quote) return;

    setSubmittingQuoteAlter(true);
    try {
      const senderLabel = session.isAnonymous
        ? formatPhoneDisplay(session.contact)
        : session.name;
      const now = new Date().toISOString();
      const updatedQuote: QuoteCardData = { ...quote, status: 'alteracao' };
      const patch: Partial<ChatConversation> = {
        category: 'fechar_pedido',
        status: 'em_atendimento',
        priority: 'alta',
        priorityReason: `Alteração de orçamento para pedido (${quote.quoteNumber})`,
        botStage: 'human_handoff',
      };

      await patchChatMessage(
        activeChat.id,
        messageId,
        { quote: updatedQuote },
        patch
      );

      const clientMsg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        chatId: activeChat.id,
        author: 'client',
        authorName: senderLabel,
        text: `Solicitação de alteração no orçamento ${quote.quoteNumber}:\n${clean}`,
        visibility: 'all',
        timestamp: now,
      };

      const saved = await appendChatMessage(activeChat.id, clientMsg, patch, true);
      setActiveChat(saved.chat);
      setReviewQuoteMsgId(null);
      setShowQuoteAlterInput(false);
      setQuoteAlterText('');
    } catch {
      setMediaNotice('Não foi possível enviar a alteração do orçamento. Tente novamente.');
    } finally {
      setSubmittingQuoteAlter(false);
    }
  };

  const handleConfirmPayment = async (
    messageId: string,
    details: { installments?: number; transactionId: string }
  ) => {
    if (!activeChat) return;
    const now = new Date().toISOString();
    const targetMsg = activeChat.messages.find((m) => m.id === messageId);
    const payment = targetMsg?.payment;
    if (!payment || payment.status === 'pago') return;

    const updatedPayment = {
      ...payment,
      status: 'pago' as const,
      installments: details.installments ?? payment.installments,
      transactionId: details.transactionId,
      paidAt: now,
    };

    try {
      const patched = await patchChatMessage(
        activeChat.id,
        messageId,
        { payment: updatedPayment },
        {
          category: 'fechar_pedido',
          status: 'em_atendimento',
          botStage: 'human_handoff',
        }
      );
      setActiveChat(patched.chat);

      const attendantName = patched.chat.assignedAttendant || 'Marcos Oliveira';
      const deliveryLabel =
        payment.deliveryAddress ||
        patched.chat.deliveryAddress ||
        patched.chat.branch;
      const methodLabel =
        payment.method === 'pix'
          ? 'Pix'
          : `Cartão de crédito (${details.installments || 1}x)`;

      const confirmationMsg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        chatId: patched.chat.id,
        author: 'attendant',
        authorName: attendantName,
        text: `Pagamento confirmado via ${methodLabel}! Pedido ${payment.orderCode} (Comprovante ${details.transactionId}) liberado na ${patched.chat.branch}.\nEntrega / Retirada: ${deliveryLabel}.`,
        orderCardCode: payment.orderCode,
        timestamp: now,
        quickReplies: [
          { id: 'qr-ap-orc', label: 'Novo orçamento', value: 'Novo orçamento' },
          { id: 'qr-ap-sts', label: 'Status do pedido', value: 'Status do pedido' },
          { id: 'qr-ap-can', label: 'Cancelar pedido', value: 'Cancelar pedido' },
        ],
      };

      const afterConfirm = await appendChatMessage(
        patched.chat.id,
        confirmationMsg,
        { orderStage: 'pagamento' }
      );
      setActiveChat(afterConfirm.chat);

      const { order } = await transitionOrder(payment.orderCode, {
        stage: 'pagamento',
        sector: 'Financeiro · Checkout',
        operator: session?.name || 'Cliente no Chat',
        actorRole: 'cliente',
        source: 'cliente_chat',
        paymentStatus: 'pago',
        note: `Pagamento via ${methodLabel} confirmado (${details.transactionId}).`,
      });
      setOrders((prev) =>
        prev.map((o) => (o.orderCode === order.orderCode ? order : o))
      );
      await refreshFromServer();
    } catch {
      // ignore offline error
    }
  };

  const handleAddVehicle = async (vehicle: Omit<Vehicle, 'id'>) => {
    if (!session) return;
    setSavingGarageVehicle(true);
    try {
      const next = await addVehicleOnServer(session.uid, vehicle);
      setVehicles(next);
    } catch {
      setMediaNotice('Não foi possível salvar o veículo na garagem.');
    } finally {
      setSavingGarageVehicle(false);
    }
  };

  const handleSubmitInlineVehicle = async (vehicle: Omit<Vehicle, 'id'>) => {
    if (!session || !activeChat) return;
    setSavingInlineVehicle(true);
    try {
      const savedVehicles = await addVehicleOnServer(session.uid, vehicle);
      setVehicles(savedVehicles);
      const created = savedVehicles[0];
      const fullLabel = formatVehicleLabel(created ?? vehicle);

      const now = new Date().toISOString();
      const senderLabel = session.isAnonymous
        ? formatPhoneDisplay(session.contact)
        : session.name;

      const clientMsg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        chatId: activeChat.id,
        author: 'client',
        authorName: senderLabel,
        text: `Veículo informado: ${fullLabel}`,
        visibility: 'client_only',
        timestamp: now,
      };

      const botMsg: ChatMessage = {
        id: `msg-${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`,
        chatId: activeChat.id,
        author: 'bot',
        authorName: 'Assistente RotaPeças',
        text: 'Veículo salvo na garagem e selecionado! Agora envie a lista de peças que precisa cotar. Inclua códigos, quantidades ou detalhes se souber.',
        timestamp: new Date(Date.now() + 20).toISOString(),
      };

      await appendChatMessage(activeChat.id, clientMsg, undefined, true);
      const savedBot = await appendChatMessage(activeChat.id, botMsg, {
        category: 'orcamento',
        status: 'bot',
        botStage: 'quote_parts',
        vehicleId: created?.id ?? '',
        vehicleLabel: fullLabel,
      });
      setActiveChat(savedBot.chat);
      setShowInlineVehicleForm(false);
      window.setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        composerRef.current?.focus();
      }, 80);
    } catch {
      setMediaNotice('Não foi possível salvar o veículo. Tente novamente.');
    } finally {
      setSavingInlineVehicle(false);
    }
  };

  const handleOrderUpdated = async (updatedOrder: OrderRecord) => {
    setOrders((prev) => {
      const exists = prev.some((o) => o.orderCode === updatedOrder.orderCode);
      return exists
        ? prev.map((o) =>
            o.orderCode === updatedOrder.orderCode ? updatedOrder : o
          )
        : [updatedOrder, ...prev];
    });
    await refreshFromServer();
  };

  const isIdentifiedUser = Boolean(session && !session.isAnonymous);
  const chatOrders = activeChat ? getOrdersForChat(orders, activeChat) : [];
  const customerOrders = activeChat ? getCustomerOrders(orders, activeChat) : [];
  const activeOrdersCount = customerOrders.filter(
    (o) => o.stage !== 'entregue' && o.stage !== 'cancelado'
  ).length;
  const liveAttachedOrder = attachedOrderContext
    ? orders.find((o) => o.orderCode === attachedOrderContext.orderCode) ??
      attachedOrderContext
    : null;
  const latestQuoteInChat = activeChat
    ? [...activeChat.messages].reverse().find((m) => Boolean(m.quote))?.quote
    : undefined;
  const isClosedAndReopenable = Boolean(
    activeChat &&
      (activeChat.status === 'resolvido' || activeChat.status === 'fechado') &&
      !activeChat.isLocked
  );

  const customerOrdersKey = customerOrders
    .map(
      (o) =>
        `${o.orderCode}:${o.stage}:${o.paymentStatus}:${o.deliveryNearbyAt ?? ''}`
    )
    .join('|');

  useEffect(() => {
    const nextMap: Record<string, string> = {};
    for (const o of customerOrders) {
      nextMap[o.orderCode] = `${o.stage}:${o.paymentStatus}:${o.deliveryNearbyAt ?? ''}`;
    }

    if (lastSeenOrderSignaturesRef.current === null) {
      lastSeenOrderSignaturesRef.current = nextMap;
      return;
    }

    if (clientView === 'orders') {
      lastSeenOrderSignaturesRef.current = nextMap;
      setHasUnreadOrderUpdate(false);
      return;
    }

    const prevMap = lastSeenOrderSignaturesRef.current;
    const changed = Object.entries(nextMap).some(
      ([code, sig]) => prevMap[code] !== sig
    );
    if (changed) {
      setHasUnreadOrderUpdate(true);
      lastSeenOrderSignaturesRef.current = nextMap;
    }
  }, [customerOrdersKey, clientView]);

  const rawClientVisibleMessages = activeChat
    ? activeChat.messages.filter((m) => m.visibility !== 'attendant_only')
    : [];

  const pendingPaymentMessages = rawClientVisibleMessages.filter((m) => {
    if (!m.payment) return false;
    if (m.payment.status !== 'aguardando') return false;
    const matchingOrder = chatOrders.find(
      (o) => o.orderCode.toLowerCase() === m.payment!.orderCode.toLowerCase()
    );
    if (
      matchingOrder &&
      (matchingOrder.paymentStatus === 'pago' ||
        matchingOrder.stage === 'cancelado')
    ) {
      return false;
    }
    return true;
  });

  // Dedicated payment messages are either rendered at the bottom with priority
  // while awaiting payment, or hidden once payment is confirmed so order status continues cleanly.
  const baseClientVisibleMessages = rawClientVisibleMessages.filter(
    (m) => !m.payment
  );

  const orderCardsByMessageId = new Map<string, OrderRecord[]>();
  const unattachedOrders: OrderRecord[] = [];

  if (activeChat && chatOrders.length > 0) {
    for (const ord of chatOrders) {
      const codeLower = ord.orderCode.toLowerCase();
      let anchorMsgId = findOrderCardMessageId(
        baseClientVisibleMessages,
        ord.orderCode
      );

      // For paid/completed orders that don't have an explicit orderCardCode yet,
      // anchor them to the last client-visible message mentioning that order code
      // so they stay in chat history instead of sticking to the bottom.
      const isOrderPaidOrSettled =
        ord.paymentStatus === 'pago' ||
        ord.paymentMethod === 'dinheiro' ||
        ord.paymentMethod === 'faturado' ||
        ord.stage === 'entregue' ||
        ord.stage === 'cancelado';

      if (!anchorMsgId && isOrderPaidOrSettled) {
        for (let i = baseClientVisibleMessages.length - 1; i >= 0; i--) {
          if (
            baseClientVisibleMessages[i].text.toLowerCase().includes(codeLower)
          ) {
            anchorMsgId = baseClientVisibleMessages[i].id;
            break;
          }
        }
      }

      if (anchorMsgId) {
        const list = orderCardsByMessageId.get(anchorMsgId) ?? [];
        list.push(ord);
        orderCardsByMessageId.set(anchorMsgId, list);
      } else if (!isOrderPaidOrSettled) {
        // Only unpaid orders waiting for checkout may fall back to the bottom strip;
        // once paid, status stays in chat history + Pedidos tab notification.
        unattachedOrders.push(ord);
      }
    }
  }

  // Hide superseded placeholder "msg-order-card-..." messages once the order card
  // has moved to a newer confirmation message.
  const clientVisibleMessages = baseClientVisibleMessages.filter((m) => {
    if (m.id.startsWith('msg-order-card-') && m.orderCardCode) {
      return (orderCardsByMessageId.get(m.id)?.length ?? 0) > 0;
    }
    return true;
  });

  return (
    <div className="h-dvh flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      {showBrowserCamera && (
        <BrowserCamera
          onClose={() => setShowBrowserCamera(false)}
          onNativeCamera={() => {
            setShowBrowserCamera(false);
            cameraInputRef.current?.click();
          }}
          onCapture={(file) => {
            setShowBrowserCamera(false);
            void handleSelectedFile(file, 'camera');
          }}
        />
      )}

      {/* Simple Topbar: Logo + Route Options + Login / Logged User Info + Attendant Access */}
      <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center">
            <CarFront className="w-5 h-5" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            RotaPeças
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {session && activeChat && (
            <button
              type="button"
              onClick={() =>
                setClientView((prev) => {
                  const next = prev === 'orders' ? 'chat' : 'orders';
                  if (next === 'orders') {
                    setHasUnreadOrderUpdate(false);
                  }
                  return next;
                })
              }
              aria-label={
                clientView === 'orders'
                  ? 'Voltar ao chat'
                  : 'Abrir meus pedidos'
              }
              title={
                clientView === 'orders'
                  ? 'Voltar ao chat'
                  : hasUnreadOrderUpdate
                  ? 'Atualização disponível nos seus pedidos'
                  : 'Ver lista de pedidos'
              }
              className={`relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 ${
                clientView === 'orders'
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-900 text-white'
                  : hasUnreadOrderUpdate
                  ? 'bg-amber-100 hover:bg-amber-200/80 border-amber-500 text-amber-950 shadow-xs'
                  : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
              }`}
            >
              {clientView === 'orders' ? (
                <>
                  <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  <span>Chat</span>
                </>
              ) : (
                <>
                  <Package className="w-3.5 h-3.5 shrink-0" />
                  <span>Pedidos</span>
                  {activeOrdersCount > 0 && (
                    <span
                      className={`min-w-[18px] h-[18px] px-1 rounded-full font-mono text-[10px] font-bold tabular-nums inline-flex items-center justify-center ${
                        hasUnreadOrderUpdate
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {activeOrdersCount}
                    </span>
                  )}
                  {hasUnreadOrderUpdate && (
                    <span
                      aria-label="Nova atualização de pedido"
                      className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-600 ring-2 ring-white"
                    />
                  )}
                </>
              )}
            </button>
          )}

          {isIdentifiedUser && session ? (
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <div className="hidden sm:block text-right min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate max-w-[150px] sm:max-w-[220px]">
                  {session.companyName
                    ? `${session.companyName} · ${session.name}`
                    : session.name}
                </div>
                <div className="text-[11px] text-slate-500 flex items-center justify-end gap-1 truncate">
                  {session.city && (
                    <>
                      <MapPin className="w-3 h-3 shrink-0" />
                      <span className="truncate">{session.city}</span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGarageDrawer(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-lg transition-colors min-h-[40px] shrink-0 cursor-pointer"
              >
                <CarFront className="w-3.5 h-3.5" />
                <span>Garagem ({vehicles.length})</span>
              </button>

              <button
                type="button"
                onClick={onLogout}
                title="Sair da conta"
                aria-label="Sair da conta"
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg transition-colors min-h-[40px] shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {session?.isAnonymous && (
                <span className="hidden sm:inline text-xs font-mono text-slate-500 tabular-nums">
                  {formatPhoneDisplay(session.contact)}
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowLoginModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors min-h-[40px] shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar</span>
              </button>
            </div>
          )}

        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center sm:p-4 lg:p-6 overflow-hidden">
        {!session ? (
          <ClientLoginScreen
            entryOrigin={entryOrigin}
            originMessage={ORIGIN_MESSAGE[entryOrigin]}
            onAuthenticated={(loggedSession, token) =>
              onStartSession(loggedSession, token)
            }
            onGoToAttendant={onOpenAttendant}
            onSimulateOriginLink={onSimulateOriginLink}
          />
        ) : !activeChat ? (
          <div className="w-full max-w-md mx-auto p-6 text-center text-sm text-slate-600">
            Abrindo seu atendimento...
          </div>
        ) : clientView === 'orders' ? (
          <ClientOrdersView
            orders={customerOrders}
            chatMessages={activeChat.messages}
            onAttachOrderToChat={handleAttachOrderToChat}
            onStartNewQuote={() => {
              setClientView('chat');
              void handleSwitchRoute('novo_orcamento');
            }}
            onCreateSampleOrder={handleCreateSampleOrder}
          />
        ) : (
          <div className="w-full max-w-3xl flex-1 min-h-0 flex flex-col bg-white sm:border sm:border-slate-200 sm:rounded-2xl shadow-xs overflow-hidden">
            {/* Compact Chat Context Strip */}
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {activeChat.title}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {activeChat.branch}
                  {activeChat.assignedAttendant
                    ? ` · Atendente: ${activeChat.assignedAttendant}`
                    : ' · Pré-atendimento'}
                  {((session.profileType === 'b2b' && session.billedOrdersEnabled) ||
                    activeChat.billedOrdersEnabled) && (
                    <span className="text-emerald-700 font-medium">
                      {' '}
                      · Faturado habilitado
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isIdentifiedUser && (
                  <button
                    type="button"
                    onClick={() => setShowGarageDrawer(true)}
                    className="sm:hidden min-h-[36px] px-2.5 bg-white border border-slate-200 rounded-lg text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    Garagem ({vehicles.length})
                  </button>
                )}
                {session.isAnonymous && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900 px-2 py-1 cursor-pointer"
                  >
                    Trocar nº
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Message History */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 chat-wallpaper">
              {clientVisibleMessages.map((msg, idx) => {
                const prevMsg = clientVisibleMessages[idx - 1];
                const showDayDivider =
                  !prevMsg ||
                  formatDayLabel(prevMsg.timestamp) !==
                    formatDayLabel(msg.timestamp);
                const isClient = msg.author === 'client';
                const isBot = msg.author === 'bot';
                const isAttendant = msg.author === 'attendant';
                const orderCardsForMsg = orderCardsByMessageId.get(msg.id) ?? [];

                return (
                  <React.Fragment key={msg.id}>
                    {showDayDivider && (
                      <div className="flex items-center justify-center py-1.5">
                        <span className="text-[11px] font-semibold text-slate-800 px-3 py-1 bg-white/90 border border-slate-900/10 rounded-md shadow-xs">
                          {formatDayLabel(msg.timestamp)}
                        </span>
                      </div>
                    )}

                    <div
                      className={`flex flex-col ${
                        isClient ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div className="text-[11px] text-slate-700 mb-1 px-2 py-0.5 rounded-md bg-white/90 border border-slate-900/5 flex items-center gap-1.5 shadow-2xs">
                        {isBot ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-sky-900">
                            <span className="w-4 h-4 rounded-md bg-gradient-to-br from-sky-500 to-indigo-600 text-white inline-flex items-center justify-center shadow-2xs shrink-0">
                              <Bot className="w-2.5 h-2.5" strokeWidth={2.4} />
                            </span>
                            <span>Bot</span>
                          </span>
                        ) : isAttendant ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
                            <span className="w-4 h-4 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center shadow-2xs shrink-0">
                              <Headset className="w-2.5 h-2.5" strokeWidth={2.4} />
                            </span>
                            <span>{msg.authorName}</span>
                          </span>
                        ) : (
                          <span className="font-medium text-slate-900">
                            {msg.authorName}
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTime(msg.timestamp)}
                        </span>
                      </div>

                      <div
                        className={`${
                          msg.payment || msg.quote || orderCardsForMsg.length > 0
                            ? 'w-full max-w-[95%] sm:max-w-[85%]'
                            : 'max-w-[88%] sm:max-w-[78%]'
                        } rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          isClient
                            ? 'bg-slate-900 text-white rounded-br-sm'
                            : isBot
                              ? 'bg-white/95 border border-sky-200 text-slate-900 rounded-bl-sm shadow-xs'
                              : 'bg-white border border-emerald-200/90 text-slate-900 rounded-bl-sm shadow-xs'
                        }`}
                      >
                        {msg.attachmentLabel && !msg.audioUrl && !msg.imageUrl && (
                          <div
                            className={`mb-2 px-2.5 py-1.5 rounded-lg text-xs font-mono ${
                              isClient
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
                              className="h-9 max-w-[230px]"
                            />
                            <div
                              className={`text-[10px] mt-0.5 ${
                                isClient ? 'text-slate-300' : 'text-slate-400'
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
                              void handleQuoteAction(msg.id, action)
                            }
                          />
                        )}

                        {msg.payment && (
                          <PaymentCard
                            payment={msg.payment}
                            onConfirmPayment={(details) =>
                              void handleConfirmPayment(msg.id, details)
                            }
                          />
                        )}

                        {orderCardsForMsg.map((ord) => (
                          <OrderChatCard
                            key={ord.orderCode}
                            mode="client"
                            order={ord}
                            onOrderUpdated={(u) => void handleOrderUpdated(u)}
                          />
                        ))}

                        {isClient && (
                          <div className="mt-1 flex justify-end">
                            <CheckCheck className="w-3.5 h-3.5 text-slate-400" />
                          </div>
                        )}
                      </div>

                      {msg.quickReplies &&
                        msg.quickReplies.length > 0 &&
                        idx === clientVisibleMessages.length - 1 &&
                        !typingAuthor && (
                          <div className="mt-2.5 flex flex-wrap gap-2 max-w-[90%]">
                            {msg.quickReplies.map((qr) => (
                              <button
                                key={qr.id}
                                type="button"
                                onClick={() => {
                                  if (qr.value === '__INLINE_ADD_VEHICLE__') {
                                    setShowInlineVehicleForm((prev) => {
                                      const next = !prev;
                                      if (next) {
                                        window.setTimeout(() => {
                                          messagesEndRef.current?.scrollIntoView({
                                            behavior: 'smooth',
                                          });
                                        }, 60);
                                      }
                                      return next;
                                    });
                                    return;
                                  }
                                  if (qr.value === '__OPEN_REGISTER__') {
                                    setShowLoginModal(true);
                                    return;
                                  }
                                  if (qr.value === '__RESUME_CLOSED_QUOTE__') {
                                    void handleReopenClosedQuote();
                                    return;
                                  }
                                  if (qr.value.startsWith('__OPEN_QUOTE__:')) {
                                    const qMsgId = qr.value.slice(
                                      '__OPEN_QUOTE__:'.length
                                    );
                                    setShowQuoteAlterInput(false);
                                    setQuoteAlterText('');
                                    setReviewQuoteMsgId(qMsgId);
                                    return;
                                  }
                                  if (qr.value.startsWith('__APPROVE_QUOTE__:')) {
                                    const qMsgId = qr.value.slice(
                                      '__APPROVE_QUOTE__:'.length
                                    );
                                    void handleQuoteAction(qMsgId, 'aprovado');
                                    return;
                                  }
                                  setShowInlineVehicleForm(false);
                                  if (qr.value.startsWith('__FLOW__:')) {
                                    void sendMessage(qr.label, undefined, undefined, undefined, undefined, qr.value);
                                  } else {
                                    void sendMessage(qr.value);
                                  }
                                }}
                                className={`min-h-[40px] px-3.5 py-2 border text-xs font-medium rounded-xl transition-colors cursor-pointer ${
                                  qr.value === '__INLINE_ADD_VEHICLE__' &&
                                  showInlineVehicleForm
                                    ? 'bg-slate-900 border-slate-900 text-white font-semibold'
                                    : qr.value === '__INLINE_ADD_VEHICLE__'
                                      ? 'bg-amber-50 hover:bg-amber-100 border-amber-400 text-amber-950 font-semibold'
                                      : 'bg-white hover:bg-amber-50 border-slate-200 hover:border-amber-400 text-slate-800'
                                }`}
                              >
                                {qr.label}
                              </button>
                            ))}
                          </div>
                        )}
                    </div>
                  </React.Fragment>
                );
              })}

              {activeChat &&
                !typingAuthor &&
                ((activeChat.botStage === 'quote_vehicle' &&
                  showInlineVehicleForm) ||
                  activeChat.botStage === 'quote_vehicle_details') && (
                  <div className="flex flex-col items-start">
                    <div className="w-full max-w-[95%] sm:max-w-[440px] rounded-2xl bg-white p-1.5 border border-slate-300 shadow-sm">
                      <VehicleForm
                        title="Informar veículo"
                        submitLabel="Salvar e usar no orçamento"
                        submitting={savingInlineVehicle}
                        onSubmit={handleSubmitInlineVehicle}
                        onCancel={
                          activeChat.botStage === 'quote_vehicle'
                            ? () => setShowInlineVehicleForm(false)
                            : undefined
                        }
                        className="border-0 bg-slate-50/70"
                      />
                    </div>
                  </div>
                )}

              {typingAuthor && (
                <div className="flex flex-col items-start" aria-live="polite">
                  <div className="text-[11px] font-medium text-slate-800 mb-1 px-2 py-0.5 rounded-md bg-white/90 border border-slate-900/5 inline-flex items-center gap-1.5 shadow-2xs">
                    {botTypingAuthor ? (
                      <>
                        <span className="w-4 h-4 rounded-md bg-gradient-to-br from-sky-500 to-indigo-600 text-white inline-flex items-center justify-center shrink-0">
                          <Bot className="w-2.5 h-2.5" strokeWidth={2.4} />
                        </span>
                        <span className="font-semibold text-sky-900">Bot</span>
                        <span>está digitando</span>
                      </>
                    ) : (
                      <>
                        <span className="w-4 h-4 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                          <Headset className="w-2.5 h-2.5" strokeWidth={2.4} />
                        </span>
                        <span className="font-semibold text-emerald-900">
                          {remoteTypingAuthor}
                        </span>
                        <span>está digitando</span>
                      </>
                    )}
                  </div>
                  <div
                    className={`rounded-2xl rounded-bl-sm px-4 py-3 inline-flex items-center gap-1.5 shadow-xs ${
                      botTypingAuthor
                        ? 'bg-white/95 border border-sky-200'
                        : 'bg-white border border-emerald-200/90'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                    <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                    <span className="w-2 h-2 rounded-full bg-slate-500 typing-dot" />
                  </div>
                </div>
              )}

              {unattachedOrders.map((ord) => (
                <div
                  key={ord.orderCode}
                  className="flex flex-col items-start"
                >
                  <div className="w-full max-w-[95%] sm:max-w-[85%] rounded-2xl rounded-bl-sm px-4 py-3 bg-white border border-slate-200 shadow-xs">
                    <div className="text-xs font-semibold text-slate-900">
                      Acompanhamento do pedido {ord.orderCode}
                    </div>
                    <OrderChatCard
                      mode="client"
                      order={ord}
                      onOrderUpdated={(u) => void handleOrderUpdated(u)}
                    />
                  </div>
                </div>
              ))}

              {/* Priority Pending Payment Cards (Pix / Credit Card) always shown below order status until confirmed */}
              {pendingPaymentMessages.map((msg) => (
                <div
                  key={msg.id}
                  className="flex flex-col items-start"
                >
                  <div className="text-[11px] text-slate-700 mb-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300/80 flex items-center gap-1.5 shadow-2xs">
                    <span className="font-semibold text-amber-900">
                      {msg.authorName}
                    </span>
                    <span className="text-amber-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-[10px] text-amber-800 tabular-nums">
                      {formatTime(msg.timestamp)}
                    </span>
                  </div>
                  <div className="w-full max-w-[95%] sm:max-w-[85%] rounded-2xl rounded-bl-sm px-4 py-3 text-sm leading-relaxed bg-white border-2 border-amber-400 text-slate-900 shadow-sm">
                    <p className="whitespace-pre-wrap break-words font-medium text-slate-900">
                      {msg.text}
                    </p>
                    {msg.payment && (
                      <PaymentCard
                        payment={msg.payment}
                        onConfirmPayment={(details) =>
                          void handleConfirmPayment(msg.id, details)
                        }
                      />
                    )}
                  </div>
                </div>
              ))}

              <div ref={messagesEndRef} />
            </div>

            {/* Closed-conversation Reopen Notice */}
            {isClosedAndReopenable && (
              <div className="bg-amber-50/90 border-t border-amber-200 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <p className="text-xs text-amber-950 leading-snug">
                  {latestQuoteInChat
                    ? `Atendimento encerrado após espera · Envie uma mensagem para voltar à Fila ou retome o orçamento ${latestQuoteInChat.quoteNumber} com prioridade.`
                    : 'Atendimento encerrado após espera · Envie uma nova mensagem para entrar novamente na Fila.'}
                </p>
                {latestQuoteInChat && (
                  <button
                    type="button"
                    disabled={reopeningQuote}
                    onClick={() => void handleReopenClosedQuote()}
                    className="min-h-[34px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {reopeningQuote
                      ? 'Retomando...'
                      : 'Continuar e comprar orçamento'}
                  </button>
                )}
              </div>
            )}

            {/* Persistent Route Shortcuts Bar above Composer */}
            <div className="bg-slate-50 border-t border-slate-200 px-3 sm:px-4 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <button
                type="button"
                onClick={() => void handleSwitchRoute('novo_orcamento')}
                className="min-h-[34px] px-3 py-1 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-400 text-slate-800 text-[11px] font-medium rounded-lg flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Novo orçamento</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchRoute('efetuar_pedido')}
                className="min-h-[34px] px-3 py-1 bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-400 text-slate-800 text-[11px] font-medium rounded-lg flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Efetuar pedido</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchRoute('status_pedido')}
                className="min-h-[34px] px-3 py-1 bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-400 text-slate-800 text-[11px] font-medium rounded-lg flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Truck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span>
                  Status pedido{chatOrders.length > 0 ? ` (${chatOrders.length})` : ''}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchRoute('cancelar_pedido')}
                className="min-h-[34px] px-3 py-1 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-400 text-slate-800 text-[11px] font-medium rounded-lg flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
              >
                <Ban className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span>Cancelar/Devolução</span>
              </button>
            </div>

            {/* Attached Order Context Strip (from Pedidos screen) */}
            {liveAttachedOrder && (
              <div className="bg-amber-50/90 border-t border-amber-200 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0 flex items-center gap-2 text-xs text-amber-950">
                  <Package className="w-4 h-4 text-amber-700 shrink-0" />
                  <div className="min-w-0 truncate">
                    <span className="font-semibold">
                      Contexto anexado · Pedido{' '}
                      <span className="font-mono tabular-nums">
                        {liveAttachedOrder.orderCode}
                      </span>
                    </span>
                    <span className="text-amber-800">
                      {' '}
                      · {STAGE_LABEL_MAP[liveAttachedOrder.stage]} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatBRL(liveAttachedOrder.amount)}
                      </span>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedOrderContext(null)}
                  title="Remover contexto do pedido"
                  aria-label="Remover contexto do pedido"
                  className="w-7 h-7 rounded-md hover:bg-amber-200/70 text-amber-900 flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* WhatsApp-style Composer */}
            <form
              onSubmit={handleComposerSubmit}
              className="bg-slate-100/90 border-t border-slate-200 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3 sm:py-2.5 shrink-0"
            >
              <input
                ref={fileInputRef}
                disabled={isUploadingImage}
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => handleFileSelected(e, 'file')}
                className="hidden"
                aria-hidden="true"
              />
              <input
                ref={cameraInputRef}
                disabled={isUploadingImage}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => handleFileSelected(e, 'camera')}
                className="hidden"
                aria-hidden="true"
              />

              {mediaNotice && (
                <div role="alert" className="mb-2 text-sm text-rose-700">{mediaNotice}</div>
              )}
              {isUploadingImage && (
                <div role="status" className="mb-2 text-sm text-slate-600">Preparando e enviando imagem…</div>
              )}
              <div className="flex items-end gap-2">
                <div className="flex-1 flex items-center bg-white border border-slate-200 rounded-full shadow-xs px-2 min-h-[46px] focus-within:ring-2 focus-within:ring-slate-900/20 focus-within:border-slate-400 transition-shadow">
                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={draftText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={
                      liveAttachedOrder
                        ? `Mensagem sobre ${liveAttachedOrder.orderCode}...`
                        : 'Mensagem'
                    }
                    className="flex-1 min-w-0 h-11 py-2.5 px-3 text-[15px] leading-6 bg-transparent border-0 text-slate-900 placeholder:text-slate-400 resize-none overflow-hidden focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={isUploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    title="Anexar foto ou documento"
                    aria-label="Anexar arquivo"
                    className="h-10 w-9 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>

                  {!draftText.trim() && (
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => setShowBrowserCamera(true)}
                      title="Tirar foto com a câmera"
                      aria-label="Abrir câmera"
                      className="h-10 w-9 flex items-center justify-center rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                    >
                      <Camera className="w-5 h-5" />
                    </button>
                  )}
                </div>

                {draftText.trim() ? (
                  <button
                    type="submit"
                    aria-label="Enviar mensagem"
                    className="h-[46px] w-[46px] bg-slate-900 hover:bg-slate-800 active:scale-95 text-white rounded-full transition-all flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleToggleAudioRecording()}
                    title={isRecording ? 'Parar e enviar áudio' : 'Gravar áudio (24h)'}
                    aria-label={isRecording ? 'Parar e enviar áudio' : 'Gravar áudio'}
                    className={`h-[46px] w-[46px] active:scale-95 text-white rounded-full transition-all flex items-center justify-center shrink-0 shadow-xs cursor-pointer ${
                      isRecording
                        ? 'bg-rose-600 hover:bg-rose-700 animate-pulse'
                        : 'bg-slate-900 hover:bg-slate-800'
                    }`}
                  >
                    {isRecording ? (
                      <Square className="w-4 h-4 fill-current" />
                    ) : (
                      <Mic className="w-5 h-5" />
                    )}
                  </button>
                )}
              </div>
              {isRecording && (
                <div className="mt-1.5 px-2 flex items-center gap-2 text-[11px] font-medium text-rose-600">
                  <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse" />
                  <span>
                    Gravando áudio... {Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, '0')} · toque no botão vermelho para enviar
                  </span>
                </div>
              )}
            </form>
          </div>
        )}
      </main>

      {/* Client Login Modal */}
      {showLoginModal && (
        <ClientLoginModal
          initialSession={session}
          entryOrigin={entryOrigin}
          onClose={() => setShowLoginModal(false)}
          onConfirmLogin={(loggedSession, token) => {
            onStartSession(loggedSession, token);
            setShowLoginModal(false);
          }}
        />
      )}

      {/* Logged Client Garage Drawer */}
      {showGarageDrawer && session && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs"
          onClick={() => setShowGarageDrawer(false)}
        >
          <div
            className="w-full max-w-sm h-full bg-white shadow-xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Minha Garagem ({vehicles.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowGarageDrawer(false)}
                aria-label="Fechar garagem"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1">
              <VehicleForm
                title="Adicionar veículo"
                submitLabel="Salvar veículo"
                submitting={savingGarageVehicle}
                onSubmit={handleAddVehicle}
              />

              <div className="space-y-2">
                {vehicles.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum veículo salvo ainda.
                  </p>
                ) : (
                  vehicles.map((v) => {
                    const features = formatVehicleFeatures(v);
                    return (
                      <div
                        key={v.id}
                        className="p-3 border border-slate-200 rounded-xl bg-white flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {v.brand} {v.model}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {v.plate ? `${v.plate} · ` : ''}
                            {v.year}
                            {v.engine ? ` · ${v.engine}` : ''}
                          </div>
                          {features.length > 0 && (
                            <div className="text-[11px] text-slate-600 leading-snug pt-0.5">
                              {features.join(' · ')}
                            </div>
                          )}
                          {v.notes && (
                            <div className="text-[11px] text-slate-500 leading-snug">
                              {v.notes}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void sendMessage(
                              `Quero um orçamento para o veículo ${formatVehicleLabel(v)}.`
                            );
                            setShowGarageDrawer(false);
                          }}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-medium rounded-lg shrink-0 cursor-pointer"
                        >
                          Cotar peça
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {(() => {
        const reviewMsg =
          reviewQuoteMsgId && activeChat
            ? activeChat.messages.find(
                (m) => m.id === reviewQuoteMsgId && Boolean(m.quote)
              )
            : null;
        const reviewQuote = reviewMsg?.quote;
        if (!reviewMsg || !reviewQuote) return null;

        const reviewTotal = reviewQuote.items.reduce(
          (sum, item) => sum + item.qty * item.unitPrice,
          0
        );
        const reviewCar =
          reviewQuote.vehicleLabel?.trim() ||
          (activeChat?.vehicleLabel && activeChat.vehicleLabel !== 'Sem veículo'
            ? activeChat.vehicleLabel.trim()
            : '');

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center sm:p-4">
            <div className="w-full sm:max-w-lg max-h-[90dvh] bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate font-mono tabular-nums">
                      Orçamento {reviewQuote.quoteNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      Revise os itens para confirmar o pedido ou pedir alteração
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewQuoteMsgId(null);
                    setShowQuoteAlterInput(false);
                    setQuoteAlterText('');
                  }}
                  aria-label="Fechar tela do orçamento"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
                {reviewCar && (
                  <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-800">
                    <CarFront className="w-4 h-4 text-amber-600 shrink-0" />
                    <span className="font-semibold">{reviewCar}</span>
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-3.5 py-2 border-b border-slate-100 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    Peças do orçamento ({reviewQuote.items.length})
                  </div>
                  <div className="divide-y divide-slate-100">
                    {reviewQuote.items.map((item) => (
                      <div
                        key={`${reviewQuote.quoteNumber}-${item.code}`}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">
                            {item.description}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono">{item.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.brand}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">Qtd: {item.qty}</span>
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {formatBRL(item.qty * item.unitPrice)}
                          </div>
                          {item.qty > 1 && (
                            <div className="text-[11px] text-slate-500">
                              {formatBRL(item.unitPrice)} un.
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-3.5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      {reviewQuote.validUntil}
                    </span>
                    <div className="text-right">
                      <span className="text-xs text-slate-500 mr-2">Total</span>
                      <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                        {formatBRL(reviewTotal)}
                      </span>
                    </div>
                  </div>
                </div>

                {reviewQuote.notes && (
                  <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 leading-relaxed">
                    {reviewQuote.notes}
                  </p>
                )}

                {showQuoteAlterInput && (
                  <div className="bg-white border border-amber-300 rounded-xl p-3.5 space-y-2.5">
                    <label
                      htmlFor="quote-alter-textarea"
                      className="block text-xs font-semibold text-slate-900"
                    >
                      O que você deseja alterar neste orçamento?
                    </label>
                    <textarea
                      id="quote-alter-textarea"
                      rows={3}
                      value={quoteAlterText}
                      onChange={(e) => setQuoteAlterText(e.target.value)}
                      placeholder="Ex.: trocar a marca da pastilha, alterar quantidade ou incluir mais peças..."
                      className="w-full p-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                      autoFocus
                    />
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-slate-200 bg-white shrink-0 space-y-2">
                {!showQuoteAlterInput ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = reviewMsg.id;
                        setReviewQuoteMsgId(null);
                        setShowQuoteAlterInput(false);
                        setQuoteAlterText('');
                        void handleQuoteAction(targetId, 'aprovado');
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Confirmar e efetuar pedido</span>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQuoteAlterInput(true)}
                        className="min-h-[42px] px-3 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PencilLine className="w-3.5 h-3.5" />
                        <span>Alterar orçamento</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewQuoteMsgId(null);
                          setShowQuoteAlterInput(false);
                          setQuoteAlterText('');
                        }}
                        className="min-h-[42px] px-3 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl transition-colors cursor-pointer"
                      >
                        Voltar ao chat
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuoteAlterInput(false);
                        setQuoteAlterText('');
                      }}
                      className="min-h-[42px] px-3.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-medium rounded-xl cursor-pointer"
                    >
                      Voltar
                    </button>
                    <button
                      type="button"
                      disabled={!quoteAlterText.trim() || submittingQuoteAlter}
                      onClick={() =>
                        void handleSubmitQuoteAlteration(
                          reviewMsg.id,
                          quoteAlterText
                        )
                      }
                      className="flex-1 min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      {submittingQuoteAlter
                        ? 'Enviando...'
                        : 'Enviar alteração ao atendente'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
