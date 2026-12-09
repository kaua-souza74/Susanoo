// Establish the HttpOnly session through the server; browser role checks never grant access.
export async function establishAdminSession(token: string, request: typeof fetch = fetch): Promise<void> {
  if (!token) throw new Error("Sua sessão expirou. Entre novamente.");
  if (token.length > 8192) throw new Error("Sua sessão contém dados de perfil grandes demais. A equipe precisa recuperar as imagens salvas nos metadados da conta; sua autorização de ADM continua preservada.");
  let response: Response;
  try {
    response = await request("/api/admin/session", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error("Não foi possível conectar à validação administrativa. Tente novamente.");
  }
  if (!response.ok) throw new Error(response.status === 403
    ? "O servidor não confirmou o acesso administrativo desta sessão. Entre novamente ou contate a equipe."
    : "A validação administrativa está indisponível. Tente novamente.");
  const result = await response.json().catch(() => null);
  if (result?.authorized !== true) throw new Error("A sessão administrativa não foi confirmada pelo servidor.");
}
