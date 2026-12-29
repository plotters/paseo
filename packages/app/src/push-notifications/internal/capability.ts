export function resolveSupportsPushNotifications(platformOs: string, _isFdroid: boolean): boolean {
  // Android F-Droid/GMS-free builds use UnifiedPush instead of FCM, so push stays available there.
  return platformOs === "ios" || platformOs === "android";
}
