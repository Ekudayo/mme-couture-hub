import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile() {
  const file = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(file)) return;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile();

const resolvePath = (value, fallback) => (value ? path.resolve(ROOT_DIR, value) : fallback);

export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'mme-couture-hub-dev-secret-change-me',
  tokenTtl: '12h',
  dataDir: resolvePath(process.env.DATA_DIR, path.join(ROOT_DIR, 'data')),
  uploadsDir: resolvePath(process.env.UPLOADS_DIR, path.join(ROOT_DIR, 'uploads')),
  publicDir: path.join(ROOT_DIR, 'public'),
  engineIntervalMs: Number(process.env.ENGINE_INTERVAL_MS || 60000),
  defaultCurrency: process.env.CURRENCY || 'USD',
  maxUploadBytes: 4 * 1024 * 1024,
  // Account email. Without both RESEND_API_KEY and MAIL_FROM no mail can be sent;
  // password recovery then falls back to demo delivery outside production and
  // refuses with 503 in production instead of claiming an email went out.
  resendApiKey: process.env.RESEND_API_KEY || '',
  mailFrom: process.env.MAIL_FROM || '',
  // Absolute URL used to build reset links (e.g. https://hub.example.com).
  // Falls back to the request origin when unset.
  appOrigin: process.env.APP_ORIGIN || '',
};
