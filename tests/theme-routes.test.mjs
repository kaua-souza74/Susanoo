import assert from "node:assert/strict";
import test from "node:test";
import { supportsThemePreference } from "../src/lib/theme-routes.mjs";

test("current workspace routes and legacy routes support the saved theme", () => {
  for (const path of ["/marketplace", "/developers", "/developers/example", "/projects", "/requests", "/chat", "/timeline", "/kanban/example", "/profile", "/settings", "/dashboard", "/dashboard/projects", "/admin", "/admin/tasks", "/checkout"]) {
    assert.equal(supportsThemePreference(path), true, path);
  }
});
test("public and login pages retain their dark presentation without matching unrelated prefixes", () => {
  for (const path of [null, "/", "/login", "/register", "/admin/login", "/admin/login/", "/faq", "/tutorial", "/dashboard-other", "/marketplace-other"]) {
    assert.equal(supportsThemePreference(path), false, String(path));
  }
});
