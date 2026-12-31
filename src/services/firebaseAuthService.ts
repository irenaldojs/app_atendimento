import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User as FirebaseAuthUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  withSecondaryAuth,
} from '../firebase';
import type {
  AuditLogEntry,
  EntryOrigin,
  FirebaseRole,
  UserSession,
} from '../types/chat';
import { BRANCHES } from './storage';

export const BOOTSTRAP_ADMIN_EMAIL = 'irenaldojs@gmail.com';

export interface FirebaseUserProfile {
  uid: string;
  name: string;
  email: string;
  role: FirebaseRole;
  active: boolean;
  branch: string;
  accountType?: 'b2c' | 'b2b';
  phone?: string;
  document?: string;
  documentType?: 'cpf' | 'cnpj';
  city?: string;
  address?: string;
  companyName?: string;
  billedOrdersEnabled?: boolean;
  origin?: EntryOrigin;
  photoURL?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function mapAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/operation-not-allowed') {
    return 'O provedor E-mail/Senha ainda não foi ativado no Firebase Console. Abra Authentication → Sign-in method → E-mail/senha e clique em Ativar.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'E-mail ou senha inválidos.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Este e-mail já está cadastrado no Firebase Authentication.';
  }
  if (code === 'auth/weak-password') {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/invalid-email') {
    return 'Informe um endereço de e-mail válido.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Login com Google cancelado antes da conclusão.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela do Google. Permita pop-ups e tente novamente.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  return error instanceof Error ? error.message : 'Falha na autenticação.';
}

export function mapDocToProfile(
  uid: string,
  data: Record<string, unknown>
): FirebaseUserProfile {
  return {
    uid,
    name: typeof data.name === 'string' ? data.name : 'Usuário',
    email: typeof data.email === 'string' ? data.email : '',
    role:
      data.role === 'admin' || data.role === 'attendant' ? data.role : 'client',
    active: data.active !== false,
    branch: typeof data.branch === 'string' ? data.branch : BRANCHES[0],
    accountType: data.accountType === 'b2b' ? 'b2b' : 'b2c',
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    document: typeof data.document === 'string' ? data.document : undefined,
    documentType:
      data.documentType === 'cnpj'
        ? 'cnpj'
        : data.documentType === 'cpf'
        ? 'cpf'
        : undefined,
    city: typeof data.city === 'string' ? data.city : undefined,
    address: typeof data.address === 'string' ? data.address : undefined,
    companyName:
      typeof data.companyName === 'string' ? data.companyName : undefined,
    billedOrdersEnabled: Boolean(data.billedOrdersEnabled),
    origin:
      data.origin === 'whatsapp' ||
      data.origin === 'instagram' ||
      data.origin === 'facebook'
        ? data.origin
        : 'direto',
    photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
    adminNotes:
      typeof data.adminNotes === 'string' ? data.adminNotes : undefined,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export function profileToUserSession(profile: FirebaseUserProfile): UserSession {
  const profileType =
    profile.role === 'admin'
      ? 'admin'
      : profile.role === 'attendant'
      ? 'attendant'
      : profile.accountType === 'b2b'
      ? 'b2b'
      : 'b2c';

  return {
    id: profile.uid,
    uid: profile.uid,
    name: profile.name,
    email: profile.email,
    contact: profile.phone || profile.email || profile.name,
    document: profile.document,
    documentType: profile.documentType,
    city: profile.city,
    address: profile.address,
    companyName: profile.companyName,
    billedOrdersEnabled: Boolean(profile.billedOrdersEnabled),
    profileType,
    role: profile.role,
    active: profile.active,
    photoURL: profile.photoURL,
    adminNotes: profile.adminNotes,
    isAnonymous: false,
    origin: profile.origin || 'direto',
    branch: profile.branch || BRANCHES[0],
    loggedInAt: profile.updatedAt,
  };
}

export function isBootstrapAdminAuthUser(
  user: FirebaseAuthUser | null
): boolean {
  return Boolean(
    user &&
      user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
      user.emailVerified
  );
}

export async function recordAuditLog(params: {
  category: AuditLogEntry['category'];
  severity: AuditLogEntry['severity'];
  action: string;
  target: string;
  details: string;
  actorName?: string;
}): Promise<void> {
  const current = auth.currentUser;
  if (!current) return;
  const logId = sanitizeId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      category: params.category,
      severity: params.severity,
      actorUid: current.uid,
      actorName: (
        params.actorName ||
        current.displayName ||
        current.email ||
        'Sistema'
      ).slice(0, 120),
      action: params.action.slice(0, 120),
      target: params.target.slice(0, 160),
      details: params.details.slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking audit log write
    console.warn('Audit log write skipped:', err);
  }
}

export async function fetchUserProfile(
  uid: string
): Promise<FirebaseUserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return mapDocToProfile(uid, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureClientProfileForAuthUser(
  fbUser: FirebaseAuthUser,
  origin: EntryOrigin = 'direto'
): Promise<FirebaseUserProfile> {
  const existing = await fetchUserProfile(fbUser.uid);
  if (existing) {
    if (!existing.active) {
      await signOut(auth);
      throw new Error(
        'Sua conta está temporariamente bloqueada. Fale com a administração da RotaPeças.'
      );
    }
    return existing;
  }

  const isOwnerBootstrap = isBootstrapAdminAuthUser(fbUser);
  const role: FirebaseRole = isOwnerBootstrap ? 'admin' : 'client';
  const payload = stripUndefined({
    uid: fbUser.uid,
    name: (fbUser.displayName || fbUser.email?.split('@')[0] || 'Cliente').slice(
      0,
      120
    ),
    email: (fbUser.email || '').slice(0, 160),
    role,
    active: true,
    branch: BRANCHES[0],
    accountType: 'b2c' as const,
    billedOrdersEnabled: false,
    origin,
    photoURL: fbUser.photoURL ? fbUser.photoURL.slice(0, 500) : undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const path = `users/${fbUser.uid}`;
  try {
    await setDoc(doc(db, 'users', fbUser.uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await recordAuditLog({
    category: 'auth',
    severity: 'info',
    action: 'Primeiro acesso via Google',
    target: payload.email || fbUser.uid,
    details: `Perfil inicial (${role}) criado automaticamente no Firestore.`,
    actorName: payload.name,
  });

  const created = await fetchUserProfile(fbUser.uid);
  if (!created) {
    throw new Error('Não foi possível carregar o perfil recém-criado.');
  }
  return created;
}

export async function signInClientWithGoogle(
  origin: EntryOrigin = 'direto'
): Promise<FirebaseUserProfile> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const profile = await ensureClientProfileForAuthUser(cred.user, origin);
    return profile;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function signInClientWithEmail(
  email: string,
  password: string
): Promise<FirebaseUserProfile> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await fetchUserProfile(cred.user.uid);
    if (!profile) {
      await signOut(auth);
      throw new Error('Perfil de cliente não encontrado no banco de dados.');
    }
    if (!profile.active) {
      await signOut(auth);
      throw new Error(
        'Sua conta está bloqueada. Entre em contato com a loja.'
      );
    }
    return profile;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function registerClientWithEmail(params: {
  email: string;
  password: string;
  accountType: 'b2c' | 'b2b';
  name: string;
  phone: string;
  document: string;
  city: string;
  address: string;
  companyName?: string;
  branch: string;
  origin: EntryOrigin;
}): Promise<FirebaseUserProfile> {
  try {
    const cred = await createUserWithEmailAndPassword(
      auth,
      params.email.trim(),
      params.password
    );
    const uid = cred.user.uid;
    const payload = stripUndefined({
      uid,
      name: params.name.trim().slice(0, 120),
      email: params.email.trim().toLowerCase().slice(0, 160),
      role: 'client' as const,
      active: true,
      branch: (params.branch || BRANCHES[0]).slice(0, 80),
      accountType: params.accountType,
      phone: params.phone.trim().slice(0, 32),
      document: params.document.trim().slice(0, 24),
      documentType: params.accountType === 'b2b' ? ('cnpj' as const) : ('cpf' as const),
      city: params.city.trim().slice(0, 100),
      address: params.address.trim().slice(0, 240),
      companyName:
        params.accountType === 'b2b' && params.companyName?.trim()
          ? params.companyName.trim().slice(0, 140)
          : undefined,
      billedOrdersEnabled: false,
      origin: params.origin,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'users', uid), payload);
    await recordAuditLog({
      category: 'cliente',
      severity: 'info',
      action: 'Novo cadastro de cliente',
      target: payload.email,
      details: `${payload.name} (${params.accountType.toUpperCase()}) cadastrado na filial ${payload.branch}.`,
      actorName: payload.name,
    });

    const created = await fetchUserProfile(uid);
    if (!created) throw new Error('Falha ao ler cadastro recém-criado.');
    return created;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function updateOwnClientProfile(
  uid: string,
  updates: {
    name: string;
    phone: string;
    document: string;
    documentType: 'cpf' | 'cnpj';
    accountType: 'b2c' | 'b2b';
    city: string;
    address: string;
    companyName?: string;
    branch: string;
  }
): Promise<FirebaseUserProfile> {
  const path = `users/${uid}`;
  const patch = stripUndefined({
    name: updates.name.trim().slice(0, 120),
    phone: updates.phone.trim().slice(0, 32),
    document: updates.document.trim().slice(0, 24),
    documentType: updates.documentType,
    accountType: updates.accountType,
    city: updates.city.trim().slice(0, 100),
    address: updates.address.trim().slice(0, 240),
    companyName:
      updates.accountType === 'b2b' && updates.companyName?.trim()
        ? updates.companyName.trim().slice(0, 140)
        : '',
    branch: updates.branch.trim().slice(0, 80),
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'users', uid), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  const fresh = await fetchUserProfile(uid);
  if (!fresh) throw new Error('Perfil não encontrado após atualização.');
  return fresh;
}

export async function signInAttendantWithEmail(
  email: string,
  password: string
): Promise<FirebaseUserProfile> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await fetchUserProfile(cred.user.uid);
    if (!profile || (profile.role !== 'attendant' && profile.role !== 'admin')) {
      await signOut(auth);
      throw new Error(
        'Esta conta não possui permissão de atendente. Solicite cadastro ao administrador em /admin.'
      );
    }
    if (!profile.active) {
      await signOut(auth);
      throw new Error(
        'Sua conta de atendente está desativada. Fale com o administrador.'
      );
    }
    await recordAuditLog({
      category: 'auth',
      severity: 'info',
      action: 'Login de atendente',
      target: profile.email,
      details: `${profile.name} entrou no painel /atendimento (${profile.branch}).`,
      actorName: profile.name,
    });
    return profile;
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function signInAdminWithEmail(
  email: string,
  password: string
): Promise<FirebaseUserProfile> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const profile = await fetchUserProfile(cred.user.uid);

    if (profile && profile.role === 'admin' && profile.active) {
      await recordAuditLog({
        category: 'auth',
        severity: 'info',
        action: 'Login de administrador',
        target: profile.email,
        details: `${profile.name} acessou o console /admin via e-mail e senha.`,
        actorName: profile.name,
      });
      return profile;
    }

    if (isBootstrapAdminAuthUser(cred.user)) {
      const created = await ensureBootstrapAdminProfile(cred.user);
      return created;
    }

    await signOut(auth);
    throw new Error(
      'Esta conta não possui perfil de administrador ativo no Firestore.'
    );
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function signInAdminWithGoogle(): Promise<FirebaseUserProfile> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    const profile = await fetchUserProfile(cred.user.uid);

    if (profile && profile.role === 'admin' && profile.active) {
      await recordAuditLog({
        category: 'auth',
        severity: 'info',
        action: 'Login de administrador',
        target: profile.email,
        details: `${profile.name} acessou o console /admin via conta Google verificada.`,
        actorName: profile.name,
      });
      return profile;
    }

    if (isBootstrapAdminAuthUser(cred.user)) {
      return await ensureBootstrapAdminProfile(cred.user);
    }

    await signOut(auth);
    throw new Error(
      `Acesso restrito ao administrador. Apenas contas com papel "admin" ou o proprietário (${BOOTSTRAP_ADMIN_EMAIL}) podem entrar em /admin.`
    );
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

async function ensureBootstrapAdminProfile(
  fbUser: FirebaseAuthUser
): Promise<FirebaseUserProfile> {
  const existing = await fetchUserProfile(fbUser.uid);
  if (existing) {
    if (existing.role !== 'admin' || !existing.active) {
      await updateDoc(doc(db, 'users', fbUser.uid), {
        role: 'admin',
        active: true,
        updatedAt: serverTimestamp(),
      });
    }
    const updated = await fetchUserProfile(fbUser.uid);
    if (updated) return updated;
  }

  const payload = stripUndefined({
    uid: fbUser.uid,
    name: (fbUser.displayName || 'Administrador RotaPeças').slice(0, 120),
    email: (fbUser.email || BOOTSTRAP_ADMIN_EMAIL).slice(0, 160),
    role: 'admin' as const,
    active: true,
    branch: BRANCHES[0],
    photoURL: fbUser.photoURL ? fbUser.photoURL.slice(0, 500) : undefined,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(db, 'users', fbUser.uid), payload);
  await recordAuditLog({
    category: 'auth',
    severity: 'info',
    action: 'Bootstrap de administrador',
    target: payload.email,
    details: 'Perfil administrador inicial registrado no Firestore.',
    actorName: payload.name,
  });

  const created = await fetchUserProfile(fbUser.uid);
  if (!created) throw new Error('Falha ao criar perfil de administrador.');
  return created;
}

/**
 * Admin-only: creates a real Email/Password user in Firebase Auth via a secondary
 * Firebase App instance so the logged-in admin stays authenticated.
 */
export async function adminCreateAccount(params: {
  email: string;
  password: string;
  name: string;
  role: FirebaseRole;
  branch: string;
  phone?: string;
  accountType?: 'b2c' | 'b2b';
  document?: string;
  companyName?: string;
  city?: string;
  address?: string;
  billedOrdersEnabled?: boolean;
  adminName: string;
}): Promise<FirebaseUserProfile> {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !params.password || params.password.length < 6) {
    throw new Error('Informe um e-mail válido e senha com pelo menos 6 caracteres.');
  }

  let newUid = '';
  try {
    newUid = await withSecondaryAuth(async (secondaryAuth) => {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        cleanEmail,
        params.password
      );
      return cred.user.uid;
    });
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }

  const docType =
    params.role === 'client'
      ? params.accountType === 'b2b'
        ? ('cnpj' as const)
        : ('cpf' as const)
      : undefined;

  const payload = stripUndefined({
    uid: newUid,
    name: params.name.trim().slice(0, 120),
    email: cleanEmail.slice(0, 160),
    role: params.role,
    active: true,
    branch: (params.branch || BRANCHES[0]).slice(0, 80),
    accountType:
      params.role === 'client' ? params.accountType || 'b2c' : undefined,
    phone: params.phone?.trim() ? params.phone.trim().slice(0, 32) : undefined,
    document: params.document?.trim()
      ? params.document.trim().slice(0, 24)
      : undefined,
    documentType: docType,
    city: params.city?.trim() ? params.city.trim().slice(0, 100) : undefined,
    address: params.address?.trim()
      ? params.address.trim().slice(0, 240)
      : undefined,
    companyName:
      params.role === 'client' &&
      params.accountType === 'b2b' &&
      params.companyName?.trim()
        ? params.companyName.trim().slice(0, 140)
        : undefined,
    billedOrdersEnabled:
      params.role === 'client' && params.accountType === 'b2b'
        ? Boolean(params.billedOrdersEnabled)
        : false,
    origin: 'direto' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const path = `users/${newUid}`;
  try {
    await setDoc(doc(db, 'users', newUid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await recordAuditLog({
    category: params.role === 'client' ? 'cliente' : 'atendente',
    severity: 'info',
    action:
      params.role === 'client'
        ? 'Cliente criado pelo administrador'
        : params.role === 'admin'
        ? 'Administrador criado'
        : 'Atendente criado pelo administrador',
    target: cleanEmail,
    details: `${payload.name} · Filial ${payload.branch} · Papel: ${params.role}.`,
    actorName: params.adminName,
  });

  const created = await fetchUserProfile(newUid);
  if (!created) throw new Error('Conta criada, mas não foi possível recarregar o perfil.');
  return created;
}

export async function adminSendPasswordReset(
  email: string,
  adminName: string
): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
    await recordAuditLog({
      category: 'auth',
      severity: 'warning',
      action: 'Redefinição de senha enviada',
      target: email.trim(),
      details: `E-mail de redefinição disparado pelo administrador ${adminName}.`,
      actorName: adminName,
    });
  } catch (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
}

export async function firebaseSignOut(): Promise<void> {
  await signOut(auth);
}
