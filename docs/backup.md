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

Precisa de `gpg` e do PostgreSQL 17 (`pg_restore`). Restaure de preferência num projeto novo do Supabase, nunca direto em produção sem antes conferir.

```bash
# 1. Descriptografar (pede a senha)
gpg --output susanoo.dump --decrypt susanoo-AAAA-MM-DD.dump.gpg

# 2. Ver o que tem dentro
pg_restore --list susanoo.dump | less

# 3. Restaurar no banco de destino
pg_restore --no-owner --no-privileges --dbname "postgresql://..." susanoo.dump
```

Restaurar `auth` e `storage` em outro projeto pode conflitar com o que o Supabase já cria. Nesse caso, restaure só o `public` com `--schema=public` e recrie as contas.

## Testar

Uma vez por mês, baixe o backup mais recente, descriptografe e rode o passo 2. Backup que nunca foi aberto não é backup.
