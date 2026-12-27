import { defineConfig } from '@trigger.dev/sdk/v3';

export default defineConfig({
  project: 'apple-interiors-whatsapp-manager',
  runtime: 'node',
  logLevel: 'info',
  maxDuration: 3600,
  dirs: ['./src/trigger'],
});
