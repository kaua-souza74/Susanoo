import assert from "node:assert/strict";
import test from "node:test";

import { isValidCnpj, isValidCpf, maskSensitive, normalizePixKey } from "../src/lib/payouts/validation.ts";

test("valida CPF e CNPJ pelos dígitos verificadores", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("529.982.247-24"), false);
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(isValidCnpj("11.222.333/0001-81"), true);
  assert.equal(isValidCnpj("11.222.333/0001-80"), false);
});

test("normaliza chaves Pix e recusa as inválidas", () => {
  assert.equal(normalizePixKey("cpf", "529.982.247-25"), "52998224725");
  assert.equal(normalizePixKey("email", " Dev@Exemplo.com "), "dev@exemplo.com");
  assert.equal(normalizePixKey("phone", "(11) 98765-4321"), "+5511987654321");
  assert.equal(normalizePixKey("phone", "+55 11 98765-4321"), "+5511987654321");
  assert.equal(normalizePixKey("random", "123e4567-e89b-12d3-a456-426614174000"), "123e4567-e89b-12d3-a456-426614174000");
  assert.equal(normalizePixKey("email", "sem-arroba"), null);
  assert.equal(normalizePixKey("random", "nao-e-uuid"), null);
});

test("mascara dados sensíveis mantendo só as pontas", () => {
  assert.equal(maskSensitive("52998224725"), "529••••••25");
  assert.equal(maskSensitive("123"), "•••");
});
