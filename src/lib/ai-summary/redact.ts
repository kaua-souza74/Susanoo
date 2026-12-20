/** Tira dados pessoais e segredos antes de o texto sair para o provedor de IA. Na dúvida, remove. */
export function redact(text: string): string {
  return text
    .replace(/data:[^\s"')]+/gi, "[arquivo]")
    .replace(/https?:\/\/\S*(?:supabase\.co|\/storage\/v1\/)\S*/gi, "[arquivo]")
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/gi, "$1")
    .replace(/(https?:\/\/)[^\s/@]+@/gi, "$1")
    .replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>().,;]+(?:\.[a-z]{2,})*/gi, "[e-mail]")
    .replace(/\b(senhas?|password|passwd|token|secret|api[\s_-]?key|chave(?: pix| de api)?|pix)\b(\s*(?:[:=]|é|e|is)\s*)\S+/gi, "$1$2[removido]")
    .replace(/\b(?:sk|pk|ghp|gho|eyJ|APP_USR|TEST)[-_A-Za-z0-9.]{16,}/g, "[removido]")
    .replace(/(?:\+|\((?=\d))?\d[\d\s().\-/]{6,}\d/g, (match) => {
      // Datas e valores comuns ficam; CPF, CNPJ, telefone e cartão saem.
      if (/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(match) || /^\d{4}-\d{2}-\d{2}$/.test(match)) return match;
      return match.replace(/\D/g, "").length >= 8 ? "[número removido]" : match;
    });
}
