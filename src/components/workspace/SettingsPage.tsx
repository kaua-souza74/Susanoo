"use client";

import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useCallback, useEffect, useState, useMemo } from "react";
import { supabase } from "@/lib/supabase";
import type { User as AuthUser } from "@supabase/supabase-js";
import { PageSkeleton } from "@/components/ui/skeleton";
import { AlertCircle, ArrowUpRight, Bell, Check, CheckCircle2, Code2, Eye, EyeOff, Lock, LogOut, Mail, Monitor, Moon, Shield, Smartphone, Sparkles, Store, Sun, User, Wallet } from "lucide-react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { useRouter } from "next/navigation";
import { getProfileAccountType } from "@/lib/commerce/account-role";
import { PerformanceModePicker } from "@/components/motion-preferences";
import { useTheme } from "@/components/theme-provider";
import DeleteAccountDialog from "@/components/account/DeleteAccountDialog";
import PayoutSettings from "@/components/workspace/PayoutSettings";


export default function SettingsPage() {
    const [user, setUser] = useState<AuthUser | null>(null);
    const [activeTab, setActiveTab] = useState<"profile" | "security" | "notifications" | "appearance" | "privacy" | "payouts">("profile");
    const [loading, setLoading] = useState(true);
    const [accountType, setAccountType] = useState<"Comércio" | "Desenvolvedor">("Comércio");
    const [toast, setToast] = useState<{ type: "success" | "error" | "info"; msg: string } | null>(null);
    const router = useRouter();
    const { theme, toggleTheme } = useTheme();
    const [deleteOpen, setDeleteOpen] = useState(false);
    const device = useMemo(() => describeDevice(typeof navigator === "undefined" ? "" : navigator.userAgent), []);
    // Outros aparelhos conectados na mesma conta.
    type OtherSession = { id: string; user_agent: string | null; created_at: string; last_active: string; is_current: boolean };
    const [otherSessions, setOtherSessions] = useState<OtherSession[]>([]);
    const loadSessions = useCallback(async () => {
        const { data, error } = await supabase.rpc("list_my_sessions");
        if (!error && Array.isArray(data)) setOtherSessions((data as OtherSession[]).filter((session) => !session.is_current));
    }, []);
    useEffect(() => { queueMicrotask(() => void loadSessions()); }, [loadSessions]);
    const revokeSession = async (id: string) => {
        setOtherSessions((list) => list.filter((session) => session.id !== id));
        const { error } = await supabase.rpc("revoke_my_session", { p_session: id });
        if (error) void loadSessions();
    };

    // Form Profile State
    const [formData, setFormData] = useState({
        name: "",
        email: "",
        phone: "",
        location: "",
        bio: "",
        avatar_url: "",
        website: "",
        github: "",
        linkedin: "",
        store_name: "",
        segment: "",
        cnpj: "",
        city: "",
        state: "",
        skills: ""
    });

    // Password State
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPasswords, setShowPasswords] = useState(false);
    const [passwordLoading, setPasswordLoading] = useState(false);

    // Notification Preferences State
    const [chatAlerts, setChatAlerts] = useState(true);
    const [deployNotifs, setDeployNotifs] = useState(true);
    const [emailReports, setEmailReports] = useState(true);
    const [proposalAlerts, setProposalAlerts] = useState(true);

    // Privacy State
    const [likesPrivate, setLikesPrivate] = useState(false);

    const showToast = (msg: string, type: "success" | "error" | "info" = "success") => {
        setToast({ type, msg });
        setTimeout(() => setToast(null), 3800);
    };

    // Load user session and full profile from Supabase
    useEffect(() => {
        const loadUserData = async () => {
            setLoading(true);
            try {
                const { data: { session } } = await supabase.auth.getSession();
                if (!session?.user) {
                    router.push("/login");
                    return;
                }

                setUser(session.user);
                const accType = await getProfileAccountType(session.user.id);
                if (accType) setAccountType(accType);

                // Fetch database profile
                const { data: profileData } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', session.user.id)
                    .single();

                if (profileData) {
                    setFormData({
                        name: profileData.name || session.user.user_metadata?.full_name || "",
                        email: profileData.email || session.user.email || "",
                        phone: profileData.phone || "",
                        location: profileData.location || "",
                        bio: profileData.bio || "",
                        avatar_url: profileData.avatar_url || "",
                        website: profileData.website || "",
                        github: profileData.github || "",
                        linkedin: profileData.linkedin || "",
                        store_name: profileData.store_name || "",
                        segment: profileData.segment || "",
                        cnpj: profileData.cnpj || "",
                        city: profileData.city || "",
                        state: profileData.state || "",
                        skills: Array.isArray(profileData.skills) ? profileData.skills.join(", ") : ""
                    });
                    setLikesPrivate(!!profileData.likes_private);
                } else {
                    // Fallback to session user metadata
                    setFormData(prev => ({
                        ...prev,
                        name: session.user.user_metadata?.full_name || session.user.email?.split("@")[0] || "",
                        email: session.user.email || ""
                    }));
                }

                // Load stored notification preferences
                setChatAlerts(localStorage.getItem("susanoo_chat_alerts") !== "false");
                setDeployNotifs(localStorage.getItem("susanoo_deploy_notifications") !== "false");
                setEmailReports(localStorage.getItem("susanoo_feedback_emails") !== "false");
                setProposalAlerts(localStorage.getItem("susanoo_proposal_alerts") !== "false");
            } catch (err) {
                console.error("Erro ao carregar dados do usuário:", err);
                showToast("Erro ao carregar configurações.", "error");
            } finally {
                setLoading(false);
            }
        };

        loadUserData();
    }, [router]);

    // Password strength calculation
    const passwordStrength = useMemo(() => {
        if (!newPassword) return { value: 0, label: "", color: "bg-transparent" };
        const hasUpperCase = /[A-Z]/.test(newPassword);
        const hasSymbol = /[!@#$%^&*(),.?":{}|<>]/.test(newPassword);
        const hasNumber = /[0-9]/.test(newPassword);
        const validLength = newPassword.length >= 8;

        let score = 0;
        if (validLength) score += 40;
        if (hasUpperCase) score += 20;
        if (hasNumber) score += 20;
        if (hasSymbol) score += 20;

        if (score >= 80) return { value: 100, label: "Forte", color: "bg-emerald-500" };
        if (score >= 40) return { value: 60, label: "Média", color: "bg-amber-500" };
        return { value: 25, label: "Fraca", color: "bg-red-500" };
    }, [newPassword]);

    // Handle Password Update
    const handleUpdatePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!newPassword) {
            showToast("Digite a nova senha.", "error");
            return;
        }
        if (newPassword.length < 8) {
            showToast("A senha deve ter no mínimo 8 caracteres.", "error");
            return;
        }
        if (newPassword !== confirmPassword) {
            showToast("As senhas digitadas não coincidem.", "error");
            return;
        }

        setPasswordLoading(true);
        try {
            const { error } = await supabase.auth.updateUser({ password: newPassword });
            if (error) throw error;

            showToast("Senha alterada com sucesso!", "success");
            setNewPassword("");
            setConfirmPassword("");
        } catch (err) {
            console.error("Erro ao alterar senha:", err);
            showToast((err instanceof Error && err.message) || "Erro ao atualizar senha.", "error");
        } finally {
            setPasswordLoading(false);
        }
    };

    // Handle Logout
    const handleLogout = async () => {
        try {
            const { error } = await supabase.auth.signOut();
            if (error) throw error;
            window.location.replace("/login");
        } catch (err) {
            console.error("Erro ao deslogar:", err);
            showToast("Não foi possível encerrar sua sessão. Tente novamente.", "error");
        }
    };

    if (loading) return <PageSkeleton variant="settings" />;

    const handleLogoutAll = async () => {
        try {
            const { error } = await supabase.auth.signOut({ scope: "global" });
            if (error) throw error;
            window.location.replace("/login");
        } catch (err) {
            console.error("Erro ao encerrar sessões:", err);
            showToast("Não foi possível encerrar as sessões. Tente novamente.", "error");
        }
    };

    const setLocalPref = (key: string, value: boolean, setter: (v: boolean) => void) => {
        setter(value);
        localStorage.setItem(key, value ? "true" : "false");
        showToast("Preferência salva.", "success");
    };

    const toggleLikesPrivate = async (value: boolean) => {
        if (!user) return;
        setLikesPrivate(value);
        const { data, error } = await supabase.from("profiles").update({ likes_private: value }).eq("id", user.id).select("id").maybeSingle();
        if (error || data?.id !== user.id) {
            setLikesPrivate(!value);
            showToast("Não foi possível salvar a privacidade das curtidas.", "error");
        } else {
            showToast(value ? "Suas curtidas agora são privadas." : "Suas curtidas agora são públicas.", "success");
        }
    };

    const providers: string[] = Array.isArray(user?.app_metadata?.providers) ? user.app_metadata.providers : user?.app_metadata?.provider ? [user.app_metadata.provider] : [];
    const usesPassword = providers.length === 0 || providers.includes("email");
    const fmt = (v?: string | null) => v ? new Date(v).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) : "—";
    const fmtTime = (v?: string | null) => v ? new Date(v).toLocaleString("pt-BR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(".", "") : "—";
    const rules = [
        { ok: newPassword.length >= 8, label: "8 caracteres ou mais" },
        { ok: /[A-Z]/.test(newPassword), label: "Uma letra maiúscula" },
        { ok: /[0-9]/.test(newPassword), label: "Um número" },
        { ok: /[!@#$%^&*(),.?":{}|<>_\-+=]/.test(newPassword), label: "Um caractere especial" },
    ];
    const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;

    const NAV: { key: typeof activeTab; label: string; icon: typeof User }[] = [
        { key: "profile", label: "Conta", icon: User },
        { key: "security", label: "Segurança", icon: Shield },
        { key: "notifications", label: "Notificações", icon: Bell },
        { key: "appearance", label: "Aparência", icon: Sparkles },
        { key: "privacy", label: "Privacidade", icon: Lock },
        ...(accountType === "Desenvolvedor" ? [{ key: "payouts" as const, label: "Recebimentos", icon: Wallet }] : []),
    ];

    const inputCls = "h-10 w-full rounded-lg bg-foreground/[0.05] px-3 text-sm outline-none ring-1 ring-transparent transition placeholder:text-foreground/45 focus:bg-foreground/[0.07] focus:ring-accent/40";

    return (
        <MotionConfig>
        <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10">
            <div className="mx-auto w-full max-w-5xl">
                <header className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-foreground/[0.06]">
                            {formData.avatar_url
                                ? <ProgressiveImage src={formData.avatar_url} alt="" className="h-full w-full object-cover" />
                                : <span className="text-sm font-medium text-foreground/60">{(formData.name || user?.email || "S").substring(0, 1).toUpperCase()}</span>}
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-2xl font-semibold tracking-[-0.02em]">Configurações</h1>
                            <p className="truncate text-sm text-foreground/65">{formData.name || "Sua conta"} · {accountType === "Desenvolvedor" ? "Desenvolvedor" : "Comércio"}</p>
                        </div>
                    </div>
                    <button onClick={() => router.push("/profile")} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/60 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                        Editar perfil público <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                </header>

                <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-[200px_minmax(0,1fr)] md:gap-12">
                    <nav aria-label="Seções" className="-mx-1 flex gap-1 overflow-x-auto md:sticky md:top-6 md:mx-0 md:flex-col md:self-start">
                        {NAV.map(item => {
                            const active = activeTab === item.key;
                            const Icon = item.icon;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    aria-current={active ? "page" : undefined}
                                    onClick={() => setActiveTab(item.key)}
                                    className={`relative flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/65 hover:text-foreground"}`}
                                >
                                    {active && <motion.span layoutId="settings-nav" className="absolute inset-0 rounded-lg bg-foreground/[0.07]" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                                    <Icon className="relative h-4 w-4" />
                                    <span className="relative">{item.label}</span>
                                </button>
                            );
                        })}
                        <div className="hidden md:mt-4 md:block md:border-t md:border-surface-border md:pt-4">
                            <button onClick={handleLogout} className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-sm text-foreground/65 transition-colors hover:bg-red-500/10 hover:text-red-400">
                                <LogOut className="h-4 w-4" /> Sair
                            </button>
                        </div>
                    </nav>

                    <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={activeTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="min-w-0">

                    {activeTab === "profile" && (
                        <section>
                            <SectionHead title="Conta" desc="Dados de acesso e informações da sua conta Susanoo." />
                            <div className="divide-y divide-surface-border">
                                <Row title="E-mail" desc="Usado para entrar e para receber avisos.">
                                    <span className="flex items-center gap-2 text-sm text-foreground/70"><Mail className="h-3.5 w-3.5 text-foreground/55" />{user?.email}{user?.email_confirmed_at && <Check className="h-3.5 w-3.5 text-emerald-500" aria-label="Verificado" />}</span>
                                </Row>
                                <Row title="Tipo de conta" desc={accountType === "Desenvolvedor" ? "Você aparece no diretório de profissionais." : "Conta para comprar e acompanhar sites."}>
                                    <span className="flex items-center gap-2 text-sm text-foreground/70">{accountType === "Desenvolvedor" ? <Code2 className="h-3.5 w-3.5 text-foreground/55" /> : <Store className="h-3.5 w-3.5 text-foreground/55" />}{accountType}</span>
                                </Row>
                                <Row title="Forma de login">
                                    <span className="text-sm capitalize text-foreground/70">{providers.length ? providers.map(p => p === "email" ? "E-mail e senha" : p).join(", ") : "E-mail e senha"}</span>
                                </Row>
                                <Row title="Membro desde"><span className="text-sm text-foreground/70">{fmt(user?.created_at)}</span></Row>
                                <Row title="Último acesso"><span className="text-sm text-foreground/70">{fmtTime(user?.last_sign_in_at)}</span></Row>
                            </div>
                        </section>
                    )}

                    {activeTab === "security" && (
                        <section className="space-y-10">
                            <div>
                                <SectionHead title="Senha" desc={usesPassword ? "Troque sua senha de acesso. Você continuará conectado neste dispositivo." : "Você entra com login social. Definir uma senha permite entrar também com e-mail."} />
                                <form onSubmit={handleUpdatePassword} className="mt-6 grid max-w-xl gap-4">
                                    <label className="grid gap-1.5">
                                        <span className="text-[13px] text-foreground/60">Nova senha</span>
                                        <div className="relative">
                                            <input type={showPasswords ? "text" : "password"} value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" className={`${inputCls} pr-10`} />
                                            <button type="button" onClick={() => setShowPasswords(!showPasswords)} aria-label={showPasswords ? "Ocultar senha" : "Mostrar senha"} className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-foreground/55 hover:text-foreground">
                                                {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                            </button>
                                        </div>
                                    </label>
                                    {newPassword.length > 0 && (
                                        <div>
                                            <div className="grid grid-cols-4 gap-1">
                                                {[25, 60, 100, 100].map((step, i) => (
                                                    <div key={i} className="h-1 overflow-hidden rounded-full bg-foreground/[0.08]">
                                                        <motion.div className={`h-full ${passwordStrength.color}`} initial={false} animate={{ width: passwordStrength.value >= (i === 0 ? 1 : i === 1 ? 60 : i === 2 ? 100 : 100) && (i < 3 || rules.every(r => r.ok)) ? "100%" : "0%" }} transition={{ duration: 0.25 }} />
                                                    </div>
                                                ))}
                                            </div>
                                            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
                                                {rules.map(r => (
                                                    <li key={r.label} className={`flex items-center gap-1.5 text-xs transition-colors ${r.ok ? "text-foreground/70" : "text-foreground/50"}`}>
                                                        <Check className={`h-3 w-3 ${r.ok ? "text-emerald-500" : "text-foreground/20"}`} /> {r.label}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                    <label className="grid gap-1.5">
                                        <span className="text-[13px] text-foreground/60">Confirmar nova senha</span>
                                        <input type={showPasswords ? "text" : "password"} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" aria-invalid={mismatch} className={`${inputCls} ${mismatch ? "ring-red-500/50" : ""}`} />
                                        {mismatch && <span className="text-xs text-red-400">As senhas não coincidem.</span>}
                                    </label>
                                    <div>
                                        <button type="submit" disabled={passwordLoading || !newPassword || passwordStrength.value < 40 || mismatch || !confirmPassword} className="mt-1 flex h-9 items-center gap-2 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40">
                                            {passwordLoading && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />}
                                            {passwordLoading ? "Salvando…" : "Atualizar senha"}
                                        </button>
                                    </div>
                                </form>
                            </div>

                            <div>
                                <h2 className="text-lg font-semibold tracking-[-0.01em]">Sessões</h2>
                                <p className="mt-1 text-[13px] text-foreground/65">Onde sua conta está conectada agora.</p>
                                <div className="mt-5 flex items-center gap-4 rounded-2xl bg-foreground/[0.03] p-4 ring-1 ring-surface-border">
                                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.06] text-foreground/70">
                                        {device.mobile ? <Smartphone className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                                            {device.label}
                                            <span className="text-xs font-normal text-foreground/45">· este dispositivo</span>
                                        </p>
                                        <p className="mt-0.5 text-xs text-foreground/55">Entrou em {fmtTime(user?.last_sign_in_at)}</p>
                                    </div>
                                    <button onClick={handleLogout} className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/75 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                                        <LogOut className="h-3.5 w-3.5" /> Sair
                                    </button>
                                </div>
                                {otherSessions.map((session) => {
                                    const other = describeDevice(session.user_agent ?? "");
                                    return (
                                        <div key={session.id} className="mt-3 flex items-center gap-4 rounded-2xl p-4 ring-1 ring-surface-border">
                                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-foreground/[0.06] text-foreground/70">
                                                {other.mobile ? <Smartphone className="h-5 w-5" /> : <Monitor className="h-5 w-5" />}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-medium">{session.user_agent ? other.label : "Outro aparelho"}</p>
                                                <p className="mt-0.5 text-xs text-foreground/55">Ativo em {fmtTime(session.last_active)} · entrou em {fmtTime(session.created_at)}</p>
                                            </div>
                                            <button onClick={() => void revokeSession(session.id)} className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/75 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                                                <LogOut className="h-3.5 w-3.5" /> Desconectar
                                            </button>
                                        </div>
                                    );
                                })}
                                <div className="mt-3 flex flex-col gap-3 rounded-2xl p-4 ring-1 ring-red-500/15 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <p className="text-sm font-medium">Sair de todos os dispositivos</p>
                                        <p className="mt-0.5 text-xs text-foreground/55">Use se perdeu um aparelho ou entrou em um computador que não é seu. Você também sai daqui.</p>
                                    </div>
                                    <button onClick={handleLogoutAll} className="flex h-8 shrink-0 items-center justify-center rounded-lg px-3 text-[13px] font-medium text-red-400 ring-1 ring-red-500/30 transition-colors hover:bg-red-500/10">
                                        Sair de todos
                                    </button>
                                </div>
                            </div>
                        </section>
                    )}

                    {activeTab === "notifications" && (
                        <section>
                            <SectionHead title="Notificações" desc="Salvo automaticamente neste navegador." />
                            <div className="divide-y divide-surface-border">
                                <Row title="Mensagens do chat" desc="Som e aviso na tela quando chega uma nova mensagem." id="n-chat">
                                    <Toggle on={chatAlerts} onChange={v => setLocalPref("susanoo_chat_alerts", v, setChatAlerts)} label="Mensagens do chat" describedBy="n-chat" />
                                </Row>
                                <Row title="Publicação e entregas" desc="Quando um projeto seu for publicado, alterado ou entrar em revisão." id="n-deploy">
                                    <Toggle on={deployNotifs} onChange={v => setLocalPref("susanoo_deploy_notifications", v, setDeployNotifs)} label="Publicação e entregas" describedBy="n-deploy" />
                                </Row>
                                <Row title="Propostas" desc="Interesse e orçamentos recebidos pelo marketplace." id="n-prop">
                                    <Toggle on={proposalAlerts} onChange={v => setLocalPref("susanoo_proposal_alerts", v, setProposalAlerts)} label="Propostas" describedBy="n-prop" />
                                </Row>
                                <Row title="Resumo por e-mail" desc="Um resumo semanal com o andamento dos seus sites." id="n-mail">
                                    <Toggle on={emailReports} onChange={v => setLocalPref("susanoo_feedback_emails", v, setEmailReports)} label="Resumo por e-mail" describedBy="n-mail" />
                                </Row>
                            </div>
                        </section>
                    )}

                    {activeTab === "appearance" && (
                        <section>
                            <SectionHead title="Aparência" desc="Como a interface se comporta para você." />
                            <div className="divide-y divide-surface-border">
                                {accountType === "Desenvolvedor" && <Row title="Tema" desc="Claro ou escuro. Vale para todo o painel neste navegador.">
                                    <div role="radiogroup" aria-label="Tema" className="relative flex rounded-lg bg-foreground/[0.06] p-0.5">
                                        {([["light", "Claro", Sun], ["dark", "Escuro", Moon]] as const).map(([value, label, Icon]) => {
                                            const active = theme === value;
                                            return (
                                                <button
                                                    key={value}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={active}
                                                    onClick={(event) => {
                                                        if (active) return;
                                                        const b = event.currentTarget.getBoundingClientRect();
                                                        toggleTheme({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
                                                    }}
                                                    className={`relative flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] transition-colors ${active ? "text-foreground" : "text-foreground/65 hover:text-foreground"}`}
                                                >
                                                    {active && <motion.span layoutId="theme-pill" className="absolute inset-0 rounded-md bg-background shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                                                    <Icon className="relative h-3.5 w-3.5" />
                                                    <span className="relative">{label}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </Row>}
                                
                                <div className="py-5">
                                    <p className="text-sm font-medium text-foreground">Modo de desempenho</p>
                                    <p className="mb-3 mt-0.5 text-xs text-foreground/60">Se o site estiver lento no seu aparelho, escolha Equilibrado ou Desempenho para desligar animações e efeitos pesados.</p>
                                    <PerformanceModePicker />
                                </div>
                            </div>
                        </section>
                    )}

                    {activeTab === "payouts" && accountType === "Desenvolvedor" && <PayoutSettings inputCls={inputCls} />}

                    {activeTab === "privacy" && (
                        <section className="space-y-10">
                            <div>
                                <SectionHead title="Privacidade" desc="O que outras pessoas podem ver sobre você." />
                                <div className="divide-y divide-surface-border">
                                    <Row title="Curtidas privadas" desc="Esconde dos outros usuários os sites e templates que você favoritou." id="p-likes">
                                        <Toggle on={likesPrivate} onChange={v => void toggleLikesPrivate(v)} label="Curtidas privadas" describedBy="p-likes" />
                                    </Row>
                                </div>
                            </div>
                            <div>
                                <SectionHead title="Seus dados" desc="Pedidos sobre seus dados pessoais (LGPD)." />
                                <div className="divide-y divide-surface-border">
                                    <Row title="Exportar dados" desc="Peça uma cópia dos seus dados. A equipe responde pelo chat.">
                                        <button onClick={() => router.push(`/chat?message=${encodeURIComponent("Olá! Quero receber uma cópia dos meus dados pessoais (LGPD).")}`)} className="flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5">Solicitar <ArrowUpRight className="h-3 w-3" /></button>
                                    </Row>
                                    <Row title="Excluir conta" desc="Desativa a conta na hora. Você tem 30 dias para desistir antes de os dados serem apagados.">
                                        <button onClick={() => setDeleteOpen(true)} className="flex h-8 items-center rounded-lg px-3 text-[13px] text-red-400 ring-1 ring-red-500/30 transition-colors hover:bg-red-500/10">Excluir conta</button>
                                    </Row>
                                </div>
                            </div>
                        </section>
                    )}

                    </motion.div>
                    </AnimatePresence>
                </div>
            </div>

            <DeleteAccountDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} />

            <AnimatePresence>
                {toast && (
                    <motion.div
                        role="status"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 8 }}
                        className="fixed inset-x-0 bottom-6 z-[9999] mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-xl border border-surface-border bg-background px-4 py-3 shadow-[0_16px_40px_rgba(0,0,0,0.45)]"
                    >
                        {toast.type === "error" ? <AlertCircle className="h-4 w-4 shrink-0 text-red-400" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
                        <p className="text-[13px]">{toast.msg}</p>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
        </MotionConfig>
    );
}

function Row({ title, desc, children, id }: { title: string; desc?: string; children: React.ReactNode; id?: string }) {
    return (
    <div className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="min-w-0">
            <p className="text-sm font-medium">{title}</p>
            {desc && <p id={id} className="mt-0.5 max-w-lg text-[13px] leading-relaxed text-foreground/65">{desc}</p>}
        </div>
        <div className="shrink-0">{children}</div>
    </div>
);
}

function Toggle({ on, onChange, label, describedBy }: { on: boolean; onChange: (v: boolean) => void; label: string; describedBy?: string }) {
    return (
    <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        aria-describedby={describedBy}
        onClick={() => onChange(!on)}
        className={`relative flex h-6 w-10 items-center rounded-full px-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${on ? "bg-accent" : "bg-foreground/15"}`}
    >
        <motion.span layout transition={{ type: "spring", stiffness: 600, damping: 35 }} className={`h-5 w-5 rounded-full bg-white shadow ${on ? "ml-auto" : ""}`} />
    </button>
);
}

function SectionHead({ title, desc }: { title: string; desc: string }) {
    return (
    <div className="border-b border-surface-border pb-5">
        <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>
        <p className="mt-1 text-[13px] text-foreground/65">{desc}</p>
    </div>
);
}

/** Nome amigável do navegador e sistema deste aparelho, a partir do user agent. */
function describeDevice(ua: string): { label: string; mobile: boolean } {
    const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
    const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
    return { label: os ? `${browser} no ${os}` : browser, mobile: /Android|iPhone|iPad|iPod|Mobile/.test(ua) };
}
