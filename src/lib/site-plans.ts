/** Planos mensais depois que o site está pronto. Preços e limites saem daqui para o site, o painel e os termos. */
export const SITE_PLANS = {
  no_ar: { name: "No ar", priceCents: 3999, adjustments: 0, domain: false, pitch: "O site no ar, sem você cuidar de servidor.", includes: ["Hospedagem do site"] },
  cuidado: { name: "Cuidado", priceCents: 4999, adjustments: 2, domain: false, pitch: "Para quem quer o site no ar e sempre em dia.", includes: ["Hospedagem do site", "Manutenção", "2 ajustes por mês"] },
  completo: { name: "Completo", priceCents: 5999, adjustments: 5, domain: true, pitch: "A Susanoo cuida de tudo, até do endereço.", includes: ["Hospedagem do site", "Manutenção", "5 ajustes por mês", "Domínio .com.br no seu nome"] },
} as const;

export type SitePlanId = keyof typeof SITE_PLANS;
export const SITE_PLAN_IDS = Object.keys(SITE_PLANS) as SitePlanId[];
export const RECOMMENDED_PLAN: SitePlanId = "cuidado";
/** Dias de tolerância depois do vencimento, antes de o site sair do ar. */
export const PLAN_GRACE_DAYS = 7;
/** Prazo de arrependimento (art. 49 do Código de Defesa do Consumidor). */
export const WITHDRAWAL_DAYS = 7;

export type SitePlan = {
  id: string; project_id: string; client_id: string; plan: SitePlanId; price_cents: number;
  started_on: string; paid_until: string; off_air: boolean;
  domain_cost_cents: number; domain_paid_on: string | null; cancelled_at: string | null;
};

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(utc(value)).toJSON()?.slice(0, 10) === value;
}
/** Hoje no horário de Brasília, em AAAA-MM-DD. */
export const todayInBrazil = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
export const addDays = (iso: string, days: number) => new Date(utc(iso) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);
export const formatPlanDate = (iso: string) => iso.split("-").reverse().join("/");
export const formatCents = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type PlanState = "ok" | "grace" | "overdue" | "off_air" | "cancelled";

/** "grace" = venceu e está nos 7 dias de tolerância; "overdue" = a tolerância acabou e o site pode sair do ar. */
export function planState(plan: Pick<SitePlan, "paid_until" | "off_air" | "cancelled_at">, today: string): PlanState {
  if (plan.cancelled_at) return "cancelled";
  if (plan.off_air) return "off_air";
  const late = daysBetween(plan.paid_until, today);
  if (late <= 0) return "ok";
  return late <= PLAN_GRACE_DAYS ? "grace" : "overdue";
}

/**
 * Parte do domínio que a Susanoo adiantou e ainda não foi coberta pelas mensalidades.
 * Não há multa nem fidelidade; nos 7 dias de arrependimento, o valor é zero.
 */
export function domainBalanceCents(plan: Pick<SitePlan, "domain_cost_cents" | "domain_paid_on" | "started_on">, today: string): number {
  if (!plan.domain_cost_cents || !plan.domain_paid_on) return 0;
  if (daysBetween(plan.started_on, today) <= WITHDRAWAL_DAYS) return 0;
  const [y1, m1, d1] = plan.domain_paid_on.split("-").map(Number);
  const [y2, m2, d2] = today.split("-").map(Number);
  // Mês começado conta como usado, a favor do cliente.
  const used = (y2 - y1) * 12 + (m2 - m1) + (d2 >= d1 ? 1 : 0);
  return Math.round((plan.domain_cost_cents * Math.max(0, 12 - Math.max(1, used))) / 12);
}
