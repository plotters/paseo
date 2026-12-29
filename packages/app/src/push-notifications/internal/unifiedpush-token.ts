import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";
import { z } from "zod";
import { readValidatedString } from "@/storage/validated-storage";

interface PaseoUnifiedPushModule {
  register(): Promise<string | null>;
  getEndpoint(): string | null;
  requestNotificationPermission(): Promise<boolean>;
  postNotification(title: string, body: string): void;
}

const NativePaseoUnifiedPush = requireNativeModule<PaseoUnifiedPushModule>("PaseoUnifiedPush");

const STORAGE_PREFIX = "@paseo:unifiedpush-endpoint:";
const EndpointSchema = z.string().trim().min(1);

export const UNIFIED_PUSH_TOKEN_PREFIX = "unifiedpush:";

function storageKey(serverId: string): string {
  return `${STORAGE_PREFIX}${serverId}`;
}

export async function readCachedUnifiedPushEndpoint(serverId: string): Promise<string | null> {
  return readValidatedString(AsyncStorage, storageKey(serverId), EndpointSchema);
}

export async function removeCachedUnifiedPushEndpoint(serverId: string): Promise<void> {
  await AsyncStorage.removeItem(storageKey(serverId));
}

/**
 * Registers with the on-device UnifiedPush distributor (e.g. ntfy) and returns the
 * daemon token for the endpoint (`unifiedpush:<url>`), or null when no distributor
 * is installed. Used on builds without Google Play Services (no FCM).
 */
export async function resolveUnifiedPushToken(serverId: string): Promise<string | null> {
  if (Platform.OS !== "android") {
    return null;
  }
  const cached = await readCachedUnifiedPushEndpoint(serverId);
  if (cached) {
    console.log("[PushNotifications] UnifiedPush cached endpoint", cached);
    return `${UNIFIED_PUSH_TOKEN_PREFIX}${cached}`;
  }
  try {
    const granted = await NativePaseoUnifiedPush.requestNotificationPermission();
    console.log("[PushNotifications] notification permission granted:", granted);
  } catch (error) {
    // permission is best-effort; posting is skipped natively without it
    console.warn("[PushNotifications] notification permission request failed", error);
  }
  const endpoint = await NativePaseoUnifiedPush.register().catch((error) => {
    console.warn("[PushNotifications] UnifiedPush register failed", error);
    return null;
  });
  console.log("[PushNotifications] UnifiedPush register endpoint:", endpoint ?? null);
  if (!endpoint) {
    return null;
  }
  await AsyncStorage.setItem(storageKey(serverId), endpoint);
  return `${UNIFIED_PUSH_TOKEN_PREFIX}${endpoint}`;
}
