"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Loader2, MessageCircle, ShieldCheck } from "lucide-react";
import PublishMarketplaceModal from "@/components/ui/publish-marketplace-modal";
import { supabase } from "@/lib/supabase";
import { PageSkeleton } from "@/components/ui/skeleton";
import { notifyMarketplaceAdmins } from "@/lib/marketplace/admin-notification-client";
import { DEVELOPER_AGREEMENT_VERSION } from "@/lib/legal/versions";

export default function DeveloperMarketplaceSubmission() {
  const router = useRouter();
  const [state, setState] = useState<{ loading: boolean; allowed: boolean; error: string | null; authenticatedDeveloper: boolean }>({ loading: true, allowed: false, error: null, authenticatedDeveloper: false });
  const [requestState, setRequestState] = useState<{ status: string; feedback: string | null } | null>(null);
  const [canRequest, setCanRequest] = useState(false);
  const [sending, setSending] = useState(false);
  const [acceptingAgreement, setAcceptingAgreement] = useState(false);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [agreementChecked, setAgreementChecked] = useState(false);
  const [publicationSuspended, setPublicationSuspended] = useState(false);
  const [notificationWarning, setNotificationWarning] = useState<string | null>(null);
  const sendingRef = useRef(false);

  const verifyDeveloper = useCallback(async (active: () => boolean = () => true) => {
    setState({ loading: true, allowed: false, error: null, authenticatedDeveloper: false });
    setCanRequest(false);
    setRequestState(null);
    setPublicationSuspended(false);
    setAgreementAccepted(false);
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) throw new Error("Entre na sua conta de desenvolvedor para enviar um template.");
        const { data: acceptance, error: acceptanceError } = await supabase
          .from("marketplace_developer_agreement_acceptances")
          .select("agreement_version")
          .eq("user_id", user.id)
          .eq("agreement_version", DEVELOPER_AGREEMENT_VERSION)
          .maybeSingle();
        if (acceptanceError) throw new Error("O registro do acordo ainda não está disponível. A equipe precisa instalar a atualização de banco antes de habilitar publicações.");
        const accepted = Boolean(acceptance);
        if (!active()) return;
        setAgreementAccepted(accepted);
        setAgreementChecked(false);

        const { data: moderation, error: moderationError } = await supabase
          .from("marketplace_developer_moderation")
          .select("publishing_suspended,review_required")
          .eq("user_id", user.id)
          .maybeSingle();
        if (moderationError) throw new Error("Não foi possível consultar a situação de moderação. Tente novamente mais tarde.");
        if (!active()) return;
        if (moderation?.publishing_suspended) {
          setPublicationSuspended(true);
          setState({ loading: false, allowed: false, authenticatedDeveloper: true, error: moderation.review_required
            ? "A publicação está temporariamente suspensa e aguarda revisão de um administrador."
            : "A publicação está suspensa por decisão administrativa. Fale com a equipe se quiser solicitar uma nova revisão." });
          return;
        }
        const { data: isAuthorizedSeller, error: authorizationError } = await supabase
          .rpc("is_marketplace_seller_authorized");
        if (authorizationError) throw new Error(
          ["PGRST202", "42883"].includes(authorizationError.code)
            ? "A verificação de autorização está temporariamente indisponível. Fale com a equipe Susanoo."
            : "Não foi possível verificar sua autorização. Tente novamente mais tarde ou fale com a equipe Susanoo."
        );
        if (!active()) return;
        if (isAuthorizedSeller === true) {
          if (accepted) setState({ loading: false, allowed: true, error: null, authenticatedDeveloper: true });
          else setState({ loading: false, allowed: false, error: "Sua conta está autorizada. Leia e aceite o acordo para continuar.", authenticatedDeveloper: true });
          return;
        }
        const { data: accessRequest, error: requestError } = await supabase.from("marketplace_seller_requests")
          .select("status,feedback").eq("user_id", user.id).maybeSingle();
        if (requestError) throw new Error("Os pedidos de autorização ainda estão indisponíveis. Fale com a equipe Susanoo pelo chat.");
        if (!active()) return;
        setRequestState(accessRequest);
        setCanRequest(accepted && (!accessRequest || accessRequest.status !== "pending"));
        setState({ loading: false, allowed: false, authenticatedDeveloper: true, error: accessRequest?.status === "pending"
          ? "Pedido enviado. Aguarde a análise da equipe e use Verificar acesso para consultar a liberação."
          : "Sua conta ainda não possui autorização para enviar sites." });
      } catch (error) {
        if (active()) setState({ loading: false, allowed: false, error: error instanceof Error ? error.message : "Não foi possível confirmar a conta.", authenticatedDeveloper: false });
      }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { void verifyDeveloper(() => active); }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [verifyDeveloper]);

  const requestAccess = async () => {
    if (sendingRef.current || !canRequest || !agreementAccepted || publicationSuspended) return;
    sendingRef.current = true;
    setSending(true);
    setNotificationWarning(null);
    try {
      const { data, error } = await supabase.rpc("request_marketplace_seller_access");
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Não foi possível enviar o pedido. Nenhuma autorização foi concedida. Tente verificar seu acesso novamente.");
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.access_token) throw new Error("Sessão ausente");
        await notifyMarketplaceAdmins(session.access_token, { event: "seller_access_request" });
      } catch {
        setNotificationWarning("Seu pedido foi registrado e está na fila. O aviso automático à equipe não foi confirmado.");
      }
      await verifyDeveloper();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao enviar pedido.";
      setState(previous => ({ ...previous, error: /suspens|revisão/i.test(message) ? "A publicação está suspensa e aguarda revisão administrativa." : message }));
    } finally { sendingRef.current = false; setSending(false); }
  };

  const acceptDeveloperAgreement = async () => {
    if (!state.authenticatedDeveloper || !agreementChecked || acceptingAgreement) return;
    setAcceptingAgreement(true);
    setState(previous => ({ ...previous, error: null }));
    try {
      const { error } = await supabase.rpc("accept_marketplace_developer_agreement", {
        p_agreement_version: DEVELOPER_AGREEMENT_VERSION,
      });
      if (error) throw new Error(error.code === "42501"
        ? "Esta etapa exige uma conta de desenvolvedor ativa. Se o seu perfil estiver correto, fale com a equipe Susanoo."
        : "Não foi possível registrar o aceite. Confira se a atualização do Supabase foi aplicada e tente novamente.");
      setAgreementAccepted(true);
      setAgreementChecked(false);
      await verifyDeveloper();
    } catch (error) {
      setState(previous => ({ ...previous, error: error instanceof Error ? error.message : "Não foi possível registrar o aceite. Tente novamente." }));
    } finally { setAcceptingAgreement(false); }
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
      {state.error && <div role="status" className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-sm leading-relaxed">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
        <p>{state.error}</p>
      </div>}
      {state.authenticatedDeveloper && !agreementAccepted && !publicationSuspended && <div className="mt-4 rounded-xl border border-surface-border bg-background/50 p-4">
        <p className="font-bold">Acordo para publicação no marketplace</p>
        <p className="mt-1 text-sm leading-relaxed text-foreground/65">Leia o <Link href="/acordo-desenvolvedor" target="_blank" className="font-semibold text-accent underline">Acordo de Desenvolvedor</Link>, os <Link href="/termos" target="_blank" className="font-semibold text-accent underline">Termos de Serviço</Link> e a <Link href="/privacidade" target="_blank" className="font-semibold text-accent underline">Política de Privacidade</Link>. O aceite será registrado com a versão e o horário.</p>
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
          <input type="checkbox" checked={agreementChecked} onChange={(event) => setAgreementChecked(event.target.checked)} disabled={acceptingAgreement || sending} className="mt-1 h-4 w-4 accent-violet-600" />
          <span>Li e aceito o Acordo de Desenvolvedor do Marketplace, versão {DEVELOPER_AGREEMENT_VERSION}.</span>
        </label>
        <button type="button" onClick={() => void acceptDeveloperAgreement()} disabled={!agreementChecked || acceptingAgreement || sending} className="mt-4 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {acceptingAgreement ? "Registrando aceite…" : "Aceitar e continuar"}
        </button>
      </div>}
      {notificationWarning && <p role="status" className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-300">{notificationWarning}</p>}
      {requestState?.status === "needs_update" && <div role="status" className="mt-4 rounded-xl border border-surface-border p-4 text-sm"><p className="font-bold">A equipe pediu uma atualização</p><p className="mt-2 whitespace-pre-wrap text-foreground/70">{requestState.feedback}</p><Link href="/profile" className="mt-3 inline-block font-semibold text-accent">Atualizar meu perfil</Link></div>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" disabled={sending} onClick={() => void verifyDeveloper()} className="rounded-xl border border-surface-border px-5 py-3 text-sm font-bold disabled:opacity-50">Verificar acesso</button>
        {canRequest && <button type="button" disabled={sending || !agreementAccepted || acceptingAgreement} onClick={() => void requestAccess()} className="rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{sending ? "Enviando…" : requestState?.status === "needs_update" ? "Reenviar para análise" : "Solicitar autorização"}</button>}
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
