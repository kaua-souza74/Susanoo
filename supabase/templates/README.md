# E-mails de acesso

O Supabase não lê estes arquivos sozinho. Cole cada um em **Authentication > Emails > Templates**.

| Modelo no Supabase | Assunto | Arquivo |
|---|---|---|
| Confirm signup | Seu código de confirmação da Susanoo | `confirm-signup.html` |
| Magic Link | Seu código para entrar na Susanoo | `magic-link.html` |
| Reset Password | Crie uma nova senha na Susanoo | `reset-password.html` |

As telas pedem 6 dígitos: em **Authentication > Sign In / Providers > Email**, o tamanho do código (Email OTP length) precisa ser 6.
