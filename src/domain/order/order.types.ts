export const USER_ROLES = ['CUSTOMER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const PROVIDERS = ['GOOGLE', 'MICROSOFT'] as const;
export type ProviderType = (typeof PROVIDERS)[number];

export const ORDER_STATUSES = ['PENDING', 'PROVISIONING', 'ACTIVE', 'FAILED'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const MAILBOX_STATUSES = ['PENDING', 'ACTIVE', 'FAILED'] as const;
export type MailboxStatus = (typeof MAILBOX_STATUSES)[number];

export const ACTOR_TYPES = ['CUSTOMER', 'ADMIN', 'WORKER', 'SYSTEM'] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export interface OrderActor {
  type: ActorType;
  id: string;
}

export interface MailboxRecord {
  id: string;
  orderId: string;
  index: number;
  status: MailboxStatus;
  externalId: string | null;
  idempotencyKey: string;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditLogRecord {
  id: string;
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: ActorType;
  actorId: string;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface OrderRecord {
  id: string;
  customerId: string;
  domain: string;
  provider: ProviderType;
  mailboxCount: number;
  status: OrderStatus;
  idempotencyKey: string;
  attempt: number;
  lockedBy: string | null;
  lockedUntil: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderDetailRecord extends OrderRecord {
  mailboxes: MailboxRecord[];
  auditLogs: AuditLogRecord[];
}
