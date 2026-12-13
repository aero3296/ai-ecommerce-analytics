import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_POST_BYTES = 65_536;
const MAX_DELETE_BYTES = 1_024;
const HOST_RE = /^(localhost|127\.0\.0\.1)(?::([1-9]\d{0,4}))?$/i;

const CREATE_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created TEXT NOT NULL,
    title TEXT NOT NULL,
    start TEXT NOT NULL,
    "end" TEXT NOT NULL,
    text TEXT NOT NULL
  )
`;

const isoDateSchema = z.iso.date();

const postBodySchema = z
  .object({
    title: z.string().trim().min(1).max(80),
    start: isoDateSchema,
    end: isoDateSchema,
    text: z.string().trim().min(1).max(8000),
  })
  .strict()
  .refine((data) => data.start <= data.end);

const deleteBodySchema = z
  .object({
    id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function parseAllowedHost(
  hostHeader: string | null,
): { hostname: string; port: string | null } | null {
  if (!hostHeader) return null;
  const match = HOST_RE.exec(hostHeader.trim());
  if (!match) return null;
  const hostname = match[1].toLowerCase();
  const port = match[2] ?? null;
  if (port !== null) {
    const portNum = Number(port);
    if (portNum < 1 || portNum > 65535) return null;
  }
  return { hostname, port };
}

function validateRequestOrigin(request: Request): boolean {
  const host = parseAllowedHost(request.headers.get("host"));
  if (!host) return false;

  const secFetchSite = request.headers
    .get("sec-fetch-site")
    ?.trim()
    .toLowerCase();
  if (
    secFetchSite &&
    secFetchSite !== "same-origin" &&
    secFetchSite !== "none"
  ) {
    return false;
  }

  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    let originUrl: URL;
    try {
      originUrl = new URL(originHeader);
    } catch {
      return false;
    }
    if (originUrl.protocol !== "http:" && originUrl.protocol !== "https:") {
      return false;
    }
    if (originUrl.origin !== originHeader) {
      return false;
    }
    const defaultPort = originUrl.protocol === "https:" ? "443" : "80";
    const originPort = originUrl.port || defaultPort;
    const hostPort = host.port ?? defaultPort;
    if (
      originUrl.hostname.toLowerCase() !== host.hostname ||
      originPort !== hostPort
    ) {
      return false;
    }
  }

  return true;
}

async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<
  { ok: true; data: unknown } | { ok: false; status: number; error: string }
> {
  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return { ok: false, status: 415, error: "Unsupported media type" };
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const trimmed = contentLengthHeader.trim();
    if (!/^\d+$/.test(trimmed)) {
      return { ok: false, status: 400, error: "Invalid request" };
    }
    const declaredLength = Number(trimmed);
    if (!Number.isSafeInteger(declaredLength) || declaredLength > maxBytes) {
      return { ok: false, status: 413, error: "Payload too large" };
    }
  }

  if (!request.body) {
    return { ok: false, status: 400, error: "Invalid request" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false, status: 413, error: "Payload too large" };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  try {
    const raw = Buffer.concat(chunks, totalBytes).toString("utf8");
    return { ok: true, data: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON" };
  }
}

function getDbPaths(): { dir: string; file: string } {
  const dir = path.join(process.cwd(), ".local-data");
  const file = path.join(dir, "reports.sqlite");
  return { dir, file };
}

function assertNotSymlinkOrInvalid(
  targetPath: string,
  expectedType: "dir" | "file",
): boolean {
  const stat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
  if (!stat) return false;
  if (stat.isSymbolicLink() || (expectedType === "file" && stat.nlink !== 1)) {
    throw new Error("Symlink rejected");
  }
  if (expectedType === "dir" && !stat.isDirectory()) {
    throw new Error("Invalid database directory");
  }
  if (expectedType === "file" && !stat.isFile()) {
    throw new Error("Invalid database file");
  }
  return true;
}

function checkExistingDb(): { file: string; exists: boolean } {
  const { dir, file } = getDbPaths();
  const dirExists = assertNotSymlinkOrInvalid(dir, "dir");
  if (!dirExists) return { file, exists: false };
  const fileExists = assertNotSymlinkOrInvalid(file, "file");
  for (const suffix of ["-journal", "-wal", "-shm"])
    assertNotSymlinkOrInvalid(file + suffix, "file");
  return { file, exists: fileExists };
}

function ensureDbForWrite(): string {
  const { dir, file } = getDbPaths();
  const dirExists = assertNotSymlinkOrInvalid(dir, "dir");
  if (!dirExists) {
    try {
      fs.mkdirSync(dir, { recursive: false, mode: 0o700 });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== "EEXIST") {
        throw err;
      }
    }
    assertNotSymlinkOrInvalid(dir, "dir");
  }
  return checkExistingDb().file;
}

export async function GET(request: Request): Promise<Response> {
  if (!validateRequestOrigin(request)) {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  try {
    const { file, exists } = checkExistingDb();
    if (!exists) {
      return jsonResponse({ reports: [] }, 200);
    }

    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const reports = db
        .prepare(
          'SELECT id, created, title, start, "end", text FROM reports ORDER BY id DESC LIMIT 30',
        )
        .all();
      return jsonResponse({ reports });
    } finally {
      db.close();
    }
  } catch {
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!validateRequestOrigin(request)) {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  const bodyResult = await readJsonBody(request, MAX_POST_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status);
  }

  const parsed = postBodySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonResponse({ error: "Invalid request" }, 400);
  }

  try {
    const file = ensureDbForWrite();
    const db = new DatabaseSync(file);
    try {
      db.exec(CREATE_TABLE_SQL);
      const created = new Date().toISOString();
      const result = db
        .prepare(
          'INSERT INTO reports (created, title, start, "end", text) VALUES (?, ?, ?, ?, ?)',
        )
        .run(
          created,
          parsed.data.title,
          parsed.data.start,
          parsed.data.end,
          parsed.data.text,
        );

      return jsonResponse({ id: Number(result.lastInsertRowid) }, 201);
    } finally {
      db.close();
    }
  } catch {
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!validateRequestOrigin(request)) {
    return jsonResponse({ error: "Forbidden" }, 403);
  }

  const bodyResult = await readJsonBody(request, MAX_DELETE_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status);
  }

  const parsed = deleteBodySchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonResponse({ error: "Invalid request" }, 400);
  }

  try {
    const { file, exists } = checkExistingDb();
    if (!exists) {
      return jsonResponse({ ok: true }, 200);
    }

    const db = new DatabaseSync(file);
    try {
      db.prepare("DELETE FROM reports WHERE id = ?").run(parsed.data.id);
      return jsonResponse({ ok: true }, 200);
    } finally {
      db.close();
    }
  } catch {
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}
