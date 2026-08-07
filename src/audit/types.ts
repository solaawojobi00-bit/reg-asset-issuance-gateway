export type AuditEventType =
  'whitelist_add' | 'sep8_approve' | 'sep8_reject' | 'issuance' | 'redemption';

export type AuditOutcome = 'success' | 'failure';

export interface AuditEvent {
  type: AuditEventType;
  actor: string;
  subject: string;
  outcome: AuditOutcome;
  detail: Record<string, unknown>;
  timestamp: string;
}

export type RecordAuditEventInput = Omit<AuditEvent, 'timestamp'>;
