# P0-C9 Staging Test Plan

Use a disposable Supabase branch/project with synthetic records only. Run every attack with a real publishable client session and assert both response and persisted state. Never use the service key as an attacker client.

## Synthetic fixtures

- Users: client A, client B, developer A, developer B, admin; unique generated emails and UUIDs.
- Projects: A owned by client A and assigned to developer A; B owned by client B and assigned to developer B; one unassigned project.
- Chats: private support for each client, direct chat with developer A, unrelated direct chat, and project conversation for A/B.
- Rows: tasks, timeline steps, messages, likes, cart items, notifications, marketplace templates/purchases, and message attachments scoped to those fixtures.
- Objects: public avatar, banner, profile image, and cover candidates; private deploy bundle for each assigned project; private chat image attached to each authorized chat/project message. No imported personal data.

## Database RLS and IDOR/BOLA

- `profiles`: A reads/updates A; A cannot read/update B or change role/ID. Anonymous only gets the approved public projection.
- `projects`: public gallery read works; private project access follows client/developer assignment. Try forged `client_id`, `developer_id`, and reassignment by update.
- `tasks`, `timeline_steps`: assigned client/developer read; outsider and unassigned developer are denied; client inserts/updates/deletes follow migration grants/policies.
- `messages`: member reads/writes only in the proper chat/project; forge `user_id`, `chat_id`, and `project_id`; attempt both contexts and neither context; exactly-one-context constraint rejects both.
- `chats`: participants and support owner can read; unrelated user cannot. Test `type='direct'` legacy rows and leave behavior.
- `likes`: user A cannot insert/delete a like for B.
- `cart_items`: A sees/mutates own rows only; forged user ID and null owner/project rejected.
- `notifications`: personal rows isolated; broadcast reads allowed; non-admin cannot write broadcasts or another user's row.
- `marketplace_templates`: anonymous sees approved catalog fields only; developer can create pending own row; forged `dev_id`, private ZIP key, and delivery data access fail.
- `marketplace_purchases`: buyer/seller can read; client cannot insert or alter purchase/payment values.
- `message_attachments`: metadata is visible only to a message participant; forged uploader/message association and direct client insert/delete fail; fifth concurrent attachment loses at DB trigger/reservation.

## Storage split tests

- Anonymous: `susanoo_public_assets` SELECT succeeds; INSERT/UPDATE/DELETE fail, including anonymous Supabase Auth sessions. `project_files_private` SELECT/WRITE fails. Legacy `project_files` writes fail after C8.4 while existing legacy public URLs remain exposed during the migration window.
- User A: own `avatars/<A>/...` and `covers/<A>/...` upload succeeds; replacing/deleting own object follows policy; writing under B's prefix fails.
- Developer A: list/read/write/delete under assigned project UUID in `project_files_private` succeeds; same operations on developer B's and unassigned project fail.
- Admin: private deploy operations succeed for fixture projects.
- Client: arbitrary project deploy path fails, including forged project UUID.
- Private attachment URLs: participant receives short-lived signed URL; outsider, forged attachment ID, and expired URL cannot read. Public direct object URL does not work for private buckets.
- Public asset upload with wrong MIME, oversized file, path traversal, or malformed owner prefix fails.

## API abuse cases

- Prepare: missing/invalid/anonymous token; forged message; non-member; message authored by someone else; forged IDs; unsupported MIME and extension mismatch.
- Upload/finalize: alter client path/token/declared MIME/size; invalid magic bytes; expired reservation; metadata endpoint cannot be bypassed.
- Rate limit: send 21 prepare requests for one user in a 10-minute window, then race concurrent requests around the 20th slot; at most 20 reservations/events commit. Repeat with separate user to confirm per-user scope.
- Attachment cap: race 5 concurrent writes to one message; exactly four metadata rows maximum, with reservations included in prepare-side limit.
- Download/delete: outsider URL lookup denied; participant fetch allowed; non-member cannot delete; delete leaves queued cleanup only for exact attachment paths.
- Cleanup API: anonymous and non-admin fail; browser-supplied bucket/path ignored; batch >10 capped; malformed/unknown queued path never removed; transient Storage error increments retries; fifth failure is terminal `FAILED`; repeated success is idempotent `DONE`; no legacy unknown object is queued/deleted.
- Preview/deploy: only admins can create or read registered Vercel preview URLs through admin APIs; preview deployment request omits `target` so Vercel creates a Preview deployment; URL is stored in the RLS-closed preview registry and is not returned from public project queries. Without a preview URL, UI displays an unavailable state and does not fetch Storage HTML. Verify published site is served from Vercel after production deployment. Check Vercel Deployment Protection settings for the generated URL.
