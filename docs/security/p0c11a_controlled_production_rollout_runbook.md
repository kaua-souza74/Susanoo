# P0-C11A — Controlled Production Rollout Runbook
> **P0-C11A.3R supersedes the earlier rollout ordering in this document.** No step below authorizes production access. Required order: retain existing recovery evidence → human-authorized Guard migration (SHA-256 `D01CE942B8F6BBFB133442392922096B94C85AD04E06CA8A0E1D581DB8A55A9E`) → verify stale-client writes blocked → synchronized core + Storage checkpoint → local restore/equality → `RECOVERY GATE PASS` → Commerce Expand → human-authorized Bridge SHA deployment → Commerce Contract → P0-C6 → P0-C7.1 → P0-C8.2 → P0-C8.3 → P0-C8.4 → P0-C8.5 → final security SHA → authorized smoke → authorized write resume. Stop at first migration error. Guard rollback is **no-reopen**: keep restrictions enabled and use a reviewed forward migration; do not drop its protections or manually restore old grants.

Status: plano e consultas read-only preparados. Nenhuma consulta foi executada em produção. Nenhuma migration, mudança de Auth/Storage, deployment ou chamada a provedor foi realizada. Este runbook permanece fora da allowlist de release e não está staged.

## Release candidate

- Branch observada: `main`
- HEAD observado: `244d3913e2861584b744a704911b51471bd47f64`
- Commit no HEAD: `244d391 chore(supabase): migrate public client to publishable key`
- Release commit: **none** — `RELEASE COMMIT REQUIRED BEFORE EXECUTION`
- Candidate staged: 108 caminhos, exatamente iguais à allowlist em `docs/security/p0c10_release_manifest.md`
- `git diff --cached --check`: PASS
- `git diff --cached --stat`: 108 files changed, 11,549 insertions(+), 6,880 deletions(-)
- Há cinco itens não staged e fora da allowlist: dois documentos P0-C8.5/P0-C9, duas migrations históricas e o preflight P0-C9. Não os adicionar ao release sem revisão.
- Não criar commit nesta fase. Uma futura autorização separada é necessária para Gate 1.

## Migration chain

Aplicar somente migrations em ordem e confirmar cada uma antes de iniciar a próxima:

1. `20260922140000_commerce_phase_1a_expand_private_deliveries.sql`
2. `20260922140100_commerce_phase_1a_contract_marketplace_rls.sql`
3. `20260927184500_p0c6_enable_rls_on_exposed_public_tables.sql`
4. `20260927190000_p0c71_message_context_xor.sql`
5. `20260927213000_p0c82_private_chat_attachments.sql`
6. `20260927214000_p0c83_attachment_pipeline_and_project_files.sql`
7. `20260927215000_p0c84_public_private_storage_split.sql`
8. `20260927220000_p0c85_isolated_preview_registry.sql`

Explicitamente fora: `.security-staging/supabase/migrations/20260920222001_current_production_snapshot.sql` e `.security-staging/supabase/migrations/20260920222002_local_test_fidelity_acl_auth_trigger.sql`.

## Fresh preflight — preparar para execução futura

Executar as consultas abaixo em modo read-only, imediatamente antes da janela. Comparar com os fatos externos fornecidos para P0-C11A. Qualquer divergência resulta em `STOP — PRODUCTION BASELINE DRIFT`. As consultas não foram executadas nesta fase.

### A. Histórico de migrations

```sql
select version, name
from supabase_migrations.schema_migrations
order by version;
```

Esperado: baseline externo confirmado `20260911211248`, `20260915184821`, `20260920222000`; as oito migrations deste plano ainda pendentes. Comparar todo o resultado com o snapshot de histórico retido, não apenas com os três números resumidos.

### B. Mensagens XOR

```sql
select
  count(*) filter (where chat_id is null and project_id is null) as neither_context,
  count(*) filter (where chat_id is not null and project_id is not null) as both_context
from public.messages;
```

Esperado: `0` / `0`.

### C. Carrinho

```sql
select count(*) as null_ownership_references
from public.cart_items
where user_id is null or project_id is null;
```

Esperado: `0`.

### D. Marketplace ZIP e status

```sql
select count(*) as legacy_zip_references
from public.marketplace_templates
where delivery_type = 'zip'
  and (zip_url ilike '%/storage/v1/object/public/project_files/marketplace_zips/%'
    or zip_url ilike '%/object/public/project_files/marketplace_zips/%'
    or zip_url like 'marketplace_zips/%');

select count(*) as legacy_zip_objects
from storage.objects
where bucket_id = 'project_files'
  and name like 'marketplace_zips/%';

select column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'marketplace_templates'
  and column_name = 'status';
```

Esperado: referências `0`, objetos `0`, default contendo `pending`.

### E. Buckets e objetos

```sql
with expected(id, expected_public) as (
  values ('avatars', true), ('chat_attachments', true),
         ('project_files', true), ('teams_media', true),
         ('marketplace-deliveries', false), ('chat_attachments_v2', false),
         ('susanoo_public_assets', true), ('project_files_private', false)
)
select e.id, e.expected_public, b.public, b.file_size_limit,
       count(o.id) as object_count
from expected e
left join storage.buckets b on b.id = e.id
left join storage.objects o on o.bucket_id = e.id
group by e.id, e.expected_public, b.public, b.file_size_limit
order by e.id;
```

Baseline esperado antes de iniciar: quatro buckets legados públicos presentes; contagens `avatars=0`, `chat_attachments=8`, `project_files=58`, `teams_media=15`; quatro buckets novos ausentes. Se algum bucket novo existir, ou configuração/contagem divergir, parar e investigar sem alterar objetos.

### F. Trigger de signup

```sql
select t.tgname, t.tgenabled, p.proname, n.nspname as function_schema,
       pg_get_triggerdef(t.oid) as trigger_definition
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace cn on cn.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
join pg_namespace n on n.oid = p.pronamespace
where cn.nspname = 'auth'
  and c.relname = 'users'
  and not t.tgisinternal
  and t.tgname = 'on_auth_user_created';
```

Esperado: habilitado, AFTER INSERT em `auth.users`, função `public.handle_new_user()`. Ausente ou diferente: stop.

### G. RLS baseline e policies

```sql
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relkind in ('r','p')
  and c.relname in (
    'profiles','projects','messages','payment_orders','cart_items','chats','likes',
    'marketplace_purchases','marketplace_templates','notifications','tasks','timeline_steps'
  )
order by c.relname;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in (
    'profiles','projects','messages','payment_orders','cart_items','chats','likes',
    'marketplace_purchases','marketplace_templates','notifications','tasks','timeline_steps'
  )
order by tablename, policyname;
```

Baseline externo: ainda sem RLS nos alvos `cart_items`, `chats`, `likes`, `marketplace_purchases`, `marketplace_templates`, `notifications`, `tasks`, `timeline_steps`; validar também que tabelas já protegidas e policies/grants continuam iguais ao snapshot retido. Qualquer drift inesperado: stop.

### H. Publicação Realtime

```sql
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
order by schemaname, tablename;
```

Baseline esperado antes do rollout: `public.messages`, `public.tasks`, sem tabela sensível inesperada. A migration P0-C6 adiciona `notifications`, `projects` e `timeline_steps` se faltarem. Depois da migration, conferir a lista final esperada: `messages`, `tasks`, `projects`, `notifications`, `timeline_steps`.

## Backup and recovery gate

**P0-C11A.2S local validation — updated 2026-10-01.** This resumed phase performed local work only. The supplied production capture was treated as read-only evidence; no remote connection was made, no `.env.local` was read, and no production credential was used. No migration was applied remotely or locally; in particular, no pending P0-C6+ migration was marked or applied.

### Original core backup and supplemental artifact integrity

- Immutable core source: `C:\Users\Olá\Desktop\SUSANOO-PRE-ROLLOUT-BACKUP`.
- Core SHA-256 files `roles.sql`, `schema.sql`, `data.sql` still match `SHA256.csv` (verified before and after the prior core restore; reverified before this local restore).
- All eight supplemental artifacts listed in `supplemental_SHA256.csv` were verified first in this phase. Every hash matched; the directory contained exactly those eight artifacts and no unlisted file.
- Original core and supplemental files were not edited. Derived copies and local logs were removed after validation.

### Core logical backup and local restore

- **Core logical backup: PASS.**
- **Core local restore: PASS.** A fresh Supabase CLI `2.118.0` local workspace used Postgres `17.6`; only its Postgres container was started. Before any backup file was copied, the container was attached exclusively to Docker network `p0c11a2s_internal` (`internal=true`) and an inbound firewall block on its dedicated port was active.
- The restore used the previously verified managed-role adapter: the derived roles file preserved `anon`, `authenticated`, and `authenticator`, omitting only the incompatible managed `supabase_admin` alteration. The original schema and data files were restored unchanged. Data loading used `session_replication_role=replica` in one transaction with `ON_ERROR_STOP=1`.
- Core aggregate counts matched the source: `auth.users=66`, `profiles=64`, `projects=15`, `messages=119`, `payment_orders=52`, `marketplace_templates=0`, `marketplace_purchases=0`, `storage.buckets=4`, `storage.objects=81`. No individual records were emitted.

### Migration history

- **Migration history captured: PASS — supplied artifact hashes verified.** `history_schema.sql` and `history_data.sql` were restored locally.
- **Migration history restore/equality: PASS.** All three ordered `version`/`name` rows matched exactly:
  - `20260911211248` — `persist_welcome_completion_per_account`
  - `20260915184821` — `restrict_payment_orders_service_role`
  - `20260920222000` — `p0c_authorization_remediation`
- No pending P0-C6+ release version appears in the restored history.

### Auth recovery

- The captured SQL contains one application `CREATE TRIGGER` on `auth.users`, and the independent trigger snapshot reports it enabled (`O`): `on_auth_user_created`, `AFTER INSERT`, row-level, invoking `public.handle_new_user()`.
- **Signup trigger restored: PASS.** Local catalog validation confirmed the trigger is enabled, fires after insert, and resolves to `public.handle_new_user()`. The function came from the original core schema backup; the trigger came from the supplemental capture. No trigger was manually invented.
- The supplied trigger CSV has no independent function-owner/ACL fields. The local restored function owner is `postgres`, from the core schema backup; this does not independently prove the production owner at supplemental capture time.

### Storage policy, configuration, and metadata recovery

- **Storage policies/config captured: PASS for the supplied policy/config artifacts.** The customization SQL contains 16 application policies on `storage.objects`, matching the policy catalog snapshot; it contains no policies on `storage.buckets`. Local catalog comparison found 16 `storage.objects` policies and 0 `storage.buckets` policies, with exact policy catalog equality.
- Four bucket configurations matched the captured IDs/names, public flags, size limits, and MIME types exactly. `storage_counts.csv`, `storage_inventory.csv`, and restored `storage.objects` agree exactly: `avatars=0`, `chat_attachments=8`, `project_files=58`, `teams_media=15`; 81 object keys matched with no observed metadata drift.
- **Storage metadata restore: PASS.** The object-key comparison did not emit object names.
- Aggregate byte size was not included in the supplied inventory artifacts. No Storage binary contents were captured or fabricated.
- **Storage object bytes: OUT OF SCOPE — FULL DR / P1.** This rollout does not move or delete existing legacy objects. Binary recovery remains a separate full-disaster-recovery activity.

### Point-in-time consistency boundary

- Local filesystem modification times for core SQL files are 2026-10-01 20:28:36–20:29:13 BRT. Supplemental artifact file times are 2026-10-01 22:01:26–22:11:37 BRT. These are local file timestamps, not asserted database transaction timestamps; the captures do not prove one shared production snapshot.
- The core backup remains its original logical recovery point. The later supplemental artifacts restore only migration history and Auth/Storage catalog/metadata; no newer business rows were merged into the core data. The restored migration history, four bucket configurations, per-bucket counts, and complete object-key inventory matched the supplied snapshots. No drift was observed in those comparisons.

### P0-C11A.2S-FINAL — ACL/ownership closure (2026-10-01)

This closure supersedes the preceding recovery blocker summary. Work was local only after the already-authorized read-only capture. No production endpoint was contacted, no `.env.local` or credential was read, no deploy or migration was performed, and no P0-C6+ migration was applied.

#### Integrity and clean restore

- Supplemental SHA-256 manifest coverage: **PASS — 13 entries cover all 13 supplemental files** (manifest excluded). Every recalculated hash matched. Core `roles.sql`, `schema.sql`, and `data.sql`: **PASS — 3/3 hashes matched**. Source captures were not edited.
- A first disposable db-only bootstrap stopped at the first real restore error: `auth.audit_log_entries.ip_address` was absent from the base Postgres bootstrap. The transaction rolled back; that target and volume were discarded. A fresh target initialized with the local Auth and Storage services completed the managed-schema bootstrap before restore. This is local bootstrap compatibility (category B), not a source migration defect.
- Fresh replay on Supabase CLI 2.118.0 / Postgres 17.6: role adapter, original schema, original data (one `session_replication_role=replica` transaction), migration history, captured Auth/Storage customizations, and derived ACL recovery all completed with `ON_ERROR_STOP=1`.
- Before any backup copy, the DB was the only running container on the dedicated Docker `internal=true` network, the generated bridge was disconnected, and inbound TCP 54332 was blocked. Auth/Storage bootstrap containers were stopped. No P0-C6+ migration ran.
- Core row counts matched: `auth.users=66`, `profiles=64`, `projects=15`, `messages=119`, `payment_orders=52`, `marketplace_templates=0`, `marketplace_purchases=0`, `storage.buckets=4`, `storage.objects=81`.

#### Production capture vs restored catalogs

The identical structural catalog queries were run against the fresh restore. Comparisons use raw ACL values and exact captured owner/flag values; none were normalized away.

- Schema ACL/ownership: **PASS — 3/3 exact**.
- Table ACL/ownership/RLS: **PASS — 3/3 exact** (`auth.users`, `storage.buckets`, `storage.objects`).
- Column ACL: **PASS — 64/64 exact**.
- Public function owner/security/ACL: **PASS — 3/3 exact**.
- Relevant default privileges: **PASS — 12/12 exact**.

The initial comparison identified two restore gaps, both repaired using a local-only derived SQL artifact based exclusively on the verified ACL CSVs:

- Storage table grants/options differed from the captured explicit relation ACLs because the local Storage bootstrap created a different raw ACL (category B: local bootstrap state). The derived grants reproduce the captured privilege and grant-option set exactly.
- The core schema dump contains no targeted function ACL statements. Local creation inherited the captured default privileges, but `handle_new_user()` and `is_admin()` have narrower per-function production ACLs (category A: missing per-object recovery statements). The derived SQL removes only the captured excess `anon`/`authenticated` execution grants; default privileges and function owners were not changed.
- Additional ACL recovery artifact required: **YES**. The validated, data-free local artifact is `.security-staging/p0c11a2s_acl_recovery.sql` (SHA-256: `0AD5A32BC75F451AC2167BE040D56E7A6E7B12096CAFF56ECFF2197CCCB3E511`). It was applied only to the disposable local restore. No source migration or original backup artifact changed.

**Critical `public.handle_new_user()` comparison:** production owner `postgres`; restored owner `postgres`. Production `SECURITY DEFINER=t`; restored `t`. Production ACL `{postgres=X/postgres,service_role=X/postgres}`; restored ACL exactly `{postgres=X/postgres,service_role=X/postgres}`. Production did **not** grant execution to `anon` or `authenticated`; the final restored function does not grant it either. Exact match: **YES**.

Other public functions also match exactly: `is_admin()` owner `postgres`, `SECURITY DEFINER=f`, ACL `{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}`; `update_marketplace_updated_at()` owner `postgres`, `SECURITY DEFINER=f`, ACL `{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}`.

#### Auth, Storage, and migration history

- Signup trigger: **PASS** — enabled `O`, `AFTER INSERT`, row-level, calls `public.handle_new_user()`; function owner/security values are independently covered above.
- Storage policies: **PASS — 16/16 exact**. Bucket configuration: **PASS — 4/4 exact**. Object counts: **PASS — all four buckets exact** (`avatars=0`, `chat_attachments=8`, `project_files=58`, `teams_media=15`).
- The psql-exported CSVs contain row-count footer lines; one `storage_policies.csv` row has the comma-separated role array `{anon,authenticated}` unquoted, which shifts columns under a generic CSV parser. Integrity hashes passed; the source CSVs were left untouched. The validation parser excluded only verified `(N rows)` footers and reconstructed that one array field from its adjacent CSV cells; all 16 parsed policies then matched exactly.
- Migration history: **PASS — the three captured version/name rows match exactly**; no P0-C6+ version is present.
- `storage_inventory.csv` contains 81 valid keys plus its `(81 rows)` psql footer. The restored `storage.objects` has 81 keys. After excluding that non-data footer, the sets still differ: one local-only and one capture-only key, both in `chat_attachments`; names were suppressed. The captured per-bucket counts sum to 81 and match the restored counts, but do not resolve this key replacement.
- Core dump and supplemental inventory have different local file capture times. The key-set drift is therefore an unresolved snapshot-consistency/evidence mismatch (category E: ambiguous); the available inventory lacks enough row metadata to safely reconcile it. No object rows or bytes were fabricated or merged. Storage binary bytes remain **FULL DR / P1 — OUT OF SCOPE**.

#### Final recovery gate and cleanup

- ACL/ownership recovery itself: **PASS** after the derived local replay. Overall recovery requirements are not all met because Storage inventory equality is **FAIL**.
- Required gate: **RECOVERY GATE FAIL — ACL/OWNERSHIP RECOVERY INCOMPLETE**. The phrase is retained as the required fail option; the remaining evidence gap is the Storage object-key snapshot mismatch, not an unresolved ACL mismatch.
- P0-C11A blockers remaining: obtain a consistent authorized Storage inventory/recovery point before claiming recovery verified; establish and prove the selective write freeze; prepare/review the intermediate Bridge Publisher SHA. No production contact is authorized or planned in this phase.
- Cleanup: **PASS** — disposable containers and volume, generated bridge and internal network, temporary firewall rule, restore directory, data wrapper, copied SQL, CLI secrets, and logs were removed. The existing `.security-staging` Supabase project was left intact. Immutable core/supplemental evidence and the data-free ACL recovery SQL were preserved.
- Git safety: **PASS** — 108 staged paths equal the P0-C10.1 allowlist exactly (no missing/extra paths); `git diff --cached --check` and `git diff --check` pass. No `.env`, backup, or dump path is staged; the staged diff scan found zero credential-pattern matches. This runbook remains unstaged; `.security-staging` is ignored, and the derived ACL SQL is not staged.
## Write freeze

Fluxos afetados: publicação/entrega do marketplace; upload de anexos do chat; gravação de arquivos/deploys de projeto; writes de mensagens enquanto grants/policies mudam.

**Mecanismo no app: NO — não encontrei feature flag ou controle de manutenção para pausar seletivamente esses writes.** Não inventar toggle. Antes da janela, o operador precisa escolher, provar e comunicar um mecanismo operacional que pause esses fluxos sem desligar o site inteiro. Se não conseguir provar o freeze e sua reversão, não iniciar migrations.

## Execution checkpoints

O formato de checkpoints solicitado (aplicar as oito migrations e depois deployar a aplicação) conflita com a instrução explícita no cabeçalho da migration Commerce Contract: “Apply only after the new publisher is deployed and Migration A is present.”

A aplicação candidata atual não é um artefato intermediário do publisher: ela também introduz fluxos que dependem de C8.x. Não existe feature flag de manutenção no código verificada nesta revisão. Não contornar a dependência nem afirmar que existe um SHA intermediário testado.

Sequência segura a preparar antes de P0-C11B:

- **A — Preflight:** repetir A–H read-only; divergência interrompe.
- **B — Freeze:** confirmar o mecanismo operacional de pausa seletiva e obter autorização humana Gate 2.
- **C1 — Commerce Expand:** aplicar somente migration 1; confirmar bucket privado e policies.
- **C2 — Publisher bridge:** ainda precisa ser preparado/testado e receber um commit/SHA revisado compatível com o schema pré-C8. Este artefato não existe no changeset atual. Deploy somente após Gate 4 separado.
- **C3 — Commerce Contract:** repetir guards de ZIP/carrinho/status; aplicar migration 2 somente depois de C2 e confirmar constraints, RLS e grants.
- **C4 — Security schema:** aplicar migrations 3–8 sequencialmente, uma por vez, parando no primeiro erro.
- **D — Final application:** deploy do commit/SHA final revisado somente depois de C4.
- **E — Smoke:** executar o plano abaixo com contas descartáveis e autorização explícita Gate 3/4.
- **F — Observe:** manter alta atenção por 60 minutos após smoke; propor 24h de monitoramento elevado. Ajustar duração com a pessoa on-call; esses períodos são recomendação operacional, não configuração já existente.
- **G — Restore writes:** somente depois de smoke e observação sem abort conditions, com autorização Gate 5.

A dependência C2 sem artifact e mecanismo de freeze validado deixa o plano de execução incompleto nesta fase.

## Migration stop matrix

| Migration | Sinal de sucesso | Stop condition | Consideração de recovery |
|---|---|---|---|
| Commerce Expand | `marketplace-deliveries` privado, 100 MiB e três policies de vendedor | Bucket público ou configuração diferente; erro DDL/policy | Parar; preservar mensagem/estado do erro; não continuar à Contract |
| Commerce Contract | Guards limpos; marketplace RLS/policies/grants aplicados; cart refs NOT NULL | ZIP legacy, cart NULL, default status inválido, Expand ausente, erro de constraint | Não bypass; inspecionar somente leitura e preparar correção futura autorizada |
| P0-C6 | RLS/grants/policies e índices previstos; publicação inclui as três tabelas faltantes; messages INSERT não concede `file_url`/`file_type`, UPDATE apenas `content` | Schema/policy inesperada, erro de índice/publication/grant ou exposição inesperada | Parar; observar locks/efeitos parciais; correção forward somente revisada/autorizada |
| P0-C7.1 | `messages_exactly_one_context_p0c71` validada; policies P0-C7.1 instaladas | Guard/validação XOR falha | Não alterar/excluir mensagens manualmente; preservar erro e interromper |
| P0-C8.2 | Bucket privado `chat_attachments_v2`, `message_attachments`, rate events e trigger de limite | Bucket/schema/configuração incompatível ou falha de RLS | Parar; não migrar os oito objetos legados aqui |
| P0-C8.3 | Reservas/cleanup e políticas privadas aplicadas; helper paths sem ambiguidade | Grants inesperados, helper/policy falha ou colisão de objetos | Parar; sem chamada manual a Storage |
| P0-C8.4 | `susanoo_public_assets` e `project_files_private` conforme config; writes legados congelados; fila válida | Retry acima do limite, config/bucket drift, grants/policies inesperadas | Não mover/excluir os 8/58/15 objetos legados; forward fix revisado |
| P0-C8.5 | Registry privado, RLS habilitada, acesso só pelos caminhos admin/server | Public read/write ou coluna URL exposta | Parar; não invocar Vercel |

Em qualquer migration failure: stop no primeiro erro; não pular, não marcar manualmente como aplicada, não continuar, não improvisar SQL remoto. Guardar output integral sem remover contexto operacional necessário. Consultar o responsável pelo banco antes de qualquer recuperação.

Não se presume atomicidade/rollback automático. Depois de falha, primeiro determinar read-only quais migrations foram registradas e quais efeitos parciais existem; não repetir a migration às cegas.

## Application deployment and compatibility

O futuro deployment precisa ser amarrado a um commit imutável; SHA atual de HEAD não é o release SHA porque existem 108 caminhos staged.

O app antigo **não é compatível** com todas as restrições pós-migration:

- O chat antigo envia `file_url` e `file_type` no INSERT de `messages`; P0-C6 concede INSERT apenas para `project_id`, `chat_id`, `user_id`, `content`, `sender_name`.
- O publisher antigo grava capas/ZIPs sob `project_files`, inclusive `marketplace_zips`; C8.4 congela writes legados e Commerce Contract rejeita referências/objetos ZIP legados.
- A tela antiga de deploy lista, baixa, envia e remove em `project_files`; C8.4 muda os writes para `project_files_private` e remove writes antigos.

Não fazer rollback automático do Vercel para o app antigo depois dessas restrições sem demonstrar compatibilidade; manter flows afetados pausados até uma versão compatível ser validada. O app final depende do schema/buckets C8.x, portanto deve ir após essas migrations.

## Production smoke tests (não executar agora)

Em P0-C11B, com autorização explícita para contas descartáveis:

- signup com metadata `role=admin` forjada permanece não-admin;
- CLIENT_A não atualiza `profiles.role`;
- CLIENT_A não lê projeto de CLIENT_B;
- mensagem com sender/context forjado é bloqueada;
- anon não lê `payment_orders`;
- usuário não autorizado não lê Storage privado;
- anexo autorizado percorre prepare/upload/finalize/download;
- aprovação de template por não-admin bloqueada e por admin autorizada;
- subscriptions Realtime em `messages`, `tasks`, `projects`, `notifications`, `timeline_steps` funcionam sem leitura indevida.

Se teste precisar criar dado, usar fixture descartável e lifecycle de limpeza autorizado; nenhum smoke executado nesta fase.

## Observability window

Alta atenção por 60 minutos após o smoke inicial; monitoramento elevado por 24 horas como recomendação. Observar Postgres errors e SQLSTATE `42501`, falhas Auth/signup/perfil, Storage 401/403, finalize, signed URL 404/500, cleanup, subscriptions Realtime, moderação, checkout/pagamentos e exceptions Next.js. Diferenciar denies 403/42501 esperados de falhas de usuários legítimos.

## Automatic stop / abort conditions

- qualquer migration falha ou drift do baseline;
- trigger Auth/signup ou criação de perfil falha;
- 403/42501 amplo para usuários legítimos;
- dado privado se torna anon-readable;
- objeto privado acessível publicamente;
- checkout/payment_orders regressa;
- pipeline de anexos falha sistemicamente;
- spike material de 5xx;
- falha crítica de Realtime.

Em qualquer condição: manter freeze nos fluxos afetados, parar a sequência, guardar evidências e deliberar recovery. Não continuar rollout.

## Recovery strategy

Sem rollback automático. Para migration já aplicada, preferir migration forward corrigida, depois de análise e autorização. Restore de banco é decisão operacional de último recurso, após confirmar escopo e janela. Reverter deployment Vercel para versão anterior somente se o banco ainda suportar aquela versão; neste rollout, chat antigo e writes em `project_files` são incompatíveis com os grants/policies novos.

## Deferred items

- **P1 LEGACY STORAGE MIGRATION:** inventário, propriedade, migração/desclassificação dos objetos; não migrar/excluir agora `avatars`, `chat_attachments`, `project_files`, `teams_media`.
- **P1 hardening:** `public.update_marketplace_updated_at()` search_path; fora deste rollout.
- Nenhuma chamada real à Vercel, Mercado Pago ou Cloudflare/DNS.

## Human authorization gates

P0-C11B não começa automaticamente. Exigir autorizações separadas para:

1. criar/finalizar commit do release;
2. iniciar o write freeze;
3. aplicar migrations em produção;
4. deployar a aplicação;
5. restaurar writes após smoke.

Nenhum desses gates foi executado ou autorizado por este runbook.

## Blockers before P0-C11B

- `RELEASE COMMIT REQUIRED BEFORE EXECUTION`; o commit precisa identificar e imutabilizar exatamente os 108 caminhos revisados.
- mecanismo operacional de write freeze seletivo ainda não escolhido/provado; não há feature flag de manutenção no app.
- não há SHA intermediário testado do publisher requerido antes de Commerce Contract; preparar ou revisar uma estratégia compatível antes da execução.
- restore drill falhou na primeira etapa por incompatibilidade da role reservada `supabase_admin` no ambiente Supabase local; preparar e provar um procedimento local compatível sem alterar os dumps.
- backup não inclui arquivo dos conteúdos binários do Storage (81 referências de objetos constam nos metadados); confirmar e testar a cobertura desses bytes se estiverem no escopo de recuperação.
- deployment Vercel atual ainda não foi confirmado nesta fase.
- autorizações Gates 1–5 são separadas e ainda pendentes.

## Decision

P0-C11A FAIL — EXECUTION PLAN INCOMPLETE

No production actions were performed.

P0-C11A COMPLETE — PRODUCTION UNTOUCHED

## P0-C11A.3R — stale-client Guard, Bridge and synchronized checkpoint update (2026-10-02)

This update supersedes the old pre-Bridge ordering above. It is a planning artifact only: no production query, migration, deployment, Vercel/Mercado Pago call, or write-freeze change was performed.

### Revised order and gates

1. Retain existing P0-C11A.2S core recovery evidence.
2. Review candidate `20260922135900_p0c11_pre_rollout_stale_client_containment.sql`, SHA-256 `D01CE942B8F6BBFB133442392922096B94C85AD04E06CA8A0E1D581DB8A55A9E`, and its no-reopen rollback strategy. Obtain separate human authorization to apply Guard.
3. Apply Guard as a versioned migration; stop on first error. Verify direct legacy stale-client Storage/PostgREST writes are denied and safe compatible behavior/read access remains.
4. Only after Guard verification, capture synchronized core database + Storage inventory. Restore and compare locally; `RECOVERY GATE PASS` is required.
5. Apply Commerce Expand.
6. Deploy a reviewed immutable Bridge SHA with `SUSANOO_SECURITY_WRITE_FREEZE=1` initially; unfreeze only through its own authorized rollout operation after checks.
7. Apply Commerce Contract, then P0-C6, P0-C7.1, P0-C8.2, P0-C8.3, P0-C8.4, and P0-C8.5 sequentially; stop on first error.
8. Deploy final security SHA, perform authorized smoke, observe, then resume writes with separate human authorization.

### Guard design and rollback

The Guard is a small, non-destructive, versioned containment layer. It freezes authenticated writes to legacy `project_files` and `chat_attachments`, blocks legacy marketplace ZIP refs and direct approval/owner/path escalation, removes client DELETE on templates, blocks direct client project deployment fields and chat participants changes, enforces message-context XOR, and supplies a caller-scoped temporary DM leave RPC for pre-C7.1 Bridge. It changes no application rows or Storage objects. C8.2/C8.4 and Commerce Contract supersede the long-lived restrictions; C7.1 supersedes the temporary leave RPC.

Rollback must not re-enable unsafe direct writes. If rollout pauses after Guard, leave it enabled and pause the incompatible app flows; resolve through a separately reviewed forward migration. Do not improvise remote SQL or migration repair.

### Local evidence and limitations

Guard-only baseline was replayed locally before Guard; direct authenticated legacy writes succeeded. Guard + Expand were replayed locally; stale API operations were denied and compatible operations remained allowed. Bridge Freeze ON and OFF tests, local network-guard tests, typegen, TypeScript and production build passed under outbound network guard. The Bridge was not committed or deployed. No Contract/P0-C6+ was applied in this local candidate database. Previously supplied 2026-09-27 read-only preflight stated there were zero marketplace legacy ZIP references/objects; production was not contacted to refresh that evidence.

Review artifacts are in `.security-staging/p0c11a3r-review/docs/security/`. The Bridge worktree is isolated and uncommitted. The main index remains the reviewed 108-path candidate and must not absorb Guard/Bridge artifacts.

