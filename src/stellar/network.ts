import { Horizon, Networks } from '@stellar/stellar-sdk';
import { env } from '../config/env.js';

export const networkPassphrase =
  env.STELLAR_NETWORK === 'testnet' ? Networks.TESTNET : Networks.PUBLIC;

let server: Horizon.Server | undefined;

export function getHorizonServer(): Horizon.Server {
  if (!server) {
    server = new Horizon.Server(env.HORIZON_URL);
  }
  return server;
}
