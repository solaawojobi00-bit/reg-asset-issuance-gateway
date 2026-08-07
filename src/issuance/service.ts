import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import type { AuditRepository } from '../audit/repository.js';
import type { WhitelistService } from '../whitelist/service.js';

export class NotAuthorizedError extends Error {
  constructor(publicKey: string) {
    super(`${publicKey} is not whitelisted and KYC-approved; refusing to mint.`);
    this.name = 'NotAuthorizedError';
  }
}

export class TrustlineNotEstablishedError extends Error {
  constructor(publicKey: string, assetCode: string) {
    super(
      `${publicKey} has no trustline to ${assetCode}. The destination account must submit a ` +
        'changeTrust operation for this asset before the issuer can authorize and mint to it.',
    );
    this.name = 'TrustlineNotEstablishedError';
  }
}

export interface MintResult {
  transactionHash: string;
  trustlineAuthorizationTransactionHash: string | null;
}

/**
 * The subset of Horizon.Server this service depends on, expressed
 * structurally so tests can inject a fake without extending the SDK class.
 */
export type HorizonClient = Pick<Horizon.Server, 'loadAccount' | 'submitTransaction'>;

/**
 * Handles the two on-chain steps required before a regulated asset can move
 * to a fresh investor wallet: authorizing their (pre-existing) trustline,
 * then minting via an issuer-to-investor payment.
 */
export class IssuanceService {
  constructor(
    private readonly server: HorizonClient,
    private readonly whitelistService: WhitelistService,
    private readonly auditRepository: AuditRepository,
    private readonly issuerSecretKey: string,
    private readonly regulatedAsset: Asset,
    private readonly networkPassphrase: string,
  ) {}

  async mintToInvestor(destinationPublicKey: string, amount: string): Promise<MintResult> {
    const authorized = await this.whitelistService.isAuthorized(destinationPublicKey);
    if (!authorized) {
      await this.auditRepository.record({
        type: 'issuance',
        actor: 'issuer',
        subject: destinationPublicKey,
        outcome: 'failure',
        detail: { reason: 'not_whitelisted_or_kyc_not_approved', amount },
      });
      throw new NotAuthorizedError(destinationPublicKey);
    }

    const trustlineAuthorizationTransactionHash =
      await this.ensureTrustlineAuthorized(destinationPublicKey);

    const issuerKeypair = Keypair.fromSecret(this.issuerSecretKey);
    const issuerAccount = await this.server.loadAccount(issuerKeypair.publicKey());

    const transaction = new TransactionBuilder(issuerAccount, {
      fee: BASE_FEE,
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        Operation.payment({
          destination: destinationPublicKey,
          asset: this.regulatedAsset,
          amount,
        }),
      )
      .setTimeout(60)
      .build();

    transaction.sign(issuerKeypair);
    const response = await this.server.submitTransaction(transaction);

    await this.auditRepository.record({
      type: 'issuance',
      actor: 'issuer',
      subject: destinationPublicKey,
      outcome: 'success',
      detail: { amount, transactionHash: response.hash },
    });

    return {
      transactionHash: response.hash,
      trustlineAuthorizationTransactionHash,
    };
  }

  /**
   * Authorizes the destination's trustline to the regulated asset if it
   * isn't already authorized. Assumes the destination has already created
   * the trustline itself (changeTrust) — the issuer can only authorize an
   * existing trustline, not create one on the holder's behalf.
   */
  private async ensureTrustlineAuthorized(destinationPublicKey: string): Promise<string | null> {
    const destinationAccount = await this.server.loadAccount(destinationPublicKey);
    const balance = destinationAccount.balances.find(
      (b) =>
        b.asset_type !== 'native' &&
        'asset_code' in b &&
        b.asset_code === this.regulatedAsset.getCode() &&
        'asset_issuer' in b &&
        b.asset_issuer === this.regulatedAsset.getIssuer(),
    );

    if (!balance || !('is_authorized' in balance)) {
      throw new TrustlineNotEstablishedError(destinationPublicKey, this.regulatedAsset.getCode());
    }

    if (balance.is_authorized) {
      return null;
    }

    const issuerKeypair = Keypair.fromSecret(this.issuerSecretKey);
    const issuerAccount = await this.server.loadAccount(issuerKeypair.publicKey());

    const transaction = new TransactionBuilder(issuerAccount, {
      fee: BASE_FEE,
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        Operation.setTrustLineFlags({
          trustor: destinationPublicKey,
          asset: this.regulatedAsset,
          flags: { authorized: true },
        }),
      )
      .setTimeout(60)
      .build();

    transaction.sign(issuerKeypair);
    const response = await this.server.submitTransaction(transaction);
    return response.hash;
  }
}
