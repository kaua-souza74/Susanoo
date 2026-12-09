const ADMIN_USER_IDS = new Set([
  "f981bed8-1965-478b-84d1-c7de041731dc",
  "9f285817-8dfd-48da-a797-c6caeda9906b",
]);
export function isAdminUserId(id: string): boolean {
  return ADMIN_USER_IDS.has(id);
}

export function isUserAdmin(user: { id?: string; app_metadata?: Record<string, unknown> } | null | undefined): boolean {
  if (!user) return false;
  return user.app_metadata?.is_admin === true || (Boolean(user.id) && isAdminUserId(user.id!));
}

export function listAdminUserIds(): string[] {
  return [...ADMIN_USER_IDS];
}
