export type KycStatus = 'pending' | 'approved' | 'rejected';

export interface WhitelistEntry {
  publicKey: string;
  kycStatus: KycStatus;
  addedAt: string;
  addedBy: string;
  updatedAt: string;
}

export interface AddWhitelistEntryInput {
  publicKey: string;
  addedBy: string;
  kycStatus?: KycStatus;
}
