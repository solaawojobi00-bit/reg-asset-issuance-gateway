import { Router } from 'express';
import type { AuditRepository } from '../audit/repository.js';
import { asyncHandler } from '../util/asyncHandler.js';
import { InvalidPublicKeyError, WhitelistService } from './service.js';

export function createWhitelistRouter(
  whitelistService: WhitelistService,
  auditRepository: AuditRepository,
): Router {
  const router = Router();

  router.post(
    '/',
    asyncHandler(async (req, res) => {
      const { publicKey, addedBy } = req.body as { publicKey?: string; addedBy?: string };

      if (!publicKey || !addedBy) {
        res.status(400).json({ error: 'publicKey and addedBy are required' });
        return;
      }

      try {
        const entry = await whitelistService.addInvestor({ publicKey, addedBy });
        await auditRepository.record({
          type: 'whitelist_add',
          actor: addedBy,
          subject: publicKey,
          outcome: 'success',
          detail: { kycStatus: entry.kycStatus },
        });
        res.status(201).json(entry);
      } catch (error) {
        if (error instanceof InvalidPublicKeyError) {
          res.status(400).json({ error: error.message });
          return;
        }
        throw error;
      }
    }),
  );

  router.get(
    '/:publicKey',
    asyncHandler(async (req, res) => {
      const publicKey = req.params.publicKey;
      if (!publicKey) {
        res.status(400).json({ error: 'publicKey is required' });
        return;
      }
      const entry = await whitelistService.getInvestor(publicKey);
      if (!entry) {
        res.status(404).json({ error: 'Investor not found in whitelist' });
        return;
      }
      res.json(entry);
    }),
  );

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      const entries = await whitelistService.listInvestors();
      res.json({ entries });
    }),
  );

  return router;
}
