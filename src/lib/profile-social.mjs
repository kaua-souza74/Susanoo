export const LIKED_PROJECT_SELECT =
  "project_id,project:projects!likes_project_id_fkey(id,name,cover_url,deploy_url)";
export const LIKED_TEMPLATE_SELECT = "template_id,template:marketplace_templates!likes_template_id_fkey(id,name,demo_url,cover_images)";

export const favoriteIdentity = (item) => item.catalog_source === "marketplace_templates" ? `template:${item.id}` : item.id;

export const PUBLIC_DEVELOPER_SELECT =
  "id,role,name,created_at,bio,location,avatar_url,skills,education,rating,reviews,verified,team_member";

function isDeveloperRole(role) {
  const normalized = String(role ?? "").trim().toLocaleLowerCase();
  return normalized === "developer" || normalized === "desenvolvedor";
}

function favoriteError(error, fallback) {
  const code = error?.code;
  return Object.assign(new Error(code === "SUSANOO_DEV_READ_ONLY"
    ? "Curtidas estão bloqueadas nesta sessão somente leitura. Reinicie npm run dev para usar o modo funcional."
    : code === "42501"
      ? `${fallback} O Supabase recusou a operação por permissão (42501).`
      : code
        ? `${fallback} Código: ${String(code).replace(/[^A-Za-z0-9_]/g, "").slice(0, 40)}.`
        : fallback), { code });
}

export async function loadLikedProjects(client, userId) {
  const { data, error } = await client
    .from("likes")
    .select(LIKED_PROJECT_SELECT)
    .eq("user_id", userId);

  if (error) throw new Error("Não foi possível carregar os projetos favoritados.");

  const projects = (data ?? []).flatMap((row) => {
    const project = row.project;
    if (!project) return [];
    return [{
      id: project.id,
      name: project.name,
      cover_url: project.cover_url || "",
      deploy_url: project.deploy_url,
    }];
  });
  const templates = await client.from("likes").select(LIKED_TEMPLATE_SELECT).eq("user_id", userId);
  if (templates.error) {
    const detail = `${templates.error.message ?? ""} ${templates.error.details ?? ""}`;
    if (["42703", "PGRST200", "PGRST204"].includes(templates.error.code) && /template_id|likes_template_id_fkey/.test(detail)) return projects;
    throw new Error("Não foi possível carregar os produtos favoritados.");
  }
  return [...projects, ...(templates.data ?? []).flatMap(row => row.template ? [{
    id: row.template.id, name: row.template.name, cover_url: row.template.cover_images?.[0] ?? "",
    deploy_url: row.template.demo_url, catalog_source: "marketplace_templates",
  }] : [])];
}

export async function setProjectLike(client, userId, projectId, isLiked, source = "project") {
  if (!["project", "marketplace_template"].includes(source)) throw new Error("Tipo de favorito inválido.");
  const column = source === "marketplace_template" ? "template_id" : "project_id";
  // Do not request a mutation representation: PostgREST may require primary-key
  // columns that the least-privilege likes ACL deliberately does not expose.
  // Confirm the resulting own-row state with a separate column-scoped SELECT.
  if (isLiked) {
    const { error } = await client
      .from("likes")
      .delete()
      .eq("user_id", userId)
      .eq(column, projectId);

    if (error) throw favoriteError(error, "Não foi possível remover o favorito.");
    const confirmation = await client.from("likes").select(column).eq("user_id", userId).eq(column, projectId).maybeSingle();
    if (confirmation.error || confirmation.data) throw favoriteError(confirmation.error, "Não foi possível confirmar a remoção do favorito.");
    return false;
  }

  const { error } = await client
    .from("likes")
    .insert({ user_id: userId, [column]: projectId });

  if (error && error.code !== "23505") throw favoriteError(error, "Não foi possível salvar o favorito.");
  const confirmation = await client.from("likes").select(column).eq("user_id", userId).eq(column, projectId).maybeSingle();
  if (confirmation.error || confirmation.data?.[column] !== projectId) throw favoriteError(confirmation.error, "Não foi possível confirmar o favorito salvo.");
  return true;
}

export async function loadPublicDevelopers(client) {
  const { data, error } = await client
    .from("public_profiles")
    .select(PUBLIC_DEVELOPER_SELECT)
    .or("role.ilike.developer,role.ilike.desenvolvedor,team_member.is.true")
    .order("created_at", { ascending: false });

  if (error) throw new Error("Não foi possível carregar o diretório de profissionais.");

  return (data ?? [])
    .filter((profile) => profile.team_member || isDeveloperRole(profile.role))
    .map((profile) => ({
      id: profile.id,
      role: profile.role,
      name: profile.name,
      created_at: profile.created_at,
      bio: profile.bio,
      location: profile.location,
      avatar_url: profile.avatar_url,
      skills: profile.skills,
      education: profile.education,
      rating: profile.rating,
      reviews: profile.reviews,
      verified: profile.verified,
      team_member: Boolean(profile.team_member),
    }));
}
