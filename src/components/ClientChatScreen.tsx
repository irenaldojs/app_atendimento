import { BrowserCamera } from './BrowserCamera';
import { ChatImage } from './ChatImage';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Ban,
  Camera,
  CarFront,
  CheckCheck,
  FileSpreadsheet,
  Headset,
  HelpCircle,
  LayoutGrid,
  LogIn,
  LogOut,
  MapPin,
  Mic,
  Paperclip,
  Phone,
  Plus,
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
  transitionOrder,
} from '../services/ordersApi';
import {
  BRANCHES,
  formatPhoneDisplay,
  generateUidFromPhone,
  normalizePhone,
} from '../services/storage';
import {
  ChatConversation,
  ChatMessage,
  EntryOrigin,
  OrderRecord,
  QuoteCardData,
  UserSession,
  Vehicle,
} from '../types/chat';
import { compressImageToMax1MB } from '../services/imageOptimization';
import { MAX_IMAGE_BYTES } from '../shared/mediaLimits';
import { ClientLoginModal } from './ClientLoginModal';
import { OrderChatCard } from './OrderChatCard';
import { PaymentCard } from './PaymentCard';
import { QuoteCard } from './QuoteCard';

interface ClientChatScreenProps {
  session: UserSession | null;
  entryOrigin: EntryOrigin;
  onStartSession: (session: UserSession) => void;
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

  // Phone Gate state (for social media / non-WhatsApp links before opening chat)
  const [phoneInput, setPhoneInput] = useState('');
  const [phoneError, setPhoneError] = useState('');

  // Login modal, Route menu & Garage drawer
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRouteMenu, setShowRouteMenu] = useState(false);
  const [showGarageDrawer, setShowGarageDrawer] = useState(false);
  const [newPlate, setNewPlate] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newYear, setNewYear] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mediaNotice, setMediaNotice] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [showBrowserCamera, setShowBrowserCamera] = useState(false);
  const [reopeningQuote, setReopeningQuote] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const routeMenuRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!showRouteMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        routeMenuRef.current &&
        !routeMenuRef.current.contains(e.target as Node)
      ) {
        setShowRouteMenu(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowRouteMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showRouteMenu]);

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

  const handlePhoneGateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = normalizePhone(phoneInput);
    if (digits.length < 10) {
      setPhoneError('Digite um número de telefone com DDD (ex.: 11 98765-4321).');
      return;
    }

    const formatted = formatPhoneDisplay(phoneInput);
    const uid = generateUidFromPhone(formatted);

    onStartSession({
      id: uid,
      uid,
      name: formatted,
      contact: formatted,
      profileType: 'anon',
      isAnonymous: true,
      origin: entryOrigin,
      branch: BRANCHES[0],
      loggedInAt: new Date().toISOString(),
    });
    setPhoneError('');
  };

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

    const clientMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chatId: targetChat.id,
      author: 'client',
      authorName: senderLabel,
      text: clean || `Anexo enviado: ${attachmentLabel}`,
      attachmentLabel,
      audioUrl,
      imageUrl,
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
    const normalized = clean.toLowerCase();
    const isExplicitRoute = EXPLICIT_ROUTE_KEYWORDS.has(normalized);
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
            quoteNumber: chatPatch.approvedQuoteNumber,
            amount: chatPatch.approvedQuoteTotal || 412.9,
            paymentMethod: payMethod,
            paymentStatus: 'pendente',
            stage: 'fechar_pedido',
            source: 'cliente_chat',
            operator: senderLabel,
            note:
              payMethod === 'dinheiro'
                ? 'Pedido fechado em Dinheiro. Aguardando separação, conferência e pendências antes do despacho.'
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
    setShowRouteMenu(false);
    if (!session || !activeChat) return;

    const isClosedReopenable =
      (activeChat.status === 'resolvido' || activeChat.status === 'fechado') &&
      !activeChat.isLocked;
    const hasExistingQuote = activeChat.messages.some((m) => Boolean(m.quote));
    if (isClosedReopenable && route === 'efetuar_pedido' && hasExistingQuote) {
      await handleReopenClosedQuote();
      return;
    }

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

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim()) return;
    const text = draftText;
    setDraftText('');
    void sendMessage(text);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!draftText.trim()) return;
      const text = draftText;
      setDraftText('');
      void sendMessage(text);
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

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !newBrand.trim() || !newModel.trim() || !newYear.trim()) {
      return;
    }
    try {
      const next = await addVehicleOnServer(session.uid, {
        plate: newPlate.trim() ? newPlate.trim().toUpperCase() : undefined,
        brand: newBrand.trim(),
        model: newModel.trim(),
        year: newYear.trim(),
      });
      setVehicles(next);
      setNewPlate('');
      setNewBrand('');
      setNewModel('');
      setNewYear('');
    } catch {
      // ignore transient error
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
  const latestQuoteInChat = activeChat
    ? [...activeChat.messages].reverse().find((m) => Boolean(m.quote))?.quote
    : undefined;
  const isClosedAndReopenable = Boolean(
    activeChat &&
      (activeChat.status === 'resolvido' || activeChat.status === 'fechado') &&
      !activeChat.isLocked
  );

  const orderCardsByMessageId = new Map<string, OrderRecord[]>();
  const unattachedOrders: OrderRecord[] = [];

  if (activeChat && chatOrders.length > 0) {
    for (const ord of chatOrders) {
      const anchorMsgId = findOrderCardMessageId(activeChat.messages, ord.orderCode);
      if (anchorMsgId) {
        const list = orderCardsByMessageId.get(anchorMsgId) ?? [];
        list.push(ord);
        orderCardsByMessageId.set(anchorMsgId, list);
      } else {
        unattachedOrders.push(ord);
      }
    }
  }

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
            <div className="relative shrink-0" ref={routeMenuRef}>
              <button
                type="button"
                onClick={() => setShowRouteMenu((v) => !v)}
                aria-expanded={showRouteMenu}
                aria-haspopup="menu"
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors min-h-[40px] cursor-pointer whitespace-nowrap ${
                  showRouteMenu
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Opções</span>
              </button>

              {showRouteMenu && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-40 py-1.5 overflow-hidden"
                >
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <div className="text-[11px] font-semibold text-slate-900">
                      Trocar fluxo de atendimento
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Seus pedidos abertos ({chatOrders.length}) continuam salvos
                    </div>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSwitchRoute('novo_orcamento')}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-amber-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Novo orçamento</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSwitchRoute('efetuar_pedido')}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Efetuar pedido</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSwitchRoute('status_pedido')}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-sky-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Truck className="w-4 h-4 text-sky-600 shrink-0" />
                    <span className="flex-1">Status do pedido</span>
                    {chatOrders.length > 0 && (
                      <span className="font-mono text-[10px] font-bold text-sky-700 tabular-nums">
                        {chatOrders.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSwitchRoute('cancelar_pedido')}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-800 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Cancelar/Devolução</span>
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSwitchRoute('duvidas')}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-violet-50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-violet-600 shrink-0" />
                    <span>Dúvidas</span>
                  </button>
                </div>
              )}
            </div>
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
        {!session || !activeChat ? (
          <div className="w-full max-w-md mx-auto p-4 sm:p-0">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-amber-700">
                  {ORIGIN_MESSAGE[entryOrigin]}
                </p>
                <h1 className="font-display text-xl font-bold text-slate-900">
                  Informe seu telefone para abrir o chat
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Seu número identifica seu atendimento na memória do servidor e
                  sincroniza ao vivo com a tela do atendente.
                </p>
              </div>

              <form onSubmit={handlePhoneGateSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="gate-phone"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Telefone / WhatsApp (obrigatório)
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="gate-phone"
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        setPhoneError('');
                      }}
                      placeholder="(11) 98765-4321"
                      className="w-full h-12 pl-10 pr-3.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
                      autoFocus
                    />
                  </div>
                </div>

                {phoneError && (
                  <p className="text-xs font-medium text-red-600" role="alert">
                    {phoneError}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full h-12 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Iniciar chat</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500">Já possui cadastro?</span>
                <button
                  type="button"
                  onClick={() => setShowLoginModal(true)}
                  className="font-semibold text-slate-900 hover:underline cursor-pointer"
                >
                  Fazer login com nome e cidade
                </button>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-[11px] font-medium text-slate-500">
                  Simular entrada por link de campanha:
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onSimulateOriginLink('whatsapp')}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 rounded-lg cursor-pointer"
                  >
                    Link do WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => onSimulateOriginLink('instagram')}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-lg cursor-pointer"
                  >
                    Link do Instagram
                  </button>
                </div>
              </div>
            </div>
          </div>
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
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-slate-50/50">
              {activeChat.messages.map((msg, idx) => {
                const prevMsg = activeChat.messages[idx - 1];
                const showDayDivider =
                  !prevMsg ||
                  formatDayLabel(prevMsg.timestamp) !==
                    formatDayLabel(msg.timestamp);
                const isClient = msg.author === 'client';
                const orderCardsForMsg = orderCardsByMessageId.get(msg.id) ?? [];

                return (
                  <React.Fragment key={msg.id}>
                    {showDayDivider && (
                      <div className="flex items-center justify-center py-1.5">
                        <span className="text-[11px] font-medium text-slate-500 px-3 py-1 bg-slate-200/70 rounded-md">
                          {formatDayLabel(msg.timestamp)}
                        </span>
                      </div>
                    )}

                    <div
                      className={`flex flex-col ${
                        isClient ? 'items-end' : 'items-start'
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
                          msg.payment || msg.quote || orderCardsForMsg.length > 0
                            ? 'w-full max-w-[95%] sm:max-w-[85%]'
                            : 'max-w-[88%] sm:max-w-[78%]'
                        } rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                          isClient
                            ? 'bg-slate-900 text-white rounded-br-sm'
                            : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm shadow-xs'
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
                        idx === activeChat.messages.length - 1 &&
                        !typingAuthor && (
                          <div className="mt-2.5 flex flex-wrap gap-2 max-w-[90%]">
                            {msg.quickReplies.map((qr) => (
                              <button
                                key={qr.id}
                                type="button"
                                onClick={() => {
                                  if (qr.value === '__OPEN_REGISTER__') {
                                    setShowLoginModal(true);
                                    return;
                                  }
                                  if (qr.value === '__RESUME_CLOSED_QUOTE__') {
                                    void handleReopenClosedQuote();
                                    return;
                                  }
                                  if (qr.value.startsWith('__APPROVE_QUOTE__:')) {
                                    const qMsgId = qr.value.slice(
                                      '__APPROVE_QUOTE__:'.length
                                    );
                                    void handleQuoteAction(qMsgId, 'aprovado');
                                    return;
                                  }
                                  if (qr.value.startsWith('__FLOW__:')) {
                                    void sendMessage(qr.label, undefined, undefined, undefined, undefined, qr.value);
                                  } else {
                                    void sendMessage(qr.value);
                                  }
                                }}
                                className="min-h-[40px] px-3.5 py-2 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-400 text-slate-800 text-xs font-medium rounded-xl transition-colors cursor-pointer"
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

              {typingAuthor && (
                <div className="flex flex-col items-start" aria-live="polite">
                  <div className="text-[11px] text-slate-500 mb-1 px-1">
                    {typingAuthor} está digitando
                  </div>
                  <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-4 py-3 inline-flex items-center gap-1.5 shadow-xs">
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
                    rows={1}
                    value={draftText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="Mensagem"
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
          onConfirmLogin={(loggedSession) => {
            onStartSession(loggedSession);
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
              <form
                onSubmit={(e) => void handleAddVehicle(e)}
                className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
              >
                <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar veículo</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Placa (opcional)"
                    value={newPlate}
                    onChange={(e) => setNewPlate(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg font-mono uppercase"
                  />
                  <input
                    type="text"
                    placeholder="Ano"
                    value={newYear}
                    onChange={(e) => setNewYear(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg tabular-nums"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Marca"
                    value={newBrand}
                    onChange={(e) => setNewBrand(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Modelo"
                    value={newModel}
                    onChange={(e) => setNewModel(e.target.value)}
                    className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="w-full h-9 bg-slate-900 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Salvar veículo
                </button>
              </form>

              <div className="space-y-2">
                {vehicles.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum veículo salvo ainda.
                  </p>
                ) : (
                  vehicles.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 border border-slate-200 rounded-xl bg-white flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {v.brand} {v.model}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {v.plate ? `${v.plate} · ` : ''}
                          {v.year}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void sendMessage(
                            `Quero um orçamento para o veículo ${v.brand} ${v.model} ${v.year}${v.plate ? ` (${v.plate})` : ''}.`
                          );
                          setShowGarageDrawer(false);
                        }}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-medium rounded-lg shrink-0 cursor-pointer"
                      >
                        Cotar peça
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
