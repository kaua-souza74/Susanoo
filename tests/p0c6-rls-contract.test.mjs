import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (relativePath) => readFileSync(new URL(relativePath, new URL("../", import.meta.url)), "utf8");
const migration = read("supabase/migrations/20260927184500_p0c6_enable_rls_on_exposed_public_tables.sql");
const commerce = read("supabase/migrations/20260922140100_commerce_phase_1a_contract_marketplace_rls.sql");

test("P0-C6 enables RLS on all eight requested tables and the messages dependency", () => {
  for (const table of [
    "tasks", "timeline_steps", "chats", "marketplace_templates",
    "marketplace_purchases", "likes", "cart_items", "notifications", "messages",
  ]) {
    assert.ok(migration.toLowerCase().includes("alter table public." + table + " enable row level security"));
  }
  assert.match(migration, /alter publication supabase_realtime add table public\.%I/i);
  for (const table of ["notifications", "projects", "timeline_steps"]) assert.ok(migration.includes(`'${table}'`));
});

test("P0-C6 avoids unconditional policies and removes old scoped policies", () => {
  assert.ok(!migration.toLowerCase().includes("using (true)"));
  assert.ok(!migration.toLowerCase().includes("with check (true)"));
  assert.ok(migration.includes("from pg_policies"));
  assert.ok(migration.includes("p.client_id=(select auth.uid())"));
  assert.ok(migration.includes("p.developer_id=(select auth.uid())"));
});

test("commerce policies and column grants are reused instead of duplicated", () => {
  assert.ok(commerce.includes("create policy marketplace_templates_public_read"));
  assert.ok(commerce.includes("github_url,"));
  assert.ok(commerce.includes("zip_url"));
  assert.ok(commerce.includes("create policy marketplace_purchases_owner_read"));
  assert.ok(commerce.includes("create policy cart_items_owner_insert"));
  assert.ok(!migration.includes("create policy p0c6_marketplace"));
  assert.ok(!migration.includes("create policy p0c6_cart"));
});

test("chat leave RPC is caller-bound and clients cannot directly update membership", () => {
  const start = migration.indexOf("create or replace function public.leave_chat");
  const end = migration.indexOf("revoke all on function public.leave_chat");
  const leaveFunction = migration.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(leaveFunction.includes("security definer"));
  assert.ok(leaveFunction.includes("set search_path = ''"));
  assert.ok(leaveFunction.includes("auth.uid()"));
  assert.ok(!leaveFunction.includes("p_user_id"));
  assert.ok(!leaveFunction.includes("execute "));
  assert.ok(migration.includes("grant update (name) on table public.chats"));
  assert.ok(!migration.includes("grant update (participants)"));
  const component = read("src/components/workspace/ChatPage.tsx");
  const route = read("src/app/api/chat/leave/route.ts");
  assert.ok(component.includes('fetch("/api/chat/leave"'));
  assert.ok(route.includes("authenticateAttachmentRequest(request)"));
  assert.ok(route.includes("participants.includes(user.id)"));
  assert.ok(route.includes('callerClient.rpc("leave_chat", { p_chat_id: chat.id })'));
  assert.ok(!route.includes("p_user_id"));
});

test("dashboard dismisses shared broadcasts locally and only updates owned notifications", () => {
  const dashboard = read("src/components/DashboardHeaderActions.tsx");
  const start = dashboard.indexOf("const markAsRead = async");
  const end = dashboard.indexOf("\n  };", start);
  const markAsRead = dashboard.slice(start, end);
  assert.ok(markAsRead.includes("notification.user_id === null"));
  assert.ok(markAsRead.includes("dismissedGlobalNotificationIds.current.add"));
  assert.ok(markAsRead.includes('markOwnNotificationRead(supabase, userId, id)'));
  const helper = read("src/lib/notifications.mjs");
  assert.ok(helper.includes('.eq("user_id", userId)'));
  assert.ok(helper.includes('.update({ read: true })'));
  assert.ok(helper.includes('data?.id !== id'));
});


test("chat screens do not publish private message payloads over public Broadcast channels", () => {
  for (const path of ["src/components/workspace/ChatPage.tsx", "src/app/admin/chat/page.tsx"]) {
    const source = read(path);
    assert.ok(!source.includes(".channel(`chat-room-"));
    assert.ok(!source.includes("type: 'broadcast'"));
  }
});
