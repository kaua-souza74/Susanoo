"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Compass, LoaderCircle, PencilRuler, ShieldCheck, ShoppingBag, Star, Upload, UserRound } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { confirmPendingLoginMethod } from "@/lib/last-login-method";
import { isUserAdmin } from "@/lib/admin/access";
import { takePostAuthPath } from "@/lib/post-auth";
import { getMarketplaceRoleDestination } from "@/lib/commerce/marketplace-route";
import { normalizeProfileRole } from "@/lib/commerce/account-role";
import { SUPPORT_DISPLAY_NAME } from "@/lib/branding/support-avatar";

type WelcomeRole = "client" | "developer";
const EASE = [0.22, 1, 0.36, 1] as const;

type Slide = { title: (name: string) => string; text: string; visual: (ctx: VisualCtx) => ReactNode };
type VisualCtx = { supportAvatar: string | null; name: string };
type Choice = { key: string; label: string; hint: string; icon: typeof Compass; href: string };

/* ---------- Ilustrações (feitas com HTML, sem dados falsos de clientes) ---------- */

function Float({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay, duration: 0.5, ease: EASE }} className={className}>
      {children}
    </motion.div>
  );
}

const MarketVisual = () => (
  <div className="relative h-full w-full">
    {[
      { c: "from-violet-500/40 to-fuchsia-500/20", x: "left-[6%] top-[10%]", r: "-rotate-6", d: 0.1 },
      { c: "from-sky-500/40 to-cyan-400/20", x: "right-[4%] top-[18%]", r: "rotate-3", d: 0.2 },
      { c: "from-amber-400/40 to-rose-500/20", x: "left-[22%] bottom-[8%]", r: "rotate-1", d: 0.3 },
    ].map((card, i) => (
      <Float key={i} delay={card.d} className={`absolute ${card.x} w-[58%] ${card.r}`}>
        <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 5 + i, repeat: Infinity, ease: "easeInOut" }} className="overflow-hidden rounded-xl border border-white/10 bg-[#111] shadow-2xl">
          <div className={`aspect-[16/9] bg-gradient-to-br ${card.c} p-3`}>
            <div className="h-1.5 w-10 rounded-full bg-white/50" />
            <div className="mt-2 h-1.5 w-16 rounded-full bg-white/25" />
            <div className="mt-4 grid grid-cols-3 gap-1.5">{[0, 1, 2].map(k => <div key={k} className="h-6 rounded bg-white/15" />)}</div>
          </div>
          <div className="flex items-center justify-between px-3 py-2">
            <div className="h-1.5 w-14 rounded-full bg-white/30" />
            <div className="h-1.5 w-8 rounded-full bg-white/20" />
          </div>
        </motion.div>
      </Float>
    ))}
  </div>
);

const PathsVisual = () => (
  <div className="flex h-full w-full flex-col justify-center gap-3 px-2">
    {[
      { icon: ShoppingBag, t: "Site pronto", d: "Escolha, compre e personalize", tint: "text-violet-300 bg-violet-500/15" },
      { icon: PencilRuler, t: "Sob medida", d: "Conte a ideia, receba uma proposta", tint: "text-sky-300 bg-sky-500/15" },
    ].map((p, i) => (
      <Float key={p.t} delay={0.1 + i * 0.12}>
        <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${p.tint}`}><p.icon className="h-5 w-5" /></span>
          <div>
            <p className="text-sm font-semibold">{p.t}</p>
            <p className="text-xs text-white/50">{p.d}</p>
          </div>
        </div>
      </Float>
    ))}
    <Float delay={0.4} className="mt-1 text-center text-xs text-white/35">Você pode fazer os dois quando quiser.</Float>
  </div>
);

const ChatVisual = ({ supportAvatar, name }: VisualCtx) => (
  <div className="flex h-full w-full flex-col justify-center gap-3 px-2">
    <Float delay={0.1} className="flex items-end gap-2">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-violet-600">
        {supportAvatar
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={supportAvatar} alt="" className="h-full w-full object-cover" />
          : <ShieldCheck className="h-4 w-4" />}
      </span>
      <div className="max-w-[80%] rounded-2xl rounded-bl-md bg-white/[0.07] px-4 py-2.5 text-sm">
        <p className="text-[11px] text-white/40">{SUPPORT_DISPLAY_NAME}</p>
        Oi{name ? `, ${name}` : ""}! Me conta um pouco do seu negócio?
      </div>
    </Float>
    <Float delay={0.45} className="flex justify-end">
      <div className="max-w-[75%] rounded-2xl rounded-br-md bg-violet-600 px-4 py-2.5 text-sm">Tenho uma doceria e quero vender pelo site 🍰</div>
    </Float>
    <Float delay={0.8} className="flex items-end gap-2">
      <span className="h-8 w-8 shrink-0" />
      <div className="flex gap-1 rounded-2xl rounded-bl-md bg-white/[0.07] px-4 py-3">
        {[0, 1, 2].map(i => <motion.span key={i} animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.2 }} className="h-1.5 w-1.5 rounded-full bg-white/60" />)}
      </div>
    </Float>
    <Float delay={1} className="text-center text-[11px] text-white/30">Conversa ilustrativa</Float>
  </div>
);

const ProgressVisual = () => {
  const stages = ["Briefing", "Design", "Desenvolvimento", "Revisão", "Publicação"];
  return (
    <div className="flex h-full w-full flex-col justify-center px-2">
      <Float delay={0.05}>
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <p className="text-xs text-white/40">Seu projeto</p>
          <div className="mt-3 grid grid-cols-5 gap-1.5">
            {stages.map((s, i) => (
              <div key={s} className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <motion.div className={`h-full ${i < 2 ? "bg-emerald-400" : "bg-violet-500"}`} initial={{ width: 0 }} animate={{ width: i < 2 ? "100%" : i === 2 ? "55%" : "0%" }} transition={{ delay: 0.3 + i * 0.15, duration: 0.6, ease: EASE }} />
              </div>
            ))}
          </div>
          <ul className="mt-5 space-y-2.5">
            {stages.map((s, i) => (
              <motion.li key={s} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + i * 0.08 }} className="flex items-center gap-2.5 text-sm">
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${i < 2 ? "bg-emerald-400/20 text-emerald-300" : i === 2 ? "bg-violet-500 text-white" : "bg-white/10 text-white/40"}`}>{i < 2 ? <Check className="h-3 w-3" /> : i + 1}</span>
                <span className={i > 2 ? "text-white/40" : ""}>{s}</span>
                {i === 2 && <span className="ml-auto text-[11px] text-violet-300">agora</span>}
              </motion.li>
            ))}
          </ul>
        </div>
      </Float>
    </div>
  );
};

const ShowcaseVisual = () => (
  <div className="flex h-full w-full flex-col justify-center gap-3 px-2">
    <Float delay={0.1}>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#111]">
        <div className="aspect-[16/8] bg-gradient-to-br from-violet-500/40 via-fuchsia-500/20 to-sky-500/30" />
        <div className="flex items-center justify-between p-4">
          <div><div className="h-2 w-24 rounded-full bg-white/40" /><div className="mt-2 h-1.5 w-16 rounded-full bg-white/20" /></div>
          <span className="flex items-center gap-1 text-xs text-white/60"><Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> Avaliações reais</span>
        </div>
      </div>
    </Float>
    <Float delay={0.3} className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300"><Upload className="h-5 w-5" /></span>
      <p className="text-sm text-white/70">Publique, defina o preço e receba pedidos.</p>
    </Float>
  </div>
);

/* ---------- Conteúdo ---------- */

const CLIENT_SLIDES: Slide[] = [
  { title: n => `Oi${n ? `, ${n}` : ""}! Que bom ter você aqui.`, text: "A Susanoo existe para que o seu negócio tenha um site bonito sem dor de cabeça. Em menos de um minuto a gente te mostra como funciona.", visual: () => <MarketVisual /> },
  { title: () => "Pronto ou do seu jeito, você escolhe.", text: "Encontre um site pronto no Marketplace ou conte sua ideia e receba uma proposta sob medida. Sem compromisso.", visual: () => <PathsVisual /> },
  { title: () => "Gente de verdade do outro lado.", text: "Tem dúvida, quer mudar uma cor, mandar o logo? É só chamar no chat. A equipe responde e acompanha você do começo ao fim.", visual: ctx => <ChatVisual {...ctx} /> },
  { title: () => "Você sabe sempre em que pé está.", text: "Cada etapa do seu site aparece no painel: do briefing até ele estar no ar. Nada de ficar perguntando “e aí, como está?”.", visual: () => <ProgressVisual /> },
];

const DEVELOPER_SLIDES: Slide[] = [
  { title: n => `Bem-vindo${n ? `, ${n}` : ""}! Bora vender seus projetos?`, text: "Aqui seus sites viram vitrine, e a vitrine vira cliente. A gente cuida da parte chata para você focar no código.", visual: () => <ShowcaseVisual /> },
  { title: () => "Clientes chegam até você.", text: "Quem gostar do seu trabalho pode comprar um site pronto ou pedir um projeto sob medida direto para o seu perfil.", visual: () => <PathsVisual /> },
  { title: () => "Tudo numa conversa só.", text: "Briefing, arquivos, ajustes e aprovações acontecem pelo chat, com o histórico guardado.", visual: ctx => <ChatVisual {...ctx} /> },
  { title: () => "O cliente acompanha, você entrega.", text: "Etapas e tarefas ficam visíveis para o cliente. Menos mensagens perguntando status, mais tempo construindo.", visual: () => <ProgressVisual /> },
];

const CLIENT_CHOICES: Choice[] = [
  { key: "ready", label: "Quero ver sites prontos", hint: "Explorar o Marketplace", icon: ShoppingBag, href: "/marketplace" },
  { key: "custom", label: "Tenho uma ideia específica", hint: "Pedir um site sob medida", icon: PencilRuler, href: "/marketplace?customRequest=1" },
  { key: "browse", label: "Só estou conhecendo", hint: "Dar uma olhada com calma", icon: Compass, href: "/marketplace" },
];

const DEVELOPER_CHOICES: Choice[] = [
  { key: "publish", label: "Publicar meu primeiro site", hint: "Montar a vitrine", icon: Upload, href: "/dashboard/add-site" },
  { key: "profile", label: "Arrumar meu perfil", hint: "Foto, bio e especialidades", icon: UserRound, href: "/profile" },
  { key: "browse", label: "Conhecer o painel", hint: "Ver tudo com calma", icon: Compass, href: "/dashboard" },
];

export default function WelcomePage() {
  const router = useRouter();
  const [role, setRole] = useState<WelcomeRole>("client");
  const [firstName, setFirstName] = useState("");
  const [supportAvatar, setSupportAvatar] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [choice, setChoice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [oauthPreparationError, setOAuthPreparationError] = useState<string | null>(null);
  const [oauthNotice, setOAuthNotice] = useState<string | null>(null);

  const slides = role === "developer" ? DEVELOPER_SLIDES : CLIENT_SLIDES;
  const choices = role === "developer" ? DEVELOPER_CHOICES : CLIENT_CHOICES;
  const total = slides.length + 1; // último passo: "por onde começar"
  const isChoiceStep = step === slides.length;

  useEffect(() => {
    let active = true;
    const socialLoginFailed = new URLSearchParams(window.location.search).has("error");
    const prepareWelcome = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { router.replace(socialLoginFailed ? "/login?error=oauth" : "/login"); return; }
      confirmPendingLoginMethod();
      if (isUserAdmin(user)) { router.replace("/admin"); return; }

      const pendingRole = localStorage.getItem("susanoo_oauth_signup_role");
      if (pendingRole === "client" || pendingRole === "developer") {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session || session.user.id !== user.id) {
            setOAuthPreparationError("Não conseguimos confirmar sua sessão depois do OAuth. Tente novamente ou entre pela tela de login.");
            setLoading(false);
            return;
          }

          const response = await fetch("/api/auth/complete-oauth-signup", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ role: pendingRole }),
            cache: "no-store",
          });
          const result = await response.json().catch(() => null) as { role?: string; assigned?: boolean } | null;
          if (!response.ok || (result?.role !== "client" && result?.role !== "developer" && result?.role !== "admin")) {
            setOAuthPreparationError("Sua conta entrou, mas não conseguimos concluir a configuração do perfil. Tente novamente.");
            setLoading(false);
            return;
          }

          localStorage.removeItem("susanoo_oauth_signup_role");
          if (result.role === "admin") { router.replace("/admin"); return; }
          if (result.role !== pendingRole) {
            setOAuthNotice(`Esta conta já existia como ${result.role === "developer" ? "desenvolvedor" : "cliente"}; mantivemos o tipo de perfil atual.`);
          }
        } catch {
          setOAuthPreparationError("Sua conta entrou, mas houve uma falha de conexão ao configurar o perfil. Tente novamente.");
          setLoading(false);
          return;
        }
      }

      const storageKey = `susanoo:${user.id}:welcome-completed`;
      const { data: accountProfile } = await supabase.from("profiles").select("role, onboarding_completed, name").eq("id", user.id).maybeSingle();
      if (!active) return;

      const accountRole = normalizeProfileRole(accountProfile?.role) ?? "client";
      const completedInAccount = accountProfile?.onboarding_completed === true || user.user_metadata?.onboarding_completed === true;
      if (completedInAccount || localStorage.getItem(storageKey) === "true") {
        if (completedInAccount) localStorage.setItem(storageKey, "true");
        router.replace(takePostAuthPath() ?? getMarketplaceRoleDestination(accountRole));
        return;
      }

      const rawName: string = accountProfile?.name || user.user_metadata?.full_name || user.user_metadata?.name || "";
      const first = rawName.trim().split(/\s+/)[0] ?? "";
      setFirstName(first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "");
      setRole(accountRole);
      setLoading(false);
    };
    void prepareWelcome();
    fetch("/api/branding/support-avatar", { cache: "no-store" }).then(r => r.json()).then(d => { if (active) setSupportAvatar(d?.url ?? null); }).catch(() => {});
    return () => { active = false; };
  }, [router]);

  const go = (next: number) => {
    setDirection(next > step ? 1 : -1);
    setStep(Math.max(0, Math.min(total - 1, next)));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && !isChoiceStep) go(step + 1);
      if (e.key === "ArrowLeft") go(step - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const finishWelcome = async (href?: string) => {
    setFinishing(true);
    setErrorMessage(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const [authResult, profileResult] = await Promise.all([
      supabase.auth.updateUser({ data: { onboarding_completed: true } }),
      supabase.from("profiles").update({ onboarding_completed: true }).eq("id", user.id),
    ]);
    if (authResult.error && profileResult.error) {
      setErrorMessage("Não conseguimos salvar agora. Tenta de novo?");
      setFinishing(false);
      return;
    }
    localStorage.setItem(`susanoo:${user.id}:welcome-completed`, "true");
    const pending = takePostAuthPath();
    router.replace(href ?? pending ?? getMarketplaceRoleDestination(role));
  };

  if (loading) {
    return (
      <main role="status" aria-label="Carregando" aria-busy="true" className="dark flex h-svh items-center justify-center bg-[#050505] p-5 text-white">
        <section className="grid w-full max-w-5xl grid-cols-1 gap-8 rounded-3xl border border-white/10 bg-white/[0.03] p-8 md:grid-cols-2">
          <div className="space-y-4"><Skeleton className="h-10 w-3/4" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
          <Skeleton className="h-64 rounded-2xl" />
        </section>
      </main>
    );
  }

  if (oauthPreparationError) {
    return (
      <main className="dark flex min-h-svh items-center justify-center bg-[#050505] p-5 text-white">
        <section className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.03] p-7 text-center shadow-2xl sm:p-9">
          <h1 className="text-2xl font-semibold tracking-tight">Quase lá</h1>
          <p role="alert" className="mt-3 text-sm leading-relaxed text-red-300">{oauthPreparationError}</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-6 h-11 rounded-xl bg-white px-5 text-sm font-semibold text-black transition-colors hover:bg-white/90">
            Tentar novamente
          </button>
          <button type="button" onClick={() => router.replace("/login")} className="ml-3 h-11 rounded-xl px-4 text-sm font-medium text-white/60 transition-colors hover:bg-white/5 hover:text-white">
            Ir para login
          </button>
        </section>
      </main>
    );
  }

  const slide = slides[step];
  const selected = choices.find(c => c.key === choice);

  return (
    <MotionConfig>
    <main className="dark relative flex h-svh items-center justify-center overflow-hidden bg-[#050505] p-4 text-white sm:p-6">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <motion.div animate={{ x: [0, 40, 0], y: [0, 20, 0] }} transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }} className="absolute -left-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-violet-600/25 blur-[130px]" />
        <motion.div animate={{ x: [0, -30, 0], y: [0, -25, 0] }} transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }} className="absolute -bottom-48 -right-40 h-[34rem] w-[34rem] rounded-full bg-sky-500/15 blur-[140px]" />
      </div>

      <section className="relative flex max-h-[calc(100svh-2rem)] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0b0b0d]/90 shadow-[0_40px_120px_-40px_rgba(124,58,237,0.45)] backdrop-blur-xl">
        {/* barra de progresso fina no topo */}
        <div className="h-0.5 w-full bg-white/5">
          <motion.div className="h-full bg-gradient-to-r from-violet-500 to-sky-400" animate={{ width: `${((step + 1) / total) * 100}%` }} transition={{ duration: 0.5, ease: EASE }} />
        </div>

        <header className="flex shrink-0 items-center justify-between px-6 py-4 sm:px-8">
          <span className="text-sm font-semibold tracking-tight">Susanoo</span>
          {!isChoiceStep && (
            <button type="button" onClick={() => void finishWelcome()} disabled={finishing} className="rounded-lg px-3 py-1.5 text-[13px] text-white/45 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-50">
              Pular apresentação
            </button>
          )}
        </header>

        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-x-none px-6 pb-6 sm:px-8 sm:pb-8">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            {!isChoiceStep && slide ? (
              <motion.div
                key={`${role}-${step}`}
                custom={direction}
                initial={{ opacity: 0, x: direction * 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -30 }}
                transition={{ duration: 0.32, ease: EASE }}
                className="grid min-h-[26rem] min-w-0 grid-cols-1 items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-12"
              >
                <div className="min-w-0">
                  <p className="text-[13px] text-violet-300/80">{step + 1} de {total}</p>
                  <h1 className="mt-3 text-3xl font-semibold leading-[1.1] tracking-[-0.03em] [overflow-wrap:anywhere] sm:text-[2.6rem]">{slide.title(firstName)}</h1>
                  <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/60">{slide.text}</p>
                </div>
                <div className="relative h-72 min-w-0 overflow-hidden sm:h-80">{slide.visual({ supportAvatar, name: firstName })}</div>
              </motion.div>
            ) : (
              <motion.div key="choice" initial={{ opacity: 0, x: direction * 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.32, ease: EASE }} className="mx-auto flex min-h-[26rem] max-w-2xl flex-col justify-center">
                <p className="text-[13px] text-violet-300/80">Última pergunta</p>
                <h1 className="mt-3 text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[2.4rem]">Por onde você quer começar{firstName ? `, ${firstName}` : ""}?</h1>
                <p className="mt-3 text-[15px] text-white/55">A gente te leva direto para lá. Dá para mudar de ideia a qualquer momento.</p>
                <div role="radiogroup" aria-label="Por onde começar" className="mt-7 grid gap-3">
                  {choices.map((c, i) => {
                    const active = choice === c.key;
                    return (
                      <motion.button
                        key={c.key}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setChoice(c.key)}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 + i * 0.06 }}
                        className={`flex items-center gap-4 rounded-2xl border p-4 text-left transition-[border-color,background-color,box-shadow] ${active ? "border-violet-400/60 bg-violet-500/10 shadow-[0_0_0_4px_rgba(139,92,246,0.12)]" : "border-white/10 bg-white/[0.03] hover:border-white/25"}`}
                      >
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${active ? "bg-violet-500 text-white" : "bg-white/[0.06] text-white/60"}`}><c.icon className="h-5 w-5" /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{c.label}</span>
                          <span className="block text-xs text-white/45">{c.hint}</span>
                        </span>
                        <span className={`flex h-5 w-5 items-center justify-center rounded-full border transition-colors ${active ? "border-violet-400 bg-violet-500" : "border-white/20"}`}>
                          <AnimatePresence>{active && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check className="h-3 w-3" /></motion.span>}</AnimatePresence>
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {errorMessage && <p role="alert" className="mt-3 text-center text-xs text-red-300">{errorMessage}</p>}
          {oauthNotice && <p role="status" className="mt-3 text-center text-xs text-white/55">{oauthNotice}</p>}

          <footer className="mt-6 flex items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
            <button type="button" onClick={() => go(step - 1)} disabled={step === 0 || finishing} className="flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] text-white/55 transition-colors hover:bg-white/5 hover:text-white disabled:pointer-events-none disabled:opacity-0">
              <ArrowLeft className="h-4 w-4" /> Voltar
            </button>

            <div className="flex items-center gap-1.5" role="tablist" aria-label="Etapas">
              {Array.from({ length: total }, (_, i) => (
                <button key={i} type="button" role="tab" aria-selected={i === step} aria-label={`Ir para etapa ${i + 1}`} onClick={() => go(i)} className="relative h-1.5 w-6 overflow-hidden rounded-full bg-white/12">
                  {i <= step && <motion.span layoutId={i === step ? "welcome-dot" : undefined} className={`absolute inset-0 rounded-full ${i === step ? "bg-violet-400" : "bg-white/40"}`} />}
                </button>
              ))}
            </div>

            {!isChoiceStep ? (
              <motion.button whileTap={{ scale: 0.97 }} type="button" onClick={() => go(step + 1)} className="group flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-medium text-black transition-colors hover:bg-white/90">
                {step === 0 ? "Bora começar" : "Continuar"} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </motion.button>
            ) : (
              <motion.button whileTap={{ scale: 0.97 }} type="button" disabled={finishing} onClick={() => void finishWelcome(selected?.href)} className="group flex h-11 items-center gap-2 rounded-xl bg-gradient-to-b from-violet-500 to-violet-700 px-5 text-sm font-medium text-white shadow-[0_10px_30px_-10px_rgba(139,92,246,0.8)] transition-[filter] hover:brightness-110 disabled:opacity-60">
                {finishing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                {selected ? "Vamos lá" : "Entrar"} {!finishing && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
              </motion.button>
            )}
          </footer>
        </div>
      </section>
    </main>
    </MotionConfig>
  );
}
