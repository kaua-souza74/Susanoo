export type SummaryContent = {
  objetivo: string;
  pedidos: string[];
  referencias: string[];
  decisoes: string[];
  duvidas: string[];
};
export type StoredSummary = { content: SummaryContent; model: string; updated_at: string };
export type SummaryTarget = { project: string } | { request: string };
