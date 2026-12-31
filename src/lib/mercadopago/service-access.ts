import "server-only";

import { MARKETPLACE_CART_SERVICE_ID, type ServiceId } from "./services";

// Só o carrinho do marketplace pode ser cobrado: o valor vem dos anúncios.
export function canPurchaseService(serviceId: ServiceId): boolean {
  return serviceId === MARKETPLACE_CART_SERVICE_ID;
}
