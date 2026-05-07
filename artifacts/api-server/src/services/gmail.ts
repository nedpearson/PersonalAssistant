import { ReplitConnectors } from "@replit/connectors-sdk";
import { assertConnectorOwner } from "./connectorOwnerGuard";

// Never cache — tokens expire
function getClient() {
  return new ReplitConnectors();
}

const GM = "/gmail/v1/users/me";

export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
}

export interface GmailMessageHeader {
  name: string;
  value: string;
}

export interface GmailMessagePart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailMessageHeader[];
  body?: { data?: string; size?: number };
  parts?: GmailMessagePart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailMessagePart;
  sizeEstimate?: number;
}

export interface GmailThread {
  id: string;
  historyId?: string;
  snippet?: string;
  messages?: GmailMessage[];
}

export function getHeader(msg: GmailMessage, name: string): string {
  return (
    msg.payload?.headers?.find(
      (h) => h.name.toLowerCase() === name.toLowerCase(),
    )?.value ?? ""
  );
}

function decodeBase64(data: string): string {
  try {
    return Buffer.from(data.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf-8");
  } catch {
    return "";
  }
}

export function extractBody(part: GmailMessagePart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) {
    return decodeBase64(part.body.data);
  }
  if (part.mimeType === "text/html" && part.body?.data) {
    return decodeBase64(part.body.data);
  }
  if (part.parts) {
    // Prefer plain text
    const plain = part.parts.find((p) => p.mimeType === "text/plain");
    if (plain) return extractBody(plain);
    const html = part.parts.find((p) => p.mimeType === "text/html");
    if (html) return extractBody(html);
    // Recurse into multipart
    for (const child of part.parts) {
      const body = extractBody(child);
      if (body) return body;
    }
  }
  return "";
}

export async function listThreads(opts: {
  maxResults?: number;
  q?: string;
  pageToken?: string;
} = {}): Promise<{ threads: Array<{ id: string; snippet?: string }>; nextPageToken?: string }> {
  const params = new URLSearchParams();
  params.set("maxResults", String(opts.maxResults ?? 50));
  if (opts.q) params.set("q", opts.q);
  if (opts.pageToken) params.set("pageToken", opts.pageToken);

  const c = getClient();
  const res = await c.proxy("google-mail", `${GM}/threads?${params.toString()}`, { method: "GET" });
  const body = await res.json() as { threads?: Array<{ id: string; snippet?: string }>; nextPageToken?: string };
  return { threads: body.threads ?? [], nextPageToken: body.nextPageToken };
}

export async function getThread(threadId: string): Promise<GmailThread> {
  const c = getClient();
  const res = await c.proxy("google-mail", `${GM}/threads/${encodeURIComponent(threadId)}?format=full`, { method: "GET" });
  return await res.json() as GmailThread;
}

export async function getMessage(messageId: string): Promise<GmailMessage> {
  const c = getClient();
  const res = await c.proxy("google-mail", `${GM}/messages/${encodeURIComponent(messageId)}?format=full`, { method: "GET" });
  return await res.json() as GmailMessage;
}

export async function listLabels(): Promise<GmailLabel[]> {
  const c = getClient();
  const res = await c.proxy("google-mail", `${GM}/labels`, { method: "GET" });
  const body = await res.json() as { labels?: GmailLabel[] };
  return body.labels ?? [];
}

export async function sendMessage(userId: string, opts: {
  to: string;
  subject: string;
  body: string;
  replyToMessageId?: string;
  threadId?: string;
}): Promise<GmailMessage> {
  assertConnectorOwner(userId);
  const headers = [
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    "Content-Type: text/plain; charset=utf-8",
    "MIME-Version: 1.0",
  ];
  if (opts.replyToMessageId) {
    headers.push(`In-Reply-To: ${opts.replyToMessageId}`);
    headers.push(`References: ${opts.replyToMessageId}`);
  }
  const raw = Buffer.from(headers.join("\r\n") + "\r\n\r\n" + opts.body).toString("base64url");

  const payload: Record<string, string> = { raw };
  if (opts.threadId) payload.threadId = opts.threadId;

  const c = getClient();
  const res = await c.proxy("google-mail", `${GM}/messages/send`, {
    method: "POST",
    body: JSON.stringify(payload),
    headers: { "Content-Type": "application/json" },
  });
  return await res.json() as GmailMessage;
}

export async function modifyLabels(
  userId: string,
  messageId: string,
  addLabelIds: string[],
  removeLabelIds: string[],
): Promise<void> {
  assertConnectorOwner(userId);
  const c = getClient();
  await c.proxy("google-mail", `${GM}/messages/${encodeURIComponent(messageId)}/modify`, {
    method: "POST",
    body: JSON.stringify({ addLabelIds, removeLabelIds }),
    headers: { "Content-Type": "application/json" },
  });
}

export async function trashMessage(userId: string, messageId: string): Promise<void> {
  assertConnectorOwner(userId);
  const c = getClient();
  await c.proxy("google-mail", `${GM}/messages/${encodeURIComponent(messageId)}/trash`, {
    method: "POST",
  });
}
