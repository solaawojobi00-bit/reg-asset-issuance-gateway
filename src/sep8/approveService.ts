import { Asset, Keypair, Transaction } from '@stellar/stellar-sdk';
import type { AuditRepository } from '../audit/repository.js';
import type { WhitelistService } from '../whitelist/service.js';
import type { ApproveResponseBody } from './types.js';

export class Sep8ApproveService {
  constructor(
    private readonly whitelistService: WhitelistService,
    private readonly auditRepository: AuditRepository,
    private readonly issuerSecretKey: string,
    private readonly regulatedAsset: Asset,
    private readonly networkPassphrase: string,
  ) {}

  async approve(txXdr: string): Promise<ApproveResponseBody> {
    let transaction: Transaction;
    try {
      transaction = new Transaction(txXdr, this.networkPassphrase);
    } catch {
      return this.reject('unparseable', 'Unable to parse the submitted transaction envelope.');
    }

    const destinations = this.extractRegulatedAssetDestinations(transaction);
    if (destinations.length === 0) {
      return this.reject(
        'no_regulated_asset_operation',
        `Transaction does not contain a payment operation in ${this.regulatedAsset.getCode()}.`,
      );
    }

    for (const destination of destinations) {
      const authorized = await this.whitelistService.isAuthorized(destination);
      if (!authorized) {
        await this.auditRepository.record({
          type: 'sep8_reject',
          actor: destination,
          subject: destination,
          outcome: 'failure',
          detail: { reason: 'not_whitelisted_or_kyc_not_approved' },
        });
        return this.reject(
          'not_authorized',
          `Destination account ${destination} is not on the approved investor whitelist.`,
        );
      }
    }

    transaction.sign(Keypair.fromSecret(this.issuerSecretKey));

    await this.auditRepository.record({
      type: 'sep8_approve',
      actor: 'issuer',
      subject: destinations.join(','),
      outcome: 'success',
      detail: { destinations },
    });

    return { status: 'success', tx: transaction.toXDR() };
  }

  private extractRegulatedAssetDestinations(transaction: Transaction): string[] {
    const destinations: string[] = [];
    for (const op of transaction.operations) {
      if (op.type === 'payment' && this.isRegulatedAsset(op.asset)) {
        destinations.push(op.destination);
      }
    }
    return destinations;
  }

  private isRegulatedAsset(asset: Asset): boolean {
    return asset.equals(this.regulatedAsset);
  }

  private async reject(code: string, message: string): Promise<ApproveResponseBody> {
    return { status: 'rejected', error: `${code}: ${message}` };
  }
}
