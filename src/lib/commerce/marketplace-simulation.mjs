const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isMarketplaceSimulationEnabled(nodeEnv, businessWrites) {
  return nodeEnv === "development" && businessWrites === "true";
}

export function getPublicSiteUrl(project) {
  for (const value of [project?.deploy_url, project?.demo_url, project?.domain_url]) {
    if (typeof value !== "string" || !value.trim()) continue;
    try {
      const trimmed = value.trim();
      if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) continue;
      const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) continue;
      return url.href;
    } catch { /* Try the next persisted public URL, without inventing one. */ }
  }
  return null;
}

function catalogCents(value) {
  if (value === null || value === undefined || value === "") throw new Error("O anúncio não tem preço cadastrado.");
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value))) {
    throw new Error("O preço cadastrado no anúncio é inválido.");
  }
  const price = Number(value);
  const cents = Math.round(price * 100);
  if (!Number.isFinite(price) || price < 0 || !Number.isSafeInteger(cents) || Math.abs(price * 100 - cents) > 0.0001) {
    throw new Error("O preço cadastrado no anúncio é inválido.");
  }
  return cents;
}

// Read-only projection for a UI simulation. This is never a payment quote or
// financial approval and never creates purchases, projects or entitlements.
export async function loadMarketplaceSimulation(client, items) {
  if (!Array.isArray(items) || !items.length) throw new Error("Seu carrinho está vazio.");
  if (items.length > 50) throw new Error("O carrinho excede o limite de itens para simulação.");
  const identities = new Set();
  for (const item of items) {
    if (!item || !UUID.test(item.id) || !["project", "marketplace_template"].includes(item.source)) {
      throw new Error("O carrinho contém um item inválido.");
    }
    const key = `${item.source}:${item.id}`;
    if (identities.has(key)) throw new Error("O carrinho contém um item duplicado.");
    identities.add(key);
  }
  const projectIds = items.filter(item => item.source === "project").map(item => item.id);
  const templateIds = items.filter(item => item.source === "marketplace_template").map(item => item.id);
  const [projects, templates] = await Promise.all([
    projectIds.length ? client.from("projects").select("id,name,cover_url").eq("show_in_gallery", true).in("id", projectIds) : { data: [], error: null },
    templateIds.length ? client.from("marketplace_templates").select("id,name,price,cover_images").eq("status", "approved").in("id", templateIds) : { data: [], error: null },
  ]);
  if (projects.error || templates.error) throw new Error("Não foi possível conferir os itens no catálogo. Tente novamente.");
  const projectMap = new Map((projects.data ?? []).map(row => [row.id, row]));
  const templateMap = new Map((templates.data ?? []).map(row => [row.id, row]));
  return items.map(item => {
    const row = item.source === "project" ? projectMap.get(item.id) : templateMap.get(item.id);
    if (!row) throw new Error("Um item do carrinho não está mais disponível no catálogo.");
    return {
      id: row.id, source: item.source, name: row.name,
      coverUrl: item.source === "project" ? row.cover_url ?? null : row.cover_images?.[0] ?? null,
      amountInCents: item.source === "project" ? null : catalogCents(row.price),
    };
  });
}
