import type { CSSProperties, ReactNode } from "react";

export type Segment = "cafe" | "barbearia" | "clinica" | "loja";
export type Palette = "violeta" | "verde" | "vermelho" | "azul";
export type SiteProps = { name: string; segment: Segment; palette: Palette };

export const PALETTES: Record<Palette, { label: string; main: string; soft: string; ink: string }> = {
  violeta: { label: "Violeta", main: "#6531e0", soft: "#ece6fb", ink: "#1d1038" },
  verde: { label: "Verde", main: "#12694a", soft: "#dff0e6", ink: "#0c2a1f" },
  vermelho: { label: "Vermelho", main: "#c63a24", soft: "#fbe5df", ink: "#35110a" },
  azul: { label: "Azul", main: "#1b55d9", soft: "#e0e9fc", ink: "#0b1c45" },
};

export const SEGMENTS: Record<Segment, { label: string; fallback: string; title: string; text: string; action: string; items: [string, string, string] }> = {
  cafe: { label: "Cafeteria", fallback: "Seu café", title: "Café fresco, do bairro para a sua mesa.", text: "Peça no balcão ou reserve pelo site.", action: "Ver cardápio", items: ["Cafés", "Doces", "Reservas"] },
  barbearia: { label: "Barbearia", fallback: "Sua barbearia", title: "Corte marcado, sem fila e sem espera.", text: "Escolha o horário e chegue na hora.", action: "Marcar horário", items: ["Corte", "Barba", "Horários"] },
  clinica: { label: "Clínica", fallback: "Sua clínica", title: "Cuidado de perto, com hora marcada.", text: "Conheça a equipe e agende a consulta.", action: "Agendar consulta", items: ["Consultas", "Equipe", "Contato"] },
  loja: { label: "Loja", fallback: "Sua loja", title: "A vitrine da loja, aberta o dia todo.", text: "Veja as novidades e peça pelo WhatsApp.", action: "Ver novidades", items: ["Novidades", "Coleções", "Trocas"] },
};

export function siteAddress(name: string) {
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 22);
  return `${slug || "seunegocio"}.com.br`;
}

function Art({ segment }: { segment: Segment }) {
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
      <circle cx="104" cy="104" r="88" fill="var(--p-main)" className="transition-[fill] duration-300" />
      {segment === "cafe" && (
        <g>
          <path d="M52 92h88v26a40 40 0 0 1-40 40h-8a40 40 0 0 1-40-40z" fill="#fff" />
          <path d="M140 100h10a16 16 0 0 1 0 32h-12" fill="none" stroke="#fff" strokeWidth="10" />
          <ellipse cx="96" cy="93" rx="44" ry="9" fill="var(--p-ink)" />
          <path d="M80 72c-9-13 9-18 0-32M108 72c-9-13 9-18 0-32" fill="none" stroke="var(--p-soft)" strokeWidth="7" strokeLinecap="round" />
        </g>
      )}
      {segment === "barbearia" && (
        <g>
          <rect x="76" y="46" width="52" height="118" fill="#fff" />
          <path d="M76 78l52-28v22l-52 28zM76 122l52-28v22l-52 28zM88 160l40-22v22z" fill="var(--p-ink)" />
          <rect x="68" y="36" width="68" height="16" rx="8" fill="var(--p-soft)" />
          <rect x="68" y="158" width="68" height="16" rx="8" fill="var(--p-soft)" />
        </g>
      )}
      {segment === "clinica" && (
        <g>
          <path d="M84 48h40v36h36v40h-36v36H84v-36H48V84h36z" fill="#fff" />
          <path d="M62 104h24l10-20 14 40 10-20h26" fill="none" stroke="var(--p-ink)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      {segment === "loja" && (
        <g>
          <path d="M58 78h92l8 86H50z" fill="#fff" />
          <path d="M82 92V70a22 22 0 0 1 44 0v22" fill="none" stroke="var(--p-ink)" strokeWidth="8" strokeLinecap="round" />
          <path d="M53 134h102l3 30H50z" fill="var(--p-soft)" />
        </g>
      )}
    </svg>
  );
}

/** Site de exemplo. Tudo escala com a largura do contêiner (cqw). */
export function SitePreview({ name, segment, palette, wireframe = false, phone = false }: SiteProps & { wireframe?: boolean; phone?: boolean }) {
  const data = SEGMENTS[segment];
  const colors = PALETTES[palette];
  const u = (value: number) => `${value * (phone ? 2.3 : 1)}cqw`;
  const style = {
    "--p-main": colors.main, "--p-soft": colors.soft, "--p-ink": colors.ink,
    background: wireframe ? "#f1f1f3" : colors.soft, color: colors.ink,
  } as CSSProperties;
  const bar = (width: string, height: number) => <span className="block rounded-[0.6cqw] bg-[#cfcfd6]" style={{ width, height: u(height) }} />;

  return (
    <div className="@container h-full w-full overflow-hidden">
      <div className="flex h-full w-full flex-col transition-colors duration-300" style={style}>
        <div className="flex items-center justify-between gap-[2cqw]" style={{ padding: `${u(2.2)} ${u(3.4)}` }}>
          {wireframe ? bar("20%", 2) : <span className="truncate font-display font-bold" style={{ fontSize: u(2.2) }}>{name.trim() || data.fallback}</span>}
          {!phone && (
            <span className="flex shrink-0 gap-[2.6cqw]" style={{ fontSize: u(1.35) }}>
              {data.items.map((item) => wireframe ? <span key={item} className="block h-[1.2cqw] w-[7cqw] rounded-full bg-[#cfcfd6]" /> : <span key={item}>{item}</span>)}
            </span>
          )}
        </div>
        <div className={`flex min-h-0 flex-1 ${phone ? "flex-col" : "items-center"}`} style={{ padding: `${u(1)} ${u(3.4)}`, gap: u(2) }}>
          <div className={phone ? "" : "w-[56%]"}>
            {wireframe ? (
              <div className="flex flex-col" style={{ gap: u(1.2) }}>{bar("94%", 4.4)}{bar("78%", 4.4)}{bar("52%", 1.6)}{bar("30%", 4.2)}</div>
            ) : (
              <>
                <p className="font-display font-bold leading-[1.02] tracking-[-0.03em]" style={{ fontSize: u(phone ? 4.6 : 5.6) }}>{data.title}</p>
                <p className="opacity-80" style={{ fontSize: u(1.7), marginTop: u(1.6) }}>{data.text}</p>
                <span className="inline-block rounded-full font-semibold text-white transition-colors duration-300" style={{ fontSize: u(1.5), background: colors.main, padding: `${u(1.1)} ${u(2.2)}`, marginTop: u(2.2) }}>{data.action}</span>
              </>
            )}
          </div>
          <div className={`min-h-0 min-w-0 flex-1 ${phone ? "" : "h-full"}`}>
            {wireframe ? (
              <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true"><circle cx="104" cy="104" r="88" fill="#dcdce2" /></svg>
            ) : <Art segment={segment} />}
          </div>
        </div>
        <div className="grid grid-cols-3" style={{ background: wireframe ? "#e3e3e8" : "#fff", gap: u(2), padding: `${u(2)} ${u(3.4)}`, fontSize: u(1.5) }}>
          {data.items.map((item) => wireframe ? <span key={item} className="flex h-[1.5em] items-center">{bar("60%", 1.5)}</span> : <span key={item} className="truncate font-semibold">{item}</span>)}
        </div>
      </div>
    </div>
  );
}

export function BrowserFrame({ address, children }: { address: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 bg-[#e7e7ec] shadow-[0_30px_60px_-25px_rgba(0,0,0,0.55)]">
      <div className="flex h-9 items-center justify-center px-4">
        <span className="max-w-[80%] truncate rounded-full bg-white px-4 py-1 text-[11px] font-medium text-[#44444f]">{address}</span>
      </div>
      <div className="relative aspect-[16/10] w-full bg-white">{children}</div>
    </div>
  );
}
