import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface DbUser {
  id: string;
  uid: string;
  username: string;
  name: string;
  contact: string;
  document?: string;
  documentType?: 'cpf' | 'cnpj';
  city?: string;
  address?: string;
  companyName?: string;
  billedOrdersEnabled?: boolean;
  profileType: 'b2c' | 'b2b' | 'anon' | 'attendant';
  isAnonymous: boolean;
  origin: 'whatsapp' | 'instagram' | 'facebook' | 'direto';
  branch: string;
  loggedInAt: string;
}

export interface MediaRecord {
  id: string;
  chatId: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  expiresAt: string;
  createdAt: string;
}

interface StoredAttendantRecord extends Omit<DbUser, 'loggedInAt'> {
  passwordHash?: string;
}

interface StoredClientRecord extends Omit<DbUser, 'loggedInAt'> {}

interface AuthSessionRecord {
  token: string;
  user: DbUser;
  expiresAt: number;
}

interface StoredChatLike {
  id: string;
  uid: string;
  updatedAt: string;
  messages: Array<{
    id: string;
    chatId: string;
    author: string;
    authorName: string;
    text: string;
    timestamp: string;
  }>;
}

const UPLOADS_DIR = path.join(os.tmpdir(), 'rotapecas-uploads');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const attendantsMap = new Map<string, StoredAttendantRecord>();
const clientsByDocMap = new Map<string, StoredClientRecord>();
const sessionsMap = new Map<string, AuthSessionRecord>();
const chatsMap = new Map<string, StoredChatLike>();
const ordersMap = new Map<string, { orderCode: string; createdAt: string }>();
const vehiclesMap = new Map<string, unknown[]>();
const mediaMap = new Map<string, MediaRecord>();

let initialized = false;

function normalizeDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatDocumentDisplay(raw: string): string {
  const digits = normalizeDigits(raw);
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return raw.trim();
}

function formatPhoneDisplayServer(raw: string): string {
  const digits = normalizeDigits(raw);
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return raw.trim();
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPassword(input: string, envSecret: string): boolean {
  const inputHash = crypto.createHash('sha256').update(input).digest();
  const secretHash = crypto.createHash('sha256').update(envSecret).digest();
  return crypto.timingSafeEqual(inputHash, secretHash);
}

function getEnvAttendantPassword(): string {
  return (process.env.ATTENDANT_ADMIN_PASSWORD || '').trim();
}

export function getDbPath(): string {
  return 'memory';
}

export function initDatabase(): void {
  if (initialized) return;
  initialized = true;

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  cleanupExpiredMedia();

  // Default corporate attendant profile (requires env password or first-run setup)
  attendantsMap.set('atendente', {
    id: 'uid_atendente_11999990001',
    uid: 'uid_atendente_11999990001',
    username: 'atendente',
    name: 'Marcos Oliveira',
    contact: '(11) 99999-0001',
    city: 'São Paulo - SP',
    address: 'Central RotaPeças',
    profileType: 'attendant',
    isAnonymous: false,
    origin: 'direto',
    branch: 'Filial Centro · SP',
  });

  // Sample B2C (CPF) and B2B (CNPJ) clients for quick testing
  const seedClients: StoredClientRecord[] = [
    {
      id: 'uid_11987654321',
      uid: 'uid_11987654321',
      username: 'joao',
      name: 'João Silva',
      contact: '(11) 98765-4321',
      document: '321.654.987-00',
      documentType: 'cpf',
      city: 'São Paulo - SP',
      address: 'Rua das Oficinas, 420 - Mooca, São Paulo - SP',
      billedOrdersEnabled: false,
      profileType: 'b2c',
      isAnonymous: false,
      origin: 'whatsapp',
      branch: 'Filial Centro · SP',
    },
    {
      id: 'uid_11977665544',
      uid: 'uid_11977665544',
      username: 'oficina',
      name: 'Carlos Mendes',
      contact: '(11) 97766-5544',
      document: '12.345.678/0001-90',
      documentType: 'cnpj',
      city: 'Campinas - SP',
      address: 'Av. Brasil, 1850 - Jardim Chapadão, Campinas - SP',
      companyName: 'Oficina Mecânica Alfa',
      billedOrdersEnabled: true,
      profileType: 'b2b',
      isAnonymous: false,
      origin: 'whatsapp',
      branch: 'Filial Campinas · SP',
    },
  ];

  for (const client of seedClients) {
    if (client.document) {
      clientsByDocMap.set(normalizeDigits(client.document), client);
    }
  }
}

export function getAttendantAuthStatus(): {
  requiresInitialSetup: boolean;
  envConfigured: boolean;
} {
  initDatabase();
  const envConfigured = getEnvAttendantPassword().length > 0;
  const hasClaimed = [...attendantsMap.values()].some((a) =>
    Boolean(a.passwordHash)
  );
  return {
    requiresInitialSetup: !envConfigured && !hasClaimed,
    envConfigured,
  };
}

export function setupInitialAttendant(params: {
  username: string;
  name: string;
  password: string;
  branch?: string;
}): DbUser | null {
  initDatabase();
  const status = getAttendantAuthStatus();
  if (!status.requiresInitialSetup) {
    return null;
  }

  const normalizedUsername = params.username.trim().toLowerCase();
  const cleanName = params.name.trim();
  const cleanBranch = params.branch?.trim() || 'Filial Centro · SP';
  const slug = normalizedUsername.replace(/[^a-z0-9._-]/g, '') || 'atendente';
  const uid = `uid_atendente_${slug}`;

  const record: StoredAttendantRecord = {
    id: uid,
    uid,
    username: normalizedUsername,
    name: cleanName,
    contact: '(11) 99999-0001',
    city: 'São Paulo - SP',
    address: 'Central RotaPeças',
    profileType: 'attendant',
    isAnonymous: false,
    origin: 'direto',
    branch: cleanBranch,
    passwordHash: hashPassword(params.password),
  };

  attendantsMap.set(normalizedUsername, record);

  const { passwordHash: _ignored, ...user } = record;
  return {
    ...user,
    loggedInAt: new Date().toISOString(),
  };
}

export function authenticateAttendant(
  username: string,
  password: string
): DbUser | null {
  initDatabase();
  const normalized = username.trim().toLowerCase();
  if (!normalized || !password) return null;

  const envPassword = getEnvAttendantPassword();
  const existing = attendantsMap.get(normalized);

  // Configured env passcode always overrides claimed fallback hashes
  if (envPassword) {
    if (!verifyEnvPassword(password, envPassword)) {
      return null;
    }
    if (existing) {
      const { passwordHash: _ignored, ...user } = existing;
      return {
        ...user,
        loggedInAt: new Date().toISOString(),
      };
    }
    const slug = normalized.replace(/[^a-z0-9._-]/g, '') || 'atendente';
    return {
      id: `uid_atendente_${slug}`,
      uid: `uid_atendente_${slug}`,
      username: normalized,
      name: normalized
        .split(/[._@-\s]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' '),
      contact: '(11) 99999-0001',
      city: 'São Paulo - SP',
      address: 'Central RotaPeças',
      profileType: 'attendant',
      isAnonymous: false,
      origin: 'direto',
      branch: 'Filial Centro · SP',
      loggedInAt: new Date().toISOString(),
    };
  }

  if (!existing || !existing.passwordHash) return null;
  if (!verifyPassword(password, existing.passwordHash)) return null;

  const { passwordHash: _ignored, ...user } = existing;
  return {
    ...user,
    loggedInAt: new Date().toISOString(),
  };
}

export function authenticateOrRegisterClient(params: {
  accountType: 'b2c' | 'b2b';
  document: string;
  phone: string;
  name?: string;
  city?: string;
  address?: string;
  companyName?: string;
  billedOrdersEnabled?: boolean;
  branch?: string;
  origin?: 'whatsapp' | 'instagram' | 'facebook' | 'direto';
}): { user?: DbUser; error?: string; needsRegistration?: boolean } {
  initDatabase();
  const docDigits = normalizeDigits(params.document);
  const phoneDigits = normalizeDigits(params.phone);
  const expectedLength = params.accountType === 'b2b' ? 14 : 11;

  if (docDigits.length !== expectedLength) {
    return {
      error:
        params.accountType === 'b2b'
          ? 'Informe um CNPJ válido com 14 dígitos.'
          : 'Informe um CPF válido com 11 dígitos.',
    };
  }

  if (phoneDigits.length < 10) {
    return {
      error: 'Informe um telefone/WhatsApp com DDD válido (mínimo 10 dígitos).',
    };
  }

  const existing = clientsByDocMap.get(docDigits);
  const formattedDoc = formatDocumentDisplay(docDigits);
  const formattedPhone = formatPhoneDisplayServer(phoneDigits);

  // Returning client: if document + phone match an existing account, sign in directly
  if (existing && normalizeDigits(existing.contact) === phoneDigits) {
    const updated: StoredClientRecord = {
      ...existing,
      name: params.name?.trim() || existing.name,
      city: params.city?.trim() || existing.city,
      address: params.address?.trim() || existing.address,
      companyName:
        params.accountType === 'b2b'
          ? params.companyName?.trim() || existing.companyName
          : undefined,
      billedOrdersEnabled:
        params.accountType === 'b2b'
          ? params.billedOrdersEnabled ?? existing.billedOrdersEnabled ?? false
          : false,
      branch: params.branch?.trim() || existing.branch,
      profileType: params.accountType,
      document: formattedDoc,
      documentType: params.accountType === 'b2b' ? 'cnpj' : 'cpf',
    };
    clientsByDocMap.set(docDigits, updated);
    return {
      user: {
        ...updated,
        loggedInAt: new Date().toISOString(),
      },
    };
  }

  // New client or different phone: require basic registration fields
  const cleanName = params.name?.trim() || '';
  const cleanCity = params.city?.trim() || '';
  const cleanAddress = params.address?.trim() || '';
  const cleanCompany = params.companyName?.trim() || '';

  if (!cleanName || !cleanCity || !cleanAddress) {
    return {
      needsRegistration: true,
      error: 'Complete nome, cidade e endereço para concluir seu primeiro acesso.',
    };
  }

  if (params.accountType === 'b2b' && !cleanCompany) {
    return {
      needsRegistration: true,
      error: 'Informe o nome da oficina ou razão social da empresa.',
    };
  }

  const uid = `uid_${phoneDigits}`;
  const record: StoredClientRecord = {
    id: uid,
    uid,
    username: docDigits,
    name: cleanName,
    contact: formattedPhone,
    document: formattedDoc,
    documentType: params.accountType === 'b2b' ? 'cnpj' : 'cpf',
    city: cleanCity,
    address: cleanAddress,
    companyName: params.accountType === 'b2b' ? cleanCompany : undefined,
    billedOrdersEnabled:
      params.accountType === 'b2b' ? Boolean(params.billedOrdersEnabled) : false,
    profileType: params.accountType,
    isAnonymous: false,
    origin: params.origin ?? 'direto',
    branch: params.branch?.trim() || 'Filial Centro · SP',
  };

  clientsByDocMap.set(docDigits, record);
  return {
    user: {
      ...record,
      loggedInAt: new Date().toISOString(),
    },
  };
}

export function createAuthSession(user: DbUser): {
  token: string;
  expiresAt: string;
  user: DbUser;
} {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  sessionsMap.set(token, {
    token,
    user,
    expiresAt: expiresAtMs,
  });
  return {
    token,
    expiresAt: new Date(expiresAtMs).toISOString(),
    user,
  };
}

export function getAuthSession(token: string): DbUser | null {
  if (!token) return null;
  const record = sessionsMap.get(token);
  if (!record) return null;
  if (record.expiresAt <= Date.now()) {
    sessionsMap.delete(token);
    return null;
  }
  return record.user;
}

export function revokeAuthSession(token: string): void {
  if (token) {
    sessionsMap.delete(token);
  }
}

export function saveChatToDb(chat: StoredChatLike): void {
  chatsMap.set(chat.id, chat);
}

export function deleteChatFromDb(chatId: string): void {
  chatsMap.delete(chatId);
}

export function loadChatsFromDb<T extends StoredChatLike>(
  seedFactory: () => T[]
): T[] {
  if (chatsMap.size === 0) {
    const seeded = seedFactory();
    for (const chat of seeded) {
      chatsMap.set(chat.id, chat);
    }
    return seeded;
  }
  return [...chatsMap.values()].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  ) as T[];
}

export function resetChatsInDb<T extends StoredChatLike>(chats: T[]): void {
  chatsMap.clear();
  for (const chat of chats) {
    chatsMap.set(chat.id, chat);
  }
}

export function getUploadsDir(): string {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  return UPLOADS_DIR;
}

export function saveMediaRecord(record: MediaRecord): void {
  mediaMap.set(record.id, record);
}

export function getMediaRecord(id: string): MediaRecord | null {
  const row = mediaMap.get(id);
  if (!row) return null;
  if (new Date(row.expiresAt).getTime() <= Date.now()) {
    try {
      if (fs.existsSync(row.filePath)) fs.unlinkSync(row.filePath);
    } catch {
      // ignore fs cleanup error
    }
    mediaMap.delete(id);
    return null;
  }
  return row;
}

export function cleanupExpiredMedia(): number {
  const nowMs = Date.now();
  let removed = 0;
  for (const [id, item] of mediaMap.entries()) {
    if (new Date(item.expiresAt).getTime() <= nowMs) {
      try {
        if (fs.existsSync(item.filePath)) {
          fs.unlinkSync(item.filePath);
        }
      } catch {
        // ignore missing file
      }
      mediaMap.delete(id);
      removed += 1;
    }
  }
  return removed;
}

export function loadOrdersFromDb<T>(): T[] {
  return [...ordersMap.values()].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  ) as T[];
}

export function saveOrderToDb(order: { orderCode: string; createdAt: string }): void {
  ordersMap.set(order.orderCode, order);
}

export function clearOrdersFromDb(): void {
  ordersMap.clear();
}

export function loadVehicleListsFromDb<T>(): Map<string, T[]> {
  return vehiclesMap as Map<string, T[]>;
}

export function saveVehicleListToDb<T>(uid: string, list: T[]): void {
  vehiclesMap.set(uid, list);
}

export function clearVehicleListsFromDb(): void {
  vehiclesMap.clear();
}
