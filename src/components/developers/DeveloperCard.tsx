"use client";

import { useState } from "react";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import Link from "next/link";
import { ProfileBadges } from "@/components/developers/ProfileBadges";
import { BadgeCheck, GraduationCap, MapPin, MessageSquareText, Star } from "lucide-react";

export interface DeveloperProfile {
  id: string;
  name: string | null;
  role: string | null;
  account_type?: string | null;
  avatar_url?: string | null;
  avatar?: string | null;
  bio?: string | null;
  location?: string | null;
  education?: string | null;
  skills?: string[] | null;
  rating?: number | string | null;
  reviews?: number | null;
  verified?: boolean | null;
  team_member?: boolean | null;
}

/** Names typed in all caps ("KAUA DE SOUZA") read as shouting; show them in title case. */
export function displayName(raw: string) {
  if (raw !== raw.toUpperCase()) return raw;
  const lower = new Set(["de", "da", "do", "das", "dos", "e"]);
  return raw
    .toLocaleLowerCase("pt-BR")
    .split(/\s+/)
    .map((word, i) => (i > 0 && lower.has(word) ? word : word.charAt(0).toLocaleUpperCase("pt-BR") + word.slice(1)))
    .join(" ");
}

/** Stable, muted hue per person so cards are distinguishable without decoration. */
function hueFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

export default function DeveloperCard({ developer }: { developer: DeveloperProfile; index?: number }) {
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  const name = displayName(developer.name?.trim() || "Profissional Susanoo");
  const avatar = developer.avatar_url || developer.avatar;
  const showAvatar = Boolean(avatar && failedAvatar !== avatar);
  const initials = name.split(/\s+/).filter(w => w.length > 2).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || name[0]!.toUpperCase();
  const skills = (developer.skills || []).filter(Boolean);
  const rating = Number(developer.rating);
  const hasReviews = Number(developer.reviews) > 0 && Number.isFinite(rating) && rating > 0;
  const profileHref = `/developers/${encodeURIComponent(developer.id)}`;
  const contactQuery = new URLSearchParams({ devId: developer.id, devName: name });
  const role = developer.team_member ? "Desenvolvedor" : developer.role && developer.role !== "developer" ? developer.role : "Desenvolvedor";
  const hue = hueFor(developer.id);

  return (
    <article className={`group relative flex h-full min-w-0 flex-col overflow-hidden rounded-xl border transition-colors duration-200 ${developer.team_member ? "team-card border-transparent" : "border-surface-border hover:border-foreground/25"}`}>
      <div aria-hidden="true" className="relative h-20 overflow-hidden" style={{ background: `linear-gradient(135deg, hsl(${hue} 30% 16%), hsl(${(hue + 40) % 360} 25% 10%))` }}>
        {showAvatar && <ProgressiveImage src={avatar!} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-40 blur-2xl" />}
      </div>

      <div className="relative flex flex-1 flex-col px-5 pb-5">
        <div className="-mt-8 flex items-end justify-between gap-3">
          <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-[hsl(var(--h)_20%_18%)]" style={{ ["--h" as string]: hue }}>
            {showAvatar ? (
              <ProgressiveImage src={avatar!} alt="" className="absolute inset-0 h-full w-full object-cover" onError={() => setFailedAvatar(avatar!)} />
            ) : (
              <span className="text-base font-medium text-white/80">{initials}</span>
            )}
          </div>
          {hasReviews ? (
            <span className="mb-1 flex items-center gap-1 text-[13px]" aria-label={`${rating.toFixed(1)} de 5, ${developer.reviews} avaliações`}>
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
              <span className="font-medium tabular-nums">{rating.toFixed(1)}</span>
              <span className="text-foreground/50">({developer.reviews})</span>
            </span>
          ) : (
            <span className="mb-1 text-xs text-foreground/50">Novo na rede</span>
          )}
        </div>

        <h2 className="mt-3 flex items-center gap-1.5 text-[15px] font-medium leading-tight">
          <Link href={profileHref} className="truncate outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-accent/60">{name}</Link>
          {developer.verified && !developer.team_member ? <BadgeCheck className="h-4 w-4 shrink-0 text-accent" aria-label="Perfil verificado" /> : null}
        </h2>
        <ProfileBadges teamMember={developer.team_member} verified={developer.verified} />
        <p className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-foreground/65">
          {role}
          {developer.location ? (
            <>
              <span aria-hidden="true">·</span>
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{developer.location}</span>
            </>
          ) : null}
        </p>

        <p className={`mt-3 line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed ${developer.bio ? "text-foreground/60" : "text-foreground/45"}`}>
          {developer.bio || "Ainda não escreveu uma apresentação."}
        </p>

        {skills.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {skills.slice(0, 4).map((skill) => (
              <span key={skill} className="max-w-full truncate rounded-md bg-foreground/[0.06] px-2 py-0.5 text-xs text-foreground/65">{skill}</span>
            ))}
            {skills.length > 4 ? <span className="px-1 py-0.5 text-xs text-foreground/55">+{skills.length - 4}</span> : null}
          </div>
        ) : null}

        {developer.education ? (
          <p className="mt-3 flex items-center gap-1.5 truncate text-xs text-foreground/60">
            <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {developer.education}
          </p>
        ) : null}

        <div className="mt-auto flex items-center justify-between gap-3 pt-5">
          <span className="text-[13px] text-foreground/60 transition-colors group-hover:text-foreground">Ver perfil →</span>
          <Link
            href={`/chat?${contactQuery}`}
            aria-label={`Conversar com ${name}`}
            className="relative z-10 inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/70 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" /> Conversar
          </Link>
        </div>
      </div>
    </article>
  );
}
