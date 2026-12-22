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
  city?: string;
  address?: string;
  companyName?: string;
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

interface StoredUserRecord extends Omit<DbUser, 'loggedInAt'> {
  passwordHash: string;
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

const usersMap = new Map<string, StoredUserRecord>();
const chatsMap = new Map<string, StoredChatLike>();
const ordersMap = new Map<string, { orderCode: string; createdAt: string }>();
const vehiclesMap = new Map<string, unknown[]>();
const mediaMap = new Map<string, MediaRecord>();

let initialized = false;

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

export function getDbPath(): string {
  return 'memory';
}

export function initDatabase(): void {
  if (initialized) return;
  initialized = true;

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  cleanupExpiredMedia();

  const seedUsers: Array<Omit<StoredUserRecord, 'passwordHash'> & { password: string }> = [
    {
      id: 'uid_atendente_11999990001',
      uid: 'uid_atendente_11999990001',
      username: 'atendente',
      password: '123',
      name: 'Marcos Oliveira',
      contact: '(11) 99999-0001',
      city: 'São Paulo - SP',
      address: 'Central RotaPeças',
      companyName: undefined,
      profileType: 'attendant',
      isAnonymous: false,
      origin: 'direto',
      branch: 'Filial Centro · SP',
    },
    {
      id: 'uid_11987654321',
      uid: 'uid_11987654321',
      username: 'joao',
      password: '123',
      name: 'João Silva',
      contact: '(11) 98765-4321',
      city: 'São Paulo - SP',
      address: 'Rua das Oficinas, 420 - Mooca, São Paulo - SP',
      companyName: undefined,
      profileType: 'b2c',
      isAnonymous: false,
      origin: 'whatsapp',
      branch: 'Filial Centro · SP',
    },
    {
      id: 'uid_11977665544',
      uid: 'uid_11977665544',
      username: 'oficina',
      password: '123',
      name: 'Carlos Mendes',
      contact: '(11) 97766-5544',
      city: 'Campinas - SP',
      address: 'Av. Brasil, 1850 - Jardim Chapadão, Campinas - SP',
      companyName: 'Oficina Mecânica Alfa',
      profileType: 'b2b',
      isAnonymous: false,
      origin: 'whatsapp',
      branch: 'Filial Campinas · SP',
    },
  ];

  for (const u of seedUsers) {
    const { password, ...rest } = u;
    usersMap.set(u.username.toLowerCase(), {
      ...rest,
      passwordHash: hashPassword(password),
    });
  }
}

export function authenticateUser(
  username: string,
  password: string
): DbUser | null {
  initDatabase();
  const row = usersMap.get(username.trim().toLowerCase());
  if (!row) return null;
  if (!verifyPassword(password, row.passwordHash)) return null;

  const { passwordHash: _ignored, ...user } = row;
  return {
    ...user,
    loggedInAt: new Date().toISOString(),
  };
}

export function listUsers(): Omit<DbUser, 'loggedInAt'>[] {
  initDatabase();
  return [...usersMap.values()].map(({ passwordHash: _ignored, ...user }) => user);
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

export function loadVehicleListsFromDb<T>(): Record<string, T[]> {
  return Object.fromEntries(
    [...vehiclesMap.entries()].map(([uid, list]) => [uid, list as T[]])
  );
}

export function saveVehicleListToDb(uid: string, vehicles: unknown[]): void {
  vehiclesMap.set(uid, vehicles);
}

export function clearVehicleListsFromDb(): void {
  vehiclesMap.clear();
}
