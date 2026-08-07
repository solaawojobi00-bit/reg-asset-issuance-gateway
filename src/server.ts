import { createApp } from './app.js';
import { env } from './config/env.js';
import { buildContainer } from './container.js';

const container = buildContainer();
const app = createApp(container);

app.listen(env.PORT, () => {
  console.log(`reg-asset-issuance-gateway listening on port ${env.PORT} (${env.STELLAR_NETWORK})`);
});
