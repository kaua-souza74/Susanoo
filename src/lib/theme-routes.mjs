const THEMED_ROUTES = ["marketplace", "orders", "developers", "projects", "requests", "chat", "timeline", "kanban", "profile", "settings", "dashboard", "admin", "checkout"];

export function supportsThemePreference(pathname) {
  const path = String(pathname ?? "").replace(/\/+$/, "");
  if (path === "/admin/login") return false;
  return THEMED_ROUTES.some(route => path === `/${route}` || path.startsWith(`/${route}/`));
}
