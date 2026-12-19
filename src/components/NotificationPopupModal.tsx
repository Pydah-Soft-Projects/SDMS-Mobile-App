import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Text,
} from 'react-native';
import { ChevronLeft, Inbox } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../config/api';
import announcementService from '../services/announcementService';
import notificationService from '../services/notificationService';
import { isExamRelated } from '../utils/filterUtils';
import { useParentTranslation } from '../utils/parentTranslations';

export interface NotificationItem {
  id: string | number;
  title: string;
  body: string;
  category: string;
  type: 'announcement' | 'event' | 'personal';
  createdAt: string;
  priority?: string;
}

interface NotificationPopupModalProps {
  visible: boolean;
  onClose: () => void;
  onMarkAllAsRead?: () => void;
  topOffset?: number;
}

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  if (isNaN(diffMs)) return '';

  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} hr ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const NotificationPopupModal: React.FC<NotificationPopupModalProps> = ({
  visible,
  onClose,
  onMarkAllAsRead,
}) => {
  const { pt } = useParentTranslation();
  const insets = useSafeAreaInsets();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | number | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<string>('All');
  const [readIds, setReadIds] = useState<Set<string | number>>(new Set());
  const [allMarkedRead, setAllMarkedRead] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const items: NotificationItem[] = [];

      // 1. Fetch Student Announcements
      try {
        const annList = await announcementService.getStudentAnnouncements();
        (annList || []).forEach((item: any) => {
          if (isExamRelated(item)) return;
          items.push({
            id: `ann_${item.id}`,
            title: item.title || 'Campus Circular',
            body: item.content || item.description || '',
            category: item.category || 'Notices',
            type: 'announcement',
            createdAt: item.createdAt || item.created_at || new Date().toISOString(),
            priority: item.priority,
          });
        });
      } catch {}

      // 2. Fetch Events
      try {
        const evRes = await api.get('/events/student');
        const evList = evRes.data?.data || (Array.isArray(evRes.data) ? evRes.data : []);
        (evList || []).forEach((item: any) => {
          if (isExamRelated(item)) return;
          const venueText = item.venue ? ` • ${item.venue}` : '';
          items.push({
            id: `event_${item.id}`,
            title: item.title || 'Campus Event',
            body: (item.description || 'Upcoming campus event') + venueText,
            category: item.event_type || 'Campus',
            type: 'event',
            createdAt: item.created_at || item.createdAt || item.event_date || new Date().toISOString(),
          });
        });
      } catch {}

      // 3. Fetch Personal Web Notifications if available
      try {
        const notifRes = await api.get('/notifications');
        const notifList =
          notifRes.data?.data ||
          notifRes.data?.notifications ||
          (Array.isArray(notifRes.data) ? notifRes.data : []);
        (notifList || []).forEach((item: any) => {
          items.push({
            id: `notif_${item.id}`,
            title: item.category || 'Official Notice',
            body: item.message || '',
            category: item.category || 'Notices',
            type: 'personal',
            createdAt: item.created_at || item.sent_at || new Date().toISOString(),
          });
        });
      } catch {}

      items.sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime() || 0;
        const timeB = new Date(b.createdAt).getTime() || 0;
        return timeB - timeA;
      });

      setNotifications(items.slice(0, 30));
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      fetchNotifications();
    }
  }, [visible, fetchNotifications]);

  const handleMarkAllRead = async () => {
    try {
      setAllMarkedRead(true);
      await notificationService.markAllAsSeen();
      if (onMarkAllAsRead) {
        onMarkAllAsRead();
      }
    } catch {}
  };

  const toggleExpand = (id: string | number) => {
    setReadIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const filterPills = ['All', 'Notices', 'Academics', 'Fees', 'Campus'];

  const mapItemGroup = (item: NotificationItem): string => {
    const c = (item.category || '').toLowerCase();
    if (c.includes('fee') || c.includes('payment')) return 'Fees';
    if (
      c.includes('exam') ||
      c.includes('academ') ||
      c.includes('class') ||
      c.includes('material') ||
      c.includes('feedback') ||
      c.includes('reg')
    ) {
      return 'Academics';
    }
    if (
      item.type === 'event' ||
      c.includes('event') ||
      c.includes('club') ||
      c.includes('transport') ||
      c.includes('hostel') ||
      c.includes('campus')
    ) {
      return 'Campus';
    }
    return 'Notices';
  };

  const filteredNotifications = useMemo(() => {
    if (selectedFilter === 'All') return notifications;
    return notifications.filter((item) => mapItemGroup(item) === selectedFilter);
  }, [notifications, selectedFilter]);

  const unreadCount = allMarkedRead
    ? 0
    : filteredNotifications.filter((n) => !readIds.has(n.id)).length;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.screenContainer}>
        {/* Top Header */}
        <View style={[styles.screenHeader, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
          <TouchableOpacity style={styles.screenBackBtn} onPress={onClose} activeOpacity={0.8}>
            <ChevronLeft size={22} color="#0B1E36" />
          </TouchableOpacity>
          <Text style={styles.screenTitle}>{pt('Notifications')}</Text>
        </View>

        {/* Horizontal Filter Pills */}
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterPillsRow}
          >
            {filterPills.map((pill) => {
              const active = selectedFilter === pill;
              return (
                <TouchableOpacity
                  key={pill}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => setSelectedFilter(pill)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                    {pt(pill)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Meta Bar: Unread Count + Mark All as Read */}
        <View style={styles.metaBar}>
          <Text style={styles.unreadCountText}>
            {unreadCount} {pt('unread')}
          </Text>
          <TouchableOpacity onPress={handleMarkAllRead} activeOpacity={0.75}>
            <Text style={styles.markAllText}>{pt('Mark all as read')}</Text>
          </TouchableOpacity>
        </View>

        {/* Notifications List Card */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 24 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator size="small" color="#0F766E" />
              <Text style={styles.loadingText}>{pt('Loading notifications...')}</Text>
            </View>
          ) : filteredNotifications.length === 0 ? (
            <View style={styles.emptyCard}>
              <Inbox size={32} color="#94A3B8" />
              <Text style={styles.emptyTitle}>{pt('All caught up')}</Text>
              <Text style={styles.emptySub}>
                {pt('No recent notifications in this category.')}
              </Text>
            </View>
          ) : (
            <View style={styles.listCard}>
              {filteredNotifications.map((item, idx) => {
                const isExpanded = expandedId === item.id;
                const isUnread = !allMarkedRead && !readIds.has(item.id);
                const groupLabel = mapItemGroup(item);
                const relTime = formatRelativeTime(item.createdAt);
                const isLast = idx === filteredNotifications.length - 1;

                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[styles.notifRow, !isLast && styles.notifRowDivider]}
                    onPress={() => toggleExpand(item.id)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.dotCol}>
                      {isUnread ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.notifTitle} numberOfLines={isExpanded ? undefined : 2}>
                        {item.title}
                      </Text>
                      {item.body ? (
                        <Text style={styles.notifBody} numberOfLines={isExpanded ? undefined : 2}>
                          {item.body}
                        </Text>
                      ) : null}
                      <Text style={styles.notifFooter}>
                        {groupLabel}
                        {relTime ? ` • ${relTime}` : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 12,
  },
  screenBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0B1E36',
    letterSpacing: -0.3,
  },
  filterPillsRow: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    gap: 8,
  },
  filterPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  unreadCountText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#64748B',
  },
  markAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F766E',
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 32,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 36,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0B1E36',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 16,
    gap: 10,
  },
  notifRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dotCol: {
    width: 12,
    paddingTop: 6,
    alignItems: 'center',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#14B8A6',
  },
  notifTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0B1E36',
    lineHeight: 20,
    marginBottom: 4,
  },
  notifBody: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
    marginBottom: 6,
  },
  notifFooter: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },
});

export default NotificationPopupModal;
