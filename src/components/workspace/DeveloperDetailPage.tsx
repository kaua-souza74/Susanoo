"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useCallback, useEffect, useRef, useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, BadgeCheck, Calendar, GraduationCap, MapPin, MessageSquareText, Star, Users } from "lucide-react";
import { MotionConfig, motion } from "framer-motion";
import { ReviewsSection, type ReviewSummary } from "@/components/ReviewsSection";
import { supabase } from "@/lib/supabase";
import { hasCompletedClientProfile } from "@/lib/account";
import { normalizeProfileRole } from "@/lib/commerce/account-role";
import { PageSkeleton } from "@/components/ui/skeleton";
import { displayName } from "@/components/developers/DeveloperCard";

type PublicProfile = {
    id: string;
    name: string | null;
    role: string | null;
    created_at: string | null;
    bio: string | null;
    location: string | null;
    avatar_url: string | null;
    banner_url: string | null;
    skills: string[] | null;
    education: string | null;
    verified: boolean | null;
};

type GalleryProject = { id: string; name: string; cover_url: string | null };

function hueFor(id: string) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
    return h;
}

export default function DeveloperProfilePage({ params }: { params: Promise<{ id: string }> }) {
    const router = useRouter();
    const resolvedParams = use(params);
    const [dev, setDev] = useState<PublicProfile | null>(null);
    const [devProjects, setDevProjects] = useState<GalleryProject[]>([]);
    const [loading, setLoading] = useState(true);
    const [summary, setSummary] = useState<ReviewSummary>({ count: 0, average: null });
    const reviewsRef = useRef<HTMLElement>(null);

    const handleContact = async () => {
        if (!dev) return;
        const { data: { user } } = await supabase.auth.getUser();
        const { data: ownProfile } = user
            ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
            : { data: null };
        const isDeveloper = normalizeProfileRole(ownProfile?.role) === "developer";
        if (!isDeveloper && !(await hasCompletedClientProfile())) {
            sessionStorage.setItem("susanoo_flash_toast", "Complete os dados essenciais do perfil antes de enviar uma solicitação.");
            router.push(`/profile?intent=request&developerId=${resolvedParams.id}`);
            return;
        }
        router.push(`/chat?devId=${dev.id}&devName=${encodeURIComponent(dev.name || "")}`);
    };

    useEffect(() => {
        let active = true;
        const fetchDevData = async () => {
            setLoading(true);
            try {
                const { data: profile } = await supabase.from("public_profiles").select("*").eq("id", resolvedParams.id).single();
                if (!active) return;
                if (profile) {
                    setDev(profile as PublicProfile);
                    const { data: projs } = await supabase
                        .from("projects")
                        .select("id,name,cover_url")
                        .eq("developer_id", resolvedParams.id)
                        .eq("show_in_gallery", true);
                    if (active) setDevProjects(projs || []);
                } else {
                    setDev(null);
                }
            } catch (err) {
                console.error("Erro ao buscar desenvolvedor:", err);
                if (active) setDev(null);
            } finally {
                if (active) setLoading(false);
            }
        };
        void fetchDevData();
        return () => { active = false; };
    }, [resolvedParams.id]);

    const handleSummary = useCallback((s: ReviewSummary) => setSummary(s), []);

    if (loading) return <PageSkeleton variant="profile" />;

    if (!dev) {
        return (
            <div className="flex min-h-[70vh] w-full flex-1 items-center justify-center bg-background p-6 text-foreground">
                <div className="flex max-w-md flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><Users className="h-5 w-5" /></span>
                    <h2 className="mt-4 text-sm font-semibold">Perfil não encontrado</h2>
                    <p className="mt-1 text-[13px] text-foreground/60">Este perfil não existe ou não está mais público.</p>
                    <Link href="/developers" className="mt-5 inline-flex h-9 items-center rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">Ver profissionais</Link>
                </div>
            </div>
        );
    }

    const name = displayName(dev.name?.trim() || "Profissional Susanoo");
    const skills = (dev.skills || []).filter(Boolean);
    const hue = hueFor(dev.id);
    const avatar = dev.avatar_url?.startsWith("http") ? dev.avatar_url : null;
    const initials = name.split(/\s+/).filter(w => w.length > 2).slice(0, 2).map(w => w[0]).join("").toUpperCase() || name[0]!.toUpperCase();
    const role = dev.role && dev.role !== "developer" ? dev.role : "Desenvolvedor";
    const memberSince = dev.created_at ? new Date(dev.created_at).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : null;
    const scrollToReviews = () => reviewsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

    return (
        <MotionConfig>
        <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background pb-24 text-foreground">
            <div className="relative h-44 overflow-hidden border-b border-surface-border sm:h-56" style={{ background: `linear-gradient(135deg, hsl(${hue} 30% 14%), hsl(${(hue + 40) % 360} 25% 8%))` }}>
                {dev.banner_url ? (
                    <ProgressiveImage src={dev.banner_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : avatar ? (
                    <ProgressiveImage src={avatar} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-30 blur-3xl" />
                ) : null}
                <div className="absolute inset-0 bg-gradient-to-t from-background/80 to-transparent" />
                <button onClick={() => router.back()} aria-label="Voltar" className="absolute left-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg bg-black/40 text-white backdrop-blur-md transition-colors hover:bg-black/60 sm:left-8">
                    <ArrowLeft className="h-4 w-4" />
                </button>
            </div>

            <div className="mx-auto w-full max-w-5xl px-4 sm:px-8">
                <motion.header initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="-mt-12 flex flex-wrap items-end justify-between gap-4">
                    <div className="flex items-end gap-4">
                        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background bg-foreground/10 sm:h-28 sm:w-28">
                            {avatar ? <ProgressiveImage src={avatar} alt={`Foto de ${name}`} className="h-full w-full object-cover" /> : <span className="text-2xl font-medium text-white/80">{initials}</span>}
                        </div>
                        <div className="min-w-0 pb-1">
                            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-[-0.02em]">
                                <span className="truncate">{name}</span>
                                {dev.verified && <BadgeCheck className="h-5 w-5 shrink-0 text-accent" aria-label="Perfil verificado" />}
                            </h1>
                            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-foreground/65">
                                <span>{role}</span>
                                {dev.location && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{dev.location}</span>}
                                <button onClick={scrollToReviews} className="flex items-center gap-1 transition-colors hover:text-foreground">
                                    {summary.average !== null
                                        ? <><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /><span className="font-medium text-foreground tabular-nums">{summary.average.toFixed(1)}</span> ({summary.count})</>
                                        : <><Star className="h-3.5 w-3.5" /> Sem avaliações</>}
                                </button>
                            </p>
                        </div>
                    </div>
                    <div className="flex gap-2 pb-1">
                        <button onClick={scrollToReviews} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5">
                            <Star className="h-3.5 w-3.5" /> Avaliar
                        </button>
                        <button onClick={() => void handleContact()} className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90">
                            <MessageSquareText className="h-3.5 w-3.5" /> Conversar
                        </button>
                    </div>
                </motion.header>

                <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
                    <div className="min-w-0 space-y-12">
                        <section>
                            <h2 className="text-[13px] text-foreground/60">Sobre</h2>
                            <p className={`mt-2 max-w-2xl whitespace-pre-line text-[15px] leading-relaxed ${dev.bio ? "text-foreground/75" : "text-foreground/50"}`}>
                                {dev.bio || "Este profissional ainda não escreveu uma apresentação."}
                            </p>
                            {skills.length > 0 && (
                                <div className="mt-5 flex flex-wrap gap-1.5">
                                    {skills.map((skill, i) => (
                                        <motion.span key={skill} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + Math.min(i, 10) * 0.03 }} className="rounded-md bg-foreground/[0.06] px-2.5 py-1 text-xs text-foreground/70">
                                            {skill}
                                        </motion.span>
                                    ))}
                                </div>
                            )}
                        </section>

                        <section>
                            <h2 className="text-[13px] text-foreground/60">Projetos{devProjects.length > 0 && <span className="ml-1.5 tabular-nums text-foreground/45">{devProjects.length}</span>}</h2>
                            {devProjects.length > 0 ? (
                                <ul className="mt-3 grid grid-cols-1 gap-5 sm:grid-cols-2">
                                    {devProjects.map(proj => (
                                        <li key={proj.id} className="group">
                                            <div className="aspect-[16/10] overflow-hidden rounded-xl border border-surface-border bg-foreground/[0.03] transition-colors group-hover:border-foreground/25">
                                                {proj.cover_url
                                                    ? <ProgressiveImage src={proj.cover_url} alt={`Prévia de ${proj.name}`} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                                                    : <div className="flex h-full items-center justify-center text-3xl font-semibold uppercase text-foreground/10">{proj.name.substring(0, 2)}</div>}
                                            </div>
                                            <p className="mt-2.5 truncate text-sm font-medium">{proj.name}</p>
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p className="mt-2 text-[13px] text-foreground/55">Nenhum projeto publicado na vitrine ainda.</p>
                            )}
                        </section>

                        <section ref={reviewsRef} className="scroll-mt-6">
                            <h2 className="mb-4 text-[13px] text-foreground/60">Avaliações</h2>
                            <ReviewsSection developerId={dev.id} onSummaryChange={handleSummary} />
                        </section>
                    </div>

                    <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
                        <dl className="divide-y divide-surface-border rounded-xl border border-surface-border text-[13px]">
                            <div className="flex items-center justify-between gap-3 px-4 py-3">
                                <dt className="flex items-center gap-2 text-foreground/60"><Star className="h-3.5 w-3.5" />Nota</dt>
                                <dd className="tabular-nums">{summary.average !== null ? `${summary.average.toFixed(1)} · ${summary.count} ${summary.count === 1 ? "avaliação" : "avaliações"}` : "—"}</dd>
                            </div>
                            <div className="flex items-center justify-between gap-3 px-4 py-3">
                                <dt className="flex items-center gap-2 text-foreground/60"><Users className="h-3.5 w-3.5" />Projetos</dt>
                                <dd className="tabular-nums">{devProjects.length}</dd>
                            </div>
                            {memberSince && (
                                <div className="flex items-center justify-between gap-3 px-4 py-3">
                                    <dt className="flex items-center gap-2 text-foreground/60"><Calendar className="h-3.5 w-3.5" />Na Susanoo desde</dt>
                                    <dd>{memberSince}</dd>
                                </div>
                            )}
                            {dev.education && (
                                <div className="flex items-start justify-between gap-3 px-4 py-3">
                                    <dt className="flex shrink-0 items-center gap-2 text-foreground/60"><GraduationCap className="h-3.5 w-3.5" />Formação</dt>
                                    <dd className="text-right">{dev.education}</dd>
                                </div>
                            )}
                        </dl>
                        <div className="rounded-xl border border-surface-border p-4">
                            <p className="text-sm font-medium">Tem um projeto em mente?</p>
                            <p className="mt-1 text-[13px] text-foreground/65">Explique sua ideia pelo chat e combine escopo, prazo e valor direto com {name.split(" ")[0]}.</p>
                            <button onClick={() => void handleContact()} className="mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-foreground text-[13px] font-medium text-background transition-opacity hover:opacity-90">
                                <MessageSquareText className="h-3.5 w-3.5" /> Conversar
                            </button>
                        </div>
                    </aside>
                </div>
            </div>
        </div>
        </MotionConfig>
    );
}
