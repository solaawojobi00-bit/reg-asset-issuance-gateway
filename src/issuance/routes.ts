import { Router } from 'express';
import { asyncHandler } from '../util/asyncHandler.js';
import {
  NotAuthorizedError,
  TrustlineNotEstablishedError,
  type IssuanceService,
} from './service.js';

export function createIssuanceRouter(issuanceService: IssuanceService): Router {
  const router = Router();

  router.post(
    '/mint',
    asyncHandler(async (req, res) => {
      const { destinationPublicKey, amount } = req.body as {
        destinationPublicKey?: string;
        amount?: string;
      };

      if (!destinationPublicKey || !amount) {
        res.status(400).json({ error: 'destinationPublicKey and amount are required' });
        return;
      }

      try {
        const result = await issuanceService.mintToInvestor(destinationPublicKey, amount);
        res.status(201).json(result);
      } catch (error) {
        if (error instanceof NotAuthorizedError) {
          res.status(403).json({ error: error.message });
          return;
        }
        if (error instanceof TrustlineNotEstablishedError) {
          res.status(409).json({ error: error.message });
          return;
        }
        throw error;
      }
    }),
  );

  return router;
}
