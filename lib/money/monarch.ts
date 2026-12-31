/**
 * Server-side Monarch OAuth 2.0 (DCR + PKCE S256, `mcp:read` only) and Streamable HTTP MCP client.
 * State lives in the hub's SQLite `kv` table. Never stores raw Monarch ids outside memory during fetch.
 */
import crypto from "node:crypto";
import { getDb } from "@/lib/db";
import {
  buildLiveOverlay,
  type RawMonarchAccount,
  type RawMonarchConnection,
} from "./liveMerge.ts";
import {
  MCP_PROTOCOL_VERSION,
  MCP_URL,
  PROTECTED_RESOURCE_URL,
  REQUIRED_SCOPE,
  assertReadOnlyScope,
  assertReadOnlyTool,
  parseMcpHttpResponse,
  unwrapToolResult,
  validateMonarchTokenPayload,
} from "./monarchPure.ts";
import type { LiveMonarchOverlay, MonarchConnectionStatus, MoneyReadModel } from "./types.ts";

const KV_CLIENT = "monarch_oauth_client";
const KV_TOKENS = "monarch_oauth_tokens";
const KV_PENDING = "monarch_oauth_pending";
const LIVE_CACHE_MS = 5 * 60 * 1000;
const REFRESH_SKEW_MS = 120_000;
const PENDING_TTL_MS = 10 * 60 * 1000;
const HTTP_TIMEOUT_MS = 20_000;

interface OAuthClientRecord {
  redirectUri: string;
  clientId: string;
  clientSecret?: string;
  authMethod: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  resource: string;
  resourceIndicatorsSupported: boolean;
}

interface OAuthTokenRecord {
  clientId: string;
  clientSecret?: string;
  authMethod: string;
  tokenEndpoint: string;
  resource: string;
  scope: string;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  obtainedAt: string;
}

interface PendingOAuth {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  createdAt: number;
}

let liveCache: { asOfHash: string; overlay: LiveMonarchOverlay; until: number } | null = null;

function base64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function getKv<T>(key: string): T | null {
  const row = getDb().prepare(`SELECT value FROM kv WHERE key = ?`).get(key) as { value: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

function setKv(key: string, value: unknown): void {
  getDb()
    .prepare(`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(key, JSON.stringify(value));
}

function delKv(key: string): void {
  getDb().prepare(`DELETE FROM kv WHERE key = ?`).run(key);
}

async function discoverOAuth() {
  const prRes = await fetch(PROTECTED_RESOURCE_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  if (!prRes.ok) throw new Error(`OAuth discovery failed: HTTP ${prRes.status}`);
  const pr = (await prRes.json()) as { resource?: string; authorization_servers?: string[] };
  const authServer = pr.authorization_servers?.[0];
  if (!authServer) throw new Error("OAuth metadata missing authorization_servers[0]");

  const asRes = await fetch(`${authServer.replace(/\/+$/, "")}/.well-known/oauth-authorization-server`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  if (!asRes.ok) throw new Error(`OAuth auth-server discovery failed: HTTP ${asRes.status}`);
  const asMeta = (await asRes.json()) as {
    authorization_endpoint?: string;
    token_endpoint?: string;
    registration_endpoint?: string;
    resource_indicators_supported?: boolean;
  };
  if (!asMeta.authorization_endpoint || !asMeta.token_endpoint || !asMeta.registration_endpoint) {
    throw new Error("OAuth auth-server metadata missing required endpoints");
  }
  return {
    resource: pr.resource || MCP_URL,
    authorizationEndpoint: asMeta.authorization_endpoint,
    tokenEndpoint: asMeta.token_endpoint,
    registrationEndpoint: asMeta.registration_endpoint,
    resourceIndicatorsSupported: Boolean(asMeta.resource_indicators_supported),
  };
}

function tokenHeaders(meta: { clientId: string; clientSecret?: string; authMethod: string }): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (meta.clientSecret && meta.authMethod === "client_secret_basic") {
    headers.Authorization = `Basic ${Buffer.from(`${meta.clientId}:${meta.clientSecret}`, "utf8").toString("base64")}`;
  }
  return headers;
}

function appendClientAuth(
  params: URLSearchParams,
  meta: { clientId: string; clientSecret?: string; authMethod: string },
): void {
  if (meta.clientSecret && meta.authMethod === "client_secret_basic") return;
  params.set("client_id", meta.clientId);
  if (meta.clientSecret) params.set("client_secret", meta.clientSecret);
}

export async function startMonarchOAuth(redirectUri: string): Promise<string> {
  let client = getKv<OAuthClientRecord>(KV_CLIENT);
  if (!client || client.redirectUri !== redirectUri) {
    const meta = await discoverOAuth();
    const dcrRes = await fetch(meta.registrationEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_name: "keith-hub",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: REQUIRED_SCOPE,
      }),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const dcrText = await dcrRes.text();
    if (!dcrRes.ok) throw new Error(`OAuth DCR failed: HTTP ${dcrRes.status} ${dcrText.slice(0, 200)}`);
    const reg = JSON.parse(dcrText) as {
      client_id?: string;
      client_secret?: string;
      token_endpoint_auth_method?: string;
    };
    if (!reg.client_id) throw new Error("OAuth DCR response missing client_id");
    client = {
      redirectUri,
      clientId: reg.client_id,
      ...(reg.client_secret ? { clientSecret: reg.client_secret } : {}),
      authMethod: reg.token_endpoint_auth_method || (reg.client_secret ? "client_secret_post" : "none"),
      authorizationEndpoint: meta.authorizationEndpoint,
      tokenEndpoint: meta.tokenEndpoint,
      resource: meta.resource,
      resourceIndicatorsSupported: meta.resourceIndicatorsSupported,
    };
    setKv(KV_CLIENT, client);
  }

  const state = crypto.randomBytes(16).toString("hex");
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash("sha256").update(codeVerifier).digest());
  const pending: PendingOAuth = { state, codeVerifier, redirectUri, createdAt: Date.now() };
  setKv(KV_PENDING, pending);

  const authUrl = new URL(client.authorizationEndpoint);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", client.clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", REQUIRED_SCOPE);
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  if (client.resourceIndicatorsSupported) {
    authUrl.searchParams.set("resource", client.resource);
  }
  return authUrl.toString();
}

export async function finishMonarchOAuth(code: string, state: string): Promise<void> {
  const pending = getKv<PendingOAuth>(KV_PENDING);
  const client = getKv<OAuthClientRecord>(KV_CLIENT);
  delKv(KV_PENDING);
  if (!pending || !client) throw new Error("No pending Monarch OAuth session");
  if (Date.now() - pending.createdAt > PENDING_TTL_MS) throw new Error("Monarch OAuth session expired");
  if (pending.state !== state) throw new Error("Monarch OAuth state mismatch");

  const params = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: pending.redirectUri,
    code_verifier: pending.codeVerifier,
  });
  if (client.resourceIndicatorsSupported) params.set("resource", client.resource);
  appendClientAuth(params, client);

  const res = await fetch(client.tokenEndpoint, {
    method: "POST",
    headers: tokenHeaders(client),
    body: params.toString(),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Token exchange failed: HTTP ${res.status} ${text.slice(0, 200)}`);
  const body = JSON.parse(text) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!body.access_token) throw new Error("Token exchange missing access_token");
  const scope = body.scope?.trim() || REQUIRED_SCOPE;
  assertReadOnlyScope(scope);

  const now = Date.now();
  const record: OAuthTokenRecord = {
    clientId: client.clientId,
    ...(client.clientSecret ? { clientSecret: client.clientSecret } : {}),
    authMethod: client.authMethod,
    tokenEndpoint: client.tokenEndpoint,
    resource: client.resource,
    scope,
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: typeof body.expires_in === "number" ? new Date(now + body.expires_in * 1000).toISOString() : null,
    obtainedAt: new Date(now).toISOString(),
  };
  setKv(KV_TOKENS, record);
  liveCache = null;
}

export function importMonarchToken(raw: unknown): MonarchConnectionStatus {
  const validated = validateMonarchTokenPayload(raw);
  const record: OAuthTokenRecord = {
    clientId: validated.clientId,
    ...(validated.clientSecret ? { clientSecret: validated.clientSecret } : {}),
    authMethod: validated.authMethod,
    tokenEndpoint: validated.tokenEndpoint,
    resource: validated.resource,
    scope: validated.scope,
    accessToken: validated.accessToken,
    refreshToken: validated.refreshToken,
    expiresAt: validated.expiresAt,
    obtainedAt: validated.obtainedAt,
  };
  setKv(KV_TOKENS, record);
  delKv(KV_PENDING);
  liveCache = null;
  return getMonarchConnectionStatus();
}

export function disconnectMonarch(): void {
  delKv(KV_TOKENS);
  delKv(KV_PENDING);
  liveCache = null;
}

export function getMonarchConnectionStatus(): MonarchConnectionStatus {
  const tokens = getKv<OAuthTokenRecord>(KV_TOKENS);
  if (!tokens?.accessToken) {
    return {
      connected: false,
      scope: null,
      expiresAt: null,
      obtainedAt: null,
      hasRefreshToken: false,
    };
  }
  return {
    connected: true,
    scope: tokens.scope,
    expiresAt: tokens.expiresAt,
    obtainedAt: tokens.obtainedAt,
    hasRefreshToken: Boolean(tokens.refreshToken),
  };
}

class AuthReconnectError extends Error {}

async function refreshTokens(tokens: OAuthTokenRecord): Promise<OAuthTokenRecord> {
  if (!tokens.refreshToken) throw new AuthReconnectError("No refresh token stored; reconnect Monarch");
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
    resource: tokens.resource,
  });
  appendClientAuth(params, tokens);

  const res = await fetch(tokens.tokenEndpoint, {
    method: "POST",
    headers: tokenHeaders(tokens),
    body: params.toString(),
    signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
  });
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      throw new AuthReconnectError(`Monarch token refresh rejected (HTTP ${res.status}); reconnect Monarch`);
    }
    throw new Error(`Monarch token refresh failed: HTTP ${res.status}`);
  }
  const body = JSON.parse(text) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!body.access_token) throw new Error("Token refresh missing access_token");
  if (body.scope?.trim()) assertReadOnlyScope(body.scope);
  const now = Date.now();
  const updated: OAuthTokenRecord = {
    ...tokens,
    accessToken: body.access_token,
    refreshToken: body.refresh_token || tokens.refreshToken,
    scope: body.scope?.trim() || tokens.scope,
    expiresAt: typeof body.expires_in === "number" ? new Date(now + body.expires_in * 1000).toISOString() : tokens.expiresAt,
    obtainedAt: new Date(now).toISOString(),
  };
  setKv(KV_TOKENS, updated);
  return updated;
}

async function runMcpCalls(tokensStart: OAuthTokenRecord) {
  let tokens = tokensStart;
  assertReadOnlyScope(tokens.scope);
  const expMs = tokens.expiresAt ? Date.parse(tokens.expiresAt) : Infinity;
  if (Number.isFinite(expMs) && expMs - Date.now() < REFRESH_SKEW_MS) {
    tokens = await refreshTokens(tokens);
  }

  let sessionId: string | null = null;
  let nextId = 1;

  const send = async (method: string, params: Record<string, unknown>, notification = false, retried = false): Promise<unknown> => {
    const id = notification ? undefined : nextId++;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${tokens.accessToken}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": MCP_PROTOCOL_VERSION,
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;

    const res = await fetch(MCP_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(notification ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id, method, params }),
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const newSid = res.headers.get("mcp-session-id");
    if (newSid) sessionId = newSid;

    if (res.status === 401 && !retried) {
      tokens = await refreshTokens(tokens);
      return send(method, params, notification, true);
    }
    if (res.status === 401) throw new AuthReconnectError("Monarch rejected token; reconnect Monarch");

    const text = await res.text();
    if (!res.ok) throw new Error(`Monarch MCP ${method} HTTP ${res.status}`);
    if (notification || res.status === 202 || !text.trim()) return null;
    return parseMcpHttpResponse(res.headers.get("content-type") || "application/json", text, id!);
  };

  await send("initialize", {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "keith-hub", version: "1.0.0" },
  });
  await send("notifications/initialized", {}, true);

  const callTool = async (tool: string, args: Record<string, unknown>) => {
    assertReadOnlyTool(tool);
    const result = await send("tools/call", { name: tool, arguments: args });
    return unwrapToolResult(tool, result);
  };

  const [cardsRes, loansRes, healthRes] = await Promise.all([
    callTool("GetAccounts", { intent: "debt_management" }),
    callTool("GetAccounts", { intent: "debt_management", account_types: ["Loans"] }),
    callTool("GetConnectionHealth", { intent: "net_worth_tracking", limit: 50 }),
  ]);

  return {
    cardsAccounts: (Array.isArray(cardsRes.accounts) ? cardsRes.accounts : []) as RawMonarchAccount[],
    loansAccounts: (Array.isArray(loansRes.accounts) ? loansRes.accounts : []) as RawMonarchAccount[],
    connections: (Array.isArray(healthRes.connections) ? healthRes.connections : []) as RawMonarchConnection[],
  };
}

export async function fetchLiveMonarch(
  model: MoneyReadModel | null,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<LiveMonarchOverlay> {
  const tokens = getKv<OAuthTokenRecord>(KV_TOKENS);
  if (!tokens?.accessToken) {
    return { connected: false };
  }
  if (!model) {
    return { connected: true, error: "No money forecast has been pushed yet" };
  }

  const cacheKey = `${model.as_of}|${model.generated}`;
  if (!fresh && liveCache && liveCache.asOfHash === cacheKey && liveCache.until > Date.now()) {
    return { ...liveCache.overlay, cached: true };
  }

  try {
    const raw = await runMcpCalls(tokens);
    const overlay = buildLiveOverlay(model, { ...raw, readAt: new Date().toISOString() });
    liveCache = { asOfHash: cacheKey, overlay, until: Date.now() + LIVE_CACHE_MS };
    return { ...overlay, cached: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof AuthReconnectError) {
      return { connected: true, needsReconnect: true, error: message };
    }
    return { connected: true, error: message };
  }
}
