"use client";
import { RichText } from "@/components/chat/RichText";
import { StatusSelect } from "@/components/ui/status-select";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";
import { Bell, Trash2, CheckCircle, AlertTriangle, Info, Check, Plus, AlertCircle, RefreshCw, Globe2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { MarketplaceSellerRequests } from "@/components/admin/MarketplaceSellerRequests";
import { PageSkeleton } from "@/components/ui/skeleton";
import { PullToRefresh } from "@/components/ui/pull-to-refresh";

type AdminNotification = {
    id: string;
    title: string;
    content: string;
    type: string;
    read: boolean;
    user_id: string | null;
    created_at: string;
};

export default function AdminNotifications() {
    const [notifications, setNotifications] = useState<AdminNotification[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const [toastIsError, setToastIsError] = useState(false);
    const fetchInProgress = useRef(false);

    // Form states
    const [title, setTitle] = useState("");
    const [content, setContent] = useState("");
    const [type, setType] = useState("info");
    const [sending, setSending] = useState(false);

    const showToast = (msg: string, isError = false) => {
        setToastIsError(isError);
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3000);
    };

    const fetchNotifications = async (): Promise<boolean> => {
        if (fetchInProgress.current) return false;
        fetchInProgress.current = true;
        setRefreshing(true);
        try {
            const response = await fetch("/api/admin/notifications", { cache: "no-store" });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Erro ao listar notificações");
            setNotifications(result.notifications ?? []);
            return true;
        } catch (e) {
            console.error(e);
            showToast("Não foi possível atualizar as notificações.", true);
            return false;
        } finally {
            setLoading(false);
            setRefreshing(false);
            fetchInProgress.current = false;
        }
    };

    useEffect(() => {
        const initialLoad = window.setTimeout(() => {
            void fetchNotifications();
        }, 0);

        const channel = supabase.channel("admin_notifications_changes")
            .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
                fetchNotifications();
            })
            .subscribe();
        const refreshTimer = window.setInterval(() => {
            if (document.visibilityState === "visible") void fetchNotifications();
        }, 30000);

        return () => {
            window.clearTimeout(initialLoad);
            window.clearInterval(refreshTimer);
            supabase.removeChannel(channel);
        };
    }, []);

    const markAsRead = async (id: string) => {
        try {
            const response = await fetch(`/api/admin/notifications/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ read: true }),
            });
            if (!response.ok) throw new Error("Erro ao atualizar notificação");
            showToast("Notificação marcada como lida!");
            setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
        } catch (e) {
            showToast("Erro ao atualizar notificação.", true);
        }
    };

    const deleteNotification = async (id: string) => {
        try {
            const response = await fetch(`/api/admin/notifications/${id}`, { method: "DELETE" });
            if (!response.ok) throw new Error("Erro ao remover notificação");
            showToast("Notificação deletada!");
            setNotifications(prev => prev.filter(n => n.id !== id));
        } catch (e) {
            showToast("Erro ao deletar notificação.", true);
        }
    };

    const handleCreateNotification = async () => {
        if (!title || !content) return showToast("Título e conteúdo são obrigatórios.", true);
        
        setSending(true);
        try {
            const response = await fetch("/api/admin/notifications", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title, content, type }),
            });
            if (!response.ok) throw new Error("Erro ao criar notificação");
            showToast("Notificação enviada com sucesso!");
            setTitle("");
            setContent("");
            setType("info");
        } catch (e) {
            showToast("Erro ao enviar notificação.", true);
        } finally {
            setSending(false);
        }
    };

    const getIcon = (t: string) => {
        switch (t) {
            case "marketplace_submission": return <Globe2 className="w-5 h-5 text-accent" />;
            case "success": return <CheckCircle className="w-5 h-5 text-emerald-500" />;
            case "warning": return <AlertTriangle className="w-5 h-5 text-amber-500" />;
            case "error": return <AlertCircle className="w-5 h-5 text-red-500" />;
            default: return <Info className="w-5 h-5 text-blue-500" />;
        }
    };

    if (loading) return <PageSkeleton variant="admin-notifications" />;

    return (
        <PullToRefresh
            onRefresh={fetchNotifications}
            disabled={refreshing}
            regionLabel="Notificações"
            className="flex-1 bg-background text-foreground transition-colors duration-300"
            contentClassName="min-h-full p-5 pb-20 sm:p-8 lg:p-10"
        >
            <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Esquerda: Lista de Notificações */}
                <div className="lg:col-span-8 space-y-6">
                    <MarketplaceSellerRequests />
                    <div className="flex items-center justify-between mb-2">
                        <div>
                            <h1 className="text-3xl font-semibold tracking-tight mb-1 flex items-center gap-3">
                                <Bell className="w-8 h-8 text-accent" />
                                Notificações
                            </h1>
                            <p className="text-sm text-foreground/50">Novos pedidos e atualizações dos projetos aparecem aqui.</p>
                        </div>
                        <button type="button" onClick={() => void fetchNotifications()} disabled={refreshing} aria-label="Atualizar notificações" className="inline-flex items-center gap-2 px-4 py-2 border border-surface-border hover:border-foreground/20 text-xs font-bold   rounded-xl transition-colors disabled:opacity-50">
                            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
                            {refreshing ? "Atualizando" : "Atualizar"}
                        </button>
                    </div>

                    <div className="space-y-4">
                            {notifications.length === 0 ? (
                                <div className="bg-surface border border-surface-border p-16 rounded-3xl text-center flex flex-col items-center justify-center">
                                    <Bell className="w-12 h-12 text-foreground/20 mb-4" />
                                    <h3 className="font-bold text-lg text-foreground mb-1">Nenhuma notificação por enquanto.</h3>
                                    <p className="text-sm text-foreground/40">As novidades aparecem aqui quando chegarem.</p>
                                </div>
                            ) : (
                                <AnimatePresence>
                                    {notifications.map((notif) => (
                                        <motion.div 
                                            key={notif.id}
                                            initial={{ opacity: 0, y: 10 }}
                                            animate={{ opacity: 1, y: 0 }}
                                            exit={{ opacity: 0, y: -10 }}
                                            className={`bg-surface border p-5 rounded-2xl flex items-start justify-between gap-4 shadow-sm transition-all ${notif.read ? 'border-surface-border opacity-70' : 'border-accent/30 bg-accent/5'}`}
                                        >
                                            <div className="flex items-start gap-4">
                                                <div className="mt-1 shrink-0">{getIcon(notif.type)}</div>
                                                <div>
                                                    <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                                                        {notif.title}
                                                        {!notif.read && (
                                                            <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
                                                        )}
                                                    </h3>
                                                    <div className="text-xs text-foreground/60 mt-1 leading-relaxed"><RichText text={notif.content} /></div>
                                                    {notif.type === "marketplace_submission" && <Link href="/admin/marketplace" className="mt-2 inline-flex text-xs font-bold text-accent hover:underline">Abrir moderação do Marketplace</Link>}
                                                    {notif.type === "payout_request" && <Link href="/admin/payouts" className="mt-2 inline-flex text-xs font-bold text-accent hover:underline">Abrir repasses</Link>}
                                                    <span className="text-[10px] text-foreground/30 font-medium block mt-2">
                                                        {new Date(notif.created_at).toLocaleString('pt-BR')}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                                {!notif.read && (
                                                    <button 
                                                        onClick={() => markAsRead(notif.id)}
                                                        className="p-2 hover:bg-emerald-500/10 text-emerald-500 rounded-xl transition-colors"
                                                        title="Marcar como lida"
                                                    >
                                                        <Check className="w-4 h-4" />
                                                    </button>
                                                )}
                                                <button 
                                                    onClick={() => deleteNotification(notif.id)}
                                                    className="p-2 hover:bg-red-500/10 text-red-500 rounded-xl transition-colors"
                                                    title="Deletar notificação"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </motion.div>
                                    ))}
                                </AnimatePresence>
                            )}
                    </div>
                </div>

                {/* Direita: Formulário de Nova Notificação */}
                <div className="lg:col-span-4 space-y-6">
                    <div className="bg-surface border border-surface-border rounded-3xl p-6 shadow-sm space-y-5">
                        <h2 className="text-xl font-bold flex items-center gap-2">
                            <Plus className="w-5 h-5 text-accent" />
                            Enviar alerta
                        </h2>
                        <p className="text-xs text-foreground/50">Dispare um novo alerta de sistema ou notificação operacional para os administradores.</p>

                        <div className="space-y-4">
                            <div>
                                <label className="text-[13px] font-medium text-foreground/70 mb-1.5 block">Título</label>
                                <input 
                                    type="text" 
                                    value={title} 
                                    onChange={e => setTitle(e.target.value)}
                                    placeholder="Ex: Deploy concluído com sucesso" 
                                    className="w-full bg-background border border-surface-border rounded-xl px-4 py-2.5 text-sm font-medium focus:border-accent outline-none text-foreground"
                                />
                            </div>

                            <div>
                                <label className="text-[13px] font-medium text-foreground/70 mb-1.5 block">Tipo de Alerta</label>
                                <StatusSelect full label="Tipo de alerta" value={type} onChange={setType} options={[
                                    { value: "info", label: "Informação", tone: "neutral" },
                                    { value: "success", label: "Sucesso", tone: "success" },
                                    { value: "warning", label: "Aviso", tone: "progress" },
                                    { value: "error", label: "Erro", tone: "danger" },
                                ]} />
                            </div>

                            <div>
                                <label className="text-[13px] font-medium text-foreground/70 mb-1.5 block">Mensagem</label>
                                <textarea 
                                    value={content} 
                                    onChange={e => setContent(e.target.value)}
                                    placeholder="Escreva detalhes da mensagem aqui..." 
                                    className="w-full bg-background border border-surface-border rounded-xl px-4 py-3 text-sm font-medium focus:border-accent outline-none min-h-[100px] resize-none text-foreground"
                                />
                            </div>

                            <button 
                                onClick={handleCreateNotification}
                                disabled={sending}
                                className="w-full py-3.5 bg-accent text-white font-semibold rounded-xl text-xs   hover:opacity-90 transition-opacity flex items-center justify-center gap-2 cursor-pointer"
                            >
                                {sending ? "Enviando..." : "Enviar notificação"}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Custom Toast Notification */}
            <AnimatePresence>
                {toastMessage && (
                    <motion.div 
                        initial={{ opacity: 0, y: 50, scale: 0.9 }} 
                        animate={{ opacity: 1, y: 0, scale: 1 }} 
                        exit={{ opacity: 0, scale: 0.9, y: 20 }}
                        className={`fixed bottom-6 right-6 z-[9999] bg-surface border shadow-2xl px-6 py-4 rounded-2xl flex items-center gap-3 max-w-sm ${toastIsError ? "border-red-500/20" : "border-accent/20"}`}
                    >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${toastIsError ? "bg-red-500/15 text-red-500" : "bg-accent/15 text-accent"}`}>
                            {toastIsError ? <AlertCircle className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                        </div>
                        <p className="text-sm font-bold text-foreground">{toastMessage}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </PullToRefresh>
    );
}
