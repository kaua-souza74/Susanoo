import { supabase } from "@/lib/supabase";

export type WorkspaceRole = "client" | "developer";

export function normalizeProfileRole(value: unknown): WorkspaceRole | null {
  const role = String(value ?? "").trim().toLowerCase();
  if (role === "developer" || role === "desenvolvedor") return "developer";
  if (["client", "comércio", "comercio", "customer", "cliente"].includes(role)) return "client";
  return null;
}

export async function getProfileWorkspaceRole(userId: string): Promise<WorkspaceRole | null> {
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (error) return null;
    return normalizeProfileRole(data?.role);
  } catch {
    return null;
  }
}

export async function getProfileAccountType(userId: string): Promise<"Comércio" | "Desenvolvedor" | null> {
  const role = await getProfileWorkspaceRole(userId);
  if (role === "developer") return "Desenvolvedor";
  if (role === "client") return "Comércio";
  return null;
}
