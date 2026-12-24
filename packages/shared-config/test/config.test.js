import test from 'node:test';
import assert from 'node:assert/strict';
import { readConfig, getSecret, isSecretKey, ConfigError } from '../src/config.js';

const BASE = {
  APP_NAME: 'SYNTRA',
  APP_ENV: 'local',
  NODE_ENV: 'development',
  LOG_LEVEL: 'debug',
  API_PORT: '4000',
  WEB_PORT: '5173',
  AI_RUNTIME_PORT: '8000',
  WEB_ORIGIN: 'http://localhost:5173',
  API_PUBLIC_URL: 'http://localhost:4000',
  AI_RUNTIME_PUBLIC_URL: 'http://localhost:8000',
  CORS_ORIGINS: 'http://localhost:5173, http://127.0.0.1:5173',
  RATE_LIMIT_WINDOW_MS: '900000',
  RATE_LIMIT_MAX_REQUESTS: '100',
  MAX_UPLOAD_SIZE_MB: '25',
  LLM_ENABLED: 'false',
  LLM_PROVIDER: 'none',
  SMTP_ENABLED: 'false',
  OTEL_ENABLED: 'false',
  COOKIE_SECURE: 'false',
  EXECUTION_NETWORK_ENABLED: 'false',
};

test('builds typed, frozen non-secret config', () => {
  const cfg = readConfig({ ...BASE });
  assert.equal(cfg.ports.api, 4000);
  assert.equal(cfg.features.llmEnabled, false);
  assert.equal(cfg.security.cookieSecure, false);
  assert.deepEqual(cfg.urls.corsOrigins, ['http://localhost:5173', 'http://127.0.0.1:5173']);
  assert.ok(Object.isFrozen(cfg));
  assert.equal(JSON.stringify(cfg).includes('SECRET'), false);
});

test('reports missing keys without printing values', () => {
  const { APP_NAME, ...rest } = BASE;
  void APP_NAME;
  assert.throws(() => readConfig(rest), /Missing required config keys: APP_NAME/);
});

test('rejects invalid port, boolean and URL', () => {
  assert.throws(() => readConfig({ ...BASE, API_PORT: '99999' }), ConfigError);
  assert.throws(() => readConfig({ ...BASE, LLM_ENABLED: 'yes' }), ConfigError);
  assert.throws(() => readConfig({ ...BASE, WEB_ORIGIN: 'not-a-url' }), ConfigError);
});

test('parses cookie SameSite and domain with safe defaults', () => {
  const defaults = readConfig({ ...BASE });
  assert.equal(defaults.security.cookieSameSite, 'lax');
  assert.equal(defaults.security.cookieDomain, '');
  const strict = readConfig({ ...BASE, COOKIE_SAME_SITE: 'STRICT', COOKIE_DOMAIN: ' app.example.test ' });
  assert.equal(strict.security.cookieSameSite, 'strict');
  assert.equal(strict.security.cookieDomain, 'app.example.test');
  assert.throws(() => readConfig({ ...BASE, COOKIE_SAME_SITE: 'whatever' }), ConfigError);
});

test('secret keys are detected and read only by name', () => {
  assert.equal(isSecretKey('JWT_ACCESS_SECRET'), true);
  assert.equal(isSecretKey('APP_NAME'), false);
  const env = { JWT_ACCESS_SECRET: 'abc' };
  assert.equal(getSecret(env, 'JWT_ACCESS_SECRET'), 'abc');
  assert.throws(() => getSecret({ JWT_ACCESS_SECRET: '' }, 'JWT_ACCESS_SECRET'), ConfigError);
  assert.throws(() => getSecret(env, 'APP_NAME'), ConfigError);
});
