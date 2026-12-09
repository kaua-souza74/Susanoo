"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import PublishMarketplaceModal from "@/components/ui/publish-marketplace-modal";
import { supabase } from "@/lib/supabase";
import { PageSkeleton } from "@/components/ui/skeleton";
import { notifyMarketplaceAdmins } from "@/lib/marketplace/admin-notification-client";

export default function DeveloperMarketplaceSubmission() {
  const router = useRouter();
  const [state, setState] = useState<{ loading: boolean; allowed: boolean; error: string | null }>({ loading: true, allowed: false, error: null });
  const [requestState, setRequestState] = useState<{ status: string; feedback: string | null } | null>(null);
  const [canRequest, setCanRequest] = useState(false);
  const [sending, setSending] = useState(false);
  const [notificationWarning, setNotificationWarning] = useState<string | null>(null);
  const sendingRef = useRef(false);

  const verifyDeveloper = useCallback(async (active: () => boolean = () => true) => {
    setState({ loading: true, allowed: false, error: null });
    setCanRequest(false);
    setRequestState(null);
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) throw new Error("Entre na sua conta de desenvolvedor para enviar um template.");
        const { data: isAuthorizedSeller, error: authorizationError } = await supabase
          .rpc("is_marketplace_seller_authorized");
        if (authorizationError) throw new Error(
          ["PGRST202", "42883"].includes(authorizationError.code)
            ? "A verificação de autorização está temporariamente indisponível. Fale com a equipe Susanoo."
            : "Não foi possível verificar sua autorização. Tente novamente mais tarde ou fale com a equipe Susanoo."
        );
        if (!active()) return;
        if (isAuthorizedSeller === true) {
          setState({ loading: false, allowed: true, error: null });
          return;
        }
        const { data: accessRequest, error: requestError } = await supabase.from("marketplace_seller_requests")
          .select("status,feedback").eq("user_id", user.id).maybeSingle();
        if (requestError) throw new Error("Os pedidos de autorização ainda estão indisponíveis. Fale com a equipe Susanoo pelo chat.");
        if (!active()) return;
        setRequestState(accessRequest);
        setCanRequest(!accessRequest || accessRequest.status !== "pending");
        setState({ loading: false, allowed: false, error: accessRequest?.status === "pending"
          ? "Pedido enviado. Aguarde a análise da equipe e use Verificar acesso para consultar a liberação."
          : "Sua conta ainda não possui autorização para enviar sites." });
      } catch (error) {
        if (active()) setState({ loading: false, allowed: false, error: error instanceof Error ? error.message : "Não foi possível confirmar a conta." });
      }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { void verifyDeveloper(() => active); }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [verifyDeveloper]);

  const requestAccess = async () => {
    if (sendingRef.current || !canRequest) return;
    sendingRef.current = true;
    setSending(true);
    setNotificationWarning(null);
    try {
      const { data, error } = await supabase.rpc("request_marketplace_seller_access");
      if (error || !data) throw new Error("Não foi possível enviar o pedido. Nenhuma autorização foi concedida. Tente verificar seu acesso novamente.");
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("Sessão ausente");
        await notifyMarketplaceAdmins(session.access_token, { event: "seller_access_request" });
      } catch {
        setNotificationWarning("Seu pedido foi registrado e está na fila. O aviso automático à equipe não foi confirmado.");
      }
      await verifyDeveloper();
    } catch (error) {
      setState(previous => ({ ...previous, error: error instanceof Error ? error.message : "Falha ao enviar pedido." }));
    } finally { sendingRef.current = false; setSending(false); }
  };

  if (state.loading) return <PageSkeleton variant="form" />;
  if (!state.allowed) return (
    <section aria-labelledby="seller-access-heading" className="mx-auto my-8 max-w-2xl rounded-2xl border border-surface-border bg-surface p-6 text-foreground md:my-12 md:p-8">
      <div className="mb-5 inline-flex rounded-xl bg-accent/10 p-3 text-accent"><ShieldCheck className="h-6 w-6" aria-hidden="true" /></div>
      <h1 id="seller-access-heading" className="text-2xl font-bold">Comece a publicar seus sites</h1>
      <p className="mt-3 text-sm leading-relaxed text-foreground/70">Para enviar templates ao marketplace, sua conta de desenvolvedor precisa de autorização da equipe Susanoo.</p>
      <ol className="my-6 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-foreground/80">
        <li>Verifique seu acesso. Se ainda não estiver autorizado, envie um pedido por esta tela.</li>
        <li>A equipe verificará sua conta e avaliará a liberação para enviar sites.</li>
        <li>Após a autorização, cadastre seu template. Cada site também passa por aprovação antes de aparecer no marketplace.</li>
      </ol>
      <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-relaxed">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <p>{state.error}</p>
      </div>
      {notificationWarning && <p role="status" className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">{notificationWarning}</p>}
      {requestState?.status === "needs_update" && <div role="status" className="mt-4 rounded-xl border border-surface-border p-4 text-sm"><p className="font-bold">A equipe pediu uma atualização</p><p className="mt-2 whitespace-pre-wrap text-foreground/70">{requestState.feedback}</p><Link href="/profile" className="mt-3 inline-block font-semibold text-accent">Atualizar meu perfil</Link></div>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" disabled={sending} onClick={() => void verifyDeveloper()} className="rounded-xl border border-surface-border px-5 py-3 text-sm font-bold disabled:opacity-50">Verificar acesso</button>
        {canRequest && <button type="button" disabled={sending} onClick={() => void requestAccess()} className="rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{sending ? "Enviando…" : requestState?.status === "needs_update" ? "Reenviar para análise" : "Solicitar autorização"}</button>}
        <Link href="/chat" prefetch={false} className="inline-flex items-center justify-center gap-2 rounded-xl border border-surface-border px-5 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          <MessageCircle className="h-4 w-4" aria-hidden="true" />Falar com a equipe
        </Link>
        <button type="button" onClick={() => router.replace("/dashboard")} className="rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold hover:bg-foreground/5">Voltar ao painel</button>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-foreground/60">Verificar acesso apenas consulta sua autorização. O pedido só é registrado ao clicar em Solicitar autorização ou Reenviar para análise.</p>
    </section>
  );

  return <PublishMarketplaceModal isOpen onClose={() => router.replace("/dashboard")} />;
}
