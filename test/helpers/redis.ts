import { Redis } from 'ioredis';

export interface TestRedis {
  client: Redis;
  stop: () => Promise<void>;
}

/**
 * Requires a real Redis 7 instance reachable at TEST_REDIS_URL. CI
 * provides one via a `redis:7-alpine` service container. Locally, start
 * one with Docker (`docker run --rm -p 6379:6379 redis:7-alpine`) or via
 * WSL2 — see CONTRIBUTING.md#tests-need-a-real-redis.
 *
 * There is deliberately no in-memory/emulated fallback here: this suite
 * exercises HSET/XADD/XRANGE against the real thing, and an emulated
 * Redis that's silently version-incompatible (as `redis-memory-server`'s
 * Windows fallback binary is) would make tests pass or fail for the
 * wrong reasons instead of failing loudly.
 */
export async function startTestRedis(): Promise<TestRedis> {
  const externalUrl = process.env.TEST_REDIS_URL;
  if (!externalUrl) {
    throw new Error(
      'TEST_REDIS_URL is not set. The test suite requires a real Redis 7 ' +
        'instance to run against — start one with ' +
        '`docker run --rm -p 6379:6379 redis:7-alpine` (or via WSL2) and set ' +
        'TEST_REDIS_URL=redis://127.0.0.1:6379, then re-run the tests. ' +
        'See CONTRIBUTING.md for details.',
    );
  }

  const client = new Redis(externalUrl, { lazyConnect: false });
  return {
    client,
    stop: async () => {
      await client.quit();
    },
  };
}
