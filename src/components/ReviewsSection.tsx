"use client";
import { useState, useEffect, useCallback } from "react";
import type { User as AuthUser } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { Star, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Skeleton } from "@/components/ui/skeleton";

type Review = {
    id: string;
    created_at: string;
    user_id: string;
    user_name: string;
    rating: number;
    comment: string;
};

export type ReviewSummary = { count: number; average: number | null };

interface ReviewsSectionProps {
    projectId?: string;
    developerId?: string;
    templateId?: string;
    /** Called whenever the list loads or changes, so a parent can show the real average. */
    onSummaryChange?: (summary: ReviewSummary) => void;
}

const RATING_LABELS = ["", "Ruim", "Regular", "Bom", "Muito bom", "Excelente"];

export function ReviewsSection({ projectId, developerId, templateId, onSummaryChange }: ReviewsSectionProps) {
    const [reviews, setReviews] = useState<Review[]>([]);
    const [loading, setLoading] = useState(true);
    const [comment, setComment] = useState("");
    const [rating, setRating] = useState(0);
    const [hoverRating, setHoverRating] = useState<number | null>(null);
    const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
    const [canReview, setCanReview] = useState<boolean | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const readOnlyDevelopment = process.env.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY === "true"
        && process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES !== "true";

    const loadReviews = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            let query = supabase.from("reviews").select("*").order("created_at", { ascending: false });
            if ([projectId, developerId, templateId].filter(Boolean).length > 1) throw new Error("Selecione apenas um destino para a avaliação.");
            if (templateId) query = query.eq("template_id", templateId);
            else if (projectId) query = query.eq("project_id", projectId);
            else if (developerId) query = query.eq("developer_id", developerId);
            else { setReviews([]); setLoading(false); return; }

            const { data, error } = await query;
            if (error) throw error;
            setReviews(data ?? []);
        } catch { setLoadError("Não foi possível carregar as avaliações. Tente novamente."); }
        finally { setLoading(false); }
    }, [projectId, developerId, templateId]);

    useEffect(() => {
        queueMicrotask(() => { void loadReviews(); });
        supabase.auth.getSession().then(({ data: { session } }) => {
            if (!session) return;
            setCurrentUser(session.user);
            void supabase.rpc("can_review", { p_project: projectId ?? null, p_developer: developerId ?? null, p_template: templateId ?? null })
                .then(({ data, error }) => setCanReview(!error && data === true));
        });
    }, [loadReviews, projectId, developerId, templateId]);

    const average = reviews.length > 0 ? reviews.reduce((acc, r) => acc + r.rating, 0) / reviews.length : null;

    useEffect(() => {
        if (!loading) onSummaryChange?.({ count: reviews.length, average });
    }, [loading, reviews.length, average, onSummaryChange]);

    const isOwnProfile = Boolean(developerId && currentUser?.id === developerId);
    const alreadyReviewed = Boolean(currentUser && reviews.some(r => r.user_id === currentUser.id));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!currentUser) return;
        setSubmitError(null);
        if (!rating) { setSubmitError("Escolha uma nota de 1 a 5 estrelas."); return; }
        if (!comment.trim()) { setSubmitError("Escreva um comentário curto sobre sua experiência."); return; }
        if ([projectId, developerId, templateId].filter(Boolean).length !== 1) { setSubmitError("O destino da avaliação não está disponível."); return; }
        if (readOnlyDevelopment) { setSubmitError("Avaliações estão desativadas no modo somente leitura."); return; }

        setSubmitting(true);
        const userName = currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email?.split("@")[0] || "Usuário";
        const payload: Record<string, unknown> = { user_id: currentUser.id, user_name: userName, rating, comment: comment.trim() };
        if (projectId) payload.project_id = projectId;
        if (developerId) payload.developer_id = developerId;
        if (templateId) payload.template_id = templateId;

        try {
            const { error } = await supabase.from("reviews").insert([payload]);
            if (error) {
                const code = typeof error.code === "string" ? error.code : "unknown";
                console.error("Falha ao salvar avaliação no Supabase.", { code });
                setSubmitError(`Não foi possível salvar a avaliação (código ${code}). Tente novamente.`);
                return;
            }
            setComment("");
            setRating(0);
            await loadReviews();
        } catch {
            setSubmitError("Sem conexão para salvar a avaliação. Tente novamente.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (id: string) => {
        setSubmitError(null);
        if (readOnlyDevelopment || !currentUser) { setSubmitError("Entre na sua conta para excluir sua avaliação."); return; }
        if (!confirm("Excluir sua avaliação?")) return;
        try {
            const { data, error } = await supabase.from("reviews").delete().eq("id", id).eq("user_id", currentUser.id).select("id").maybeSingle();
            if (error || data?.id !== id) throw new Error("Exclusão não confirmada.");
            setReviews(prev => prev.filter(r => r.id !== id));
        } catch { setSubmitError("Não foi possível excluir sua avaliação."); }
    };

    const distribution = [5, 4, 3, 2, 1].map(n => ({ n, count: reviews.filter(r => r.rating === n).length }));
    const shown = hoverRating ?? rating;

    return (
        <div className="flex w-full flex-col gap-8">
            {loadError && <p role="alert" className="rounded-lg border border-red-500/20 p-3 text-sm text-red-500">{loadError}<button type="button" onClick={() => void loadReviews()} className="ml-2 underline">Tentar novamente</button></p>}

            {reviews.length > 0 && (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center sm:gap-10">
                    <div>
                        <p className="text-4xl font-semibold tabular-nums tracking-[-0.03em]">{average!.toFixed(1)}</p>
                        <div className="mt-1 flex gap-0.5" aria-hidden="true">
                            {[1, 2, 3, 4, 5].map(i => <Star key={i} className={`h-3.5 w-3.5 ${i <= Math.round(average!) ? "fill-amber-400 text-amber-400" : "text-foreground/15"}`} />)}
                        </div>
                        <p className="mt-1 text-xs text-foreground/60">{reviews.length} {reviews.length === 1 ? "avaliação" : "avaliações"}</p>
                    </div>
                    <ul className="space-y-1.5">
                        {distribution.map(d => (
                            <li key={d.n} className="flex items-center gap-3 text-xs text-foreground/60">
                                <span className="w-3 tabular-nums">{d.n}</span>
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/[0.07]">
                                    <motion.div className="h-full rounded-full bg-amber-400" initial={{ width: 0 }} animate={{ width: `${(d.count / reviews.length) * 100}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
                                </div>
                                <span className="w-5 text-right tabular-nums">{d.count}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {!currentUser ? (
                <p className="rounded-xl border border-dashed border-surface-border p-5 text-center text-[13px] text-foreground/60">Entre na sua conta para avaliar.</p>
            ) : isOwnProfile ? null : alreadyReviewed ? (
                <p className="text-[13px] text-foreground/60">Você já avaliou. Para mudar, exclua sua avaliação abaixo e envie outra.</p>
            ) : canReview === null ? null : !canReview ? (
                <p className="rounded-xl border border-dashed border-surface-border p-5 text-center text-[13px] text-foreground/60">{developerId ? "Só quem já comprou ou fez um projeto com este desenvolvedor pode avaliar." : "Só quem comprou este site pode avaliar."}</p>
            ) : (
                <form onSubmit={handleSubmit} className="rounded-xl border border-surface-border p-5">
                    <p className="text-sm font-medium">Deixe sua avaliação</p>
                    <div className="mt-3 flex items-center gap-3">
                        <div className="flex gap-1" role="radiogroup" aria-label="Nota" onMouseLeave={() => setHoverRating(null)}>
                            {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                    key={star}
                                    type="button"
                                    role="radio"
                                    aria-checked={rating === star}
                                    aria-label={`${star} ${star === 1 ? "estrela" : "estrelas"}`}
                                    onClick={() => setRating(star)}
                                    onMouseEnter={() => setHoverRating(star)}
                                    disabled={readOnlyDevelopment}
                                    className="rounded p-0.5 transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                                >
                                    <Star className={`h-6 w-6 transition-colors ${star <= shown ? "fill-amber-400 text-amber-400" : "text-foreground/20"}`} />
                                </button>
                            ))}
                        </div>
                        <span className="text-[13px] text-foreground/65">{RATING_LABELS[shown]}</span>
                    </div>
                    <textarea
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Como foi trabalhar com essa pessoa? Prazo, comunicação, resultado…"
                        disabled={readOnlyDevelopment}
                        rows={3}
                        maxLength={1000}
                        className="mt-4 w-full resize-none rounded-lg bg-foreground/[0.05] p-3 text-sm outline-none ring-1 ring-transparent transition placeholder:text-foreground/45 focus:ring-accent/40"
                    />
                    {submitError && <p role="alert" className="mt-2 text-xs text-red-400">{submitError}</p>}
                    <div className="mt-3 flex justify-end">
                        <button type="submit" disabled={readOnlyDevelopment || submitting} className="flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40">
                            {submitting && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />}
                            {submitting ? "Publicando…" : "Publicar avaliação"}
                        </button>
                    </div>
                </form>
            )}

            <div>
                {loading ? (
                    <div aria-busy="true" className="space-y-4">
                        {Array.from({ length: 2 }, (_, i) => <div key={i}><Skeleton className="h-4 w-40" /><Skeleton className="mt-2 h-3 w-4/5" /></div>)}
                    </div>
                ) : reviews.length === 0 ? (
                    <p className="text-[13px] text-foreground/55">Nenhuma avaliação ainda.{canReview && !isOwnProfile ? " Seja a primeira pessoa a avaliar." : ""}</p>
                ) : (
                    <ul className="divide-y divide-surface-border border-y border-surface-border">
                        <AnimatePresence initial={false}>
                            {reviews.map((rev) => (
                                <motion.li key={rev.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="group py-4">
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="flex items-center gap-3">
                                            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground/[0.06] text-xs font-medium text-foreground/60">{rev.user_name.substring(0, 1).toUpperCase()}</span>
                                            <div>
                                                <p className="text-sm font-medium">{rev.user_name}</p>
                                                <p className="text-xs text-foreground/55">{new Date(rev.created_at).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" }).replace(".", "")}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <div className="flex gap-0.5" aria-label={`${rev.rating} de 5`}>
                                                {[1, 2, 3, 4, 5].map(i => <Star key={i} className={`h-3.5 w-3.5 ${i <= rev.rating ? "fill-amber-400 text-amber-400" : "text-foreground/15"}`} />)}
                                            </div>
                                            {currentUser?.id === rev.user_id && (
                                                <button onClick={() => handleDelete(rev.id)} aria-label="Excluir minha avaliação" className="rounded-md p-1 text-foreground/45 transition-colors hover:bg-red-500/10 hover:text-red-400">
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <p className="mt-2 pl-11 text-[13px] leading-relaxed text-foreground/70">{rev.comment}</p>
                                </motion.li>
                            ))}
                        </AnimatePresence>
                    </ul>
                )}
            </div>
        </div>
    );
}
