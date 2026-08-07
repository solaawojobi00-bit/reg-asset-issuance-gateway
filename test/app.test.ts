import { Account, Asset, Keypair, Networks } from '@stellar/stellar-sdk';
import type { Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AuditRepository } from '../src/audit/repository.js';
import type { Container } from '../src/container.js';
import type { HorizonClient } from '../src/issuance/service.js';
import { IssuanceService } from '../src/issuance/service.js';
import { MockKycProvider } from '../src/kyc/provider.js';
import { Sep8ApproveService } from '../src/sep8/approveService.js';
import { WhitelistRepository } from '../src/whitelist/repository.js';
import { WhitelistService } from '../src/whitelist/service.js';
import { startTestRedis, type TestRedis } from './helpers/redis.js';

const ISSUER = Keypair.random();
const REGULATED_ASSET = new Asset('REGBOND', ISSUER.publicKey());

class NoopHorizonServer implements HorizonClient {
  async loadAccount(accountId: string): ReturnType<HorizonClient['loadAccount']> {
    return new Account(accountId, '1') as never;
  }
  async submitTransaction(): ReturnType<HorizonClient['submitTransaction']> {
    return { hash: 'noop-hash' } as never;
  }
}

describe('app', () => {
  let testRedis: TestRedis;
  let app: Express;
  let baseUrl: string;
  let close: () => void;

  beforeAll(async () => {
    testRedis = await startTestRedis();

    const whitelistService = new WhitelistService(
      new WhitelistRepository(testRedis.client),
      new MockKycProvider(),
    );
    const auditRepository = new AuditRepository(testRedis.client, 'audit:events:app-test');
    const sep8ApproveService = new Sep8ApproveService(
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );
    const issuanceService = new IssuanceService(
      new NoopHorizonServer(),
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );

    const container: Container = {
      regulatedAsset: REGULATED_ASSET,
      whitelistService,
      auditRepository,
      sep8ApproveService,
      issuanceService,
    };

    app = createApp(container);
    const server = app.listen(0);
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('failed to bind test server');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    close = () => server.close();
  });

  afterAll(async () => {
    close();
    await testRedis.stop();
  });

  it('responds to the health check', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('validates required fields on whitelist add', async () => {
    const res = await fetch(`${baseUrl}/whitelist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it('adds and retrieves a whitelist entry over HTTP', async () => {
    const publicKey = Keypair.random().publicKey();

    const addRes = await fetch(`${baseUrl}/whitelist`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ publicKey, addedBy: 'test' }),
    });
    expect(addRes.status).toBe(201);

    const getRes = await fetch(`${baseUrl}/whitelist/${publicKey}`);
    expect(getRes.status).toBe(200);
    const entry = (await getRes.json()) as { publicKey: string };
    expect(entry.publicKey).toBe(publicKey);
  });

  it('returns 404 for an unknown investor', async () => {
    const res = await fetch(`${baseUrl}/whitelist/${Keypair.random().publicKey()}`);
    expect(res.status).toBe(404);
  });

  it('validates required fields on sep8 approve', async () => {
    const res = await fetch(`${baseUrl}/sep8/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });
});
