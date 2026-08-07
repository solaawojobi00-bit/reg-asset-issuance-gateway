import type { KycStatus } from '../whitelist/types.js';

/**
 * Interface a real KYC vendor integration would implement. v1 ships only
 * the MockKycProvider below; swapping providers should never require
 * changes to callers.
 */
export interface KycProvider {
  checkStatus(publicKey: string): Promise<KycStatus>;
}

/**
 * Deterministic stub: every public key is "approved" unless it appears in
 * KYC_REJECTED_KEYS or KYC_PENDING_KEYS (comma-separated env overrides),
 * which lets the demo and tests exercise the reject/pending paths without
 * a real KYC vendor.
 */
export class MockKycProvider implements KycProvider {
  private readonly rejected: Set<string>;
  private readonly pending: Set<string>;

  constructor(rejectedKeys: string[] = [], pendingKeys: string[] = []) {
    this.rejected = new Set(rejectedKeys);
    this.pending = new Set(pendingKeys);
  }

  async checkStatus(publicKey: string): Promise<KycStatus> {
    if (this.rejected.has(publicKey)) return 'rejected';
    if (this.pending.has(publicKey)) return 'pending';
    return 'approved';
  }
}
