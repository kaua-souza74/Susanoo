import "server-only";

// CPF, endereço e e-mail vêm do ambiente para não ficarem no histórico do repositório.
const digits = (process.env.LEGAL_OPERATOR_CPF ?? "").replace(/\D/g, "");

export const LEGAL_OPERATOR = {
  name: "Kauã de Souza Oliveira",
  cpf: digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : null,
  /** O Decreto 7.962/2013 (art. 2º) pede endereço físico e eletrônico à vista de quem compra. */
  address: process.env.LEGAL_OPERATOR_ADDRESS?.trim() || null,
  email: process.env.LEGAL_CONTACT_EMAIL?.trim() || null,
};
