import {
  Account,
  Asset,
  BASE_FEE,
  Keypair,
  Networks,
  Operation,
  Transaction,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuditRepository } from '../../src/audit/repository.js';
import { MockKycProvider } from '../../src/kyc/provider.js';
import { Sep8ApproveService } from '../../src/sep8/approveService.js';
import { WhitelistRepository } from '../../src/whitelist/repository.js';
import { WhitelistService } from '../../src/whitelist/service.js';
import { startTestRedis, type TestRedis } from '../helpers/redis.js';

const ISSUER = Keypair.random();
const WHITELISTED_INVESTOR = Keypair.random();
const NON_WHITELISTED_INVESTOR = Keypair.random();
const REGULATED_ASSET = new Asset('REGBOND', ISSUER.publicKey());

function buildPaymentTx(destination: string, asset: Asset): string {
  const sourceAccount = new Account(ISSUER.publicKey(), '1');
  const tx = new TransactionBuilder(sourceAccount, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.payment({ destination, asset, amount: '10' }))
    .setTimeout(60)
    .build();
  return tx.toXDR();
}

describe('Sep8ApproveService', () => {
  let testRedis: TestRedis;
  let approveService: Sep8ApproveService;
  let auditRepository: AuditRepository;

  beforeAll(async () => {
    testRedis = await startTestRedis();
    const whitelistRepository = new WhitelistRepository(testRedis.client);
    const whitelistService = new WhitelistService(whitelistRepository, new MockKycProvider());
    auditRepository = new AuditRepository(testRedis.client, 'audit:events:sep8-test');

    await whitelistService.addInvestor({
      publicKey: WHITELISTED_INVESTOR.publicKey(),
      addedBy: 'test-admin',
    });

    approveService = new Sep8ApproveService(
      whitelistService,
      auditRepository,
      ISSUER.secret(),
      REGULATED_ASSET,
      Networks.TESTNET,
    );
  });

  afterAll(async () => {
    await testRedis.stop();
  });

  it('approves and co-signs a payment to a whitelisted investor', async () => {
    const txXdr = buildPaymentTx(WHITELISTED_INVESTOR.publicKey(), REGULATED_ASSET);
    const result = await approveService.approve(txXdr);

    expect(result.status).toBe('success');
    if (result.status === 'success') {
      const signedTx = new Transaction(result.tx, Networks.TESTNET);
      expect(signedTx.signatures).toHaveLength(1);
    }
  });

  it('rejects a payment to a non-whitelisted investor', async () => {
    const txXdr = buildPaymentTx(NON_WHITELISTED_INVESTOR.publicKey(), REGULATED_ASSET);
    const result = await approveService.approve(txXdr);

    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') {
      expect(result.error).toContain('not_authorized');
    }
  });

  it('rejects a transaction with no operation in the regulated asset', async () => {
    const otherAsset = new Asset('OTHER', ISSUER.publicKey());
    const txXdr = buildPaymentTx(WHITELISTED_INVESTOR.publicKey(), otherAsset);
    const result = await approveService.approve(txXdr);

    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') {
      expect(result.error).toContain('no_regulated_asset_operation');
    }
  });

  it('rejects an unparseable transaction envelope', async () => {
    const result = await approveService.approve('not-valid-xdr');
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') {
      expect(result.error).toContain('unparseable');
    }
  });

  it('records an audit event on approval', async () => {
    const events = await auditRepository.listAll();
    const approveEvents = events.filter((e) => e.type === 'sep8_approve');
    expect(approveEvents.length).toBeGreaterThan(0);
  });
});
