import type { Redis } from 'ioredis';
import type { AuditEvent, AuditEventType, AuditOutcome, RecordAuditEventInput } from './types.js';

function requireField(record: Record<string, string>, field: string): string {
  const value = record[field];
  if (value === undefined) {
    throw new Error(`Corrupt audit stream entry: missing field "${field}"`);
  }
  return value;
}

function toEvent([, fields]: [id: string, fields: string[]]): AuditEvent {
  const record: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    const key = fields[i];
    const value = fields[i + 1];
    if (key !== undefined && value !== undefined) {
      record[key] = value;
    }
  }
  return {
    type: requireField(record, 'type') as AuditEventType,
    actor: requireField(record, 'actor'),
    subject: requireField(record, 'subject'),
    outcome: requireField(record, 'outcome') as AuditOutcome,
    detail: JSON.parse(requireField(record, 'detail')) as Record<string, unknown>,
    timestamp: requireField(record, 'timestamp'),
  };
}

/**
 * Backed by a Redis Stream (XADD/XRANGE) — ordered and append-only, the
 * right primitive for a compliance audit log.
 */
export class AuditRepository {
  constructor(
    private readonly redis: Redis,
    private readonly streamKey: string,
  ) {}

  async record(input: RecordAuditEventInput): Promise<AuditEvent> {
    const event: AuditEvent = { ...input, timestamp: new Date().toISOString() };
    await this.redis.xadd(
      this.streamKey,
      '*',
      'type',
      event.type,
      'actor',
      event.actor,
      'subject',
      event.subject,
      'outcome',
      event.outcome,
      'detail',
      JSON.stringify(event.detail),
      'timestamp',
      event.timestamp,
    );
    return event;
  }

  async listAll(): Promise<AuditEvent[]> {
    const entries = await this.redis.xrange(this.streamKey, '-', '+');
    return entries.map(toEvent);
  }
}
