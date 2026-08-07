import { Asset } from '@stellar/stellar-sdk';
import { env } from '../config/env.js';

export function getRegulatedAsset(): Asset {
  return new Asset(env.ASSET_CODE, env.ISSUER_PUBLIC_KEY);
}
