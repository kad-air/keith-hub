/**
 * Pure Monarch MCP protocol helpers (scope guard, tool allowlist, JSON/SSE parser, tool unwrapper).
 * Zero DB or fs imports so scripts/check-money.ts exercises the real guards offline.
 */

export const MCP_URL = "https://api.monarch.com/mcp";
export const PROTECTED_RESOURCE_URL = "https://api.monarch.com/.well-known/oauth-protected-resource/mcp";
export const REQUIRED_SCOPE = "mcp:read";
export const MCP_PROTOCOL_VERSION = "2025-03-26";

export interface NormalizedMonarchTokenInput {
  clientId: string;
  clientSecret?: string;
  authMethod: "none" | "client_secret_post" | "client_secret_basic";
  tokenEndpoint: string;
  resource: string;
  scope: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: string | null;
  obtainedAt: string;
}

const ALLOWED_AUTH_METHODS = new Set(["none", "client_secret_post", "client_secret_basic"]);

/** Validate a read-only Monarch OAuth token payload uploaded from the Mac Mini. */
export function validateMonarchTokenPayload(raw: unknown): NormalizedMonarchTokenInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Token payload must be an object");
  }
  const obj = raw as Record<string, unknown>;
  const reqStr = (key: string): string => {
    const val = obj[key];
    if (typeof val !== "string" || !val.trim()) {
      throw new Error(`Missing or invalid ${key}`);
    }
    return val.trim();
  };

  const clientId = reqStr("clientId");
  const authMethodRaw = obj.authMethod == null ? "none" : String(obj.authMethod).trim();
  if (!ALLOWED_AUTH_METHODS.has(authMethodRaw)) {
    throw new Error(`Invalid authMethod: ${authMethodRaw}`);
  }
  const authMethod = authMethodRaw as NormalizedMonarchTokenInput["authMethod"];
  const clientSecret =
    typeof obj.clientSecret === "string" && obj.clientSecret.trim() ? obj.clientSecret.trim() : undefined;

  const tokenEndpoint = reqStr("tokenEndpoint");
  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(tokenEndpoint);
  } catch {
    throw new Error("tokenEndpoint must be a valid URL");
  }
  if (parsedEndpoint.protocol !== "https:" || parsedEndpoint.hostname !== "api.monarch.com") {
    throw new Error("tokenEndpoint must be https://api.monarch.com/...");
  }

  const resource = reqStr("resource");
  if (resource !== MCP_URL) {
    throw new Error(`resource must equal ${MCP_URL}`);
  }

  const scope = reqStr("scope");
  assertReadOnlyScope(scope);

  const accessToken = reqStr("accessToken");
  const refreshToken = reqStr("refreshToken");

  let expiresAt: string | null = null;
  if (obj.expiresAt != null && obj.expiresAt !== "") {
    if (typeof obj.expiresAt !== "string" || Number.isNaN(Date.parse(obj.expiresAt))) {
      throw new Error("expiresAt must be a valid ISO timestamp or null");
    }
    expiresAt = obj.expiresAt;
  }

  let obtainedAt = new Date().toISOString();
  if (obj.obtainedAt != null && obj.obtainedAt !== "") {
    if (typeof obj.obtainedAt !== "string" || Number.isNaN(Date.parse(obj.obtainedAt))) {
      throw new Error("obtainedAt must be a valid ISO timestamp");
    }
    obtainedAt = obj.obtainedAt;
  }

  return {
    clientId,
    ...(clientSecret ? { clientSecret } : {}),
    authMethod,
    tokenEndpoint: parsedEndpoint.toString(),
    resource,
    scope,
    accessToken,
    refreshToken,
    expiresAt,
    obtainedAt,
  };
}

/** keith-hub only ever calls these two read tools for live balances + sync times. */
export const HUB_READ_TOOLS = Object.freeze(new Set(["GetAccounts", "GetConnectionHealth"]));

export function assertReadOnlyScope(scope: string): void {
  if (typeof scope !== "string" || !scope.trim()) {
    throw new Error(`Invalid empty OAuth scope: ${String(scope)}`);
  }
  const disallowed = scope
    .trim()
    .split(/\s+/)
    .filter((s) => s !== REQUIRED_SCOPE);
  if (disallowed.length > 0) {
    throw new Error(`Refusing non-read-only OAuth scope(s): ${disallowed.join(", ")}`);
  }
}

export function assertReadOnlyTool(tool: string): void {
  if (typeof tool !== "string" || !HUB_READ_TOOLS.has(tool)) {
    throw new Error(`Refusing disallowed Monarch tool on keith-hub: ${String(tool)}`);
  }
}

export function parseMcpHttpResponse(
  contentType: string,
  bodyText: string,
  expectedId: number,
): unknown {
  const ct = (contentType || "").toLowerCase();
  const messages: Array<Record<string, unknown>> = [];

  if (ct.includes("text/event-stream")) {
    const blocks = bodyText.replace(/\r\n/g, "\n").split(/\n\n+/);
    for (const block of blocks) {
      const dataLines: string[] = [];
      for (const line of block.split("\n")) {
        if (!line || line.startsWith(":")) continue;
        if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
      }
      if (!dataLines.length) continue;
      const joined = dataLines.join("\n").trim();
      if (!joined || joined === "[DONE]") continue;
      messages.push(JSON.parse(joined) as Record<string, unknown>);
    }
  } else {
    const trimmed = bodyText.trim();
    if (!trimmed) throw new Error("Empty MCP HTTP response body");
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && typeof item === "object") messages.push(item as Record<string, unknown>);
      }
    } else if (parsed && typeof parsed === "object") {
      messages.push(parsed as Record<string, unknown>);
    }
  }

  const msg = messages.find((m) => m.id === expectedId);
  if (!msg) {
    throw new Error(`MCP response missing JSON-RPC message for id=${expectedId}`);
  }
  if (msg.error) {
    const err = msg.error as { code?: unknown; message?: unknown };
    throw new Error(`MCP JSON-RPC error (${String(err.code ?? "unknown")}): ${String(err.message ?? JSON.stringify(err))}`);
  }
  return msg.result;
}

export function unwrapToolResult(tool: string, mcpResult: unknown): Record<string, unknown> {
  if (!mcpResult || typeof mcpResult !== "object") {
    throw new Error(`${tool}: empty MCP tool result`);
  }
  const res = mcpResult as Record<string, unknown>;
  if (res.isError) {
    const errText = Array.isArray(res.content)
      ? res.content.map((c) => ((c as { text?: string })?.text ?? "")).join(" ").trim()
      : JSON.stringify(res);
    throw new Error(`${tool}: Monarch returned isError=true: ${errText.slice(0, 300)}`);
  }
  let text = "";
  if (Array.isArray(res.content)) {
    text = res.content
      .filter((c): c is { text: string } => Boolean(c && typeof c === "object" && typeof (c as { text?: unknown }).text === "string"))
      .map((c) => c.text)
      .join("");
  } else if (res.structuredContent && typeof res.structuredContent === "object") {
    const payload = res.structuredContent as Record<string, unknown>;
    if (payload.error) throw new Error(`${tool}: Monarch returned error: ${JSON.stringify(payload.error)}`);
    return payload;
  } else {
    throw new Error(`${tool}: unexpected MCP result.content type`);
  }
  const outer = JSON.parse(text) as Record<string, unknown>;
  const payload =
    outer && typeof outer.result === "string"
      ? (JSON.parse(outer.result) as Record<string, unknown>)
      : outer;
  if (payload && typeof payload === "object" && payload.error) {
    throw new Error(`${tool}: Monarch returned error: ${JSON.stringify(payload.error)}`);
  }
  return payload;
}
