import { NextResponse } from "next/server";

import { getAuthenticatedPayer } from "@/lib/mercadopago/auth";
import { canPurchaseService } from "@/lib/mercadopago/service-access";
import {
  getMercadoPagoCheckoutMode,
  getMercadoPagoPayer,
} from "@/lib/mercadopago/checkout-mode";
import { parseOrderRequest } from "@/lib/mercadopago/order-input";
import {
  extractMercadoPagoOrderSnapshot,
  type MercadoPagoOrderSnapshot,
} from "@/lib/mercadopago/order-snapshot";
import {
  PaymentOrderMismatchError,
  PaymentOrderPersistenceError,
  getOrCreatePaymentOrder,
  syncPaymentOrderFromProvider,
  type PaymentOrder,
} from "@/lib/mercadopago/payment-orders";
import {
  MercadoPagoConfigurationError,
  getMercadoPagoOrderClient,
} from "@/lib/mercadopago/server";
import {
  getServiceById,
  isServiceId,
} from "@/lib/mercadopago/services";
import { PaymentPersistenceConfigurationError } from "@/lib/mercadopago/supabase-admin";
import {
  MarketplaceCartError,
  resolveCheckoutCharge,
  savePaymentOrderItems,
  type CheckoutCharge,
} from "@/lib/mercadopago/marketplace-cart";
import { assertTermsAccepted, recordTermsAcceptance } from "@/lib/mercadopago/terms-acceptance";
import { prepareProviderCharge, releaseRefusedCharge } from "@/lib/mercadopago/checkout-guard";
import type { PixOrderResponse } from "@/lib/mercadopago/types";
import { rejectPaymentInReadOnlyDevelopment } from "@/lib/mercadopago/development-guard";

export const runtime = "nodejs";

const MAX_REQUEST_BYTES = 4_096;

export async function POST(request: Request) {
  const disabled = rejectPaymentInReadOnlyDevelopment();
  if (disabled) return disabled;

  if (!isJsonRequest(request)) {
    return errorResponse("Content-Type deve ser application/json.", 415);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return errorResponse("Requisição muito grande.", 413);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) {
    return errorResponse("Requisição muito grande.", 413);
  }

  const body = parseOrderRequest(rawBody);
  if (!body || !isServiceId(body.serviceId)) {
    return errorResponse("Dados da solicitação inválidos.", 400);
  }

  const payer = await getAuthenticatedPayer(
    request.headers.get("authorization"),
  );
  if (!payer) {
    return errorResponse("Sessão inválida ou expirada.", 401);
  }

  if (!canPurchaseService(body.serviceId, payer.userId)) {
    return errorResponse("Serviço indisponível para esta conta.", 403);
  }

  if (body.paymentMethod === "card") {
    return errorResponse(
      "Pagamento por cartão será habilitado em uma próxima etapa.",
      501,
    );
  }

  const service = getServiceById(body.serviceId);
  let charge: CheckoutCharge;
  try {
    charge = await resolveCheckoutCharge(
      service.id,
      service.name,
      service.priceInCents,
      body.cartItems,
      payer.userId,
    );
    if (charge.cart) assertTermsAccepted(body.termsVersion);
  } catch (error: unknown) {
    if (error instanceof MarketplaceCartError) {
      return errorResponse(error.message, error.status);
    }
    if (error instanceof PaymentPersistenceConfigurationError) {
      return errorResponse("Serviço de pagamento indisponível.", 503);
    }
    return errorResponse("Não foi possível conferir o pedido.", 503);
  }
  const checkoutMode = getMercadoPagoCheckoutMode(charge.catalogAmountInCents);
  const providerPayer = getMercadoPagoPayer(checkoutMode, payer.email);

  try {
    const paymentOrder = await getOrCreatePaymentOrder({
      userId: payer.userId,
      serviceId: service.id,
      amountInCents: checkoutMode.amountInCents,
      checkoutSessionId: body.checkoutSessionId,
      paymentMethod: "pix",
    });

    if (
      paymentOrder.serviceId !== service.id ||
      paymentOrder.paymentMethod !== "pix" ||
      paymentOrder.amountInCents !== checkoutMode.amountInCents
    ) {
      return errorResponse("Sessão de checkout conflitante.", 409);
    }

    if (charge.cart && !(await savePaymentOrderItems(paymentOrder.id, charge.cart))) {
      return errorResponse("O carrinho mudou desde o início do pagamento. Atualize a página.", 409);
    }
    if (charge.cart) await recordTermsAcceptance(paymentOrder.id);

    if (paymentOrder.providerOrderId) {
      const snapshot = await getProviderOrderSnapshot(
        paymentOrder.providerOrderId,
      );
      const syncedOrder = await syncPaymentOrderFromProvider(
        paymentOrder,
        snapshot,
      );

      return successResponse(syncedOrder, snapshot, 200);
    }

    await prepareProviderCharge(paymentOrder);

    const amount = (paymentOrder.amountInCents / 100).toFixed(2);
    const providerOrder = await getMercadoPagoOrderClient().create({
      body: {
        type: "online",
        processing_mode: "automatic",
        total_amount: amount,
        external_reference: paymentOrder.externalReference,
        description: charge.description,
        payer: {
          email: providerPayer.email,
          ...(providerPayer.firstName
            ? { first_name: providerPayer.firstName }
            : {}),
        },
        transactions: {
          payments: [
            {
              amount,
              payment_method: {
                id: "pix",
                type: "bank_transfer",
              },
              // Mínimo aceito pelo Mercado Pago. A tela cancela a ordem antes, aos 5 minutos.
              expiration_time: "PT30M",
            },
          ],
        },
      },
      requestOptions: {
        idempotencyKey: paymentOrder.idempotencyKey,
      },
    }).catch(async (error: unknown) => {
      await releaseRefusedCharge(paymentOrder, error);
      throw error;
    });

    const snapshot = extractMercadoPagoOrderSnapshot(providerOrder);
    if (!snapshot) {
      return errorResponse("Resposta inválida do serviço de pagamento.", 502);
    }

    const syncedOrder = await syncPaymentOrderFromProvider(
      paymentOrder,
      snapshot,
    );

    return successResponse(syncedOrder, snapshot, 201);
  } catch (error: unknown) {
    if (
      error instanceof MercadoPagoConfigurationError ||
      error instanceof PaymentPersistenceConfigurationError
    ) {
      return errorResponse("Serviço de pagamento indisponível.", 503);
    }
    if (error instanceof PaymentOrderMismatchError) {
      return errorResponse("Inconsistência na ordem de pagamento.", 409);
    }
    if (error instanceof MarketplaceCartError) {
      return errorResponse(error.message, error.status);
    }
    if (error instanceof PaymentOrderPersistenceError) {
      return errorResponse("Não foi possível registrar o pagamento.", 503);
    }

    return errorResponse("Não foi possível processar o pagamento.", 502);
  }
}

async function getProviderOrderSnapshot(
  providerOrderId: string,
): Promise<MercadoPagoOrderSnapshot> {
  const providerOrder = await getMercadoPagoOrderClient().get({
    id: providerOrderId,
  });
  const snapshot = extractMercadoPagoOrderSnapshot(providerOrder);

  if (!snapshot || snapshot.providerOrderId !== providerOrderId) {
    throw new PaymentOrderMismatchError();
  }

  return snapshot;
}

function successResponse(
  paymentOrder: PaymentOrder,
  snapshot: MercadoPagoOrderSnapshot,
  status: 200 | 201,
) {
  const payload: PixOrderResponse = {
    orderId: snapshot.providerOrderId,
    serviceId: paymentOrder.serviceId,
    amountInCents: paymentOrder.amountInCents,
    currency: paymentOrder.currency,
    status: paymentOrder.status,
    statusDetail: paymentOrder.statusDetail,
    qrCode: snapshot.qrCode,
    qrCodeBase64: snapshot.qrCodeBase64,
    ticketUrl: snapshot.ticketUrl,
  };

  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isJsonRequest(request: Request): boolean {
  return request.headers
    .get("content-type")
    ?.toLowerCase()
    .startsWith("application/json") ?? false;
}

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}
