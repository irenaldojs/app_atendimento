import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  BotStage,
  ChatCategory,
  ChatConversation,
  ChatMessage,
  ChatStatus,
  ComplaintStatus,
  EntryOrigin,
  FlowPriority,
  OrderRecord,
  ResolutionReason,
  UserSession,
  Vehicle,
} from '../types/chat';
import { recordAuditLog } from './firebaseAuthService';
import { BRANCHES } from './storage';

export type TypingMap = Record<string, { authorName: string; expiresAt: number }>;

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function sanitizeId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `${prefix}_${Date.now()}`;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function clampStr(val: string | undefined, max: number): string | undefined {
  if (val === undefined) return undefined;
  return val.slice(0, max);
}

const VALID_CATEGORIES: ChatCategory[] = [
  'orcamento',
  'fechar_pedido',
  'pedido',
  'reclamacao',
  'informacoes',
  'cancelamento',
  'geral',
];

const VALID_STATUSES: ChatStatus[] = [
  'bot',
  'aguardando',
  'em_atendimento',
  'aguardando_cliente',
  'aguardando_pagamento',
  'aguardando_interno',
  'resolvido',
  'fechado',
];

const VALID_ORIGINS: EntryOrigin[] = ['whatsapp', 'instagram', 'facebook', 'direto'];
const VALID_PRIORITIES: FlowPriority[] = ['alta', 'normal', 'baixa'];
const VALID_REASONS: ResolutionReason[] = ['convertido', 'perdido', 'expirado', 'concluido'];
const VALID_COMPLAINT_STATUSES: ComplaintStatus[] = ['aberta', 'em_analise', 'resolvida'];

function mapFirestoreMessage(
  id: string,
  data: Record<string, unknown>
): ChatMessage {
  return {
    id,
    chatId: typeof data.chatId === 'string' ? data.chatId : '',
    author:
      data.author === 'client' ||
      data.author === 'bot' ||
      data.author === 'attendant' ||
      data.author === 'system'
        ? data.author
        : 'system',
    authorName: typeof data.authorName === 'string' ? data.authorName : 'Sistema',
    text: typeof data.text === 'string' ? data.text : '',
    timestamp:
      typeof data.timestamp === 'string' && data.timestamp
        ? data.timestamp
        : toIso(data.createdAt),
    visibility:
      data.visibility === 'attendant_only' ? 'attendant_only' : 'all',
    attachmentLabel:
      typeof data.attachmentLabel === 'string'
        ? data.attachmentLabel
        : undefined,
    audioUrl: typeof data.audioUrl === 'string' ? data.audioUrl : undefined,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    orderCardCode:
      typeof data.orderCardCode === 'string' ? data.orderCardCode : undefined,
    quickReplies: Array.isArray(data.quickReplies)
      ? (data.quickReplies as ChatMessage['quickReplies'])
      : undefined,
    quote:
      data.quote && typeof data.quote === 'object'
        ? (data.quote as ChatMessage['quote'])
        : undefined,
    payment:
      data.payment && typeof data.payment === 'object'
        ? (data.payment as ChatMessage['payment'])
        : undefined,
  };
}

function mapFirestoreChat(
  id: string,
  data: Record<string, unknown>,
  messages: ChatMessage[] = []
): ChatConversation {
  const clientUid = typeof data.clientUid === 'string' ? data.clientUid : '';
  return {
    id,
    uid: clientUid,
    title: typeof data.title === 'string' ? data.title : 'Atendimento',
    customerName:
      typeof data.customerName === 'string' ? data.customerName : undefined,
    customerPhone:
      typeof data.customerPhone === 'string' ? data.customerPhone : undefined,
    customerDocument:
      typeof data.customerDocument === 'string'
        ? data.customerDocument
        : undefined,
    companyName:
      typeof data.companyName === 'string' ? data.companyName : undefined,
    billedOrdersEnabled: Boolean(data.billedOrdersEnabled),
    origin: VALID_ORIGINS.includes(data.origin as EntryOrigin)
      ? (data.origin as EntryOrigin)
      : 'direto',
    category: VALID_CATEGORIES.includes(data.category as ChatCategory)
      ? (data.category as ChatCategory)
      : 'geral',
    status: VALID_STATUSES.includes(data.status as ChatStatus)
      ? (data.status as ChatStatus)
      : 'bot',
    priority: VALID_PRIORITIES.includes(data.priority as FlowPriority)
      ? (data.priority as FlowPriority)
      : 'normal',
    resolutionReason: VALID_REASONS.includes(
      data.resolutionReason as ResolutionReason
    )
      ? (data.resolutionReason as ResolutionReason)
      : undefined,
    waitingSince:
      typeof data.waitingClientSince === 'string'
        ? data.waitingClientSince
        : undefined,
    closedAt: typeof data.closedAt === 'string' ? data.closedAt : undefined,
    isLocked: Boolean(data.isLocked),
    branch: typeof data.branch === 'string' ? data.branch : BRANCHES[0],
    vehicleId: typeof data.vehicleId === 'string' ? data.vehicleId : undefined,
    vehicleLabel:
      typeof data.vehicleLabel === 'string' ? data.vehicleLabel : undefined,
    orderCode: typeof data.orderCode === 'string' ? data.orderCode : undefined,
    botStage: (typeof data.botStage === 'string'
      ? data.botStage
      : 'menu') as BotStage,
    unreadCount:
      typeof data.unreadForAttendant === 'number' ? data.unreadForAttendant : 0,
    lastMessagePreview:
      typeof data.lastMessagePreview === 'string'
        ? data.lastMessagePreview
        : undefined,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    assignedAttendant:
      typeof data.assignedAttendantName === 'string'
        ? data.assignedAttendantName
        : undefined,
    assignedAttendantUid:
      typeof data.assignedAttendantUid === 'string'
        ? data.assignedAttendantUid
        : undefined,
    complaintStatus: VALID_COMPLAINT_STATUSES.includes(
      data.complaintStatus as ComplaintStatus
    )
      ? (data.complaintStatus as ComplaintStatus)
      : undefined,
    complaintAdminNote:
      typeof data.complaintAdminNote === 'string'
        ? data.complaintAdminNote
        : undefined,
    complaintUpdatedBy:
      typeof data.complaintUpdatedBy === 'string'
        ? data.complaintUpdatedBy
        : undefined,
    messages,
  };
}

function serializeChatPatch(
  patch: Partial<ChatConversation>,
  isStaffActor = false
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (patch.title !== undefined && patch.title.trim()) {
    out.title = patch.title.trim().slice(0, 140);
  }
  if (patch.branch !== undefined && patch.branch.trim()) {
    out.branch = patch.branch.trim().slice(0, 80);
  }
  if (patch.category && VALID_CATEGORIES.includes(patch.category)) {
    out.category = patch.category;
    if (
      (patch.category === 'reclamacao' || patch.category === 'cancelamento') &&
      !patch.complaintStatus
    ) {
      out.complaintStatus = 'aberta';
    }
  }
  if (patch.status && VALID_STATUSES.includes(patch.status)) {
    out.status = patch.status;
  }
  if (patch.botStage !== undefined && patch.botStage.trim()) {
    out.botStage = patch.botStage.slice(0, 60);
  }
  if (patch.customerName !== undefined) {
    out.customerName = clampStr(patch.customerName, 120);
  }
  if (patch.customerPhone !== undefined) {
    out.customerPhone = clampStr(patch.customerPhone, 32);
  }
  if (patch.customerDocument !== undefined) {
    out.customerDocument = clampStr(patch.customerDocument, 24);
  }
  if (patch.companyName !== undefined) {
    out.companyName = clampStr(patch.companyName, 140);
  }
  if (patch.vehicleId !== undefined) {
    out.vehicleId = clampStr(patch.vehicleId, 128);
  }
  if (patch.vehicleLabel !== undefined) {
    out.vehicleLabel = clampStr(patch.vehicleLabel, 240);
  }
  if (patch.orderCode !== undefined) {
    out.orderCode = clampStr(patch.orderCode, 40);
  }
  if (patch.priority && VALID_PRIORITIES.includes(patch.priority)) {
    out.priority = patch.priority;
  }
  if (typeof patch.unreadCount === 'number') {
    out.unreadForAttendant = Math.max(0, patch.unreadCount);
  }
  if (patch.lastMessagePreview !== undefined) {
    out.lastMessagePreview = clampStr(patch.lastMessagePreview, 300);
  }
  if (
    patch.complaintStatus &&
    VALID_COMPLAINT_STATUSES.includes(patch.complaintStatus)
  ) {
    out.complaintStatus = patch.complaintStatus;
  }

  // Staff-only mutable fields in firestore.rules
  if (isStaffActor) {
    if (patch.billedOrdersEnabled !== undefined) {
      out.billedOrdersEnabled = Boolean(patch.billedOrdersEnabled);
    }
    if (patch.assignedAttendant !== undefined) {
      out.assignedAttendantName = clampStr(patch.assignedAttendant, 120);
    }
    if (patch.assignedAttendantUid !== undefined) {
      out.assignedAttendantUid = clampStr(patch.assignedAttendantUid, 128);
    }
    if (patch.waitingSince !== undefined) {
      out.waitingClientSince = clampStr(patch.waitingSince, 40);
    }
    if (patch.isLocked !== undefined) {
      out.isLocked = Boolean(patch.isLocked);
    }
    if (
      patch.resolutionReason &&
      VALID_REASONS.includes(patch.resolutionReason)
    ) {
      out.resolutionReason = patch.resolutionReason;
    }
    if (patch.closedAt !== undefined) {
      out.closedAt = clampStr(patch.closedAt, 40);
    }
    if (patch.complaintAdminNote !== undefined) {
      out.complaintAdminNote = clampStr(patch.complaintAdminNote, 600);
    }
    if (patch.complaintUpdatedBy !== undefined) {
      out.complaintUpdatedBy = clampStr(patch.complaintUpdatedBy, 120);
    }
  }

  return stripUndefined(out);
}

function serializeMessageCreate(
  chatId: string,
  message: ChatMessage,
  authorUid: string
): Record<string, unknown> {
  const safeId = sanitizeId(message.id || `msg_${Date.now()}`, 'msg');
  const visibility: 'all' | 'attendant_only' =
    message.visibility === 'attendant_only' ? 'attendant_only' : 'all';

  return stripUndefined({
    id: safeId,
    chatId,
    author: message.author,
    authorUid,
    authorName: (message.authorName || 'Usuário').slice(0, 120),
    text: (message.text || '').slice(0, 4000),
    visibility,
    attachmentLabel: clampStr(message.attachmentLabel, 200),
    audioUrl: clampStr(message.audioUrl, 1000),
    imageUrl: clampStr(message.imageUrl, 1000),
    orderCardCode: clampStr(message.orderCardCode, 40),
    quickReplies: Array.isArray(message.quickReplies)
      ? message.quickReplies.slice(0, 16)
      : undefined,
    quote: message.quote ? { ...message.quote } : undefined,
    payment: message.payment ? { ...message.payment } : undefined,
    timestamp: (message.timestamp || new Date().toISOString()).slice(0, 40),
    createdAt: serverTimestamp(),
  });
}

async function loadMessagesForChat(
  chatId: string,
  isStaff: boolean
): Promise<ChatMessage[]> {
  const path = `chats/${chatId}/messages`;
  try {
    const colRef = collection(db, 'chats', chatId, 'messages');
    const q = isStaff
      ? query(colRef, orderBy('createdAt', 'asc'), limit(120))
      : query(
          colRef,
          where('visibility', '==', 'all'),
          limit(120)
        );
    const snap = await getDocs(q);
    const list = snap.docs.map((d) =>
      mapFirestoreMessage(d.id, d.data() as Record<string, unknown>)
    );
    list.sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchChats(uid?: string): Promise<{
  chats: ChatConversation[];
  typing: TypingMap;
}> {
  const current = auth.currentUser;
  if (!current) return { chats: [], typing: {} };

  const path = 'chats';
  const isStaffQuery = !uid;
  try {
    const colRef = collection(db, 'chats');
    const q = uid
      ? query(colRef, where('clientUid', '==', uid), limit(30))
      : query(colRef, orderBy('updatedAt', 'desc'), limit(80));
    const snap = await getDocs(q);

    const chats = await Promise.all(
      snap.docs.map(async (d) => {
        const msgs = await loadMessagesForChat(d.id, isStaffQuery);
        return mapFirestoreChat(
          d.id,
          d.data() as Record<string, unknown>,
          msgs
        );
      })
    );

    chats.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    return { chats, typing: {} };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeChatMessages(
  chatId: string,
  isStaff: boolean,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  const colRef = collection(db, 'chats', chatId, 'messages');
  const q = isStaff
    ? query(colRef, orderBy('createdAt', 'asc'), limit(120))
    : query(colRef, where('visibility', '==', 'all'), limit(120));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) =>
          mapFirestoreMessage(d.id, d.data() as Record<string, unknown>)
        )
        .sort(
          (a, b) =>
            new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
        );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `chats/${chatId}/messages`);
    }
  );
}

export async function fetchChatById(
  chatId: string,
  isStaff = false
): Promise<ChatConversation | null> {
  const path = `chats/${chatId}`;
  try {
    const snap = await getDoc(doc(db, 'chats', chatId));
    if (!snap.exists()) return null;
    const msgs = await loadMessagesForChat(chatId, isStaff);
    return mapFirestoreChat(
      snap.id,
      snap.data() as Record<string, unknown>,
      msgs
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeChatDoc(
  chatId: string,
  onData: (chat: ChatConversation) => void
): Unsubscribe {
  const ref = doc(db, 'chats', chatId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      onData(mapFirestoreChat(snap.id, snap.data() as Record<string, unknown>, []));
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `chats/${chatId}`);
    }
  );
}

export function subscribeStaffChats(
  onData: (chats: ChatConversation[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'chats'),
    orderBy('updatedAt', 'desc'),
    limit(80)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapFirestoreChat(d.id, d.data() as Record<string, unknown>, [])
      );
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'chats');
    }
  );
}

export async function findOrCreateChat(
  session: UserSession
): Promise<{ chat: ChatConversation; created: boolean }> {
  const current = auth.currentUser;
  const ownerUid = current?.uid || session.uid;
  const path = 'chats';

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'chats'), where('clientUid', '==', ownerUid), limit(15))
    );

    if (!existingSnap.empty) {
      const sorted = [...existingSnap.docs].sort((a, b) => {
        const aTime = toIso(a.data().updatedAt);
        const bTime = toIso(b.data().updatedAt);
        return new Date(bTime).getTime() - new Date(aTime).getTime();
      });
      const latest = sorted[0];
      const msgs = await loadMessagesForChat(latest.id, false);
      return {
        chat: mapFirestoreChat(
          latest.id,
          latest.data() as Record<string, unknown>,
          msgs
        ),
        created: false,
      };
    }

    const chatId = sanitizeId(`chat_${ownerUid}_${Date.now()}`, 'chat');
    const title = (
      session.companyName ||
      session.name ||
      session.contact ||
      'Novo Atendimento'
    ).slice(0, 140);

    const welcomeMsgId = sanitizeId(`msg_welcome_${Date.now()}`, 'msg');
    const welcomeText = `Olá, ${session.name || 'cliente'}! Sou o assistente da RotaPeças (${session.branch || BRANCHES[0]}). Como posso ajudar você hoje?`;
    const welcomeMsg: ChatMessage = {
      id: welcomeMsgId,
      chatId,
      author: 'bot',
      authorName: 'Assistente RotaPeças',
      text: welcomeText,
      timestamp: new Date().toISOString(),
      visibility: 'all',
      quickReplies: [
        { id: 'qr-orc', label: 'Solicitar orçamento', value: 'Solicitar orçamento' },
        { id: 'qr-ped', label: 'Efetuar pedido', value: 'Efetuar pedido' },
        { id: 'qr-st', label: 'Status de pedido', value: 'Status de pedido' },
        { id: 'qr-hum', label: 'Falar com atendente', value: 'Falar com atendente' },
      ],
    };

    const chatDoc = stripUndefined({
      id: chatId,
      clientUid: ownerUid,
      title,
      branch: (session.branch || BRANCHES[0]).slice(0, 80),
      category: 'geral' as const,
      status: 'bot' as const,
      botStage: 'menu',
      origin: VALID_ORIGINS.includes(session.origin) ? session.origin : 'direto',
      customerName: clampStr(session.name, 120),
      customerPhone: clampStr(session.contact, 32),
      customerDocument: clampStr(session.document, 24),
      companyName: clampStr(session.companyName, 140),
      billedOrdersEnabled: Boolean(session.billedOrdersEnabled),
      priority: 'normal' as const,
      unreadForAttendant: 0,
      unreadForClient: 0,
      lastMessagePreview: welcomeText.slice(0, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'chats', chatId), chatDoc);
    await setDoc(
      doc(db, 'chats', chatId, 'messages', welcomeMsgId),
      serializeMessageCreate(chatId, welcomeMsg, ownerUid)
    );

    const createdSnap = await getDoc(doc(db, 'chats', chatId));
    return {
      chat: mapFirestoreChat(
        chatId,
        (createdSnap.data() || chatDoc) as Record<string, unknown>,
        [welcomeMsg]
      ),
      created: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function patchChat(
  chatId: string,
  patch: Partial<ChatConversation>
): Promise<ChatConversation> {
  const path = `chats/${chatId}`;
  try {
    const snapBefore = await getDoc(doc(db, 'chats', chatId));
    const currentUid = auth.currentUser?.uid;
    const isStaffActor =
      !snapBefore.exists() || snapBefore.data()?.clientUid !== currentUid;

    const serialized = serializeChatPatch(patch, isStaffActor);
    await updateDoc(doc(db, 'chats', chatId), serialized);

    const updatedSnap = await getDoc(doc(db, 'chats', chatId));
    const msgs = await loadMessagesForChat(chatId, isStaffActor);
    return mapFirestoreChat(
      chatId,
      (updatedSnap.data() || {}) as Record<string, unknown>,
      msgs
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendChatMessage(
  chatId: string,
  message: ChatMessage,
  chatPatch?: Partial<ChatConversation>,
  incrementUnread?: boolean,
  _reopenIntent?: 'resume_quote' | 'new_contact'
): Promise<{
  chat: ChatConversation;
  message: ChatMessage;
  reopenedTo?: 'fila' | 'abertas';
}> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Usuário não autenticado para enviar mensagem.');
  }

  const safeMsgId = sanitizeId(
    message.id || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'msg'
  );
  const normalizedMsg: ChatMessage = {
    ...message,
    id: safeMsgId,
    chatId,
    timestamp: message.timestamp || new Date().toISOString(),
    visibility: message.visibility === 'attendant_only' ? 'attendant_only' : 'all',
  };

  const msgPath = `chats/${chatId}/messages/${safeMsgId}`;
  try {
    const chatRef = doc(db, 'chats', chatId);
    const chatSnap = await getDoc(chatRef);
    const existingData = (chatSnap.data() || {}) as Record<string, unknown>;
    const isStaffActor = existingData.clientUid !== current.uid;

    await setDoc(
      doc(db, 'chats', chatId, 'messages', safeMsgId),
      serializeMessageCreate(chatId, normalizedMsg, current.uid)
    );

    const nextUnread = incrementUnread
      ? (typeof existingData.unreadForAttendant === 'number'
          ? existingData.unreadForAttendant
          : 0) + 1
      : chatPatch?.unreadCount;

    const preview =
      normalizedMsg.visibility === 'all' && normalizedMsg.text
        ? normalizedMsg.text.slice(0, 300)
        : undefined;

    const mergedPatch: Partial<ChatConversation> = {
      ...chatPatch,
      ...(nextUnread !== undefined ? { unreadCount: nextUnread } : {}),
      ...(preview ? { lastMessagePreview: preview } : {}),
    };

    const serializedPatch = serializeChatPatch(mergedPatch, isStaffActor);
    await updateDoc(chatRef, serializedPatch);

    const updatedSnap = await getDoc(chatRef);
    const msgs = await loadMessagesForChat(chatId, isStaffActor);
    return {
      chat: mapFirestoreChat(
        chatId,
        (updatedSnap.data() || {}) as Record<string, unknown>,
        msgs
      ),
      message: normalizedMsg,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, msgPath);
  }
}

export async function patchChatMessage(
  chatId: string,
  messageId: string,
  messagePatch: Partial<ChatMessage>,
  chatPatch?: Partial<ChatConversation>
): Promise<{ chat: ChatConversation; message?: ChatMessage }> {
  const path = `chats/${chatId}/messages/${messageId}`;
  try {
    const current = auth.currentUser;
    const chatRef = doc(db, 'chats', chatId);
    const chatSnap = await getDoc(chatRef);
    const isStaffActor = chatSnap.data()?.clientUid !== current?.uid;

    const msgUpdate = stripUndefined({
      text: isStaffActor ? clampStr(messagePatch.text, 4000) : undefined,
      quote: messagePatch.quote ? { ...messagePatch.quote } : undefined,
      payment: messagePatch.payment ? { ...messagePatch.payment } : undefined,
      orderCardCode: clampStr(messagePatch.orderCardCode, 40),
      quickReplies:
        isStaffActor && Array.isArray(messagePatch.quickReplies)
          ? messagePatch.quickReplies.slice(0, 16)
          : undefined,
      visibility:
        isStaffActor && messagePatch.visibility
          ? messagePatch.visibility === 'attendant_only'
            ? 'attendant_only'
            : 'all'
          : undefined,
    });

    if (Object.keys(msgUpdate).length > 0) {
      await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), msgUpdate);
    }

    if (chatPatch && Object.keys(chatPatch).length > 0) {
      await updateDoc(chatRef, serializeChatPatch(chatPatch, isStaffActor));
    }

    const updatedSnap = await getDoc(chatRef);
    const msgs = await loadMessagesForChat(chatId, isStaffActor);
    const updatedMsg = msgs.find((m) => m.id === messageId);
    return {
      chat: mapFirestoreChat(
        chatId,
        (updatedSnap.data() || {}) as Record<string, unknown>,
        msgs
      ),
      message: updatedMsg,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChatOnServer(chatId: string): Promise<void> {
  const path = `chats/${chatId}`;
  try {
    await deleteDoc(doc(db, 'chats', chatId));
    await recordAuditLog({
      category: 'atendimento',
      severity: 'warning',
      action: 'Atendimento removido',
      target: chatId,
      details: `Conversa ${chatId} removida da fila.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllServerData(): Promise<{
  chats: ChatConversation[];
  orders: OrderRecord[];
}> {
  return { chats: [], orders: [] };
}

export async function resetAllServerData(): Promise<{
  chats: ChatConversation[];
  orders: OrderRecord[];
}> {
  const res = await fetchChats();
  return { chats: res.chats, orders: [] };
}

export async function sendTypingStatus(
  _chatId: string,
  _authorName: string | null
): Promise<void> {
  // No-op on Firestore to avoid burning write quota on keystrokes
}

export async function fetchVehicles(uid: string): Promise<Vehicle[]> {
  if (!uid) return [];
  const path = `users/${uid}/vehicles`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'vehicles'), limit(30))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        plate: typeof data.plate === 'string' ? data.plate : undefined,
        brand: typeof data.brand === 'string' ? data.brand : 'Veículo',
        model: typeof data.model === 'string' ? data.model : '',
        year: typeof data.year === 'string' ? data.year : '',
        engine: typeof data.engine === 'string' ? data.engine : undefined,
        notes: typeof data.notes === 'string' ? data.notes : undefined,
        hasAirConditioning: Boolean(data.hasAirConditioning),
        steering: data.steering as Vehicle['steering'],
        transmission: data.transmission as Vehicle['transmission'],
        hasAbs: Boolean(data.hasAbs),
        doors: data.doors === 2 || data.doors === 4 ? data.doors : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addVehicleOnServer(
  uid: string,
  vehicle: Omit<Vehicle, 'id'>
): Promise<Vehicle[]> {
  const vehicleId = sanitizeId(`veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, 'veh');
  const path = `users/${uid}/vehicles/${vehicleId}`;

  const payload = stripUndefined({
    ownerUid: uid,
    plate: clampStr(vehicle.plate, 16),
    brand: (vehicle.brand || 'Veículo').trim().slice(0, 60),
    model: (vehicle.model || '').trim().slice(0, 80),
    year: (vehicle.year || '2020').trim().slice(0, 10),
    engine: clampStr(vehicle.engine, 60),
    notes: clampStr(vehicle.notes, 300),
    hasAirConditioning: vehicle.hasAirConditioning ? true : undefined,
    steering: vehicle.steering,
    transmission: vehicle.transmission,
    hasAbs: vehicle.hasAbs ? true : undefined,
    doors: vehicle.doors === 2 || vehicle.doors === 4 ? vehicle.doors : undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'users', uid, 'vehicles', vehicleId), payload);
    return await fetchVehicles(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteVehicleOnServer(
  uid: string,
  vehicleId: string
): Promise<Vehicle[]> {
  const path = `users/${uid}/vehicles/${vehicleId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'vehicles', vehicleId));
    return await fetchVehicles(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function convertQuoteChatToOrder(
  chatId: string,
  operator?: string
): Promise<{ closedQuoteChat: ChatConversation; orderChat: ChatConversation }> {
  const updated = await patchChat(chatId, {
    category: 'fechar_pedido',
    status: 'em_atendimento',
    assignedAttendant: operator,
    resolutionReason: 'convertido',
  });
  await recordAuditLog({
    category: 'atendimento',
    severity: 'info',
    action: 'Orçamento convertido em pedido',
    target: chatId,
    details: `Conversão realizada por ${operator || 'atendente'}.`,
    actorName: operator,
  });
  return { closedQuoteChat: updated, orderChat: updated };
}

export async function openComplaintChat(
  chatId: string,
  payload?: { orderCode?: string; reason?: string; operator?: string }
): Promise<{ sourceChat: ChatConversation; complaintChat: ChatConversation }> {
  const updated = await patchChat(chatId, {
    category: 'reclamacao',
    status: 'aguardando',
    priority: 'alta',
    complaintStatus: 'aberta',
    orderCode: payload?.orderCode,
  });
  await recordAuditLog({
    category: 'reclamacao',
    severity: 'critical',
    action: 'Reclamação / Garantia aberta',
    target: payload?.orderCode || chatId,
    details: payload?.reason || 'Atendimento encaminhado como reclamação prioritária.',
    actorName: payload?.operator,
  });
  return { sourceChat: updated, complaintChat: updated };
}

export async function resolveChatWithReason(
  chatId: string,
  reason: ResolutionReason,
  note?: string
): Promise<ChatConversation> {
  const closedAt = new Date().toISOString();
  const updated = await patchChat(chatId, {
    status: 'resolvido',
    resolutionReason: reason,
    closedAt,
    isLocked: reason === 'convertido',
  });
  await recordAuditLog({
    category: 'atendimento',
    severity: 'info',
    action: `Atendimento encerrado (${reason})`,
    target: chatId,
    details: note || `Chat ${chatId} finalizado com motivo: ${reason}.`,
  });
  return updated;
}

export async function expireWaitingChatNow(
  chatId: string
): Promise<ChatConversation> {
  return resolveChatWithReason(
    chatId,
    'expirado',
    'Encerrado por tempo de espera do cliente.'
  );
}

export async function reopenClosedChat(
  chatId: string,
  intent: 'resume_quote' | 'new_contact',
  senderName?: string
): Promise<ChatConversation> {
  const updated = await patchChat(chatId, {
    status: intent === 'resume_quote' ? 'em_atendimento' : 'aguardando',
    isLocked: false,
  });
  await recordAuditLog({
    category: 'atendimento',
    severity: 'info',
    action: 'Atendimento reaberto',
    target: chatId,
    details: `Reaberto (${intent}) por ${senderName || 'usuário'}.`,
    actorName: senderName,
  });
  return updated;
}
