export type MarketplaceAdminNotification =
  | { event: "seller_access_request" }
  | { event: "template_submission"; templateId: string };

export async function notifyMarketplaceAdmins(accessToken: string, notification: MarketplaceAdminNotification): Promise<void> {
  const response = await fetch("/api/marketplace/notifications", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(notification),
    cache: "no-store",
  });

  if (!response.ok) throw new Error("O aviso automático à equipe não foi confirmado.");
}
