import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-dynamic";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ asset: string }> },
) {
  const { asset } = await params;
  if (asset !== "duckdb-mvp.wasm" && asset !== "duckdb-browser-mvp.worker.js")
    return new Response(null, { status: 404 });
  const file = await readFile(
    join(
      process.cwd(),
      "node_modules",
      "@duckdb",
      "duckdb-wasm",
      "dist",
      asset,
    ),
  );
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": asset.endsWith(".wasm")
        ? "application/wasm"
        : "text/javascript",
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
