import { Redis } from 'ioredis';
import { RedisMemoryServer } from 'redis-memory-server';

export interface TestRedis {
  client: Redis;
  stop: () => Promise<void>;
}

/**
 * Uses a real Redis reachable at TEST_REDIS_URL when set (CI provides one
 * via a service container — building redis-memory-server's bundled Redis
 * Stack from source is too heavy/fragile to depend on in CI). Falls back
 * to an ephemeral redis-memory-server instance for local development, so
 * `npm test` needs no external services.
 */
export async function startTestRedis(): Promise<TestRedis> {
  const externalUrl = process.env.TEST_REDIS_URL;
  if (externalUrl) {
    const client = new Redis(externalUrl, { lazyConnect: false });
    return {
      client,
      stop: async () => {
        await client.quit();
      },
    };
  }

  const server = new RedisMemoryServer();
  const host = await server.getHost();
  const port = await server.getPort();
  const client = new Redis({ host, port, lazyConnect: false });

  return {
    client,
    stop: async () => {
      await client.quit();
      await server.stop();
    },
  };
}
