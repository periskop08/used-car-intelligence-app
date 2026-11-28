import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView } from 'react-native-safe-area-context';
import TorkScoutLoader from '../components/TorkScoutLoader';
import { useDeviceSafeArea } from '../utils/deviceSafeArea';

const API_URL = 'https://used-car-api-hzmu.onrender.com';

interface NotificationItem {
  id: string;
  category: string;
  type: string;
  title: string;
  body: string;
  entityType?: string | null;
  entityId?: string | null;
  actionUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

type FilterKey = 'ALL' | 'LISTING' | 'MESSAGE' | 'CLUB' | 'ANNOUNCEMENT';

const FILTER_TABS: { key: FilterKey; label: string }[] = [
  { key: 'ALL', label: 'Tümü' },
  { key: 'LISTING', label: 'İlanlar' },
  { key: 'MESSAGE', label: 'Mesajlar' },
  { key: 'CLUB', label: 'Club' },
  { key: 'ANNOUNCEMENT', label: 'Duyurular' },
];

const formatRelativeTime = (iso: string): string => {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} gün önce`;
  return new Date(iso).toLocaleDateString('tr-TR');
};

const getIconForNotification = (item: NotificationItem): { name: any; bg: string; color: string } => {
  if (item.type === 'LISTING_APPROVED') {
    return { name: 'checkmark-circle', bg: '#dcfce7', color: '#16a34a' };
  }
  if (item.type === 'LISTING_REVISION_REQUIRED') {
    return { name: 'alert-circle', bg: '#fef3c7', color: '#d97706' };
  }
  if (item.type === 'LISTING_REJECTED' || item.type === 'LISTING_PASSIVED') {
    return { name: 'close-circle', bg: '#fee2e2', color: '#dc2626' };
  }
  if (item.category === 'LISTING_EXPIRY') {
    return { name: 'time', bg: '#ffedd5', color: '#ea580c' };
  }
  if (item.category === 'LISTING_PROMOTION') {
    return { name: 'rocket', bg: '#ede9fe', color: '#7c3aed' };
  }
  if (item.type === 'NEW_MESSAGE') {
    return { name: 'chatbubble-ellipses', bg: '#dbeafe', color: '#2563eb' };
  }
  if (item.type === 'PRICE_DROP') {
    return { name: 'trending-down', bg: '#dcfce7', color: '#15803d' };
  }
  if (item.category === 'CLUB') {
    return { name: 'people', bg: '#e0f2fe', color: '#0284c7' };
  }
  if (item.category === 'ADMIN_ANNOUNCEMENT') {
    return { name: 'megaphone', bg: '#fff7ed', color: '#ea580c' };
  }
  return { name: 'notifications', bg: '#f1f5f9', color: '#475569' };
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { safeBottomInset } = useDeviceSafeArea();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterKey>('ALL');

  const fetchNotifications = async () => {
    try {
      const token =
        (await AsyncStorage.getItem('accessToken')) ||
        (await AsyncStorage.getItem('token'));
      if (!token) {
        setItems([]);
        setUnreadCount(0);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const res = await fetch(`${API_URL}/me/notifications?limit=60`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        setItems(Array.isArray(json?.items) ? json.items : []);
        setUnreadCount(Number(json?.unreadCount || 0));
      }
    } catch (err) {
      console.warn('Error loading notifications:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchNotifications();
    }, [])
  );

  const handleMarkAllRead = async () => {
    try {
      const token =
        (await AsyncStorage.getItem('accessToken')) ||
        (await AsyncStorage.getItem('token'));
      if (!token) return;
      await fetch(`${API_URL}/me/notifications/read-all`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handlePressNotification = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        const token =
          (await AsyncStorage.getItem('accessToken')) ||
          (await AsyncStorage.getItem('token'));
        if (token) {
          fetch(`${API_URL}/me/notifications/${item.id}/read`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => {});
        }
      } catch {
        // ignore
      }
    }

    if (item.actionUrl) {
      try {
        if (item.actionUrl.startsWith('/profile/my-listings?tab=')) {
          const tab = item.actionUrl.split('tab=')[1] || 'ACTIVE';
          router.push({ pathname: '/profile/my-listings', params: { tab } } as any);
        } else {
          router.push(item.actionUrl as any);
        }
      } catch {
        // ignore invalid route
      }
    }
  };

  const handleDeleteNotification = async (id: string) => {
    setItems((prev) => prev.filter((n) => n.id !== id));
    try {
      const token =
        (await AsyncStorage.getItem('accessToken')) ||
        (await AsyncStorage.getItem('token'));
      if (token) {
        await fetch(`${API_URL}/me/notifications/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } catch {
      Alert.alert('Hata', 'Bildirim silinemedi.');
    }
  };

  const filteredItems = items.filter((item) => {
    if (activeFilter === 'ALL') return true;
    if (activeFilter === 'LISTING') {
      return (
        item.category === 'LISTING_MODERATION' ||
        item.category === 'LISTING_EXPIRY' ||
        item.category === 'LISTING_PROMOTION' ||
        item.type === 'PRICE_DROP'
      );
    }
    if (activeFilter === 'MESSAGE') return item.type === 'NEW_MESSAGE';
    if (activeFilter === 'CLUB') return item.category === 'CLUB';
    if (activeFilter === 'ANNOUNCEMENT') {
      return item.category === 'ADMIN_ANNOUNCEMENT' || item.category === 'ACCOUNT';
    }
    return true;
  });

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as any))}
        >
          <Ionicons name="arrow-back" size={22} color="#0f172a" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Bildirimler</Text>
          {unreadCount > 0 && (
            <Text style={styles.headerSub}>{unreadCount} okunmamış bildirim</Text>
          )}
        </View>
        {unreadCount > 0 && (
          <TouchableOpacity style={styles.markAllBtn} onPress={handleMarkAllRead}>
            <Ionicons name="checkmark-done" size={16} color="#ea580c" />
            <Text style={styles.markAllText}>Tümünü Oku</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}
        >
          {FILTER_TABS.map((t) => {
            const active = activeFilter === t.key;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setActiveFilter(t.key)}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.center}>
          <TorkScoutLoader />
          <Text style={styles.loadingText}>Bildirimler hazırlanıyor...</Text>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            padding: 16,
            gap: 10,
            paddingBottom: Math.max(safeBottomInset + 24, 36),
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchNotifications();
              }}
              tintColor="#ea580c"
            />
          }
        >
          {filteredItems.length === 0 ? (
            <View style={styles.emptyBox}>
              <View style={styles.emptyIconWrap}>
                <Ionicons name="notifications-off-outline" size={32} color="#94a3b8" />
              </View>
              <Text style={styles.emptyTitle}>Henüz bildiriminiz yok</Text>
              <Text style={styles.emptyDesc}>
                İlan onayları, süre hatırlatmaları, mesajlar ve duyurular burada görünecektir.
              </Text>
            </View>
          ) : (
            filteredItems.map((item) => {
              const iconMeta = getIconForNotification(item);
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.78}
                  style={[styles.card, !item.isRead && styles.cardUnread]}
                  onPress={() => handlePressNotification(item)}
                >
                  <View style={[styles.iconCircle, { backgroundColor: iconMeta.bg }]}>
                    <Ionicons name={iconMeta.name} size={20} color={iconMeta.color} />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {!item.isRead && <View style={styles.unreadDot} />}
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                    </View>
                    <Text style={styles.cardBody}>{item.body}</Text>
                    <Text style={styles.cardTime}>{formatRelativeTime(item.createdAt)}</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleDeleteNotification(item.id)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ padding: 4, alignSelf: 'flex-start' }}
                  >
                    <Ionicons name="trash-outline" size={16} color="#94a3b8" />
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#0f172a' },
  headerSub: { fontSize: 11, fontWeight: '600', color: '#ea580c', marginTop: 1 },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  markAllText: { fontSize: 11, fontWeight: '700', color: '#ea580c' },
  filterRow: {
    backgroundColor: '#ffffff',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
  },
  filterPillActive: { backgroundColor: '#ea580c' },
  filterPillText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  filterPillTextActive: { color: '#ffffff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontSize: 13, fontWeight: '600', color: '#64748b' },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardUnread: {
    backgroundColor: '#fffaf5',
    borderColor: '#fed7aa',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ea580c',
  },
  cardTitle: { fontSize: 14, fontWeight: '800', color: '#0f172a', flex: 1 },
  cardBody: { fontSize: 13, color: '#475569', lineHeight: 18 },
  cardTime: { fontSize: 11, fontWeight: '600', color: '#94a3b8', marginTop: 2 },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0f172a' },
  emptyDesc: { fontSize: 13, color: '#64748b', textAlign: 'center', lineHeight: 19 },
});
