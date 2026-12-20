import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { authLandingTarget } from '@/lib/auth-landing';
import { createReadOnlyDevFetch } from '@/lib/dev-read-only-policy.mjs';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.warn('⚠️ Supabase credentials not configured. Check your .env.local file.');
}

const readOnlyDevelopment =
  process.env.NODE_ENV === 'development' &&
  process.env.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY === 'true';

const clientOptions = readOnlyDevelopment
  ? {
      global: {
        fetch: createReadOnlyDevFetch(fetch.bind(globalThis), () => ({
          baseUrl: typeof window === 'undefined' ? 'http://127.0.0.1:3000/' : window.location.origin,
          supabaseUrl,
          server: false,
          enabled: true,
          allowBusinessWrites: process.env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES === 'true',
        })),
      },
    }
  : undefined;

// Antes de criar o cliente, que lê e apaga os dados do login no endereço.
if (typeof window !== 'undefined') {
  const target = authLandingTarget(window.location);
  if (target) window.location.replace(target);
}

export const supabase = createClient(supabaseUrl, supabaseKey, clientOptions) as SupabaseClient;
