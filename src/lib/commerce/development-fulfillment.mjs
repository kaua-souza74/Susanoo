import { createHash } from "node:crypto";
import { loadMarketplaceSimulation } from "./marketplace-simulation.mjs";

export function simulatedProjectId(userId, source, sourceId) {
  const hex = createHash("sha256").update(`susanoo-development-project:v1:${userId}:${source}:${sourceId}`).digest("hex").slice(0, 32).split("");
  hex[12] = "8";
  hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  const s = hex.join("");
  return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}

const marker = (item) => `Simulação de compra local, sem pagamento. Origem: ${item.source}:${item.id}.`;

// Uses the authenticated user's scoped client, never a privileged service client.
// One deterministic project per account/catalog item makes retries idempotent.
export async function fulfillDevelopmentPurchase(client, userId, items) {
  const catalog = await loadMarketplaceSimulation(client, items);
  const expected = catalog.map(item => ({
    id: simulatedProjectId(userId, item.source, item.id),
    name: item.name, client_id: userId, developer_id: null,
    description: marker(item), cover_url: item.coverUrl,
    status: "em_desenvolvimento", manual_progress: 0,
    show_in_gallery: false, timeline_requested: false, deploy_status: "idle",
  }));
  const identities = expected.map(row => row.id);
  const read = () => client.from("projects").select("id,client_id,developer_id,show_in_gallery,description").in("id", identities);
  const current = await read();
  if (current.error) throw new Error("Não foi possível conferir os projetos de teste existentes.");
  const existing = new Map((current.data ?? []).map(row => [row.id, row]));
  // developer_id pode ter sido preenchido pelo banco (dev do template); qualquer outro campo precisa bater.
  const matches = (row, wanted) => row?.client_id === userId && (row.developer_id === null || wanted.description.includes("Origem: marketplace_template:")) && row.show_in_gallery === false && row.description === wanted.description;
  if (expected.some(wanted => existing.has(wanted.id) && !matches(existing.get(wanted.id), wanted))) {
    throw new Error("Um projeto existente não corresponde a esta simulação. Nenhum projeto foi substituído.");
  }
  const missing = expected.filter(row => !existing.has(row.id));
  if (missing.length) {
    const inserted = await client.from("projects").insert(missing);
    if (inserted.error && inserted.error.code !== "23505") {
      throw new Error(`Não foi possível criar os projetos de teste${inserted.error.code === "42501" ? ": permissão recusada pelo Supabase (42501)" : ""}.`);
    }
  }
  const confirmed = await read();
  const confirmedMap = new Map((confirmed.data ?? []).map(row => [row.id, row]));
  if (confirmed.error || expected.some(wanted => !matches(confirmedMap.get(wanted.id), wanted))) {
    throw new Error("Não foi possível confirmar todos os projetos da simulação. Confira Minhas Compras antes de repetir.");
  }
  return { projectIds: identities, created: missing.length };
}
