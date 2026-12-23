import { BadgeCheck, Sparkles } from "lucide-react";

/** Selos do perfil: Equipe Susanoo (os administradores) e Verificado (dado pela equipe). */
export function ProfileBadges({ teamMember, verified, className = "mt-2" }: { teamMember?: boolean | null; verified?: boolean | null; className?: string }) {
  if (!teamMember && !verified) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {teamMember ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
          <Sparkles className="h-3 w-3" aria-hidden="true" /> Equipe Susanoo
        </span>
      ) : null}
      {verified ? (
        <span title="5+ vendas, nota 4,5+ e nenhum reembolso por problema" className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-400">
          <BadgeCheck className="h-3 w-3" aria-hidden="true" /> Verificado
        </span>
      ) : null}
    </div>
  );
}
