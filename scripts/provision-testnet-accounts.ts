/**
 * Creates and funds a fresh issuer + distributor keypair on Stellar
 * testnet via Friendbot, then sets AUTH_REQUIRED | AUTH_REVOCABLE on the
 * issuer account so the regulated asset enforces SEP-8-style whitelist
 * authorization at the protocol level.
 *
 * Usage: npm run provision:testnet
 */
import { writeFileSync } from 'node:fs';
import {
  AuthRequiredFlag,
  AuthRevocableFlag,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

const HORIZON_URL = process.env.HORIZON_URL ?? 'https://horizon-testnet.stellar.org';
const NETWORK_PASSPHRASE = Networks.TESTNET;
const server = new Horizon.Server(HORIZON_URL);

async function fundAccount(keypair: Keypair, label: string): Promise<void> {
  console.log(`Funding ${label} (${keypair.publicKey()}) via Friendbot...`);
  await server.friendbot(keypair.publicKey()).call();
  console.log(`  funded.`);
}

async function setIssuerFlags(issuer: Keypair): Promise<string> {
  const account = await server.loadAccount(issuer.publicKey());
  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      Operation.setOptions({
        setFlags: AuthRequiredFlag | AuthRevocableFlag,
      }),
    )
    .setTimeout(60)
    .build();

  transaction.sign(issuer);
  const response = await server.submitTransaction(transaction);
  return response.hash;
}

async function main(): Promise<void> {
  const issuer = Keypair.random();
  const distributor = Keypair.random();

  await fundAccount(issuer, 'issuer');
  await fundAccount(distributor, 'distributor');

  console.log('Setting AUTH_REQUIRED | AUTH_REVOCABLE on the issuer account...');
  const flagsTxHash = await setIssuerFlags(issuer);
  console.log(`  done. tx: ${flagsTxHash}`);
  console.log(`  https://stellar.expert/explorer/testnet/tx/${flagsTxHash}`);

  const keys = {
    network: 'testnet',
    horizonUrl: HORIZON_URL,
    issuerPublicKey: issuer.publicKey(),
    issuerSecretKey: issuer.secret(),
    distributorPublicKey: distributor.publicKey(),
    distributorSecretKey: distributor.secret(),
    setFlagsTransactionHash: flagsTxHash,
  };

  writeFileSync('.testnet-keys.json', JSON.stringify(keys, null, 2));

  console.log('\nProvisioning complete. Keys written to .testnet-keys.json (gitignored).');
  console.log('Copy these into your .env file:\n');
  console.log(`ISSUER_PUBLIC_KEY=${issuer.publicKey()}`);
  console.log(`ISSUER_SECRET_KEY=${issuer.secret()}`);
  console.log(`DISTRIBUTOR_PUBLIC_KEY=${distributor.publicKey()}`);
  console.log(`DISTRIBUTOR_SECRET_KEY=${distributor.secret()}`);
}

main().catch((error) => {
  console.error('Provisioning failed:', error);
  process.exit(1);
});
