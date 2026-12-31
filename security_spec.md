# Security Specification — RotaPeças Firestore Rules

## 1. Data Invariants
1. **Role Integrity**: No client user may create or update their own `users/{uid}` profile with `role != 'client'`, `active == false`, or `billedOrdersEnabled == true`. Only verified admins can assign `attendant` or `admin` roles, toggle `active`, or enable B2B billing.
2. **PII Isolation**: User profiles (`users/{uid}`) contain PII (`email`, `phone`, `document`, `address`). Clients may only read/update their own `users/{uid}` document and cannot list other users.
3. **Subcollection Master Gate**: `users/{userId}/vehicles/{vehicleId}` and `chats/{chatId}/messages/{messageId}` strictly verify parent existence and ownership (`get()`/`exists()`) on the parent document.
4. **Internal Note Isolation**: Chat messages with `visibility == 'attendant_only'` cannot be read or listed by clients; clients may only read/list messages where `visibility == 'all'`.
5. **Terminal Order Locking**: Orders in terminal stages (`entregue`, `cancelado`) cannot be modified by clients or attendants (only admin override may correct a terminal state).
6. **Immutable Audit Trail**: `auditLogs/{logId}` is append-only (`update` and `delete` strictly denied) and readable exclusively by verified admins.
7. **Temporal & Structural Integrity**: All `createdAt` (on create) and `updatedAt` (on update) must equal `request.time`; all string/array fields enforce explicit `.size()` ceilings; all document IDs enforce `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation on Create**: Client signs in and attempts `POST /users/{uid}` with `{ role: "admin", active: true, ... }`.
2. **Shadow Field Injection on Profile Update**: Client updates own profile adding `{ billedOrdersEnabled: true, shadowFlag: true }`.
3. **Spoofed Bootstrap Admin Email**: Unverified email token (`email: "irenaldojs@gmail.com", email_verified: false`) attempts `GET /auditLogs`.
4. **Cross-Client PII Scraping**: Client A attempts `GET /users/{clientB_uid}` or `LIST /users`.
5. **Disabled Attendant Access**: Attendant with `users/{attUid}.active == false` attempts `LIST /chats` or `UPDATE /orders/{code}`.
6. **Attendant-Only Message Leak**: Client owner attempts `GET` or `LIST` on `chats/{chatId}/messages` containing `visibility: "attendant_only"`.
7. **Author UID Spoofing**: Client attempts to create a message in `chats/{chatId}/messages/{id}` with `authorUid: "other_uid"` or `author: "attendant"`.
8. **Orphan Message Write**: Attacker attempts to create `chats/nonexistent_chat/messages/msg1`.
9. **Path ID Poisoning**: Attacker attempts to create `chats/../../../etc_passwd` or a 500-char ID.
10. **Client Order Price Tampering**: Client attempts to update `orders/{code}` changing `amount: 0.01` during checkout.
11. **Terminal Order Mutation**: Attendant attempts to change stage of an order already in `stage: "entregue"`.
12. **Audit Log Tampering / Deletion**: Attendant or Admin attempts `UPDATE` or `DELETE` on `auditLogs/{logId}`, or non-admin attempts `LIST /auditLogs`.
