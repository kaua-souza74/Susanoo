export type MarketplaceRole = "client" | "developer" | "admin";

export function getMarketplaceRoleDestination(role: MarketplaceRole): string {
  switch (role) {
    case "admin":
      return "/admin";
    case "developer":
      return "/dashboard";
    case "client":
      return "/marketplace";
  }
}
