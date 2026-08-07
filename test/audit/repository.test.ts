import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditRepository } from '../../src/audit/repository.js';
import { startTestRedis, type TestRedis } from '../helpers/redis.js';

describe('AuditRepository', () => {
  let testRedis: TestRedis;
  let repository: AuditRepository;

  beforeAll(async () => {
    testRedis = await startTestRedis();
    repository = new AuditRepository(testRedis.client, 'audit:events:test');
  });

  afterAll(async () => {
    await testRedis.stop();
  });

  it('records an event and returns it with a timestamp', async () => {
    const recorded = await repository.record({
      type: 'whitelist_add',
      actor: 'admin',
      subject: 'GSOMEKEY',
      outcome: 'success',
      detail: { kycStatus: 'approved' },
    });

    expect(recorded.timestamp).toBeTruthy();
    expect(recorded.type).toBe('whitelist_add');
  });

  it('lists recorded events in order with detail deserialized', async () => {
    await repository.record({
      type: 'sep8_approve',
      actor: 'issuer',
      subject: 'GDEST',
      outcome: 'success',
      detail: { destinations: ['GDEST'] },
    });

    const events = await repository.listAll();
    expect(events.length).toBeGreaterThanOrEqual(2);

    const approveEvent = events.find((e) => e.type === 'sep8_approve');
    expect(approveEvent?.detail).toEqual({ destinations: ['GDEST'] });
  });
});
