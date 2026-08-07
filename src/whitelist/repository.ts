import type { Redis } from 'ioredis';
import type { KycStatus, WhitelistEntry } from './types.js';

const INDEX_KEY = 'whitelist:index';

function entryKey(publicKey: string): string {
  return `whitelist:${publicKey}`;
}

function requireField(hash: Record<string, string>, field: string): string {
  const value = hash[field];
  if (value === undefined) {
    throw new Error(`Corrupt whitelist entry: missing field "${field}"`);
  }
  return value;
}

function toEntry(hash: Record<string, string>): WhitelistEntry {
  return {
    publicKey: requireField(hash, 'publicKey'),
    kycStatus: requireField(hash, 'kycStatus') as KycStatus,
    addedAt: requireField(hash, 'addedAt'),
    addedBy: requireField(hash, 'addedBy'),
    updatedAt: requireField(hash, 'updatedAt'),
  };
}

export class WhitelistRepository {
  constructor(private readonly redis: Redis) {}

  async save(entry: WhitelistEntry): Promise<void> {
    const key = entryKey(entry.publicKey);
    await this.redis
      .multi()
      .hmset(key, {
        publicKey: entry.publicKey,
        kycStatus: entry.kycStatus,
        addedAt: entry.addedAt,
        addedBy: entry.addedBy,
        updatedAt: entry.updatedAt,
      })
      .sadd(INDEX_KEY, entry.publicKey)
      .exec();
  }

  async findByPublicKey(publicKey: string): Promise<WhitelistEntry | null> {
    const hash = await this.redis.hgetall(entryKey(publicKey));
    if (!hash || Object.keys(hash).length === 0) {
      return null;
    }
    return toEntry(hash);
  }

  async exists(publicKey: string): Promise<boolean> {
    const result = await this.redis.exists(entryKey(publicKey));
    return result === 1;
  }

  async listPublicKeys(): Promise<string[]> {
    return this.redis.smembers(INDEX_KEY);
  }

  async remove(publicKey: string): Promise<void> {
    await this.redis.multi().del(entryKey(publicKey)).srem(INDEX_KEY, publicKey).exec();
  }
}
