import { describe, expect, it } from "vitest";
import { resolveSupportsPushNotifications } from "./capability";

describe("resolveSupportsPushNotifications", () => {
  it("enables push notifications on iOS and Android (F-Droid uses UnifiedPush)", () => {
    expect(resolveSupportsPushNotifications("ios", false)).toBe(true);
    expect(resolveSupportsPushNotifications("android", false)).toBe(true);
    expect(resolveSupportsPushNotifications("android", true)).toBe(true);
    expect(resolveSupportsPushNotifications("ios", true)).toBe(true);
    expect(resolveSupportsPushNotifications("macos", false)).toBe(false);
    expect(resolveSupportsPushNotifications("windows", false)).toBe(false);
    expect(resolveSupportsPushNotifications("linux", false)).toBe(false);
    expect(resolveSupportsPushNotifications("web", false)).toBe(false);
  });
});
