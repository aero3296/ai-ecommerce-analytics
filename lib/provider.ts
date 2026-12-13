import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { parseEnv } from "node:util";
import { realpathSync, readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
// This local dashboard can pick up edits without copying credentials to the client.
function key() {
  if (process.env.AI_BASE_URL === "https://api.deepseek.com") {
    const path = resolve(process.cwd(), ".env.local");
    try {
      if (existsSync(path)) {
        if (realpathSync.native(path) !== path) return "";
        const file = parseEnv(readFileSync(path, "utf8"));
        if (file.AI_BASE_URL !== process.env.AI_BASE_URL) return "";
        return file.AI_API_KEY?.trim() || "";
      }
    } catch {
      return "";
    }
  }
  return process.env.AI_API_KEY?.trim() || "";
}
export const configured = (value = key()) =>
  !!(process.env.AI_MODEL?.trim() && value && process.env.AI_BASE_URL?.trim());
export function safeReason(e: unknown) {
  const status = (e as { statusCode?: number })?.statusCode;
  return status === 401 || status === 403
    ? "模型鉴权失败"
    : status === 402
      ? "模型账户余额不足"
      : status === 429
        ? "模型请求频率受限"
        : status === 400
          ? "模型参数不兼容"
          : status === 404
            ? "模型地址或名称无效"
            : "模型连接失败或超时";
}
export function connection() {
  const baseURL = process.env.AI_BASE_URL?.trim().replace(/\/+$/, "");
  const deepseek =
    baseURL === "https://api.deepseek.com" ||
    baseURL === "https://api.deepseek.com/v1";
  const apiKey = key();
  const provider = createOpenAICompatible({
    name: "merchant",
    baseURL: baseURL || "http://127.0.0.1",
    apiKey,
    // DeepSeek defaults to thinking mode. These two independent requests do not need a reasoning transcript.
    ...(deepseek
      ? {
          fetch: (url, init) =>
            fetch(url, {
              ...init,
              body: JSON.stringify({
                ...JSON.parse(String(init?.body)),
                thinking: { type: "disabled" },
              }),
            }),
        }
      : {}),
  });
  const model = provider(process.env.AI_MODEL || "offline");
  return { model, deepseek, enabled: configured(apiKey) };
}
