import { Router } from 'express';
import { asyncHandler } from '../util/asyncHandler.js';
import type { Sep8ApproveService } from './approveService.js';

export function createSep8Router(sep8ApproveService: Sep8ApproveService): Router {
  const router = Router();

  router.post(
    '/approve',
    asyncHandler(async (req, res) => {
      const { tx } = req.body as { tx?: string };

      if (!tx) {
        res.status(400).json({ status: 'rejected', error: 'missing_tx: "tx" field is required' });
        return;
      }

      const result = await sep8ApproveService.approve(tx);
      res.json(result);
    }),
  );

  return router;
}
