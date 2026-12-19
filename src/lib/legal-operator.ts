import "server-only";

// O CPF vem do ambiente para não ficar no histórico público do repositório.
const digits = (process.env.LEGAL_OPERATOR_CPF ?? "").replace(/\D/g, "");

export const LEGAL_OPERATOR = {
  name: "Kauã de Souza Oliveira",
  cpf: digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : null,
};
