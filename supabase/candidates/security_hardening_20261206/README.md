# SUSANOO security follow-up — 2026-12-06

This packet contains guarded Supabase SQL candidates. Neither has been applied to Production.

## Supabase finding

The Security Advisor reports `public.update_marketplace_updated_at()` with a mutable `search_path`. Live catalog inspection confirms it is an invoker trigger function attached to `marketplace_templates`; its body only assigns `NEW.updated_at`. The SQL file pins its `search_path` to the empty path and verifies the trigger before and after the change.

The four authenticated `SECURITY DEFINER` RPC warnings were reviewed in the live definitions. They are intentional app endpoints, each has a pinned empty `search_path`, and each checks the caller through `auth.uid()` or performs a scoped authorization lookup. Do not revoke them without replacing the app flow.

Five `RLS Enabled No Policy` notices are service-only internal tables. Live privilege checks show `anon` and `authenticated` have no table privileges on them; RLS is enabled as an additional barrier.

Live inspection also found that `anon` has table-level `SELECT` on all 19 columns of `public.projects`. RLS limits rows to gallery entries, but it does not hide individual columns. This exposes operational fields such as `client_id`, deployment environment/status, manual progress, and timeline flags for those public rows. Candidate `02_limit_anon_projects_columns.sql` removes the anonymous table grant, clears prior anonymous column grants, and grants only the fields needed for the public showcase and public developer portfolio. Authenticated users retain their existing table-level read. The app queries were narrowed to match this allowlist, and the public developer portfolio query now explicitly filters to `show_in_gallery = true`.

The project-column candidate has preflight checks for RLS, the expected public SELECT policy, grant scope, and all required columns. Apply it only after confirming the dashboard project reference and database target. Then re-run the postflight and anon/authenticated read simulations before considering it complete.

The remaining `Leaked Password Protection Disabled` notice is an Auth dashboard setting, not SQL. Supabase documents it under Authentication settings and notes that the feature requires Pro or above: https://supabase.com/docs/guides/auth/password-security.

## Website findings

- The 2026-11-26 PDF is an automated low-exposure report, not a penetration test. It found no credential values or critical issue.
- The report's `206` results for `/.env`, `composer.json`, `package.json`, `robots.txt`, `sitemap.xml`, and `security.txt` are range responses for the same 404 HTML body: a one-byte request returned `Content-Range: bytes 0-0/14141`. The current HEAD response is 404. `phpinfo.php` returns 403.
- The current homepage response has HSTS (`max-age=63072000`) but lacks CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, and Permissions-Policy.
- `next.config.ts` now defines those headers. The CSP is intentionally narrow (`base-uri`, `object-src`, and `frame-ancestors` only); a full `default-src`/`script-src` policy needs a reviewed allowlist for Supabase, Mercado Pago, and other app integrations.
- No `security.txt` contact was invented. Add one after choosing an address or page that someone actively monitors.

No production database changes, dashboard setting changes, or Vercel deployment were made during this review.
