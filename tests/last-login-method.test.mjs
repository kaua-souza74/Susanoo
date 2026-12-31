import assert from "node:assert/strict";
import test from "node:test";

const storage = () => { const data = new Map(); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) }; };
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
define("localStorage", storage());
define("sessionStorage", storage());
const { confirmPendingLoginMethod, markPendingLoginMethod, readLastLoginMethod, saveLastLoginMethod } = await import("../src/lib/last-login-method.ts");

test("guarda e lê a última forma de entrar, e ignora valor desconhecido", () => {
  assert.equal(readLastLoginMethod(), null);
  saveLastLoginMethod("code");
  assert.equal(readLastLoginMethod(), "code");
  localStorage.setItem("susanoo_last_login_method", "<script>");
  assert.equal(readLastLoginMethod(), null);
});

test("login social só conta depois que a sessão é confirmada", () => {
  saveLastLoginMethod("password");
  markPendingLoginMethod("google");
  assert.equal(readLastLoginMethod(), "password");
  confirmPendingLoginMethod();
  assert.equal(readLastLoginMethod(), "google");
  saveLastLoginMethod("code");
  confirmPendingLoginMethod();
  assert.equal(readLastLoginMethod(), "code");
});

test("sem armazenamento, nada quebra", () => {
  define("localStorage", { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); } });
  assert.doesNotThrow(() => saveLastLoginMethod("google"));
  assert.equal(readLastLoginMethod(), null);
});
