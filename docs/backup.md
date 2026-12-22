# Backup do banco

Todo dia às 03:30 (Brasília), a ação **Supabase backup** do GitHub copia o banco, criptografa a cópia e a guarda por 30 dias.

## O que entra

- Esquema `public`: projetos, pedidos, pagamentos, conversas e o resto do site.
- Esquema `auth`: contas e logins.
- Esquema `storage`: a lista de arquivos. As imagens e anexos ficam no Storage do Supabase e **não** entram nesta cópia.

## Onde ficam

GitHub → **Actions** → **Supabase backup** → abra uma execução → **Artifacts**.

O repositório é público, então qualquer pessoa logada consegue baixar o arquivo. Ele está criptografado com AES-256, e sem a senha `BACKUP_PASSPHRASE` não dá para abrir.

**Guarde a senha também fora do GitHub**, por exemplo num gerenciador de senhas. O GitHub não deixa ler um secret depois de salvo: sem uma cópia, os backups ficam inúteis.

## Como restaurar

Precisa de `gpg` e do PostgreSQL 17 (`pg_restore`). Restaure num projeto **novo** do Supabase, nunca direto em produção. Tudo sai do próprio backup, sem depender do banco antigo, que pode nem existir mais.

O `pg_restore` separa a estrutura em duas partes. Em `pre-data` ficam as tabelas e funções. Em `post-data` ficam as chaves estrangeiras, os índices, os gatilhos e as regras de acesso. Carregando os dados entre as duas, nenhum gatilho do site roda durante a importação. As chaves estrangeiras também só passam a valer depois que todas as tabelas estão cheias.

```bash
DB="postgresql://..."   # Session pooler do projeto novo
APP="--schema=public --schema=p0c83_private --schema=p0c84_private"

# 1. Descriptografar (pede a senha)
gpg --output susanoo.dump --decrypt susanoo-AAAA-MM-DD.dump.gpg

# 2. Tabelas e funções do site, ainda sem gatilhos nem chaves estrangeiras
pg_restore --exit-on-error --no-owner --section=pre-data $APP --dbname "$DB" susanoo.dump

# 3. Contas, logins e autenticador (MFA) dos administradores, com os ids originais
pg_restore --exit-on-error --no-owner --data-only --schema=auth \
  --table=users --table=identities --table=mfa_factors --dbname "$DB" susanoo.dump

# 4. Dados do site e lista de arquivos do Storage
pg_restore --exit-on-error --no-owner --data-only $APP --dbname "$DB" susanoo.dump
pg_restore --exit-on-error --no-owner --data-only --schema=storage --table=buckets --table=objects --dbname "$DB" susanoo.dump

# 5. Chaves estrangeiras, índices, gatilhos, RLS e permissões do site
pg_restore --exit-on-error --no-owner --section=post-data $APP --dbname "$DB" susanoo.dump

# 6. Regras do Storage e o gatilho de novas contas, que moram em storage e auth
pg_restore --list susanoo.dump | grep -E "POLICY storage objects|TRIGGER auth users" > extras.list
pg_restore --exit-on-error --no-owner --use-list=extras.list --dbname "$DB" susanoo.dump
```

Depois de restaurar:

- Ligue o Realtime nas tabelas do chat e do painel:
  `alter publication supabase_realtime add table public.projects, public.tasks, public.messages, public.timeline_steps, public.notifications, public.message_attachments;`
- Confira se nenhuma tabela ficou sem RLS: `select tablename from pg_tables where schemaname = 'public' and not rowsecurity;` precisa voltar vazio.
- As imagens e anexos (o conteúdo do Storage) não estão no backup. Só a lista deles.
- Os administradores precisam entrar de novo com senha e autenticador antes de o site voltar ao ar.

**Atenção:** esta sequência ainda não foi testada de ponta a ponta. Teste-a num projeto descartável antes de precisar dela de verdade.

## Testar

Uma vez por mês, baixe o backup mais recente, descriptografe e rode o passo 2. Backup que nunca foi aberto não é backup.
