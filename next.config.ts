import type { NextConfig } from "next";

// Optional validation output preserves the running development .next directory.
const validationDir = process.env.SUSANOO_VALIDATION_DIST_DIR;
if (validationDir && !/^\.next-validation-[a-z0-9-]+$/.test(validationDir)) {
  throw new Error("Invalid validation build directory");
}

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'",
  },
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
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
