export const PUBLIC_TEMPLATE_FIELDS = "id,dev_id,name,description,category,demo_url,delivery_type,price,tags,cover_images,status,created_at,updated_at";

/** Preço mínimo de sites e projetos na Susanoo, em reais (pagamento único). */
export const MIN_SITE_PRICE = 49.99;

export function parseCatalogPrice(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  let normalized;
  if (raw.includes(",")) {
    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(raw)) return null;
    normalized = raw.replaceAll(".", "").replace(",", ".");
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(raw)) normalized = raw.replaceAll(".", "");
  else if (/^\d+(?:\.\d{1,2})?$/.test(raw)) normalized = raw;
  else return null;
  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= 9999999999 ? cents / 100 : null;
}

export function parseSpecifications(value) {
  const lines = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length > 20) throw new Error("Adicione no máximo vinte especificações.");
  return lines.map(line => {
    const separator = line.indexOf(":");
    const label = line.slice(0, separator).trim();
    const val = line.slice(separator + 1).trim();
    if (separator < 1 || !val || label.length > 80 || val.length > 500) throw new Error("Use uma especificação por linha no formato Nome: informação.");
    return { label, val };
  });
}

export async function loadApprovedTemplates(client) {
  const read = (fields) => client.from("marketplace_templates").select(fields).eq("status", "approved").order("created_at", { ascending: false });
  const result = await read(`${PUBLIC_TEMPLATE_FIELDS},specifications,installments`);
  if (result.error && ["42703", "PGRST204"].includes(result.error.code) && /specifications|installments/.test(`${result.error.message} ${result.error.details ?? ""}`)) {
    // Only the proven, optional additive columns may be absent before cutover.
    // Authorization failures and errors in core catalog fields never fall back.
    return read(PUBLIC_TEMPLATE_FIELDS);
  }
  return result;
}
