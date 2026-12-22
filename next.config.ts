import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Optional validation output preserves the running development .next directory.
const validationDir = process.env.SUSANOO_VALIDATION_DIST_DIR;
if (validationDir && !/^\.next-validation-[a-z0-9-]+$/.test(validationDir)) {
  throw new Error("Invalid validation build directory");
}

const isDevelopment = process.env.NODE_ENV === "development";
const mercadoPago = "https://*.mercadopago.com https://*.mercadopago.com.br https://*.mercadolibre.com https://*.mercadolivre.com.br https://*.mlstatic.com";

// Política completa em teste: o navegador só avisa em /api/csp-report, sem bloquear.
// Depois de alguns dias sem aviso legítimo nos logs, passe-a para Content-Security-Policy.
const candidatePolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ""} ${mercadoPago} https://challenges.cloudflare.com https://va.vercel-scripts.com https://vercel.live`,
  `style-src 'self' 'unsafe-inline' ${mercadoPago}`,
  `font-src 'self' data: ${mercadoPago}`,
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https://*.supabase.co",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co ${mercadoPago} https://viacep.com.br https://*.ingest.us.sentry.io https://vitals.vercel-insights.com https://vercel.live${isDevelopment ? " ws:" : ""}`,
  `frame-src 'self' blob: ${mercadoPago} https://challenges.cloudflare.com https://vercel.live`,
  "worker-src 'self' blob:",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "report-uri /api/csp-report",
].join("; ");

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'",
  },
  { key: "Content-Security-Policy-Report-Only", value: candidatePolicy },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  ...(validationDir
    ? {
        distDir: validationDir,
        typescript: { tsconfigPath: "tsconfig.validation.json" },
      }
    : {}),
  // Capas do catálogo ficam no Storage público do Supabase.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

// Sem token do Sentry: nada de envio de source maps nem telemetria no build.
export default withSentryConfig(nextConfig, { silent: true, telemetry: false, sourcemaps: { disable: true } });
