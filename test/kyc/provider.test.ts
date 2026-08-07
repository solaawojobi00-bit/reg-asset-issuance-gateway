import { describe, expect, it } from 'vitest';
import { MockKycProvider } from '../../src/kyc/provider.js';

describe('MockKycProvider', () => {
  it('defaults to approved for keys with no override', async () => {
    const provider = new MockKycProvider();
    expect(await provider.checkStatus('GANYKEY')).toBe('approved');
  });

  it('returns rejected for configured rejected keys', async () => {
    const provider = new MockKycProvider(['GREJECTED']);
    expect(await provider.checkStatus('GREJECTED')).toBe('rejected');
    expect(await provider.checkStatus('GOTHER')).toBe('approved');
  });

  it('returns pending for configured pending keys', async () => {
    const provider = new MockKycProvider([], ['GPENDING']);
    expect(await provider.checkStatus('GPENDING')).toBe('pending');
  });
});
