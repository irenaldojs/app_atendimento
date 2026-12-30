import type { EntryOrigin, UserSession } from '../types/chat';

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: UserSession;
}

export interface AttendantAuthStatus {
  requiresInitialSetup: boolean;
  envConfigured: boolean;
}

export interface ClientLoginPayload {
  accountType: 'b2c' | 'b2b';
  document: string;
  phone: string;
  name?: string;
  city?: string;
  address?: string;
  companyName?: string;
  billedOrdersEnabled?: boolean;
  branch?: string;
  origin?: EntryOrigin;
}

export class ClientAuthError extends Error {
  needsRegistration: boolean;

  constructor(message: string, needsRegistration = false) {
    super(message);
    this.name = 'ClientAuthError';
    this.needsRegistration = needsRegistration;
  }
}

export async function fetchAttendantAuthStatus(): Promise<AttendantAuthStatus> {
  const res = await fetch('/api/auth/attendant/status');
  if (!res.ok) {
    throw new Error('Não foi possível verificar o status do acesso corporativo.');
  }
  return (await res.json()) as AttendantAuthStatus;
}

export async function setupInitialAttendantAccount(payload: {
  username: string;
  name: string;
  password: string;
  branch: string;
}): Promise<AuthResponse> {
  const res = await fetch('/api/auth/attendant/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as Partial<AuthResponse> & { error?: string };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || 'Falha ao configurar o acesso do atendente.');
  }
  return data as AuthResponse;
}

export async function loginAttendantAccount(
  username: string,
  password: string
): Promise<AuthResponse> {
  const res = await fetch('/api/auth/attendant/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = (await res.json()) as Partial<AuthResponse> & { error?: string };
  if (!res.ok || !data.user || !data.token) {
    throw new Error(data.error || 'Usuário corporativo ou senha inválidos.');
  }
  return data as AuthResponse;
}

export async function loginClientAccount(
  payload: ClientLoginPayload
): Promise<AuthResponse> {
  const res = await fetch('/api/auth/client/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as Partial<AuthResponse> & {
    error?: string;
    needsRegistration?: boolean;
  };
  if (!res.ok || !data.user || !data.token) {
    throw new ClientAuthError(
      data.error || 'Não foi possível validar o acesso do cliente.',
      Boolean(data.needsRegistration)
    );
  }
  return data as AuthResponse;
}

export async function logoutAuthSession(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // ignore network errors on logout
  }
}
