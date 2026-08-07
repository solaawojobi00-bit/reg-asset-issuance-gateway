import { Account, Asset, Keypair, Networks } from '@stellar/stellar-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditRepository } from '../../src/audit/repository.js';
import { MockKycProvider } from '../../src/kyc/provider.js';
import type { HorizonClient } from '../../src/issuance/service.js';
import {
  IssuanceService,
  NotAuthorizedError,
  TrustlineNotEstablishedError,
} from '../../src/issuance/service.js';
import { WhitelistRepository } from '../../src/whitelist/repository.js';
import { WhitelistService } from '../../src/whitelist/service.js';
import { startTestRedis, type TestRedis } from '../helpers/redis.js';

const ISSUER = Keypair.random();
const REGULATED_ASSET = new Asset('REGBOND', ISSUER.publicKey());

interface FakeBalance {
  asset_type: 'credit_alphanum4';
  asset_code: string;
  asset_issuer: string;
  is_authorized: boolean;
}

class FakeHorizonServer implements HorizonClient {
  public submittedOperationTypes: string[] = [];
  private issuerSequence = 100n;

  constructor(private readonly destinationBalances: Record<string, FakeBalance[]>) {}

  async loadAccount(accountId: string): ReturnType<HorizonClient['loadAccount']> {
    if (accountId === ISSUER.publicKey()) {
      return new Account(accountId, this.issuerSequence.toString()) as never;
    }
    return { balances: this.destinationBalances[accountId] ?? [] } as never;
  }

  async submitTransaction(
    transaction: Parameters<HorizonClient['submitTransaction']>[0],
  ): ReturnType<HorizonClient['submitTransaction']> {
    this.issuerSequence += 1n;
    const opType = (transaction as { operations: Array<{ type: string }> }).operations[0]?.type;
    this.submittedOperationTypes.push(opType ?? 'unknown');
    return {
      hash: `fakehash-${this.submittedOperationTypes.length}`,
    } as never;
  }
}

describe('IssuanceService', () => {
  let testRedis: TestRedis;
  let whitelistService: WhitelistService;
  let auditRepository: AuditRepository;

  beforeAll(async () => {
    testRedis = await startTestRedis();
    whitelistService = new WhitelistService(
      new WhitelistRepository(testRedis.client),
      new MockKycProvider(),
    );
    auditRepository = new AuditRepository(testRedis.client, 'audit:events:issuance-test');
  });

  afterAll(async () => {
    await testRedis.stop();
  });

  it('refuses to mint to a non-whitelisted destination', async () => {
    const destination = Keypair.random().publicKey();
    const server = new FakeHorizonServer({});
    const service = new IssuanceService(
      server,
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );

    await expect(service.mintToInvestor(destination, '100')).rejects.toThrow(NotAuthorizedError);
    expect(server.submittedOperationTypes).toHaveLength(0);
  });

  it('refuses to mint when the destination has no trustline', async () => {
    const destinationKeypair = Keypair.random();
    const destination = destinationKeypair.publicKey();
    await whitelistService.addInvestor({ publicKey: destination, addedBy: 'admin' });

    const server = new FakeHorizonServer({ [destination]: [] });
    const service = new IssuanceService(
      server,
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );

    await expect(service.mintToInvestor(destination, '100')).rejects.toThrow(
      TrustlineNotEstablishedError,
    );
  });

  it('authorizes an unauthorized trustline before minting', async () => {
    const destinationKeypair = Keypair.random();
    const destination = destinationKeypair.publicKey();
    await whitelistService.addInvestor({ publicKey: destination, addedBy: 'admin' });

    const server = new FakeHorizonServer({
      [destination]: [
        {
          asset_type: 'credit_alphanum4',
          asset_code: REGULATED_ASSET.getCode(),
          asset_issuer: ISSUER.publicKey(),
          is_authorized: false,
        },
      ],
    });
    const service = new IssuanceService(
      server,
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );

    const result = await service.mintToInvestor(destination, '100');

    expect(result.trustlineAuthorizationTransactionHash).not.toBeNull();
    expect(result.transactionHash).toBeTruthy();
    expect(server.submittedOperationTypes).toEqual(['setTrustLineFlags', 'payment']);
  });

  it('skips trustline authorization when already authorized', async () => {
    const destinationKeypair = Keypair.random();
    const destination = destinationKeypair.publicKey();
    await whitelistService.addInvestor({ publicKey: destination, addedBy: 'admin' });

    const server = new FakeHorizonServer({
      [destination]: [
        {
          asset_type: 'credit_alphanum4',
          asset_code: REGULATED_ASSET.getCode(),
          asset_issuer: ISSUER.publicKey(),
          is_authorized: true,
        },
      ],
    });
    const service = new IssuanceService(
      server,
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );

    const result = await service.mintToInvestor(destination, '100');

    expect(result.trustlineAuthorizationTransactionHash).toBeNull();
    expect(server.submittedOperationTypes).toEqual(['payment']);
  });
});
