import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MockKycProvider } from '../../src/kyc/provider.js';
import { WhitelistRepository } from '../../src/whitelist/repository.js';
import { InvalidPublicKeyError, WhitelistService } from '../../src/whitelist/service.js';
import { startTestRedis, type TestRedis } from '../helpers/redis.js';

// Valid Stellar ed25519 public keys (generated with Keypair.random()) — one
// per test so state added by one `it` never leaks into another.
const KEY_FOR_LISTING_A = 'GCDGFW25H4OXKGVJPBV73TXUPPGQHX53VZ6YGIPAA4HFYXGXU5GVQIGL';
const KEY_FOR_LISTING_B = 'GANE34FRHPACS4APMUIOX43UADZ5K4P42O5WKC6BAP7BYC2NEY7M6PYK';
const KEY_FOR_ADD = 'GA5FBUU6WHFGV73TRUMXLDBLR6Z3TNDPQXSM2SH5TWNQPUP6UPNKNTQ7';
const KEY_FOR_AUTHORIZATION = 'GCBYKPJPW7JPNDTBFMCNXHO3H6STEURALHEUVYKVEHZP5CY6FXRWO7BH';
const KEY_REJECTED = 'GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37';

describe('WhitelistService', () => {
  let testRedis: TestRedis;
  let service: WhitelistService;

  beforeAll(async () => {
    testRedis = await startTestRedis();
    const repository = new WhitelistRepository(testRedis.client);
    const kycProvider = new MockKycProvider([KEY_REJECTED]);
    service = new WhitelistService(repository, kycProvider);
  });

  afterAll(async () => {
    await testRedis.stop();
  });

  it('rejects an invalid Stellar public key', async () => {
    await expect(
      service.addInvestor({ publicKey: 'not-a-real-key', addedBy: 'admin' }),
    ).rejects.toThrow(InvalidPublicKeyError);
  });

  it('adds an investor and picks up the KYC status from the provider', async () => {
    const entry = await service.addInvestor({ publicKey: KEY_FOR_ADD, addedBy: 'admin' });
    expect(entry.kycStatus).toBe('approved');
    expect(entry.addedBy).toBe('admin');

    const fetched = await service.getInvestor(KEY_FOR_ADD);
    expect(fetched).toEqual(entry);
  });

  it('is not authorized until whitelisted and KYC-approved', async () => {
    expect(await service.isAuthorized(KEY_FOR_AUTHORIZATION)).toBe(false);
    await service.addInvestor({ publicKey: KEY_FOR_AUTHORIZATION, addedBy: 'admin' });
    expect(await service.isAuthorized(KEY_FOR_AUTHORIZATION)).toBe(true);
  });

  it('is not authorized when the KYC provider reports rejection', async () => {
    await service.addInvestor({ publicKey: KEY_REJECTED, addedBy: 'admin' });
    expect(await service.isAuthorized(KEY_REJECTED)).toBe(false);
  });

  it('lists all added investors', async () => {
    await service.addInvestor({ publicKey: KEY_FOR_LISTING_A, addedBy: 'admin' });
    await service.addInvestor({ publicKey: KEY_FOR_LISTING_B, addedBy: 'admin' });

    const entries = await service.listInvestors();
    const keys = entries.map((e) => e.publicKey);
    expect(keys).toEqual(expect.arrayContaining([KEY_FOR_LISTING_A, KEY_FOR_LISTING_B]));
  });
});
