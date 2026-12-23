import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEnvFile, EnvParseError } from '../src/parse.js';

test('parses keys, skips comments and blank lines, strips CRLF and quotes', () => {
  const out = parseEnvFile('\uFEFF# comment\r\n\r\nAPP_NAME=SYNTRA\r\nQUOTED="a b"\r\nSINGLE=\'x\'\r\n');
  assert.deepEqual(out, { APP_NAME: 'SYNTRA', QUOTED: 'a b', SINGLE: 'x' });
});

test('keeps "=" inside values and empty values', () => {
  const out = parseEnvFile('URL=http://x?a=1\nEMPTY=\n');
  assert.deepEqual(out, { URL: 'http://x?a=1', EMPTY: '' });
});

test('rejects a line without "="', () => {
  assert.throws(() => parseEnvFile('[TEMPLATE]\nA=1\n'), EnvParseError);
});

test('rejects an invalid key', () => {
  assert.throws(() => parseEnvFile('1BAD=1\n'), EnvParseError);
  assert.throws(() => parseEnvFile('BAD KEY=1\n'), EnvParseError);
});
