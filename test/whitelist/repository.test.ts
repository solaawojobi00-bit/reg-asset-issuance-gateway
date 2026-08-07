import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WhitelistRepository } from '../../src/whitelist/repository.js';
import type { WhitelistEntry } from '../../src/whitelist/types.js';
import { startTestRedis, type TestRedis } from '../helpers/redis.js';

describe('WhitelistRepository', () => {
  let testRedis: TestRedis;
  let repository: WhitelistRepository;

  beforeAll(async () => {
    testRedis = await startTestRedis();
    repository = new WhitelistRepository(testRedis.client);
  });

  afterAll(async () => {
    await testRedis.stop();
  });

  const publicKey = 'GABCD1234EXAMPLE';

  function makeEntry(overrides: Partial<WhitelistEntry> = {}): WhitelistEntry {
    return {
      publicKey,
      kycStatus: 'approved',
      addedAt: '2026-01-01T00:00:00.000Z',
      addedBy: 'test-admin',
      updatedAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    };
  }

  it('returns null for an entry that does not exist', async () => {
    const result = await repository.findByPublicKey('GNOTFOUND');
    expect(result).toBeNull();
  });

  it('saves and retrieves an entry', async () => {
    const entry = makeEntry();
    await repository.save(entry);

    const found = await repository.findByPublicKey(publicKey);
    expect(found).toEqual(entry);
  });

  it('reports existence correctly', async () => {
    await repository.save(makeEntry());
    expect(await repository.exists(publicKey)).toBe(true);
    expect(await repository.exists('GSOMEOTHERKEY')).toBe(false);
  });

  it('lists all whitelisted public keys via the index', async () => {
    await repository.save(makeEntry({ publicKey: 'GFIRSTKEY' }));
    await repository.save(makeEntry({ publicKey: 'GSECONDKEY' }));

    const keys = await repository.listPublicKeys();
    expect(keys).toEqual(expect.arrayContaining(['GFIRSTKEY', 'GSECONDKEY']));
  });

  it('removes an entry and its index reference', async () => {
    const removeKey = 'GTOREMOVE';
    await repository.save(makeEntry({ publicKey: removeKey }));
    expect(await repository.exists(removeKey)).toBe(true);

    await repository.remove(removeKey);

    expect(await repository.exists(removeKey)).toBe(false);
    expect(await repository.listPublicKeys()).not.toContain(removeKey);
  });
});
