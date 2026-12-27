import { redactSecret } from '@/lib/utils';

export const serverEnv = {
  whatsapp: {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN ?? '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID ?? '1106654362528252',
    appId: process.env.WHATSAPP_APP_ID ?? '1111352711538064',
    businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? '1260734152705882',
    appSecret: process.env.WHATSAPP_APP_SECRET ?? '',
    webhookVerifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN ?? '',
    apiVersion: process.env.WHATSAPP_API_VERSION ?? 'v25.0',
  },
  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
    anonKey:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
      '',
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  },
  crm: {
    baseUrl: process.env.CRM_BASE_URL ?? 'https://app.appleinteriors.in',
    apiKey: process.env.CRM_API_KEY ?? '',
    webhookSecret: process.env.CRM_WEBHOOK_SECRET ?? '',
  },
  app: {
    url: process.env.NEXT_PUBLIC_APP_URL ?? 'https://whatsapp.appleinteriors.in',
    demoMode: process.env.DEMO_MODE === 'true',
    triggerSecretKey: process.env.TRIGGER_SECRET_KEY ?? '',
  },
};

export function getCredentialStatus() {
  return {
    whatsappAccessToken: {
      configured: Boolean(serverEnv.whatsapp.accessToken),
      preview: redactSecret(serverEnv.whatsapp.accessToken),
    },
    whatsappAppSecret: {
      configured: Boolean(serverEnv.whatsapp.appSecret),
      preview: redactSecret(serverEnv.whatsapp.appSecret),
    },
    whatsappVerifyToken: {
      configured: Boolean(serverEnv.whatsapp.webhookVerifyToken),
      preview: redactSecret(serverEnv.whatsapp.webhookVerifyToken),
    },
    supabaseServiceRole: {
      configured: Boolean(serverEnv.supabase.serviceRoleKey),
      preview: redactSecret(serverEnv.supabase.serviceRoleKey),
    },
    crmApiKey: {
      configured: Boolean(serverEnv.crm.apiKey),
      preview: redactSecret(serverEnv.crm.apiKey),
    },
    triggerSecretKey: {
      configured: Boolean(serverEnv.app.triggerSecretKey),
      preview: redactSecret(serverEnv.app.triggerSecretKey),
    },
  };
}
