import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/auth-landing.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { authLandingTarget } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const at = (url) => authLandingTarget(new URL(url, "https://site.test"));

test("login que volta para a home segue para dentro do site", () => {
  assert.equal(at("/#access_token=a&refresh_token=b"), "/welcome#access_token=a&refresh_token=b");
  assert.equal(at("/#access_token=a&type=recovery"), "/reset-password#access_token=a&type=recovery");
  assert.equal(at("/?error=access_denied&error_description=x#error=access_denied&error_description=x"), "/login?error=oauth");
});

test("visita comum não é redirecionada", () => {
  for (const url of ["/", "/#como-funciona", "/?utm_source=x", "/welcome#access_token=a"]) assert.equal(at(url), null);
});
