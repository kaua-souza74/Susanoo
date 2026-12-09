import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import tls from 'node:tls';
import { assertLocalTestEnvironment, assertLocalUrl } from './local-network-guard.mjs';

test('allows only the configured local Supabase API', () => {
  assert.equal(assertLocalUrl('http://127.0.0.1:54321').hostname, '127.0.0.1');
  assert.throws(() => assertLocalUrl('https://example.supabase.co', 'remote probe'), /non-local host/);
});

test('rejects remote database and Supabase environment URLs without exposing values', () => {
  const env = {
    LOCAL_SUPABASE_URL: 'http://127.0.0.1:54321',
    LOCAL_SUPABASE_ANON_KEY: 'local-test-key',
    LOCAL_SUPABASE_SERVICE_KEY: 'local-test-key',
    DATABASE_URL: 'postgresql://redacted.invalid/db',
  };
  assert.throws(() => assertLocalTestEnvironment(env), /DATABASE_URL rejected: non-local host/);
});

test('a remote Supabase URL attempt is rejected before request primitives run', () => {
  assertLocalTestEnvironment({
    LOCAL_SUPABASE_URL: 'http://127.0.0.1:54321',
    LOCAL_SUPABASE_ANON_KEY: 'local-test-key',
    LOCAL_SUPABASE_SERVICE_KEY: 'local-test-key',
  });
  assert.throws(() => fetch('https://attempt.supabase.co'), /non-local host/);
  assert.throws(() => http.request('https://attempt.supabase.co'), /non-local host/);
  assert.throws(() => net.connect(443, 'attempt.supabase.co'), /non-local/);
  assert.throws(() => tls.connect({ host: 'attempt.supabase.co', port: 443 }), /non-local/);
});
