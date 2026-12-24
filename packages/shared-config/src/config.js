// Typed, non-secret configuration read from the environment.

export class ConfigError extends Error {}

const REQUIRED = [
  'APP_NAME',
  'APP_ENV',
  'NODE_ENV',
  'LOG_LEVEL',
  'API_PORT',
  'WEB_PORT',
  'AI_RUNTIME_PORT',
  'WEB_ORIGIN',
  'API_PUBLIC_URL',
  'AI_RUNTIME_PUBLIC_URL',
  'CORS_ORIGINS',
  'RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_MAX_REQUESTS',
  'MAX_UPLOAD_SIZE_MB',
  'LLM_ENABLED',
  'LLM_PROVIDER',
  'SMTP_ENABLED',
  'OTEL_ENABLED',
  'COOKIE_SECURE',
  'EXECUTION_NETWORK_ENABLED',
];

const SECRET_KEY_RE = /(SECRET|PASSWORD|TOKEN|PASSWD|API_KEY)/i;

export function isSecretKey(key) {
  return SECRET_KEY_RE.test(key);
}

function parseBool(env, key) {
  const raw = env[key].toLowerCase();
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new ConfigError(`${key} must be "true" or "false"`);
}

function parsePort(env, key) {
  const n = Number(env[key]);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new ConfigError(`${key} must be an integer port (1-65535)`);
  }
  return n;
}

function parsePositiveInt(env, key) {
  const n = Number(env[key]);
  if (!Number.isInteger(n) || n < 1) {
    throw new ConfigError(`${key} must be a positive integer`);
  }
  return n;
}

function parseUrl(env, key) {
  try {
    return new URL(env[key]).toString().replace(/\/$/, '');
  } catch {
    throw new ConfigError(`${key} must be a valid URL`);
  }
}

function parseSameSite(env) {
  const raw = env.COOKIE_SAME_SITE === undefined || env.COOKIE_SAME_SITE === ''
    ? 'lax'
    : String(env.COOKIE_SAME_SITE).toLowerCase();
  if (!['strict', 'lax', 'none'].includes(raw)) {
    throw new ConfigError('COOKIE_SAME_SITE must be "strict", "lax" or "none"');
  }
  return raw;
}

/**
 * Validate the environment and return frozen non-secret config.
 * Secrets are not included here. Use getSecret() where a secret is needed.
 */
export function readConfig(env = process.env) {
  const missing = REQUIRED.filter(
    (key) => env[key] === undefined || String(env[key]).trim() === '',
  );
  if (missing.length > 0) {
    throw new ConfigError(`Missing required config keys: ${missing.join(', ')}`);
  }

  const config = {
    app: {
      name: env.APP_NAME,
      env: env.APP_ENV,
      nodeEnv: env.NODE_ENV,
      logLevel: env.LOG_LEVEL,
    },
    ports: {
      web: parsePort(env, 'WEB_PORT'),
      api: parsePort(env, 'API_PORT'),
      aiRuntime: parsePort(env, 'AI_RUNTIME_PORT'),
    },
    urls: {
      webOrigin: parseUrl(env, 'WEB_ORIGIN'),
      apiPublicUrl: parseUrl(env, 'API_PUBLIC_URL'),
      aiRuntimePublicUrl: parseUrl(env, 'AI_RUNTIME_PUBLIC_URL'),
      corsOrigins: String(env.CORS_ORIGINS)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
    limits: {
      rateLimitWindowMs: parsePositiveInt(env, 'RATE_LIMIT_WINDOW_MS'),
      rateLimitMaxRequests: parsePositiveInt(env, 'RATE_LIMIT_MAX_REQUESTS'),
      maxUploadSizeMb: parsePositiveInt(env, 'MAX_UPLOAD_SIZE_MB'),
    },
    security: {
      cookieSecure: parseBool(env, 'COOKIE_SECURE'),
      cookieSameSite: parseSameSite(env),
      cookieDomain: String(env.COOKIE_DOMAIN ?? '').trim(),
      executionNetworkEnabled: parseBool(env, 'EXECUTION_NETWORK_ENABLED'),
    },
    features: {
      llmEnabled: parseBool(env, 'LLM_ENABLED'),
      llmProvider: env.LLM_PROVIDER,
      smtpEnabled: parseBool(env, 'SMTP_ENABLED'),
      otelEnabled: parseBool(env, 'OTEL_ENABLED'),
    },
  };

  return Object.freeze(config);
}

/**
 * Read one secret value from the environment. Throws if it is empty.
 * Never include the returned value in logs, errors, docs or responses.
 */
export function getSecret(env, key) {
  if (!isSecretKey(key)) {
    throw new ConfigError(`${key} is not a secret key`);
  }
  const value = env[key];
  if (value === undefined || String(value).trim() === '') {
    throw new ConfigError(`Missing secret environment value: ${key}`);
  }
  return value;
}
