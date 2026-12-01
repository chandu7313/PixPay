import dotenv from 'dotenv';

dotenv.config();

const rawSupabaseUrl = process.env.SUPABASE_URL?.trim() || '';
const supabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

const hasValidHttpSupabaseUrl =
  /^https?:\/\//i.test(supabaseUrl) && !supabaseUrl.includes('your-project-ref');
const hasValidServiceRoleKey =
  Boolean(supabaseServiceRoleKey) &&
  !supabaseServiceRoleKey.includes('your-supabase-service-role-key');

export const config = {
  port: Number.parseInt(process.env.PORT || '4000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  supabaseUrl,
  supabaseServiceRoleKey,
  isSupabaseConfigured: hasValidHttpSupabaseUrl && hasValidServiceRoleKey,
  supabaseConfigWarning:
    supabaseUrl && !/^https?:\/\//i.test(supabaseUrl)
      ? 'SUPABASE_URL must be your HTTPS Project URL (https://<ref>.supabase.co), not a postgresql:// URI.'
      : supabaseUrl && !hasValidServiceRoleKey
        ? 'SUPABASE_SERVICE_ROLE_KEY is still set to the placeholder value.'
        : null,
  originalsBucket: process.env.SUPABASE_ORIGINALS_BUCKET || 'originals',
  previewsBucket: process.env.SUPABASE_PREVIEWS_BUCKET || 'previews',
  webhookSharedSecret:
    process.env.WEBHOOK_SHARED_SECRET || 'dev-celebrare-webhook-secret-change-in-prod',
  appSecret: process.env.APP_SECRET || 'dev-celebrare-app-secret-change-in-prod',
  trustedBankDomains: (
    process.env.TRUSTED_BANK_DOMAINS ||
    'alerts.hdfcbank.net,hdfcbank.net,hdfcbank.com,icicibank.com,alerts.icicibank.com,sbi.co.in,alerts.sbi.co.in,axisbank.com,alerts.axisbank.com'
  )
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean),
  paymentExpirySeconds: Number.parseInt(process.env.PAYMENT_EXPIRY_SECONDS || '300', 10),
};
