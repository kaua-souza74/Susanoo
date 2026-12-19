// Lighthouse CI: mede as rotas públicas principais do Susanoo em laboratório.
// Uso: npm run perf:lab  (faz o build de produção, sobe o servidor e roda as medições)
module.exports = {
  ci: {
    collect: {
      startServerCommand: "npm run start",
      startServerReadyPattern: "Ready",
      startServerReadyTimeout: 60000,
      url: [
        "http://localhost:3000/",
        "http://localhost:3000/marketplace",
        "http://localhost:3000/faq",
        "http://localhost:3000/sou-desenvolvedor",
        "http://localhost:3000/login",
      ],
      numberOfRuns: 3,
      settings: {
        preset: "desktop",
        onlyCategories: ["performance"],
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["warn", { minScore: 0.7 }],
        "largest-contentful-paint": ["warn", { maxNumericValue: 3000 }],
        "total-blocking-time": ["warn", { maxNumericValue: 400 }],
        "cumulative-layout-shift": ["warn", { maxNumericValue: 0.1 }],
      },
    },
    upload: {
      target: "filesystem",
      outputDir: "perf-reports/lighthouse",
    },
  },
};
