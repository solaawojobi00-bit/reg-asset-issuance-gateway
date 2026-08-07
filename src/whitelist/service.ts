import { StrKey } from '@stellar/stellar-sdk';
import type { KycProvider } from '../kyc/provider.js';
import type { WhitelistRepository } from './repository.js';
import type { AddWhitelistEntryInput, WhitelistEntry } from './types.js';

export class InvalidPublicKeyError extends Error {
  constructor(publicKey: string) {
    super(`"${publicKey}" is not a valid Stellar public key`);
    this.name = 'InvalidPublicKeyError';
  }
}

export class WhitelistService {
  constructor(
    private readonly repository: WhitelistRepository,
    private readonly kycProvider: KycProvider,
  ) {}

  async addInvestor(input: AddWhitelistEntryInput): Promise<WhitelistEntry> {
    if (!StrKey.isValidEd25519PublicKey(input.publicKey)) {
      throw new InvalidPublicKeyError(input.publicKey);
    }

    const kycStatus = input.kycStatus ?? (await this.kycProvider.checkStatus(input.publicKey));
    const now = new Date().toISOString();

    const entry: WhitelistEntry = {
      publicKey: input.publicKey,
      kycStatus,
      addedAt: now,
      addedBy: input.addedBy,
      updatedAt: now,
    };

    await this.repository.save(entry);
    return entry;
  }

  async getInvestor(publicKey: string): Promise<WhitelistEntry | null> {
    return this.repository.findByPublicKey(publicKey);
  }

  async listInvestors(): Promise<WhitelistEntry[]> {
    const keys = await this.repository.listPublicKeys();
    const entries = await Promise.all(keys.map((key) => this.repository.findByPublicKey(key)));
    return entries.filter((entry): entry is WhitelistEntry => entry !== null);
  }

  async isAuthorized(publicKey: string): Promise<boolean> {
    const entry = await this.repository.findByPublicKey(publicKey);
    return entry !== null && entry.kycStatus === 'approved';
  }
}
