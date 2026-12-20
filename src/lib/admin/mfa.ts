/**
 * Lê no token do Supabase se a pessoa confirmou o segundo fator (aal2).
 * Não valida assinatura: use só depois de `auth.getUser(token)` aceitar o token.
 */
export function hasSecondFactor(token: string | undefined): boolean {
  const payload = token?.split(".")[1];
  if (!payload) return false;
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { aal?: unknown };
    return claims.aal === "aal2";
  } catch {
    return false;
  }
}
