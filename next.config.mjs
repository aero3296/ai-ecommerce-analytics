export default {
  outputFileTracingExcludes: { "/api/ask": ["./.env.local", "./.env*"], "/**": ["./.env.local"] },
  serverExternalPackages: ["@duckdb/duckdb-wasm"],
  devIndicators: false,
  poweredByHeader: false,
  experimental: { cpus: 2 },
}