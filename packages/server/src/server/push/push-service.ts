import type pino from "pino";

export interface PushPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default";
  priority?: "default" | "normal" | "high";
}

interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
const MAX_BATCH_SIZE = 100;

/**
 * Prefix marking a UnifiedPush endpoint token (`unifiedpush:<url>`), registered by
 * clients on devices without Google Play Services. The daemon POSTs the notification
 * directly to the endpoint (ntfy/UnifiedPush format) instead of going through Expo/FCM.
 */
export const UNIFIED_PUSH_TOKEN_PREFIX = "unifiedpush:";

export function isUnifiedPushToken(token: string): boolean {
  return token.startsWith(UNIFIED_PUSH_TOKEN_PREFIX);
}

/**
 * Service for sending Expo push notifications.
 * Handles batching and invalid token removal.
 */
export class PushService {
  private readonly logger: pino.Logger;
  private readonly revokeToken: (token: string) => void;
  private readonly sendRequest: typeof fetch;

  constructor(options: {
    logger: pino.Logger;
    revokeToken: (token: string) => void;
    sendRequest?: typeof fetch;
  }) {
    this.logger = options.logger.child({ component: "push-service" });
    this.revokeToken = options.revokeToken;
    this.sendRequest = options.sendRequest ?? fetch;
  }

  async sendPush(tokens: string[], payload: PushPayload): Promise<void> {
    if (tokens.length === 0) {
      return;
    }

    const unifiedPushTokens = tokens.filter(isUnifiedPushToken);
    const expoTokens = tokens.filter((token) => !isUnifiedPushToken(token));

    await Promise.all([
      expoTokens.length > 0 ? this.sendExpoPush(expoTokens, payload) : Promise.resolve(),
      ...unifiedPushTokens.map((token) =>
        this.sendUnifiedPush(token.slice(UNIFIED_PUSH_TOKEN_PREFIX.length), payload, token),
      ),
    ]);
  }

  private async sendUnifiedPush(
    endpoint: string,
    payload: PushPayload,
    originalToken: string,
  ): Promise<void> {
    try {
      const response = await this.sendRequest(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          // ntfy/UnifiedPush display header; body carries the full JSON payload
          Title: payload.title,
        },
        body: JSON.stringify({ title: payload.title, body: payload.body, data: payload.data }),
      });

      if (!response.ok) {
        this.logger.error(
          { status: response.status, endpoint },
          "UnifiedPush endpoint error",
        );
        if (response.status === 404 || response.status === 410) {
          this.revokeToken(originalToken);
        }
      }
    } catch (error) {
      this.logger.error({ err: error, endpoint }, "Failed to send UnifiedPush notification");
    }
  }

  private async sendExpoPush(tokens: string[], payload: PushPayload): Promise<void> {
    // Expo defaults to "normal" priority on Android, which FCM holds back while
    // the device dozes, so notifications arrive minutes late. iOS already
    // defaults to "high".
    const messages: ExpoPushMessage[] = tokens.map((token) => ({
      to: token,
      title: payload.title,
      body: payload.body,
      data: payload.data,
      sound: "default",
      priority: "high",
    }));

    // Batch tokens (max 100 per request per Expo limits)
    const batches: ExpoPushMessage[][] = [];
    for (let i = 0; i < messages.length; i += MAX_BATCH_SIZE) {
      batches.push(messages.slice(i, i + MAX_BATCH_SIZE));
    }

    await Promise.all(batches.map((batch) => this.sendBatch(batch)));
  }

  private async sendBatch(messages: ExpoPushMessage[]): Promise<void> {
    try {
      const response = await this.sendRequest(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        this.logger.error(
          { status: response.status, statusText: response.statusText },
          "Expo push API error",
        );
        return;
      }

      const result = (await response.json()) as { data: ExpoPushTicket[] };
      this.handleTickets(messages, result.data);
    } catch (error) {
      this.logger.error({ err: error }, "Failed to send push notifications");
    }
  }

  private handleTickets(messages: ExpoPushMessage[], tickets: ExpoPushTicket[]): void {
    for (let i = 0; i < tickets.length; i++) {
      const ticket = tickets[i];
      const message = messages[i];

      if (ticket.status === "error") {
        this.logger.error(
          { token: message.to, message: ticket.message, details: ticket.details },
          "Push failed for token",
        );

        // Remove invalid tokens
        if (
          ticket.details?.error === "DeviceNotRegistered" ||
          ticket.details?.error === "InvalidCredentials"
        ) {
          this.revokeToken(message.to);
        }
      }
    }
  }
}
