import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveDatabaseUrl,
  redactUrl,
  describeDatabaseUrl,
  DatabaseUrlError,
} from '../src/url.js';

const LOCAL = 'postgresql://syntra:local-secret@localhost:5434/syntra?schema=public';
const CONTAINER = 'postgresql://syntra:container-secret@postgres:5432/syntra?schema=public';

test('local target prefers DATABASE_URL_LOCAL and strips the schema parameter', () => {
  const url = resolveDatabaseUrl(
    { DATABASE_URL: CONTAINER, DATABASE_URL_LOCAL: LOCAL },
    { target: 'local' },
  );
  assert.match(url, /^postgresql:\/\/syntra:local-secret@localhost:5434\/syntra$/);
  assert.equal(url.includes('schema='), false);
});

test('local target falls back to DATABASE_URL; container target uses DATABASE_URL only', () => {
  assert.match(resolveDatabaseUrl({ DATABASE_URL: CONTAINER }), /@postgres:5432\/syntra$/);
  const url = resolveDatabaseUrl(
    { DATABASE_URL: CONTAINER, DATABASE_URL_LOCAL: LOCAL },
    { target: 'container' },
  );
  assert.match(url, /@postgres:5432\/syntra$/);
});

test('rejects missing, malformed and non-postgres URLs without echoing values', () => {
  for (const env of [
    {},
    { DATABASE_URL_LOCAL: '' },
    { DATABASE_URL_LOCAL: 'not a url' },
    { DATABASE_URL_LOCAL: 'mysql://user:local-secret@localhost/db' },
    { DATABASE_URL_LOCAL: 'postgresql://user:local-secret@localhost:5434/' },
  ]) {
    assert.throws(
      () => resolveDatabaseUrl(env, { target: 'local' }),
      (err) => err instanceof DatabaseUrlError && !err.message.includes('local-secret'),
    );
  }
});

test('redactUrl hides passwords for postgres and redis style URLs', () => {
  assert.equal(
    redactUrl('postgresql://syntra:local-secret@localhost:5434/syntra'),
    'postgresql://syntra:***@localhost:5434/syntra',
  );
  assert.equal(redactUrl('redis://:redis-secret@localhost:6380/0'), 'redis://:***@localhost:6380/0');
  assert.equal(redactUrl('not a url'), 'not a url');
});

test('describeDatabaseUrl returns non-secret connection parts only', () => {
  const info = describeDatabaseUrl('postgresql://syntra:local-secret@localhost:5434/syntra?ssl=true');
  assert.deepEqual(info, { host: 'localhost', port: '5434', database: 'syntra', user: 'syntra' });
  assert.equal(JSON.stringify(info).includes('local-secret'), false);
  assert.equal(describeDatabaseUrl('bad'), null);
});
