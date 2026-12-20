"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
import {
  CheckCircle2,
  CreditCard,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";

import {
  beginNewCardAttempt,
  getOrCreateCardAttemptSessionId,
  isTransientCardAttemptStatus,
  markCardAttemptRejected,
  pollCardAttemptStatus,
} from "@/lib/mercadopago/card-attempt";
import { LEGAL_VERSION } from "@/lib/legal-version";
import type { ServiceId } from "@/lib/mercadopago/services";
import type {
  BrickPaymentResponse,
  CardAttemptStatusResponse,
} from "@/lib/mercadopago/types";
import { supabase } from "@/lib/supabase";

const publicKey = process.env.NEXT_PUBLIC_MERCADO_PAGO_ORDERS_PUBLIC_KEY;

if (publicKey) {
  initMercadoPago(publicKey, {
    locale: "pt-BR",
    advancedFraudPrevention: true,
  });
}

type CardSubmitPayload = Parameters<
  NonNullable<React.ComponentProps<typeof CardPayment>["onSubmit"]>
>[0];
type CardSubmitAdditionalData = Parameters<
  NonNullable<React.ComponentProps<typeof CardPayment>["onSubmit"]>
>[1];

type MercadoPagoCardBrickProps = {
  amountInCents: number;
  diagnosticsEnabled: boolean;
  isSandbox: boolean;
  serviceId: ServiceId;
  cartItems?: string[];
  /** Só o formulário, sem título nem quadro lateral (checkout do carrinho). */
  compact?: boolean;
  sessionScope: string;
  onStatusChange?: (status: BrickPaymentResponse["status"] | null) => void;
};

export function MercadoPagoCardBrick({
  amountInCents,
  diagnosticsEnabled,
  isSandbox,
  serviceId,
  cartItems,
  compact = false,
  sessionScope,
  onStatusChange,
}: MercadoPagoCardBrickProps) {
  const [isReady, setIsReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [result, setResult] = useState<
    BrickPaymentResponse | CardAttemptStatusResponse | null
  >(null);
  const [brickAttemptKey, setBrickAttemptKey] = useState(0);
  const submitLockRef = useRef(false);
  const submissionErrorRef = useRef(false);
  const checkoutSessionIdRef = useRef<string | null>(null);
  const deviceSessionIdRef = useRef<string | null>(null);
  // O <CardPayment> do SDK destrói e recria o formulário sempre que um callback
  // muda de identidade. Callbacks instáveis faziam o Brick entrar em loop de
  // recriação até falhar ("fields_setup_failed_after_3_tries" / "Ocorreu um erro").
  // Por isso tudo que muda fica em refs e os callbacks passados ao SDK são estáveis.
  const onStatusChangeRef = useRef(onStatusChange);
  const diagnosticsRef = useRef(diagnosticsEnabled);
  const cartItemsRef = useRef(cartItems);
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
    diagnosticsRef.current = diagnosticsEnabled;
    cartItemsRef.current = cartItems;
  }, [onStatusChange, diagnosticsEnabled, cartItems]);

  const initialization = useMemo(
    () => ({ amount: amountInCents / 100 }),
    [amountInCents],
  );
  const customization = useMemo(
    () => ({
      paymentMethods: {
        types: { excluded: ["prepaid_card" as const] },
        minInstallments: 1,
        maxInstallments: 12,
      },
      visual: {
        style: {
          theme: "dark" as const,
          customVariables: {
            formBackgroundColor: "#0d0b12",
            inputBackgroundColor: "#131019",
            textPrimaryColor: "#f5f3ff",
            textSecondaryColor: "#a1a1aa",
            baseColor: "#7c3aed",
            outlinePrimaryColor: "#3f3f46",
            borderRadiusMedium: "12px",
            borderRadiusLarge: "16px",
          },
        },
      },
    }),
    [],
  );

  const applyAttemptStatus = useCallback(
    (attempt: BrickPaymentResponse | CardAttemptStatusResponse) => {
      setResult(attempt);
      setSubmitMessage(cardStatusMessage(attempt.status));
      onStatusChangeRef.current?.(attempt.status);
      if (attempt.status === "rejected" && checkoutSessionIdRef.current) {
        markCardAttemptRejected(
          sessionStorage,
          { serviceId, sessionScope },
          checkoutSessionIdRef.current,
        );
      }
    },
    [serviceId, sessionScope],
  );

  const handleSubmit = useCallback(
    async (
      formData: CardSubmitPayload,
      additionalData?: CardSubmitAdditionalData,
    ) => {
      if (submitLockRef.current) return;

      submitLockRef.current = true;
      submissionErrorRef.current = false;
      setIsSubmitting(true);
      setSubmitMessage(null);

      const paymentTypeId = safeString(
        recordValue(additionalData, "paymentTypeId"),
      );

      if (diagnosticsRef.current) {
        console.info("[Mercado Pago Card Payment Brick] onSubmit", {
          payment_method_id: safeString(recordValue(formData, "payment_method_id")),
          payment_type_id: paymentTypeId,
          installments: safeNumber(recordValue(formData, "installments")),
          issuer_id: safeString(recordValue(formData, "issuer_id")),
        });
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) {
          throw new BrickSubmissionError(
            "Entre na sua conta para continuar com o pagamento.",
          );
        }

        const checkoutSessionId =
          checkoutSessionIdRef.current ??
          getOrCreateCardAttemptSessionId({
            storage: sessionStorage,
            serviceId,
            sessionScope,
            randomUUID: () => crypto.randomUUID(),
          });
        checkoutSessionIdRef.current = checkoutSessionId;
        onStatusChangeRef.current?.("pending");

        const response = await fetch("/api/mercadopago/brick/payment", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            serviceId,
            ...(cartItemsRef.current ? { cartItems: cartItemsRef.current, termsVersion: LEGAL_VERSION } : {}),
            checkoutSessionId,
            deviceSessionId:
              deviceSessionIdRef.current ?? readMercadoPagoDeviceSessionId(),
            formData: pickSafeBrickFormData(formData, paymentTypeId),
          }),
        });
        const responseBody: unknown = await response.json();

        if (!response.ok || !isBrickPaymentResponse(responseBody)) {
          if (response.status >= 500) {
            const reconciledAttempt = await pollCardAttemptStatus({
              readStatus: () =>
                readCardAttemptStatus(session.access_token, checkoutSessionId),
              wait: (milliseconds) =>
                new Promise((resolve) => window.setTimeout(resolve, milliseconds)),
            });

            if (reconciledAttempt) {
              applyAttemptStatus(reconciledAttempt);
              return;
            }
          }
          throw new BrickSubmissionError(readSafeError(responseBody));
        }

        applyAttemptStatus(responseBody);

        if (isTransientCardAttemptStatus(responseBody.status)) {
          const reconciledAttempt = await pollCardAttemptStatus({
            readStatus: () =>
              readCardAttemptStatus(session.access_token, checkoutSessionId),
            wait: (milliseconds) =>
              new Promise((resolve) => window.setTimeout(resolve, milliseconds)),
          });

          if (reconciledAttempt) {
            applyAttemptStatus(reconciledAttempt);
          }
        }
      } catch (error: unknown) {
        submissionErrorRef.current = true;
        onStatusChangeRef.current?.(null);
        setSubmitMessage(
          error instanceof BrickSubmissionError
            ? error.message
            : "Não foi possível conectar ao serviço de pagamento.",
        );
        throw new Error("Falha ao enviar pagamento pelo Brick.");
      } finally {
        submitLockRef.current = false;
        setIsSubmitting(false);
      }
    },
    [applyAttemptStatus, serviceId, sessionScope],
  );

  const handleReady = useCallback(() => {
    deviceSessionIdRef.current = readMercadoPagoDeviceSessionId();
    setIsReady(true);
  }, []);

  const handleError = useCallback((error: { type?: string; cause?: string; message?: string }) => {
    setIsReady(true);
    if (diagnosticsRef.current) {
      console.error("[Mercado Pago Card Brick] error", {
        type: error.type ?? null,
        cause: error.cause ?? null,
        message: error.message ?? null,
      });
    }
    if (submissionErrorRef.current) {
      submissionErrorRef.current = false;
      return;
    }
    if (!submitLockRef.current) {
      setSubmitMessage(
        error.type === "non_critical"
          ? "Mercado Pago não conseguiu validar este cartão no momento."
          : "Não foi possível carregar o formulário de cartão. Tente novamente.",
      );
    }
  }, []);

  const handleExplicitRetry = useCallback(() => {
    checkoutSessionIdRef.current = beginNewCardAttempt({
      storage: sessionStorage,
      serviceId,
      sessionScope,
      randomUUID: () => crypto.randomUUID(),
    });
    submissionErrorRef.current = false;
    setResult(null);
    setSubmitMessage(null);
    onStatusChangeRef.current?.(null);
    setIsReady(false);
    setBrickAttemptKey((current) => current + 1);
  }, [serviceId, sessionScope]);

  if (!publicKey) {
    return (
      <p role="alert" className="text-sm font-medium text-amber-200/80">
        Cartão indisponível: Public Key de Orders não configurada.
      </p>
    );
  }

  return (
    <section className={compact ? "" : "mt-5"} aria-label={compact ? "Pagamento com cartão" : undefined} aria-labelledby={compact ? undefined : "card-brick-title"}>
      <div className={compact ? "hidden" : "mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"}>
        <div>
          <h2 id="card-brick-title" className="text-2xl font-black tracking-[-0.03em] sm:text-3xl">
            Pagamento com cartão
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-white/45">
            Preencha os dados no ambiente seguro do Mercado Pago e escolha o parcelamento.
          </p>
        </div>
        {isSandbox ? (
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.16em] text-white/35">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> Ambiente de teste
          </div>
        ) : null}
      </div>

      <div className={compact ? "" : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]"}>
        <div className={compact ? "relative min-h-72 overflow-hidden rounded-2xl border border-surface-border bg-[#0d0b12] p-4 sm:p-5" : "relative min-h-72 overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0d0b12] p-4 sm:p-6"}>
          {!isReady ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0d0b12]">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-accent/20 border-t-accent" />
            </div>
          ) : null}
          {isSubmitting ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0d0b12]/85 backdrop-blur-sm">
              <div className="text-center">
                <span className="mx-auto block h-7 w-7 animate-spin rounded-full border-2 border-accent/20 border-t-accent" />
                <p className="mt-3 text-xs font-bold text-white/55">
                  Processando com segurança…
                </p>
              </div>
            </div>
          ) : null}
          <CardPayment
            key={brickAttemptKey}
            initialization={initialization}
            customization={customization}
            locale="pt-BR"
            onReady={handleReady}
            onSubmit={handleSubmit}
            onError={handleError}
          />
        </div>

        <aside className={compact ? "hidden" : "rounded-[1.75rem] border border-white/8 bg-white/[0.025] p-5"}>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <CreditCard className="h-5 w-5" />
          </div>
          <p className="mt-4 text-sm font-black">Pagamento protegido</p>
          <ul className="mt-3 space-y-2 text-xs font-medium text-white/45">
            <li>Cartão de crédito ou débito</li>
            <li>Crédito em até 12x, quando disponível</li>
          </ul>
          <p className="mt-5 border-t border-white/8 pt-4 text-[11px] leading-5 text-white/30">
            O pagamento só é criado após você preencher o Brick e pressionar Pagar.
          </p>
        </aside>
      </div>

      {result ? (
        <BrickCardResult result={result} />
      ) : null}

      {result?.status === "rejected" ? (
        <button
          type="button"
          onClick={handleExplicitRetry}
          className="mt-4 inline-flex items-center gap-2 rounded-xl border border-accent/20 bg-accent/10 px-4 py-3 text-sm font-black text-accent-foreground transition hover:border-accent/35 hover:bg-accent/15"
        >
          <RotateCcw className="h-4 w-4" />
          Tentar novamente
        </button>
      ) : null}

      {submitMessage ? (
        <p role="status" className="mt-4 rounded-xl border border-accent/15 bg-accent/8 px-4 py-3 text-sm font-medium text-accent-foreground/80">
          {submitMessage}
        </p>
      ) : null}
    </section>
  );
}

function BrickCardResult({
  result,
}: {
  result: BrickPaymentResponse | CardAttemptStatusResponse;
}) {
  return (
    <div className="mt-5 flex items-start gap-4 rounded-[1.75rem] border border-white/10 bg-white/[0.025] p-5 sm:p-6">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
        <CheckCircle2 className="h-5 w-5" />
      </div>
      <div>
        <p className="text-sm font-black">Status do cartão: {statusLabel(result.status)}</p>
        <p className="mt-1 text-xs text-white/40">
          {result.providerId
            ? `Referência Mercado Pago: ${result.providerId}`
            : "Aguardando atualização do Mercado Pago"}
          {result.statusDetail ? ` · ${result.statusDetail}` : ""}
        </p>
      </div>
    </div>
  );
}

async function readCardAttemptStatus(
  accessToken: string,
  checkoutSessionId: string,
): Promise<CardAttemptStatusResponse | null> {
  try {
    const response = await fetch(
      `/api/mercadopago/brick/payment/attempt/${encodeURIComponent(checkoutSessionId)}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      },
    );
    const payload: unknown = await response.json();
    return response.ok && isCardAttemptStatusResponse(payload) ? payload : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordValue(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function readMercadoPagoDeviceSessionId(): string | null {
  const mercadoPagoWindow = window as Window & {
    MP_DEVICE_SESSION_ID?: unknown;
  };
  const value = mercadoPagoWindow.MP_DEVICE_SESSION_ID;

  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    !/[\u0000-\u001f\u007f-\u009f]/.test(value)
    ? value
    : null;
}

function pickSafeBrickFormData(
  value: unknown,
  paymentTypeId: string | null,
) {
  const payer = recordValue(value, "payer");
  const identification = recordValue(payer, "identification");

  return {
    token: recordValue(value, "token"),
    issuer_id: recordValue(value, "issuer_id"),
    payment_method_id: recordValue(value, "payment_method_id"),
    payment_type_id: paymentTypeId,
    transaction_amount: recordValue(value, "transaction_amount"),
    installments: recordValue(value, "installments"),
    payer: isRecord(identification)
      ? {
          email: recordValue(payer, "email"),
          identification: {
            type: identification.type,
            number: identification.number,
          },
        }
      : isRecord(payer)
        ? { email: recordValue(payer, "email") }
        : undefined,
  };
}

function safeString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function safeNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function isBrickPaymentResponse(value: unknown): value is BrickPaymentResponse {
  return (
    isRecord(value) &&
    typeof value.localOrderId === "string" &&
    typeof value.providerId === "string" &&
    isPaymentStatus(value.status) &&
    (typeof value.statusDetail === "string" || value.statusDetail === null) &&
    (value.paymentMethod === "pix" || value.paymentMethod === "card") &&
    (typeof value.qrCode === "string" || value.qrCode === null) &&
    (typeof value.qrCodeBase64 === "string" || value.qrCodeBase64 === null) &&
    (typeof value.ticketUrl === "string" || value.ticketUrl === null)
  );
}

function isCardAttemptStatusResponse(
  value: unknown,
): value is CardAttemptStatusResponse {
  return (
    isRecord(value) &&
    typeof value.localOrderId === "string" &&
    (typeof value.providerId === "string" || value.providerId === null) &&
    isPaymentStatus(value.status) &&
    (typeof value.statusDetail === "string" || value.statusDetail === null) &&
    value.paymentMethod === "card"
  );
}

function isPaymentStatus(value: unknown) {
  return (
    value === "pending" ||
    value === "approved" ||
    value === "rejected" ||
    value === "cancelled" ||
    value === "refunded"
  );
}

function readSafeError(value: unknown) {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : "Não foi possível processar o pagamento.";
}

function cardStatusMessage(status: BrickPaymentResponse["status"]) {
  if (status === "approved") return "Pagamento com cartão aprovado.";
  if (status === "rejected") return "Pagamento rejeitado. Revise os dados e tente novamente.";
  if (status === "pending") return "Pagamento em processamento.";
  return "Status do pagamento atualizado.";
}

function statusLabel(status: BrickPaymentResponse["status"]) {
  const labels: Record<BrickPaymentResponse["status"], string> = {
    pending: "em processamento",
    approved: "aprovado",
    rejected: "rejeitado",
    cancelled: "cancelado",
    refunded: "estornado",
  };
  return labels[status];
}

class BrickSubmissionError extends Error {}
