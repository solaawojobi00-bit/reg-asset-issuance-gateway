import type { Asset } from '@stellar/stellar-sdk';
import { AuditRepository } from './audit/repository.js';
import { env } from './config/env.js';
import { IssuanceService } from './issuance/service.js';
import { MockKycProvider } from './kyc/provider.js';
import { getRedisClient } from './redis/client.js';
import { Sep8ApproveService } from './sep8/approveService.js';
import { getRegulatedAsset } from './stellar/asset.js';
import { getHorizonServer, networkPassphrase } from './stellar/network.js';
import { WhitelistRepository } from './whitelist/repository.js';
import { WhitelistService } from './whitelist/service.js';

export interface Container {
  regulatedAsset: Asset;
  whitelistService: WhitelistService;
  auditRepository: AuditRepository;
  sep8ApproveService: Sep8ApproveService;
  issuanceService: IssuanceService;
}

export function buildContainer(): Container {
  const redis = getRedisClient();
  const regulatedAsset = getRegulatedAsset();

  const kycProvider = new MockKycProvider();
  const whitelistRepository = new WhitelistRepository(redis);
  const whitelistService = new WhitelistService(whitelistRepository, kycProvider);

  const auditRepository = new AuditRepository(redis, env.AUDIT_STREAM_KEY);

  const sep8ApproveService = new Sep8ApproveService(
    whitelistService,
    auditRepository,
    env.ISSUER_SECRET_KEY,
    regulatedAsset,
    networkPassphrase,
  );

  const issuanceService = new IssuanceService(
    getHorizonServer(),
    whitelistService,
    auditRepository,
    env.ISSUER_SECRET_KEY,
    regulatedAsset,
    networkPassphrase,
  );

  return {
    regulatedAsset,
    whitelistService,
    auditRepository,
    sep8ApproveService,
    issuanceService,
  };
}
