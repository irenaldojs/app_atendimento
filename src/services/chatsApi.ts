import {
  ChatConversation,
  ChatMessage,
  OrderRecord,
  ResolutionReason,
  UserSession,
  Vehicle,
} from '../types/chat';

export type TypingMap = Record<string, { authorName: string; expiresAt: number }>;

export async function fetchChats(uid?: string): Promise<{
  chats: ChatConversation[];
  typing: TypingMap;
}> {
  try {
    const url = uid
      ? `/api/chats?uid=${encodeURIComponent(uid)}`
      : '/api/chats';
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return { chats: [], typing: {} };
    const data = (await res.json()) as {
      chats?: ChatConversation[];
      typing?: TypingMap;
    };
    return {
      chats: Array.isArray(data.chats) ? data.chats : [],
      typing: data.typing ?? {},
    };
  } catch {
    return { chats: [], typing: {} };
  }
}

export async function findOrCreateChat(
  session: UserSession
): Promise<{ chat: ChatConversation; created: boolean }> {
  const res = await fetch('/api/chats/find-or-create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session }),
  });
  if (!res.ok) {
    throw new Error('Falha ao abrir conversa no servidor.');
  }
  return (await res.json()) as { chat: ChatConversation; created: boolean };
}

export async function patchChat(
  chatId: string,
  patch: Partial<ChatConversation>
): Promise<ChatConversation> {
  const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    throw new Error('Falha ao atualizar conversa no servidor.');
  }
  const data = (await res.json()) as { chat: ChatConversation };
  return data.chat;
}

export async function appendChatMessage(
  chatId: string,
  message: ChatMessage,
  chatPatch?: Partial<ChatConversation>,
  incrementUnread?: boolean,
  reopenIntent?: 'resume_quote' | 'new_contact'
): Promise<{
  chat: ChatConversation;
  message: ChatMessage;
  reopenedTo?: 'fila' | 'abertas';
}> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/messages`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, chatPatch, incrementUnread, reopenIntent }),
    }
  );
  if (!res.ok) {
    throw new Error('Falha ao enviar mensagem ao servidor.');
  }
  return (await res.json()) as {
    chat: ChatConversation;
    message: ChatMessage;
    reopenedTo?: 'fila' | 'abertas';
  };
}

export async function patchChatMessage(
  chatId: string,
  messageId: string,
  messagePatch: Partial<ChatMessage>,
  chatPatch?: Partial<ChatConversation>
): Promise<{ chat: ChatConversation; message?: ChatMessage }> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messagePatch, chatPatch }),
    }
  );
  if (!res.ok) {
    throw new Error('Falha ao atualizar mensagem no servidor.');
  }
  return (await res.json()) as {
    chat: ChatConversation;
    message?: ChatMessage;
  };
}

export async function deleteChatOnServer(chatId: string): Promise<void> {
  await fetch(`/api/chats/${encodeURIComponent(chatId)}`, {
    method: 'DELETE',
  });
}

export async function clearAllServerData(): Promise<{
  chats: ChatConversation[];
  orders: OrderRecord[];
}> {
  const res = await fetch('/api/chats/clear', { method: 'POST' });
  if (!res.ok) {
    return { chats: [], orders: [] };
  }
  return (await res.json()) as {
    chats: ChatConversation[];
    orders: OrderRecord[];
  };
}

export async function resetAllServerData(): Promise<{
  chats: ChatConversation[];
  orders: OrderRecord[];
}> {
  const res = await fetch('/api/chats/reset', { method: 'POST' });
  if (!res.ok) {
    return { chats: [], orders: [] };
  }
  return (await res.json()) as {
    chats: ChatConversation[];
    orders: OrderRecord[];
  };
}

export async function sendTypingStatus(
  chatId: string,
  authorName: string | null
): Promise<void> {
  try {
    await fetch(`/api/chats/${encodeURIComponent(chatId)}/typing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authorName }),
    });
  } catch {
    // ignore transient typing indicator errors
  }
}

export async function fetchVehicles(uid: string): Promise<Vehicle[]> {
  try {
    const res = await fetch(`/api/vehicles/${encodeURIComponent(uid)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { vehicles?: Vehicle[] };
    return Array.isArray(data.vehicles) ? data.vehicles : [];
  } catch {
    return [];
  }
}

export async function addVehicleOnServer(
  uid: string,
  vehicle: Omit<Vehicle, 'id'>
): Promise<Vehicle[]> {
  const res = await fetch(`/api/vehicles/${encodeURIComponent(uid)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(vehicle),
  });
  if (!res.ok) {
    throw new Error('Falha ao salvar veículo no servidor.');
  }
  const data = (await res.json()) as { vehicles: Vehicle[] };
  return data.vehicles;
}

export async function convertQuoteChatToOrder(
  chatId: string,
  operator?: string
): Promise<{ closedQuoteChat: ChatConversation; orderChat: ChatConversation }> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/convert-to-order`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator }),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao converter orçamento em pedido.');
  }
  return (await res.json()) as {
    closedQuoteChat: ChatConversation;
    orderChat: ChatConversation;
  };
}

export async function openComplaintChat(
  chatId: string,
  payload?: { orderCode?: string; reason?: string; operator?: string }
): Promise<{ sourceChat: ChatConversation; complaintChat: ChatConversation }> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/open-complaint`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao abrir reclamação/garantia.');
  }
  return (await res.json()) as {
    sourceChat: ChatConversation;
    complaintChat: ChatConversation;
  };
}

export async function resolveChatWithReason(
  chatId: string,
  reason: ResolutionReason,
  note?: string
): Promise<ChatConversation> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/resolve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason, note }),
    }
  );
  if (!res.ok) {
    throw new Error('Falha ao encerrar atendimento.');
  }
  const data = (await res.json()) as { chat: ChatConversation };
  return data.chat;
}

export async function expireWaitingChatNow(
  chatId: string
): Promise<ChatConversation> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/expire-timeout`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao encerrar atendimento por tempo de espera.');
  }
  const data = (await res.json()) as { chat: ChatConversation };
  return data.chat;
}

export async function reopenClosedChat(
  chatId: string,
  intent: 'resume_quote' | 'new_contact',
  senderName?: string
): Promise<ChatConversation> {
  const res = await fetch(
    `/api/chats/${encodeURIComponent(chatId)}/reopen`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent, senderName }),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Falha ao reabrir atendimento.');
  }
  const data = (await res.json()) as { chat: ChatConversation };
  return data.chat;
}
