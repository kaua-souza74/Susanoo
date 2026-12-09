import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const [migration, prepare, finalize, urls, workspace, admin, client, helper, leaveChat, deleteAdminChat] = await Promise.all([
  read("supabase/migrations/20260927214000_p0c83_attachment_pipeline_and_project_files.sql"),
  read("src/app/api/chat/attachments/prepare/route.ts"),
  read("src/app/api/chat/attachments/finalize/route.ts"),
  read("src/app/api/chat/attachments/urls/route.ts"),
  read("src/components/workspace/ChatPage.tsx"),
  read("src/app/admin/chat/page.tsx"),
  read("src/lib/chat/attachments-client.ts"),
  read("src/lib/chat/attachments-server.ts"),
  read("src/app/api/chat/leave/route.ts"),
  read("src/app/api/admin/chat/[id]/route.ts"),
]);
const storageMigration = await read("supabase/migrations/20260927215000_p0c84_public_private_storage_split.sql");

assert.match(migration, /revoke insert,delete on public\.message_attachments from anon,authenticated/i);
assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(p_user_id::text,0\)\)/);
assert.match(migration, /current_bytes\+p_size>20971520/);
assert.match(migration, /ATTACHMENT_RATE_LIMIT/);
assert.match(migration, /Public Upload Deploy/);
assert.match(migration, /p0c83_project_files_deploy_insert/);
assert.match(migration, /delete_chat_with_messages/);
assert.match(migration, /grant execute on function public\.reserve_chat_attachment[\s\S]*to service_role/);
assert.doesNotMatch(migration, /for insert to anon|for update to anon|for delete to anon/i);
assert.match(prepare, /assertMessageAccess/);
assert.match(helper, /is_anonymous/);
assert.match(prepare, /createSignedUploadUrl\(reserved\.storage_path, \{ upsert: false \}\)/);
assert.match(finalize, /validateImageMagic/);
assert.match(finalize, /attachment_orphan_cleanup/);
assert.match(urls, /createSignedUrls\(attachments\.map/);
assert.match(urls, /ids\.length > 50/);
assert.match(urls, /status: 404/);
assert.match(urls, /não estão mais disponíveis/);
assert.match(storageMigration, /not ilike '%project_files_private%'/i);
assert.match(storageMigration, /storage\.foldername\(storage\.objects\.name\)/i);
assert.match(storageMigration, /marketplace_deliveries_completed_buyer_read/);
assert.match(storageMigration, /p0c84_private\.can_read_marketplace_delivery\(name\)/);
assert.match(storageMigration, /mp\.status='completed'/);
for (const screen of [workspace, admin]) {
  assert.match(screen, /createMessageWithPrivateAttachments/);
  assert.doesNotMatch(screen, /file_url|chat_attachments'|teams_media/);
}
assert.match(client, /uploadSignedFile\(prepared\.signed_url/);
assert.match(client, /new WeakMap/);
assert.match(client, /xhr\.upload\.onprogress/);
assert.match(client, /xhr\.open\("PUT"/);
assert.match(client, /AbortSignal/);
assert.match(client, /\.in\("message_id", ids\)/);
assert.match(helper, /projects[\s\S]*client_id[\s\S]*developer_id/);
assert.match(helper, /members\.includes\(user\.id\)/);
assert.match(leaveChat, /leave_chat/);
assert.match(leaveChat, /support chat leave cleanup failed/);
assert.match(deleteAdminChat, /isUserAdmin/);
assert.match(deleteAdminChat, /delete_chat_with_messages/);
console.log("private attachment pipeline contract: 32 checks passed");
