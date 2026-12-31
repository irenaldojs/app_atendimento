export type UserProfileType = 'b2c' | 'b2b' | 'anon' | 'attendant' | 'admin';

export type EntryOrigin = 'whatsapp' | 'instagram' | 'facebook' | 'direto';

export type FirebaseRole = 'client' | 'attendant' | 'admin';

export type ComplaintStatus = 'aberta' | 'em_analise' | 'resolvida';

export interface UserSession {
  id: string;
  uid: string;
  name: string;
  email?: string;
  contact: string;
  document?: string;
  documentType?: 'cpf' | 'cnpj';
  city?: string;
  address?: string;
  companyName?: string;
  billedOrdersEnabled?: boolean;
  profileType: UserProfileType;
  role?: FirebaseRole;
  active?: boolean;
  photoURL?: string;
  adminNotes?: string;
  isAnonymous: boolean;
  origin: EntryOrigin;
  branch: string;
  loggedInAt: string;
}

export interface AuditLogEntry {
  id: string;
  category: 'auth' | 'atendente' | 'cliente' | 'atendimento' | 'pedido' | 'reclamacao';
  severity: 'info' | 'warning' | 'critical';
  actorUid: string;
  actorName: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export type VehicleSteering = 'mecanica' | 'hidraulica' | 'eletrica';
export type VehicleTransmission = 'manual' | 'automatico' | 'cvt';
export type VehicleDoors = 2 | 4;

export interface Vehicle {
  id: string;
  plate?: string;
  brand: string;
  model: string;
  year: string;
  engine?: string;
  notes?: string;
  hasAirConditioning?: boolean;
  steering?: VehicleSteering;
  transmission?: VehicleTransmission;
  hasAbs?: boolean;
  doors?: VehicleDoors;
}

export type ChatCategory =
  | 'orcamento'
  | 'fechar_pedido'
  | 'pedido'
  | 'reclamacao'
  | 'informacoes'
  | 'cancelamento'
  | 'geral';

export type ChatStatus =
  | 'bot'
  | 'aguardando'
  | 'em_atendimento'
  | 'aguardando_cliente'
  | 'aguardando_pagamento'
  | 'aguardando_interno'
  | 'resolvido'
  | 'fechado';

export type FlowPriority = 'alta' | 'normal' | 'baixa';

export type ResolutionReason =
  | 'convertido'
  | 'perdido'
  | 'expirado'
  | 'concluido';

export type BotStage =
  | 'quote_vehicle'
  | 'quote_vehicle_details'
  | 'quote_parts'
  | 'order_choice'
  | 'order_quote_action'
  | 'order_manual'
  | 'status_choice'
  | 'status_date'
  | 'return_choice'
  | 'return_items'
  | 'return_reason'
  | 'menu'
  | 'choose_vehicle'
  | 'new_vehicle_plate'
  | 'describe_parts'
  | 'order_code'
  | 'cancel_reason'
  | 'info_topic'
  | 'human_handoff'
  | 'checkout_address_confirm'
  | 'checkout_new_address'
  | 'checkout_payment_method'
  | 'checkout_awaiting_payment';

export type PaymentMethod = 'pix' | 'credito' | 'dinheiro' | 'faturado';

export type OrderStage =
  | 'fechar_pedido'
  | 'separar'
  | 'conferencia'
  | 'pendencias'
  | 'pagamento'
  | 'despacho'
  | 'rota'
  | 'entregue'
  | 'cancelado';

export type ActorRole =
  | 'atendente'
  | 'estoque'
  | 'conferencia'
  | 'financeiro'
  | 'expedicao'
  | 'motorista'
  | 'cliente'
  | 'api_externa';

export type EventSource = 'chat_atendente' | 'setor_api' | 'cliente_chat';

export interface OrderTimelineEvent {
  id: string;
  orderCode: string;
  stage: OrderStage;
  sector: string;
  operator: string;
  actorRole: ActorRole;
  source: EventSource;
  note?: string;
  timestamp: string;
}

export interface OrderRecord {
  orderCode: string;
  chatId: string;
  clientUid?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  quoteNumber?: string;
  items?: QuoteItem[];
  amount: number;
  paymentMethod?: PaymentMethod;
  paymentStatus: 'pendente' | 'aguardando' | 'pago';
  stage: OrderStage;
  currentSector: string;
  currentResponsible: string;
  hasSeparated: boolean;
  hasConferred: boolean;
  pendencyChecked: boolean;
  requiresHumanIntervention: boolean;
  humanInterventionResolved: boolean;
  paymentReleased: boolean;
  pendingReason?: string;
  trackingCode?: string;
  updatedAt: string;
  createdAt: string;
  timeline: OrderTimelineEvent[];
  deliveryNearbyAt?: string;
}

export interface QuoteItem {
  code: string;
  description: string;
  brand: string;
  qty: number;
  unitPrice: number;
}

export interface QuoteCardData {
  quoteNumber: string;
  erpCode?: string;
  vehicleLabel?: string;
  validUntil: string;
  status: 'pendente' | 'aprovado' | 'alteracao' | 'recusado';
  items: QuoteItem[];
  notes?: string;
}

export interface PaymentCardData {
  orderCode: string;
  method: 'pix' | 'credito';
  amount: number;
  status: 'aguardando' | 'pago' | 'expirado';
  pixCode?: string;
  installments?: number;
  transactionId?: string;
  paidAt?: string;
  deliveryAddress?: string;
}

export interface QuickReplyOption {
  id: string;
  label: string;
  value: string;
}

export type MessageAuthor = 'client' | 'bot' | 'attendant' | 'system';

export interface ChatMessage {
  id: string;
  chatId: string;
  author: MessageAuthor;
  authorName: string;
  text: string;
  timestamp: string;
  quickReplies?: QuickReplyOption[];
  quote?: QuoteCardData;
  payment?: PaymentCardData;
  attachmentLabel?: string;
  audioUrl?: string;
  imageUrl?: string;
  orderEvent?: OrderTimelineEvent;
  orderCardCode?: string;
  visibility?: 'all' | 'client_only' | 'attendant_only';
}

export type QueueBucket = 'fila' | 'abertas' | 'aguardando' | 'encerradas';

export interface ChatConversation {
  id: string;
  uid: string;
  title: string;
  customerName?: string;
  customerPhone?: string;
  customerCity?: string;
  customerAddress?: string;
  deliveryAddress?: string;
  paymentMethod?: PaymentMethod;
  approvedQuoteTotal?: number;
  approvedQuoteNumber?: string;
  orderCode?: string;
  orderStage?: OrderStage;
  syncedOrderEventIds?: string[];
  companyName?: string;
  billedOrdersEnabled?: boolean;
  origin?: EntryOrigin;
  category: ChatCategory;
  status: ChatStatus;
  priority?: FlowPriority;
  priorityReason?: string;
  returnedFromClosedQuote?: boolean;
  resolutionReason?: ResolutionReason;
  humanContactStartedAt?: string;
  waitingSince?: string;
  autoCloseAt?: string;
  closedAt?: string;
  slaPaused?: boolean;
  slaStartedAt?: string;
  slaPausedAt?: string;
  isLocked?: boolean;
  originChatId?: string;
  originQuoteNumber?: string;
  convertedToChatId?: string;
  linkedOrderCode?: string;
  branch: string;
  vehicleId?: string;
  vehicleLabel?: string;
  botStage: BotStage;
  flowSelection?: string;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
  assignedAttendant?: string;
  assignedAttendantUid?: string;
  customerDocument?: string;
  lastMessagePreview?: string;
  complaintStatus?: ComplaintStatus;
  complaintAdminNote?: string;
  complaintUpdatedBy?: string;
  messages: ChatMessage[];
}
