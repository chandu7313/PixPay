import PostalMime from 'postal-mime';
import {
  extractEmailDomain,
  findBankPolicyByDomain,
  resolveEnabledBanks,
} from './bankPolicies.js';
import {
  evaluateBankAuthPolicy,
  extractTopHeaders,
  parseBankEmailWithPolicy,
  parseTrustedCloudflareAuth,
} from './parser.js';

async function signPayload(secret, timestamp, body) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${timestamp}.${body}`)
  );

  return Array.from(new Uint8Array(signatureBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function processIncomingEmailMessage(message, env) {
  if (!env.WEBHOOK_SHARED_SECRET || !env.BACKEND_WEBHOOK_URL) {
    message.setReject('Worker missing WEBHOOK_SHARED_SECRET or BACKEND_WEBHOOK_URL');
    return { forwarded: false, rejected: true, reason: 'Missing worker configuration' };
  }

  const rawText = await new Response(message.raw).text();
  const orderedHeaders = extractTopHeaders(rawText);
  const parsedEmail = await PostalMime.parse(rawText);

  const trustedAuthservIds = (env.CLOUDFLARE_AUTHSERV_IDS || 'mx.cloudflare.net,cloudflare')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const auth = parseTrustedCloudflareAuth(orderedHeaders, trustedAuthservIds);

  const policies = resolveEnabledBanks(env.ENABLED_BANKS || '');
  const senderAddress = message.from || parsedEmail.from?.address || '';
  const senderDomain = extractEmailDomain(senderAddress);
  const policy = findBankPolicyByDomain(auth.dkimDomain || senderDomain, policies);
  const authCheck = evaluateBankAuthPolicy({ senderFrom: senderAddress, auth, policy });

  const messageId =
    message.headers.get('message-id') ||
    parsedEmail.messageId ||
    `cf-${crypto.randomUUID()}`;

  const subject = parsedEmail.subject || message.headers.get('subject') || '';
  const extracted = parseBankEmailWithPolicy({
    subject,
    text: parsedEmail.text || '',
    html: parsedEmail.html || '',
    policy,
  });

  const payload = {
    messageId,
    from: senderAddress,
    to: message.to,
    subject,
    receivedAt: new Date().toISOString(),
    isSimulated: false,
    bankCode: policy?.bankCode || null,
    auth: {
      ...auth,
      policyPassed: authCheck.ok,
      policyFailureReason: authCheck.reason,
      authenticatedDomain: authCheck.authenticatedDomain,
    },
    extracted,
  };

  const rawBody = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = await signPayload(env.WEBHOOK_SHARED_SECRET, timestamp, rawBody);

  const webhookUrl = `${env.BACKEND_WEBHOOK_URL.replace(/\/$/, '')}/api/webhooks/email-payment`;

  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-celebrare-timestamp': timestamp,
      'x-celebrare-signature': signature,
    },
    body: rawBody,
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Backend webhook failed:', response.status, errorText);
  }

  return {
    forwarded: true,
    webhookStatus: response.status,
    authCheck,
    extracted,
  };
}

export default {
  async fetch() {
    return new Response(
      JSON.stringify({
        service: 'celebrare-email-worker',
        status: 'ready',
      }),
      { headers: { 'content-type': 'application/json' } }
    );
  },

  async email(message, env) {
    await processIncomingEmailMessage(message, env);
  },
};
