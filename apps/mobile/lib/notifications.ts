import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface MobileNotification {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  type: 'info' | 'success' | 'removed' | 'restored';
  removedSectionId?: string;
  termCode?: string;
}

const STORAGE_PREFIX = 'smartadvisor_mobile_notifications_v1_';
const EVENT_NAME = 'smartadvisor-mobile-notifications';

function storageKey(email: string): string {
  return `${STORAGE_PREFIX}${email.trim().toLowerCase()}`;
}

export async function getMobileNotifications(email: string): Promise<MobileNotification[]> {
  const raw = await AsyncStorage.getItem(storageKey(email));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('Stored mobile notifications are invalid.');
  return parsed as MobileNotification[];
}

async function save(email: string, notifications: MobileNotification[]): Promise<void> {
  await AsyncStorage.setItem(storageKey(email), JSON.stringify(notifications));
  DeviceEventEmitter.emit(EVENT_NAME, email.trim().toLowerCase());
}

export async function addMobileNotification(
  email: string,
  notification: Omit<MobileNotification, 'id' | 'createdAt'>
): Promise<void> {
  const previous = await getMobileNotifications(email);
  await save(
    email,
    [
      {
        ...notification,
        id: `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        createdAt: new Date().toISOString(),
      },
      ...previous,
    ].slice(0, 40)
  );
}

export async function dismissMobileNotification(email: string, id: string): Promise<void> {
  const previous = await getMobileNotifications(email);
  await save(email, previous.filter((notification) => notification.id !== id));
}

export async function clearMobileNotifications(email: string): Promise<void> {
  await save(email, []);
}

export function subscribeToMobileNotifications(
  listener: (email: string) => void
): { remove: () => void } {
  return DeviceEventEmitter.addListener(EVENT_NAME, listener);
}
