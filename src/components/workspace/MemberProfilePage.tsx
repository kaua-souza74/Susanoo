"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CalendarDays, MapPin, Users } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { PageSkeleton } from "@/components/ui/skeleton";
import { getProfileWorkspaceRole } from "@/lib/commerce/account-role";
import { SocialLinksRow } from "@/components/profile/SocialLinksRow";
import { DeveloperSitesGallery } from "@/components/marketplace/DeveloperSitesGallery";
import SusanooOfficialProfile from "@/components/workspace/SusanooOfficialProfile";

type MemberProfile = {
  id: string;
  role: string | null;
  name: string | null;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  skills: string[] | null;
  created_at: string | null;
  social_links: unknown;
};

const ROLE_LABEL: Record<string, string> = { developer: "Desenvolvedor", admin: "Equipe Susanoo", client: "Cliente" };

export default function MemberProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  if (id === "susanoo") return <SusanooOfficialProfile />;
  return <MemberProfileView id={id} />;
}

function MemberProfileView({ id }: { id: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerIsClient, setViewerIsClient] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const [{ data }, viewerRole] = await Promise.all([
        supabase.from("public_profiles").select("*").eq("id", id).maybeSingle(),
        getProfileWorkspaceRole(user.id),
      ]);
      if (!active) return;
      setProfile((data as MemberProfile | null) ?? null);
      setViewerIsClient(viewerRole === "client");
      setLoading(false);
    })();
    return () => { active = false; };
  }, [id, router]);

  if (loading) return <PageSkeleton variant="profile" />;

  if (!profile) {
    return (
      <div className="flex min-h-[70vh] w-full flex-1 items-center justify-center bg-background p-6 text-foreground">
        <div className="flex max-w-md flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><Users className="h-5 w-5" /></span>
          <h2 className="mt-4 text-sm font-semibold">Perfil não encontrado</h2>
          <button type="button" onClick={() => router.back()} className="mt-5 inline-flex h-9 items-center rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">Voltar</button>
        </div>
      </div>
    );
  }

  const name = profile.name?.trim() || "Membro Susanoo";
  const avatar = profile.avatar_url?.startsWith("http") ? profile.avatar_url : null;
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const roleLabel = ROLE_LABEL[profile.role || ""] || "Membro";
  const skills = (profile.skills || []).filter(Boolean);
  const memberSince = profile.created_at ? new Date(profile.created_at).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : null;

  return (
    <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background pb-24 text-foreground">
      <div className="relative h-40 overflow-hidden border-b border-surface-border bg-gradient-to-br from-foreground/10 to-transparent sm:h-52">
        {profile.banner_url ? <ProgressiveImage src={profile.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
        <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent" />
        <button onClick={() => router.back()} aria-label="Voltar" className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-md hover:bg-black/60 sm:left-8">
          <ArrowLeft className="h-4 w-4" />
        </button>
      </div>

      <div className="mx-auto w-full max-w-3xl px-4 sm:px-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div className="relative -mt-12 flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-[color-mix(in_srgb,var(--foreground)_12%,var(--background))]">
              {avatar ? <ProgressiveImage src={avatar} alt={`Foto de ${name}`} className="h-full w-full object-cover" /> : <span className="text-2xl font-medium text-foreground/70">{initials}</span>}
            </div>
            <div className="min-w-0 pt-3">
              <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
              <p className="text-[13px] text-foreground/60">{roleLabel}</p>
            </div>
          </div>
          {profile.role === "developer" && viewerIsClient ? (
            <Link href={`/developers/${profile.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background sm:mt-3">
              Perfil profissional <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </header>

        <div className="mt-6 flex flex-wrap gap-4 text-[13px] text-foreground/60">
          {profile.location ? <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5" />{profile.location}</span> : null}
          {memberSince ? <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />Na Susanoo desde {memberSince}</span> : null}
        </div>

        {profile.bio ? <p className="mt-6 whitespace-pre-line text-sm leading-relaxed text-foreground/80">{profile.bio}</p> : null}

        <div className="mt-5"><SocialLinksRow value={profile.social_links} /></div>

        {skills.length ? (
          <div className="mt-6 flex flex-wrap gap-1.5">
            {skills.map((skill) => <span key={skill} className="rounded-full bg-foreground/[0.06] px-2.5 py-1 text-[12px] text-foreground/70">{skill}</span>)}
          </div>
        ) : null}
        {profile.role === "developer" ? (
          <section className="mt-10">
            <h2 className="mb-3 text-[13px] text-foreground/60">Sites publicados</h2>
            <DeveloperSitesGallery developerId={profile.id} />
          </section>
        ) : null}
      </div>
    </div>
  );
}
