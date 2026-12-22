import { Database } from 'bun:sqlite';
import fs from 'fs';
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

const DATA_DIR = path.resolve(import.meta.dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'rotapecas.sqlite');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export interface MediaRecord {
  id: string;
  chatId: string;
  filePath: string;
  mimeType: string;
  sizeBytes: number;
  expiresAt: string;
  createdAt: string;
}

let dbInstance: Database | null = null;

export function getDbPath(): string {
  return DB_PATH;
}

export function getDb(): Database {
  if (!dbInstance) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    dbInstance = new Database(DB_PATH, { create: true });
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
  }
  return dbInstance;
}

export function initDatabase(): void {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      uid TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      contact TEXT NOT NULL,
      city TEXT,
      address TEXT,
      company_name TEXT,
      profile_type TEXT NOT NULL,
      is_anonymous INTEGER NOT NULL DEFAULT 0,
      origin TEXT NOT NULL DEFAULT 'direto',
      branch TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      uid TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      author TEXT NOT NULL,
      author_name TEXT NOT NULL,
      text TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      extra TEXT,
      FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON messages(chat_id);
    CREATE INDEX IF NOT EXISTS idx_chats_uid ON chats(uid);

    CREATE TABLE IF NOT EXISTS order_records (
      code TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vehicle_lists (
      uid TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_media_expires_at ON media_files(expires_at);
  `);

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  cleanupExpiredMedia();

  const seedUsers = [
    {
      uid: 'uid_atendente_11999990001',
      username: 'atendente',
      password: '123',
      name: 'Marcos Oliveira',
      contact: '(11) 99999-0001',
      city: 'São Paulo - SP',
      address: 'Central RotaPeças',
      company_name: null,
      profile_type: 'attendant',
      is_anonymous: 0,
      origin: 'direto',
      branch: 'Filial Centro · SP',
    },
    {
      uid: 'uid_11987654321',
      username: 'joao',
      password: '123',
      name: 'João Silva',
      contact: '(11) 98765-4321',
      city: 'São Paulo - SP',
      address: 'Rua das Oficinas, 420 - Mooca, São Paulo - SP',
      company_name: null,
      profile_type: 'b2c',
      is_anonymous: 0,
      origin: 'whatsapp',
      branch: 'Filial Centro · SP',
    },
    {
      uid: 'uid_11977665544',
      username: 'oficina',
      password: '123',
      name: 'Carlos Mendes',
      contact: '(11) 97766-5544',
      city: 'Campinas - SP',
      address: 'Av. Brasil, 1850 - Jardim Chapadão, Campinas - SP',
      company_name: 'Oficina Mecânica Alfa',
      profile_type: 'b2b',
      is_anonymous: 0,
      origin: 'whatsapp',
      branch: 'Filial Campinas · SP',
    },
  ];

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (
      uid, username, password_hash, name, contact, city, address,
      company_name, profile_type, is_anonymous, origin, branch, created_at
    ) VALUES (
      $uid, $username, $password_hash, $name, $contact, $city, $address,
      $company_name, $profile_type, $is_anonymous, $origin, $branch, $created_at
    )
  `);

  const now = new Date().toISOString();
  for (const u of seedUsers) {
    insertUser.run({
      $uid: u.uid,
      $username: u.username,
      $password_hash: Bun.password.hashSync(u.password),
      $name: u.name,
      $contact: u.contact,
      $city: u.city,
      $address: u.address,
      $company_name: u.company_name,
      $profile_type: u.profile_type,
      $is_anonymous: u.is_anonymous,
      $origin: u.origin,
      $branch: u.branch,
      $created_at: now,
    });
  }
}

export function authenticateUser(
  username: string,
  password: string
): DbUser | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT uid, username, password_hash, name, contact, city, address,
              company_name, profile_type, is_anonymous, origin, branch
       FROM users WHERE lower(username) = lower($username) LIMIT 1`
    )
    .get({ $username: username.trim() }) as
    | {
        uid: string;
        username: string;
        password_hash: string;
        name: string;
        contact: string;
        city: string | null;
        address: string | null;
        company_name: string | null;
        profile_type: DbUser['profileType'];
        is_anonymous: number;
        origin: DbUser['origin'];
        branch: string;
      }
    | null;

  if (!row) return null;
  if (!Bun.password.verifySync(password, row.password_hash)) return null;

  return {
    id: row.uid,
    uid: row.uid,
    username: row.username,
    name: row.name,
    contact: row.contact,
    city: row.city ?? undefined,
    address: row.address ?? undefined,
    companyName: row.company_name ?? undefined,
    profileType: row.profile_type,
    isAnonymous: Boolean(row.is_anonymous),
    origin: row.origin,
    branch: row.branch,
    loggedInAt: new Date().toISOString(),
  };
}

export function listUsers(): Omit<DbUser, 'loggedInAt'>[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT uid, username, name, contact, city, address,
              company_name, profile_type, is_anonymous, origin, branch
       FROM users ORDER BY profile_type, username`
    )
    .all() as Array<{
    uid: string;
    username: string;
    name: string;
    contact: string;
    city: string | null;
    address: string | null;
    company_name: string | null;
    profile_type: DbUser['profileType'];
    is_anonymous: number;
    origin: DbUser['origin'];
    branch: string;
  }>;

  return rows.map((row) => ({
    id: row.uid,
    uid: row.uid,
    username: row.username,
    name: row.name,
    contact: row.contact,
    city: row.city ?? undefined,
    address: row.address ?? undefined,
    companyName: row.company_name ?? undefined,
    profileType: row.profile_type,
    isAnonymous: Boolean(row.is_anonymous),
    origin: row.origin,
    branch: row.branch,
  }));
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
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export function saveChatToDb(chat: StoredChatLike): void {
  const db = getDb();
  const { messages, ...meta } = chat;

  const upsertChat = db.prepare(`
    INSERT INTO chats (id, uid, data, updated_at)
    VALUES ($id, $uid, $data, $updated_at)
    ON CONFLICT(id) DO UPDATE SET
      uid = excluded.uid,
      data = excluded.data,
      updated_at = excluded.updated_at
  `);

  const upsertMsg = db.prepare(`
    INSERT INTO messages (id, chat_id, author, author_name, text, timestamp, extra)
    VALUES ($id, $chat_id, $author, $author_name, $text, $timestamp, $extra)
    ON CONFLICT(id) DO UPDATE SET
      author = excluded.author,
      author_name = excluded.author_name,
      text = excluded.text,
      timestamp = excluded.timestamp,
      extra = excluded.extra
  `);

  const tx = db.transaction(() => {
    upsertChat.run({
      $id: chat.id,
      $uid: chat.uid,
      $data: JSON.stringify(meta),
      $updated_at: chat.updatedAt,
    });

    for (const msg of messages) {
      const { id, chatId, author, authorName, text, timestamp, ...extra } = msg;
      const hasExtra = Object.keys(extra).length > 0;
      upsertMsg.run({
        $id: id,
        $chat_id: chatId || chat.id,
        $author: author,
        $author_name: authorName,
        $text: text,
        $timestamp: timestamp,
        $extra: hasExtra ? JSON.stringify(extra) : null,
      });
    }
  });

  tx();
}

export function deleteChatFromDb(chatId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM chats WHERE id = $id').run({ $id: chatId });
}

export function loadChatsFromDb<T extends StoredChatLike>(
  seedFactory: () => T[]
): T[] {
  const db = getDb();
  const chatRows = db
    .prepare('SELECT id, data FROM chats ORDER BY updated_at DESC')
    .all() as Array<{ id: string; data: string }>;

  if (chatRows.length === 0) {
    const seeded = seedFactory();
    for (const chat of seeded) {
      saveChatToDb(chat);
    }
    return seeded;
  }

  const msgStmt = db.prepare(
    'SELECT id, chat_id, author, author_name, text, timestamp, extra FROM messages WHERE chat_id = $chat_id ORDER BY timestamp ASC'
  );

  return chatRows.map((row) => {
    const meta = JSON.parse(row.data) as Record<string, unknown>;
    const msgRows = msgStmt.all({ $chat_id: row.id }) as Array<{
      id: string;
      chat_id: string;
      author: string;
      author_name: string;
      text: string;
      timestamp: string;
      extra: string | null;
    }>;

    const messages = msgRows.map((m) => {
      const extra = m.extra ? (JSON.parse(m.extra) as Record<string, unknown>) : {};
      return {
        ...extra,
        id: m.id,
        chatId: m.chat_id,
        author: m.author,
        authorName: m.author_name,
        text: m.text,
        timestamp: m.timestamp,
      };
    });

    return {
      ...meta,
      messages,
    } as T;
  });
}

export function resetChatsInDb<T extends StoredChatLike>(chats: T[]): void {
  const db = getDb();
  const tx = db.transaction(() => {
    db.exec('DELETE FROM messages; DELETE FROM chats;');
    for (const chat of chats) {
      saveChatToDb(chat);
    }
  });
  tx();
}

export function getUploadsDir(): string {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  return UPLOADS_DIR;
}

export function saveMediaRecord(record: MediaRecord): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO media_files (id, chat_id, file_path, mime_type, size_bytes, expires_at, created_at)
     VALUES ($id, $chat_id, $file_path, $mime_type, $size_bytes, $expires_at, $created_at)`
  ).run({
    $id: record.id,
    $chat_id: record.chatId,
    $file_path: record.filePath,
    $mime_type: record.mimeType,
    $size_bytes: record.sizeBytes,
    $expires_at: record.expiresAt,
    $created_at: record.createdAt,
  });
}

export function getMediaRecord(id: string): MediaRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, chat_id, file_path, mime_type, size_bytes, expires_at, created_at
       FROM media_files WHERE id = $id LIMIT 1`
    )
    .get({ $id: id }) as
    | {
        id: string;
        chat_id: string;
        file_path: string;
        mime_type: string;
        size_bytes: number;
        expires_at: string;
        created_at: string;
      }
    | null;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    try {
      if (fs.existsSync(row.file_path)) fs.unlinkSync(row.file_path);
    } catch {
      // ignore fs cleanup error
    }
    db.prepare('DELETE FROM media_files WHERE id = $id').run({ $id: id });
    return null;
  }

  return {
    id: row.id,
    chatId: row.chat_id,
    filePath: row.file_path,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

export function cleanupExpiredMedia(): number {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const expired = db
    .prepare('SELECT id, file_path FROM media_files WHERE expires_at <= $now')
    .all({ $now: nowIso }) as Array<{ id: string; file_path: string }>;

  if (expired.length === 0) return 0;

  for (const item of expired) {
    try {
      if (fs.existsSync(item.file_path)) {
        fs.unlinkSync(item.file_path);
      }
    } catch {
      // ignore missing file
    }
  }

  db.prepare('DELETE FROM media_files WHERE expires_at <= $now').run({
    $now: nowIso,
  });
  return expired.length;
}

export function loadOrdersFromDb<T>(): T[] {
  return (getDb().prepare('SELECT data FROM order_records ORDER BY created_at DESC').all() as Array<{ data: string }>)
    .map((row) => JSON.parse(row.data) as T);
}

export function saveOrderToDb(order: { orderCode: string; createdAt: string }): void {
  getDb().prepare(
    'INSERT INTO order_records (code, data, created_at) VALUES ($code, $data, $created) ON CONFLICT(code) DO UPDATE SET data = excluded.data'
  ).run({ $code: order.orderCode, $data: JSON.stringify(order), $created: order.createdAt });
}

export function clearOrdersFromDb(): void {
  getDb().exec('DELETE FROM order_records;');
}

export function loadVehicleListsFromDb<T>(): Record<string, T[]> {
  const rows = getDb().prepare('SELECT uid, data FROM vehicle_lists').all() as Array<{ uid: string; data: string }>;
  return Object.fromEntries(rows.map((row) => [row.uid, JSON.parse(row.data) as T[]]));
}

export function saveVehicleListToDb(uid: string, vehicles: unknown[]): void {
  getDb().prepare(
    'INSERT INTO vehicle_lists (uid, data) VALUES ($uid, $data) ON CONFLICT(uid) DO UPDATE SET data = excluded.data'
  ).run({ $uid: uid, $data: JSON.stringify(vehicles) });
}

export function clearVehicleListsFromDb(): void {
  getDb().exec('DELETE FROM vehicle_lists;');
}
