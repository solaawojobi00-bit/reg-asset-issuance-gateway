import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  STELLAR_NETWORK: z.enum(['testnet', 'mainnet']).default('testnet'),
  HORIZON_URL: z.string().url().default('https://horizon-testnet.stellar.org'),

  ISSUER_PUBLIC_KEY: z.string().min(1, 'ISSUER_PUBLIC_KEY is required'),
  ISSUER_SECRET_KEY: z.string().min(1, 'ISSUER_SECRET_KEY is required'),

  DISTRIBUTOR_PUBLIC_KEY: z.string().optional(),
  DISTRIBUTOR_SECRET_KEY: z.string().optional(),

  ASSET_CODE: z.string().min(1).max(12).default('REGBOND'),

  REDIS_URL: z.string().min(1).default('redis://127.0.0.1:6379'),
  AUDIT_STREAM_KEY: z.string().min(1).default('audit:events'),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const env = loadEnv();
