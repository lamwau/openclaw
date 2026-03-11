import crypto from "node:crypto";

const DIRECT_SEND_BUCKET_MS = 60 * 60 * 1000;

export function buildFeishuMessageUuid(params: {
  receiveId: string;
  msgType: string;
  content: string;
  accountId?: string;
  replyToMessageId?: string;
  replyInThread?: boolean;
  routeKey?: string;
  nowMs?: number;
}): string {
  const nowMs = params.nowMs ?? Date.now();
  const scope =
    params.replyToMessageId || params.routeKey
      ? {
          kind: "scoped",
          replyToMessageId: params.replyToMessageId ?? "",
          replyInThread: params.replyInThread === true,
          routeKey: params.routeKey ?? "",
        }
      : {
          // Keep direct sends stable across immediate retries while allowing
          // later identical proactive messages to send again.
          kind: "bucketed",
          bucket: Math.floor(nowMs / DIRECT_SEND_BUCKET_MS),
        };

  const seed = JSON.stringify({
    version: 1,
    accountId: params.accountId ?? "",
    receiveId: params.receiveId,
    msgType: params.msgType,
    content: params.content,
    scope,
  });

  return crypto.createHash("sha256").update(seed).digest("hex").slice(0, 32);
}
