/**
 * O Supabase manda para a home quando não reconhece o endereço de volta do login.
 * Devolve o caminho certo para continuar de onde a pessoa estava, ou null se for uma visita comum.
 */
export function authLandingTarget({ pathname, search, hash }: Pick<Location, "pathname" | "search" | "hash">): string | null {
  if (pathname !== "/") return null;
  const fragment = new URLSearchParams(hash.replace(/^#/, ""));
  if (fragment.has("access_token")) {
    return `${fragment.get("type") === "recovery" ? "/reset-password" : "/welcome"}${hash}`;
  }
  if (fragment.has("error_code") || fragment.has("error_description") || new URLSearchParams(search).has("error_description")) {
    return "/login?error=oauth";
  }
  return null;
}
