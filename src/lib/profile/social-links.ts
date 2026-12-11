export const SOCIAL_KEYS = ["portfolio", "instagram", "facebook", "linkedin", "github", "tiktok", "youtube"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];
export type SocialLinks = Partial<Record<SocialKey, string>>;

export const SOCIAL_META: Record<SocialKey, { label: string; placeholder: string; base: string | null; hosts: string[] }> = {
  portfolio: { label: "Portfólio", placeholder: "https://seuportfolio.com", base: null, hosts: [] },
  instagram: { label: "Instagram", placeholder: "@usuario", base: "https://instagram.com/", hosts: ["instagram.com"] },
  facebook: { label: "Facebook", placeholder: "facebook.com/usuario", base: "https://facebook.com/", hosts: ["facebook.com", "fb.com"] },
  linkedin: { label: "LinkedIn", placeholder: "linkedin.com/in/usuario", base: "https://linkedin.com/in/", hosts: ["linkedin.com"] },
  github: { label: "GitHub", placeholder: "github.com/usuario", base: "https://github.com/", hosts: ["github.com"] },
  tiktok: { label: "TikTok", placeholder: "@usuario", base: "https://tiktok.com/@", hosts: ["tiktok.com"] },
  youtube: { label: "YouTube", placeholder: "youtube.com/@canal", base: "https://youtube.com/@", hosts: ["youtube.com", "youtu.be"] },
};

/** Turns "@user", "user" or a URL into a safe https URL; returns null when invalid. */
export function normalizeSocialLink(key: SocialKey, raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const meta = SOCIAL_META[key];
  const looksLikeUrl = /^https?:\/\//i.test(value) || /^[\w-]+(\.[\w-]+)+(\/|$)/.test(value);
  if (looksLikeUrl) {
    try {
      const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      url.protocol = "https:";
      const host = url.hostname.replace(/^www\.|^m\./, "");
      if (meta.hosts.length && !meta.hosts.some((h) => host === h || host.endsWith(`.${h}`))) return null;
      return url.toString().replace(/\/$/, "");
    } catch {
      return null;
    }
  }
  if (!meta.base) return null;
  const handle = value.replace(/^@/, "");
  if (!/^[\w.-]{1,60}$/.test(handle)) return null;
  return `${meta.base}${handle}`;
}

export function readSocialLinks(value: unknown): SocialLinks {
  if (!value || typeof value !== "object") return {};
  const out: SocialLinks = {};
  for (const key of SOCIAL_KEYS) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "string" && /^https:\/\//.test(v)) out[key] = v;
  }
  return out;
}

export const BR_STATES: { uf: string; name: string }[] = [
  ["AC", "Acre"], ["AL", "Alagoas"], ["AP", "Amapá"], ["AM", "Amazonas"], ["BA", "Bahia"], ["CE", "Ceará"],
  ["DF", "Distrito Federal"], ["ES", "Espírito Santo"], ["GO", "Goiás"], ["MA", "Maranhão"], ["MT", "Mato Grosso"],
  ["MS", "Mato Grosso do Sul"], ["MG", "Minas Gerais"], ["PA", "Pará"], ["PB", "Paraíba"], ["PR", "Paraná"],
  ["PE", "Pernambuco"], ["PI", "Piauí"], ["RJ", "Rio de Janeiro"], ["RN", "Rio Grande do Norte"],
  ["RS", "Rio Grande do Sul"], ["RO", "Rondônia"], ["RR", "Roraima"], ["SC", "Santa Catarina"], ["SP", "São Paulo"],
  ["SE", "Sergipe"], ["TO", "Tocantins"],
].map(([uf, name]) => ({ uf, name }));
