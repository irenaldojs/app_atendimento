import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AuditLogEntry,
  ChatConversation,
  ChatMessage,
  ComplaintStatus,
  FirebaseRole,
  OrderRecord,
} from '../types/chat';
import {
  fetchChats,
  fetchVehicles,
  patchChat,
} from './chatsApi';
import {
  FirebaseUserProfile,
  mapDocToProfile,
  recordAuditLog,
} from './firebaseAuthService';
import { fetchOrders } from './ordersApi';

export interface AdminDashboardSnapshot {
  users: FirebaseUserProfile[];
  chats: ChatConversation[];
  orders: OrderRecord[];
  logs: AuditLogEntry[];
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export async function fetchAllUsersForAdmin(): Promise<FirebaseUserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(200)));
    return snap.docs
      .map((d) => mapDocToProfile(d.id, d.data() as Record<string, unknown>))
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAuditLogsForAdmin(): Promise<AuditLogEntry[]> {
  const path = 'auditLogs';
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        category: (data.category as AuditLogEntry['category']) || 'atendimento',
        severity: (data.severity as AuditLogEntry['severity']) || 'info',
        actorUid: typeof data.actorUid === 'string' ? data.actorUid : '',
        actorName:
          typeof data.actorName === 'string' ? data.actorName : 'Sistema',
        action: typeof data.action === 'string' ? data.action : '',
        target: typeof data.target === 'string' ? data.target : '',
        details: typeof data.details === 'string' ? data.details : '',
        createdAt: toIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAdminDashboardSnapshot(): Promise<AdminDashboardSnapshot> {
  const [users, chatsRes, orders, logs] = await Promise.all([
    fetchAllUsersForAdmin(),
    fetchChats(),
    fetchOrders(),
    fetchAuditLogsForAdmin(),
  ]);

  return {
    users,
    chats: chatsRes.chats,
    orders,
    logs,
  };
}

export async function updateUserByAdmin(
  uid: string,
  patch: {
    name?: string;
    email?: string;
    role?: FirebaseRole;
    active?: boolean;
    branch?: string;
    accountType?: 'b2c' | 'b2b';
    phone?: string;
    document?: string;
    documentType?: 'cpf' | 'cnpj';
    city?: string;
    address?: string;
    companyName?: string;
    billedOrdersEnabled?: boolean;
    adminNotes?: string;
  },
  adminName: string
): Promise<void> {
  const path = `users/${uid}`;
  const cleanPatch = stripUndefined({
    name: patch.name?.trim().slice(0, 120),
    email: patch.email?.trim().toLowerCase().slice(0, 160),
    role: patch.role,
    active: patch.active,
    branch: patch.branch?.trim().slice(0, 80),
    accountType: patch.accountType,
    phone: patch.phone?.trim().slice(0, 32),
    document: patch.document?.trim().slice(0, 24),
    documentType: patch.documentType,
    city: patch.city?.trim().slice(0, 100),
    address: patch.address?.trim().slice(0, 240),
    companyName: patch.companyName?.trim().slice(0, 140),
    billedOrdersEnabled: patch.billedOrdersEnabled,
    adminNotes: patch.adminNotes?.trim().slice(0, 500),
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'users', uid), cleanPatch);
    await recordAuditLog({
      category: patch.role === 'attendant' ? 'atendente' : 'cliente',
      severity: patch.active === false ? 'warning' : 'info',
      action:
        patch.active === false
          ? 'Conta desativada pelo administrador'
          : patch.active === true
          ? 'Conta ativada / atualizada'
          : 'Cadastro atualizado pelo administrador',
      target: patch.email || patch.name || uid,
      details: `Campos atualizados por ${adminName}: ${Object.keys(cleanPatch)
        .filter((k) => k !== 'updatedAt')
        .join(', ')}.`,
      actorName: adminName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserProfileByAdmin(
  uid: string,
  targetLabel: string,
  adminName: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
    await recordAuditLog({
      category: 'atendente',
      severity: 'critical',
      action: 'Perfil removido do Firestore',
      target: targetLabel,
      details: `Registro ${uid} removido por ${adminName}.`,
      actorName: adminName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateComplaintByAdmin(
  chatId: string,
  complaintStatus: ComplaintStatus,
  complaintAdminNote: string,
  adminName: string
): Promise<ChatConversation> {
  const updated = await patchChat(chatId, {
    complaintStatus,
    complaintAdminNote: complaintAdminNote.trim().slice(0, 600),
    complaintUpdatedBy: adminName.slice(0, 120),
    ...(complaintStatus === 'resolvida'
      ? { status: 'resolvido', resolutionReason: 'concluido' }
      : {}),
  });

  await recordAuditLog({
    category: 'reclamacao',
    severity: complaintStatus === 'resolvida' ? 'info' : 'warning',
    action: `Reclamação marcada como ${complaintStatus}`,
    target: chatId,
    details:
      complaintAdminNote.trim() ||
      `Status administrativo atualizado por ${adminName}.`,
    actorName: adminName,
  });

  return updated;
}

export async function loadClientVehiclesForAdmin(uid: string) {
  return fetchVehicles(uid);
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | undefined)[][]
): void {
  const escapeCell = (val: string | number | boolean | undefined): string => {
    const str = String(val ?? '');
    if (/[",\n;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ].join('\n');

  const blob = new Blob(['\uFEFF' + csvLines], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function getComplaintChats(
  chats: ChatConversation[],
  orders: OrderRecord[]
): Array<{
  chat: ChatConversation;
  relatedOrder?: OrderRecord;
  reasonSummary: string;
}> {
  const pendingOrderChatIds = new Set(
    orders
      .filter((o) => o.requiresHumanIntervention && !o.humanInterventionResolved)
      .map((o) => o.chatId)
  );

  return chats
    .filter(
      (c) =>
        c.category === 'reclamacao' ||
        c.category === 'cancelamento' ||
        Boolean(c.complaintStatus) ||
        pendingOrderChatIds.has(c.id)
    )
    .map((chat) => {
      const relatedOrder = orders.find(
        (o) =>
          o.chatId === chat.id ||
          (chat.orderCode &&
            o.orderCode.toLowerCase() === chat.orderCode.toLowerCase())
      );
      const lastClientMsg = [...chat.messages]
        .reverse()
        .find((m: ChatMessage) => m.author === 'client');
      const reasonSummary =
        relatedOrder?.pendingReason ||
        lastClientMsg?.text ||
        chat.lastMessagePreview ||
        'Reclamação / cancelamento registrado no atendimento.';

      return { chat, relatedOrder, reasonSummary };
    });
}
