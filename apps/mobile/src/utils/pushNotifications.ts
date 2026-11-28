import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const API_URL = 'https://used-car-api-hzmu.onrender.com';

let Notifications: any = null;
try {
  Notifications = require('expo-notifications');
} catch {
  Notifications = null;
}

/**
 * Registers the device's Expo Push Token with the TorqueScout backend.
 * Safe no-op in Expo Go or environments where expo-notifications is unavailable.
 */
export async function registerDevicePushToken(): Promise<string | null> {
  try {
    if (!Notifications) return null;

    const authToken =
      (await AsyncStorage.getItem('accessToken')) ||
      (await AsyncStorage.getItem('token'));
    if (!authToken) return null;

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;

    if (Platform.OS === 'android' && Notifications.setNotificationChannelAsync) {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Tork Scout Bildirimleri',
        importance: Notifications.AndroidImportance?.MAX ?? 5,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#ea580c',
      });
    }

    const projectId =
      Constants?.expoConfig?.extra?.eas?.projectId ||
      (Constants as any)?.easConfig?.projectId;

    const tokenData = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined
    );
    const pushToken = tokenData?.data;
    if (!pushToken) return null;

    await fetch(`${API_URL}/me/push-tokens`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        token: pushToken,
        platform: Platform.OS,
      }),
    });

    await AsyncStorage.setItem('expoPushToken', pushToken);
    return pushToken;
  } catch {
    return null;
  }
}

export async function fetchUnreadNotificationCount(): Promise<number> {
  try {
    const authToken =
      (await AsyncStorage.getItem('accessToken')) ||
      (await AsyncStorage.getItem('token'));
    if (!authToken) return 0;

    const res = await fetch(`${API_URL}/me/notifications/unread-count`, {
      headers: { Authorization: `Bearer ${authToken}` },
    });
    if (!res.ok) return 0;
    const json = await res.json();
    return Number(json?.unreadCount || 0);
  } catch {
    return 0;
  }
}
