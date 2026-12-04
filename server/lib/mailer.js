import { config } from '../config.js';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

/**
 * Email delivery for account mail (currently password resets).
 *
 * Uses the Resend HTTP API straight from `fetch`, so there is no dependency to
 * install. Enabled only when both RESEND_API_KEY and MAIL_FROM are set; with
 * them unset the app stays usable and /auth/forgot-password falls back to demo
 * delivery outside production and answers 503 in production rather than
 * pretending an email was sent.
 */
export function createMailer(options = {}) {
  const apiKey = options.resendApiKey ?? config.resendApiKey;
  const from = options.mailFrom ?? config.mailFrom;
  const enabled = Boolean(apiKey && from);

  async function send({ to, subject, text, html }) {
    if (!enabled) throw new Error('Mail transport is not configured (set RESEND_API_KEY and MAIL_FROM).');
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        ...(text ? { text } : {}),
        ...(html ? { html } : {}),
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Mail provider rejected the request (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`);
    }
    return response.json().catch(() => ({}));
  }

  return { enabled, from, send };
}
