export async function persistOwnProfile(client, userId, metadata, profile) {
  if (!userId) throw new Error("Sua sessão expirou. Entre novamente para salvar.");
  for (const field of ["avatar_url", "banner_url"]) {
    if (typeof metadata[field] === "string" && /^(data:|blob:)/i.test(metadata[field])) {
      throw new Error("A foto ou o banner precisa ser enviado pelo upload de imagens antes de salvar. Imagens embutidas não podem ser gravadas nos metadados da sessão.");
    }
  }
  if (new TextEncoder().encode(JSON.stringify(metadata)).length > 6000) {
    throw new Error("Os dados do perfil excedem o tamanho seguro para a sessão. Reduza os campos antes de salvar.");
  }
  const account = await client.auth.updateUser({ data: metadata });
  if (account.error) throw new Error("Não foi possível salvar os dados da conta.");
  const saved = await client.from("profiles").update(profile).eq("id", userId).select("id").maybeSingle();
  if (saved.error || saved.data?.id !== userId) {
    throw new Error("Os dados da conta foram recebidos, mas o perfil não pôde ser confirmado. Tente salvar novamente.");
  }
}
