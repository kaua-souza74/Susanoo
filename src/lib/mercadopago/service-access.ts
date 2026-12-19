import "server-only";

import type { ServiceId } from "./services";

// Ponto único para restringir serviços a usuários específicos. Hoje todos os
// serviços do catálogo podem ser comprados por qualquer usuário autenticado.
export function canPurchaseService(serviceId: ServiceId, userId: string): boolean {
  void serviceId;
  void userId;
  return true;
}
