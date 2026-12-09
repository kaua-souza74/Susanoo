import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const SUPABASE_LOCAL_URL = 'http://127.0.0.1:54321';
const ENV_URL_NAMES = /(?:SUPABASE|POSTGRES|DATABASE|DIRECT_URL|PUBLIC_URL|NEXT_PUBLIC|API).*?(?:URL|URI)|^(?:DATABASE_URL|POSTGRES_URL|DIRECT_URL)$/i;
const SECRET_NAMES = /KEY|TOKEN|SECRET|PASSWORD|JWT/i;
let networkGuardInstalled = false;

export function assertLocalUrl(value, name = 'URL') {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error(`${name} is missing or is not a valid URL`); }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!LOCAL_HOSTS.has(host)) throw new Error(`${name} rejected: non-local host`);
  if (parsed.username || parsed.password) throw new Error(`${name} rejected: embedded credentials are forbidden`);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error(`${name} rejected: unsupported protocol`);
  return parsed;
}

export function assertLocalTestEnvironment(env = process.env) {
  const configuredApi = env.LOCAL_SUPABASE_URL;
  const parsed = assertLocalUrl(configuredApi, 'LOCAL_SUPABASE_URL');
  if (parsed.origin !== SUPABASE_LOCAL_URL) throw new Error('LOCAL_SUPABASE_URL must be http://127.0.0.1:54321');
  for (const [key, value] of Object.entries(env)) {
    if (!ENV_URL_NAMES.test(key) || !value || SECRET_NAMES.test(key)) continue;
    const candidate = value.trim();
    if (/^(?:https?:\/\/|postgres(?:ql)?:\/\/)/i.test(candidate)) assertLocalUrl(candidate, key);
  }
  for (const name of ['LOCAL_SUPABASE_ANON_KEY', 'LOCAL_SUPABASE_SERVICE_KEY']) {
    if (!env[name]) throw new Error(`${name} is required`);
  }
  installLocalNetworkGuard();
  return parsed;
}

export function assertTestUrl(value, name = 'test URL') {
  assertLocalUrl(value, name);
}

function requestTarget(args) {
  const first = args[0];
  if (typeof first === 'string' || first instanceof URL) return new URL(first);
  if (first && typeof first === 'object') {
    const protocol = first.protocol || 'http:';
    const hostname = first.hostname || first.host || first.socketPath;
    if (first.socketPath) throw new Error('Network guard rejected socketPath');
    return new URL(`${protocol}//${hostname}${first.port ? `:${first.port}` : ''}/`);
  }
  return null;
}

function assertAllowedTarget(target) {
  if (!target) throw new Error('Network guard rejected an uninspectable network request');
  assertLocalUrl(target.href, 'network request');
}

export function installLocalNetworkGuard() {
  if (networkGuardInstalled) return;
  networkGuardInstalled = true;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = function guardedFetch(input, init) {
    const target = input instanceof Request ? input.url : input instanceof URL ? input.href : String(input);
    assertAllowedTarget(new URL(target));
    return originalFetch.call(this, input, init);
  };

  for (const client of [http, https]) {
    for (const method of ['request', 'get']) {
      const original = client[method];
      client[method] = function guardedHttp(...args) {
        assertAllowedTarget(requestTarget(args));
        return original.apply(this, args);
      };
    }
  }

  for (const method of ['connect', 'createConnection']) {
    const original = net[method];
    net[method] = function guardedSocket(...args) {
      const first = args[0];
      if (typeof first === 'string') {
        if (first.includes('://')) assertAllowedTarget(new URL(first));
        else throw new Error('Network guard rejected an uninspectable socket path');
      }
      const options = typeof first === 'object' ? first : { ...(args[2] || {}), port: first, host: typeof args[1] === 'string' ? args[1] : args[1]?.host || args[1]?.hostname };
      const host = String(options.host || options.hostname || 'localhost').toLowerCase();
      if (!LOCAL_HOSTS.has(host)) throw new Error('Network guard rejected a non-local socket before connection');
      return original.apply(this, args);
    };
  }

  const originalTlsConnect = tls.connect;
  tls.connect = function guardedTlsConnect(...args) {
    const options = typeof args[0] === 'object' ? args[0] : args[1] || {};
    const host = String(options.host || options.hostname || 'localhost').toLowerCase();
    if (!LOCAL_HOSTS.has(host)) throw new Error('Network guard rejected a non-local TLS socket before connection');
    return originalTlsConnect.apply(this, args);
  };
}

export function prepareLocalSecurityTests() {
  assertLocalTestEnvironment();
  installLocalNetworkGuard();
}
