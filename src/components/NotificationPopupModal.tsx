import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Pressable,
  Platform,
  Animated,
  Text,
} from 'react-native';
import {
  BellRing,
  X,
  CheckCheck,
  Clock,
  Inbox,
  ChevronRight,
  ChevronDown,
} from 'lucide-react-native';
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
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function getCategoryColor(category: string, type: string) {
  const cat = (category || '').toLowerCase();
  if (cat.includes('urgent') || cat.includes('important') || cat.includes('alert')) {
    return { bg: '#FEE2E2', text: '#DC2626', border: '#FECACA' };
  }
  if (cat.includes('holiday') || cat.includes('leave')) {
    return { bg: '#FEF3C7', text: '#D97706', border: '#FDE68A' };
  }
  if (type === 'event' || cat.includes('event') || cat.includes('fest')) {
    return { bg: '#F3E8FF', text: '#7E22CE', border: '#E9D5FF' };
  }
  if (cat.includes('exam')) {
    return { bg: '#EDE9FE', text: '#6D28D9', border: '#DDD6FE' };
  }
  if (cat.includes('fee') || cat.includes('finance')) {
    return { bg: '#DCFCE7', text: '#15803D', border: '#BBF7D0' };
  }
  return { bg: '#EFF6FF', text: '#0047BA', border: '#DBEAFE' };
}

export const NotificationPopupModal: React.FC<NotificationPopupModalProps> = ({
  visible,
  onClose,
  onMarkAllAsRead,
  topOffset,
}) => {
  const { pt } = useParentTranslation();
  const insets = useSafeAreaInsets();
  const calculatedTop =
    topOffset ??
    Math.max(insets.top, Platform.OS === 'android' ? 24 : 0) + 52;

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | number | null>(null);

  // Animation values for top-to-down dropdown effect
  const slideAnim = useRef(new Animated.Value(-24)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.94)).current;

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
            category: item.category || 'Circular',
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
          const venueText = item.venue ? ` • Venue: ${item.venue}` : '';
          items.push({
            id: `event_${item.id}`,
            title: item.title || 'Campus Event',
            body: (item.description || 'Upcoming campus event') + venueText,
            category: item.event_type || 'Event',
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
            category: item.category || 'Notice',
            type: 'personal',
            createdAt: item.created_at || item.sent_at || new Date().toISOString(),
          });
        });
      } catch {}

      // Sort newest first
      items.sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime() || 0;
        const timeB = new Date(b.createdAt).getTime() || 0;
        return timeB - timeA;
      });

      // Keep top 25 recent notifications
      setNotifications(items.slice(0, 25));
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      slideAnim.setValue(-24);
      fadeAnim.setValue(0);
      scaleAnim.setValue(0.94);

      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(slideAnim, {
          toValue: 0,
          tension: 75,
          friction: 9,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          tension: 75,
          friction: 9,
          useNativeDriver: true,
        }),
      ]).start();

      fetchNotifications();
    }
  }, [visible, fetchNotifications, slideAnim, fadeAnim, scaleAnim]);

  const handleClose = () => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: -18,
        duration: 140,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 0.96,
        duration: 140,
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose();
    });
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllAsSeen();
      if (onMarkAllAsRead) {
        onMarkAllAsRead();
      }
    } catch {}
  };

  const toggleExpand = (id: string | number) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        {/* Tap outside backdrop to close */}
        <Pressable style={styles.backdropPressable} onPress={handleClose} />

        {/* Top-Down Dropdown Card Originating Directly From the Notification Bell */}
        <Animated.View
          style={[
            styles.dropdownCard,
            {
              top: calculatedTop,
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
            },
          ]}
        >
          {/* Arrow Pointer aligned directly beneath the notification bell icon */}
          <View style={styles.arrowPointer} />

          {/* Modal Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.iconCircle}>
                <BellRing size={16} color="#0047BA" />
              </View>
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.title}>{pt('Notifications')}</Text>
                  {notifications.length > 0 && (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>{notifications.length}</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.subtitle}>{pt('Recent circulars & updates')}</Text>
              </View>
            </View>

            <View style={styles.headerRight}>
              {notifications.length > 0 && (
                <TouchableOpacity
                  onPress={handleMarkAllRead}
                  style={styles.markReadBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <CheckCheck size={13} color="#0047BA" />
                  <Text style={styles.markReadText}>{pt('Mark Read')}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                onPress={handleClose}
                style={styles.closeBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={16} color="#64748B" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Notifications Content */}
          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#0047BA" />
              <Text style={styles.loadingText}>{pt('Loading latest notifications...')}</Text>
            </View>
          ) : notifications.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Inbox size={28} color="#94A3B8" />
              </View>
              <Text style={styles.emptyTitle}>{pt('All Caught Up!')}</Text>
              <Text style={styles.emptySubtitle}>
                {pt('You have no unread notifications or new circulars right now.')}
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
            >
              {notifications.map((item) => {
                const colorScheme = getCategoryColor(item.category, item.type);
                const isExpanded = expandedId === item.id;
                const relTime = formatRelativeTime(item.createdAt);

                return (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.7}
                    onPress={() => toggleExpand(item.id)}
                    style={styles.itemCard}
                  >
                    {/* Top Row: Category Pill & Relative Time */}
                    <View style={styles.itemTopRow}>
                      <View
                        style={[
                          styles.categoryPill,
                          {
                            backgroundColor: colorScheme.bg,
                            borderColor: colorScheme.border,
                          },
                        ]}
                      >
                        <Text style={[styles.categoryPillText, { color: colorScheme.text }]}>
                          {item.category}
                        </Text>
                      </View>

                      {relTime ? (
                        <View style={styles.timeRow}>
                          <Clock size={10.5} color="#94A3B8" />
                          <Text style={styles.timeText}>{relTime}</Text>
                        </View>
                      ) : null}
                    </View>

                    {/* Notification Title */}
                    <Text style={styles.itemTitle} numberOfLines={isExpanded ? undefined : 2}>
                      {item.title}
                    </Text>

                    {/* Notification Body / Content */}
                    {item.body ? (
                      <Text
                        style={styles.itemBody}
                        numberOfLines={isExpanded ? undefined : 2}
                      >
                        {item.body}
                      </Text>
                    ) : null}

                    {/* Expand/Collapse subtle toggle hint if body is long */}
                    {item.body && item.body.length > 80 && (
                      <View style={styles.expandHintRow}>
                        <Text style={styles.expandHintText}>
                          {isExpanded ? 'Show less' : 'Read more'}
                        </Text>
                        {isExpanded ? (
                          <ChevronDown size={11} color="#0047BA" />
                        ) : (
                          <ChevronRight size={11} color="#0047BA" />
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
  },
  backdropPressable: {
    ...StyleSheet.absoluteFillObject,
  },
  dropdownCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    maxHeight: '74%',
    minHeight: 180,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 20,
    overflow: 'visible',
  },
  arrowPointer: {
    position: 'absolute',
    top: -7,
    right: 54,
    width: 14,
    height: 14,
    backgroundColor: '#FFFFFF',
    transform: [{ rotate: '45deg' }],
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: '#E2E8F0',
    zIndex: 30,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    zIndex: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  countBadge: {
    backgroundColor: '#0047BA',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 10,
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 0.5,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  markReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingHorizontal: 7,
    paddingVertical: 4.5,
    borderRadius: 7,
    backgroundColor: '#EFF6FF',
  },
  markReadText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0047BA',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingContainer: {
    paddingVertical: 45,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 12,
    color: '#64748B',
  },
  emptyContainer: {
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 3,
  },
  emptySubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: 240,
  },
  list: {
    maxHeight: 460,
  },
  listContent: {
    padding: 14,
    gap: 9,
  },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 11,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  categoryPill: {
    paddingHorizontal: 6.5,
    paddingVertical: 1.5,
    borderRadius: 5,
    borderWidth: 0.8,
  },
  categoryPillText: {
    fontSize: 9.5,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  timeText: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '500',
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 17.5,
    marginBottom: 2.5,
  },
  itemBody: {
    fontSize: 11.5,
    color: '#475569',
    lineHeight: 16,
  },
  expandHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    marginTop: 5,
    alignSelf: 'flex-start',
  },
  expandHintText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0047BA',
  },
});

export default NotificationPopupModal;
