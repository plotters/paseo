import pino from "pino";
import { describe, expect, test } from "vitest";

import { isUnifiedPushToken, PushService, UNIFIED_PUSH_TOKEN_PREFIX } from "./push-service.js";

describe("PushService", () => {
  test("requests high priority for every notification across batches", async () => {
    const requests: Record<string, unknown>[][] = [];
    const sendRequest: typeof fetch = async (_url, init) => {
      const messages = JSON.parse(String(init?.body)) as Record<string, unknown>[];
      requests.push(messages);
      return new Response(
        JSON.stringify({ data: messages.map(() => ({ status: "ok", id: "ticket" })) }),
      );
    };
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: () => undefined,
      sendRequest,
    });
    const tokens = Array.from({ length: 101 }, (_, index) => `ExponentPushToken[device-${index}]`);

    await service.sendPush(tokens, {
      title: "Agent finished",
      body: "Done",
      data: { agentId: "agent" },
    });

    expect(requests.map((batch) => batch.length)).toEqual([100, 1]);
    expect(requests.flat()).toEqual(
      tokens.map((token) => ({
        to: token,
        priority: "high",
        title: "Agent finished",
        body: "Done",
        data: { agentId: "agent" },
        sound: "default",
      })),
    );
  });

  test("routes unifiedpush: tokens to their endpoint and leaves expo tokens to exp.host", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const sendRequest: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ data: [{ status: "ok" }] }), { status: 200 });
    };
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: () => undefined,
      sendRequest,
    });

    await service.sendPush(
      ["unifiedpush:https://ntfy.sh/paseo-abc", "ExponentPushToken[device-1]"],
      { title: "Needs permission", body: "Approve?", data: { agentId: "a1" } },
    );

    expect(calls).toHaveLength(2);
    const upCall = calls.find((c) => c.url === "https://ntfy.sh/paseo-abc");
    const expoCall = calls.find((c) => c.url === "https://exp.host/--/api/v2/push/send");
    expect(upCall).toBeDefined();
    expect(upCall?.init.method).toBe("POST");
    expect((upCall?.init.headers as Record<string, string>).Title).toBe("Needs permission");
    expect(JSON.parse(String(upCall?.init.body))).toEqual({
      title: "Needs permission",
      body: "Approve?",
      data: { agentId: "a1" },
    });
    expect(expoCall).toBeDefined();
    expect(JSON.parse(String(expoCall?.init.body))).toEqual([
      expect.objectContaining({ to: "ExponentPushToken[device-1]", priority: "high" }),
    ]);
  });

  test("revokes unifiedpush token when the endpoint answers 410", async () => {
    const revoked: string[] = [];
    const sendRequest: typeof fetch = async () => new Response("gone", { status: 410 });
    const service = new PushService({
      logger: pino({ level: "silent" }),
      revokeToken: (token) => revoked.push(token),
      sendRequest,
    });

    await service.sendPush([`${UNIFIED_PUSH_TOKEN_PREFIX}https://ntfy.sh/gone`], {
      title: "t",
      body: "b",
    });

    expect(revoked).toEqual([`${UNIFIED_PUSH_TOKEN_PREFIX}https://ntfy.sh/gone`]);
  });

  test("isUnifiedPushToken", () => {
    expect(isUnifiedPushToken(`${UNIFIED_PUSH_TOKEN_PREFIX}https://ntfy.sh/x`)).toBe(true);
    expect(isUnifiedPushToken("ExponentPushToken[abc]")).toBe(false);
  });
});
