import type { Redis } from 'ioredis';
import type { AuditEvent, RecordAuditEventInput } from './types.js';

/**
 * Backed by a Redis list (RPUSH/LRANGE) rather than a Stream — v1 has no
 * need for consumer groups, and a list keeps the audit log readable on
 * any Redis-protocol-compatible server (including older ones).
 */
export class AuditRepository {
  constructor(
    private readonly redis: Redis,
    private readonly listKey: string,
  ) {}

  async record(input: RecordAuditEventInput): Promise<AuditEvent> {
    const event: AuditEvent = { ...input, timestamp: new Date().toISOString() };
    await this.redis.rpush(this.listKey, JSON.stringify(event));
    return event;
  }

  async listAll(): Promise<AuditEvent[]> {
    const entries = await this.redis.lrange(this.listKey, 0, -1);
    return entries.map((entry) => JSON.parse(entry) as AuditEvent);
  }
}
