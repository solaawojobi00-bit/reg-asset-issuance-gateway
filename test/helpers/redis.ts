import { Redis } from 'ioredis';
import { RedisMemoryServer } from 'redis-memory-server';

export interface TestRedis {
  client: Redis;
  stop: () => Promise<void>;
}

export async function startTestRedis(): Promise<TestRedis> {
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
