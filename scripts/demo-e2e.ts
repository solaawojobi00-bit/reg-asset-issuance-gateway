/**
 * Self-contained Phase 1 demo: provisions a fresh issuer + investor on
 * Stellar testnet, spins up the gateway (with an in-process Redis for the
 * whitelist/audit store), and drives the real HTTP API through the full
 * whitelist -> SEP-8 approve -> issuance flow. Every on-chain step prints
 * its testnet transaction hash so the flow can be independently verified
 * on stellar.expert.
 *
 * Usage: npm run demo:e2e
 * Requires ISSUER_PUBLIC_KEY / ISSUER_SECRET_KEY to already be set (via
 * .env, produced by `npm run provision:testnet`).
 */
import 'dotenv/config';
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { RedisMemoryServer } from 'redis-memory-server';
import type { ApproveResponseBody } from '../src/sep8/types.js';

const HORIZON_URL = process.env.HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
const NETWORK_PASSPHRASE = Networks.TESTNET;
const ASSET_CODE = process.env.ASSET_CODE ?? 'REGBOND';
const EXPLORER_BASE = 'https://stellar.expert/explorer/testnet/tx';

function explorerLink(hash: string): string {
  return `${EXPLORER_BASE}/${hash}`;
}

function section(title: string): void {
  console.log(`\n=== ${title} ===`);
}

async function main(): Promise<void> {
  const issuerPublicKey = process.env.ISSUER_PUBLIC_KEY;
  const issuerSecretKey = process.env.ISSUER_SECRET_KEY;

  if (!issuerPublicKey || !issuerSecretKey) {
    console.error(
      'ISSUER_PUBLIC_KEY / ISSUER_SECRET_KEY are not set.\n' +
        'Run `npm run provision:testnet` first, then copy the printed keys into your .env file.',
    );
    process.exit(1);
  }

  const regulatedAsset = new Asset(ASSET_CODE, issuerPublicKey);
  const server = new Horizon.Server(HORIZON_URL);

  section('Starting in-process Redis for whitelist + audit store');
  const redisServer = new RedisMemoryServer();
  const redisHost = await redisServer.getHost();
  const redisPort = await redisServer.getPort();
  process.env.REDIS_URL = `redis://${redisHost}:${redisPort}`;
  console.log(`Redis ready at ${process.env.REDIS_URL}`);

  const { buildContainer } = await import('../src/container.js');
  const { createApp } = await import('../src/app.js');
  const { closeRedisClient } = await import('../src/redis/client.js');

  const container = buildContainer();
  const app = createApp(container);
  const httpServer = app.listen(0);
  const address = httpServer.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Failed to determine gateway listen address');
  }
  const gatewayUrl = `http://127.0.0.1:${address.port}`;
  console.log(`Gateway listening at ${gatewayUrl}`);

  section('Provisioning a fresh investor account');
  const investor = Keypair.random();
  console.log(`Investor public key: ${investor.publicKey()}`);
  await server.friendbot(investor.publicKey()).call();
  console.log('Investor funded via Friendbot.');

  section('Investor establishes a trustline to the regulated asset');
  const investorAccountForTrust = await server.loadAccount(investor.publicKey());
  const trustTx = new TransactionBuilder(investorAccountForTrust, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(Operation.changeTrust({ asset: regulatedAsset }))
    .setTimeout(60)
    .build();
  trustTx.sign(investor);
  const trustResponse = await server.submitTransaction(trustTx);
  console.log(`Trustline created. tx: ${trustResponse.hash}`);
  console.log(explorerLink(trustResponse.hash));

  section('Whitelisting the investor via the gateway API');
  const whitelistRes = await fetch(`${gatewayUrl}/whitelist`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publicKey: investor.publicKey(), addedBy: 'demo-e2e-script' }),
  });
  const whitelistEntry = await whitelistRes.json();
  console.log(`Whitelist response (${whitelistRes.status}):`, whitelistEntry);

  section('Issuance: authorize trustline + mint via the gateway API');
  const mintRes = await fetch(`${gatewayUrl}/issuance/mint`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ destinationPublicKey: investor.publicKey(), amount: '100' }),
  });
  const mintResult = (await mintRes.json()) as {
    transactionHash?: string;
    trustlineAuthorizationTransactionHash?: string | null;
    error?: string;
  };
  console.log(`Mint response (${mintRes.status}):`, mintResult);
  if (mintResult.trustlineAuthorizationTransactionHash) {
    console.log(
      `  trustline authorization tx: ${explorerLink(mintResult.trustlineAuthorizationTransactionHash)}`,
    );
  }
  if (mintResult.transactionHash) {
    console.log(`  mint tx: ${explorerLink(mintResult.transactionHash)}`);
  }

  section('SEP-8 /approve: a second, wallet-initiated payment for the same investor');
  const issuerAccountForPayment = await server.loadAccount(issuerPublicKey);
  const sep8Tx = new TransactionBuilder(issuerAccountForPayment, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.payment({ destination: investor.publicKey(), asset: regulatedAsset, amount: '5' }),
    )
    .setTimeout(60)
    .build();

  const approveRes = await fetch(`${gatewayUrl}/sep8/approve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tx: sep8Tx.toXDR() }),
  });
  const approveResult = (await approveRes.json()) as ApproveResponseBody;
  console.log(`SEP-8 approve response (${approveRes.status}):`, approveResult);

  if (approveResult.status === 'success') {
    const approvedTx = TransactionBuilder.fromXDR(approveResult.tx, NETWORK_PASSPHRASE);
    const submitted = await server.submitTransaction(approvedTx);
    console.log(`Approved transaction submitted. tx: ${submitted.hash}`);
    console.log(explorerLink(submitted.hash));
  }

  section('SEP-8 /approve: rejection path for a non-whitelisted destination');
  const strangerKeypair = Keypair.random();
  const rejectTx = new TransactionBuilder(issuerAccountForPayment, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.payment({
        destination: strangerKeypair.publicKey(),
        asset: regulatedAsset,
        amount: '1',
      }),
    )
    .setTimeout(60)
    .build();
  // Note: this tx is never submitted on-chain (the destination has no trustline
  // and isn't whitelisted) — it only demonstrates the /approve rejection contract.
  const rejectRes = await fetch(`${gatewayUrl}/sep8/approve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tx: rejectTx.toXDR() }),
  });
  const rejectResult = await rejectRes.json();
  console.log(`SEP-8 approve response for stranger (${rejectRes.status}):`, rejectResult);

  section('Audit log');
  const auditEvents = await container.auditRepository.listAll();
  for (const event of auditEvents) {
    console.log(
      `[${event.timestamp}] ${event.type} outcome=${event.outcome} subject=${event.subject}`,
    );
  }

  section('Done');
  console.log(
    'All steps completed against Stellar testnet. Transaction hashes above are verifiable on stellar.expert.',
  );

  httpServer.close();
  await closeRedisClient();
  await redisServer.stop();
}

main().catch((error) => {
  console.error('Demo failed:', error);
  process.exit(1);
});
