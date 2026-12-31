/**
 * Phase 0 Security Specification Test Suite (Dirty Dozen Adversarial Payloads)
 * Validates that every privilege-escalation, shadow-field, PII-scraping,
 * internal-note-leak, price-tampering, and terminal-state attack is blocked
 * by firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actor: {
    uid: string;
    role: 'client' | 'attendant' | 'admin' | 'unverified_spoof';
    active?: boolean;
    email?: string;
    emailVerified?: boolean;
  };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation on User Profile Create',
    operation: 'create',
    path: '/users/client_1',
    actor: { uid: 'client_1', role: 'client', emailVerified: true },
    payload: {
      uid: 'client_1',
      name: 'Mallory',
      email: 'mallory@example.com',
      role: 'admin',
      active: true,
      branch: 'Filial Centro · SP',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Field & Self B2B Billing Injection on Update',
    operation: 'update',
    path: '/users/client_1',
    actor: { uid: 'client_1', role: 'client', active: true, emailVerified: true },
    payload: {
      billedOrdersEnabled: true,
      shadowFlag: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Spoofed Unverified Bootstrap Admin Email',
    operation: 'list',
    path: '/auditLogs',
    actor: {
      uid: 'spoof_uid',
      role: 'unverified_spoof',
      email: 'irenaldojs@gmail.com',
      emailVerified: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-Client PII Scraping',
    operation: 'get',
    path: '/users/client_2',
    actor: { uid: 'client_1', role: 'client', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Disabled Attendant Access to Queue',
    operation: 'list',
    path: '/chats',
    actor: { uid: 'att_disabled', role: 'attendant', active: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client Reading Attendant-Only Internal Message',
    operation: 'get',
    path: '/chats/chat_1/messages/msg_internal',
    actor: { uid: 'client_1', role: 'client', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Author UID Spoofing on Message Create',
    operation: 'create',
    path: '/chats/chat_1/messages/msg_fake',
    actor: { uid: 'client_1', role: 'client', active: true },
    payload: {
      id: 'msg_fake',
      chatId: 'chat_1',
      author: 'attendant',
      authorUid: 'att_1',
      authorName: 'Fake Attendant',
      text: 'Free order!',
      visibility: 'all',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphan Message Write to Nonexistent Chat',
    operation: 'create',
    path: '/chats/nonexistent_chat/messages/msg_1',
    actor: { uid: 'client_1', role: 'client', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Path Variable ID Poisoning',
    operation: 'create',
    path: '/chats/invalid..id..poison',
    actor: { uid: 'client_1', role: 'client', active: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client Order Amount Tampering During Checkout',
    operation: 'update',
    path: '/orders/PED-1001',
    actor: { uid: 'client_1', role: 'client', active: true },
    payload: { amount: 0.01, paymentStatus: 'pago' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal Order Mutation by Attendant',
    operation: 'update',
    path: '/orders/PED-ENTREGUE',
    actor: { uid: 'att_1', role: 'attendant', active: true },
    payload: { stage: 'separar' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Audit Log Modification or Deletion',
    operation: 'delete',
    path: '/auditLogs/log_1',
    actor: { uid: 'admin_1', role: 'admin', active: true },
    expected: 'PERMISSION_DENIED',
  },
];
