import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Linking,
  Alert,
  Platform,
  Modal,
  Dimensions,
  Animated,
  Text,
} from 'react-native';
import {
  Bell,
  AlertCircle,
  Calendar,
  ExternalLink,
  Sparkles,
  Clock,
  MapPin,
  CheckCircle2,
  CalendarDays,
  X,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Vote,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import { FontFamily } from '../../src/theme/typography';
import { AnnouncementsSkeleton } from '../../src/components/SkeletonLoader';
import announcementService from '../../src/services/announcementService';
import studentService from '../../src/services/studentService';
import notificationService from '../../src/services/notificationService';
import SweetAlert from '../../src/components/SweetAlert';
import { isExamRelated } from '../../src/utils/filterUtils';
import { Announcement } from '../../src/types';
import api, { getStaticFileUrl } from '../../src/config/api';
import DefaultEventPoster from '../../src/components/DefaultEventPoster';
import { useParentTranslation } from '../../src/utils/parentTranslations';

const SafeAnnouncementImage: React.FC<{
  uri?: string | null;
  style: any;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  index?: number;
  immediate?: boolean;
}> = React.memo(({ uri, style, resizeMode = 'cover', index = 0, immediate = false }) => {
  const [shouldLoad, setShouldLoad] = useState(immediate);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (immediate) {
      setShouldLoad(true);
      return;
    }

    // Progressive parts loading:
    // Display text and card structure FIRST with an instant lightweight placeholder.
    // Stagger heavy image network and decode operations into successive parts:
    // Part 1 (cards 0-1): 30ms (allows initial text & layout paint)
    // Part 2 (cards 2-3): 110ms
    // Part 3 (cards 4-5): 190ms
    // Part 4 (cards 6+): 270ms
    const part = Math.floor(index / 2);
    const delay = Math.min(30 + part * 80, 320);

    const timer = setTimeout(() => {
      setShouldLoad(true);
    }, delay);

    return () => clearTimeout(timer);
  }, [uri, index, immediate]);

  const handleImageLoad = () => {
    setIsLoaded(true);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  };

  if (!uri || loadError) {
    return <DefaultEventPoster style={style} />;
  }

  const staticUrl = getStaticFileUrl(uri);

  return (
    <View style={[style, styles.progressiveImageWrapper]}>
      {/* 1. Fast lightweight placeholder shown immediately with text */}
      {!isLoaded && (
        <View style={[StyleSheet.absoluteFill, styles.posterSkeletonPlaceholder]}>
          <View style={styles.posterSkeletonIcon}>
            <CalendarDays size={20} color="#64748B" />
          </View>
        </View>
      )}

      {/* 2. Heavy Image is mounted in progressive parts without blocking UI */}
      {shouldLoad && staticUrl ? (
        <Animated.Image
          source={{ uri: staticUrl }}
          style={[style, { opacity: fadeAnim }]}
          resizeMode={resizeMode}
          onLoad={handleImageLoad}
          onError={() => setLoadError(true)}
        />
      ) : null}
    </View>
  );
});

export default function AnnouncementsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, userType } = useAuth();
  const activeUserKey = `${userType || ''}:${(user as any)?.studentId || (user as any)?.id || ''}`;
  const { isParentTelugu, pt } = useParentTranslation();
  const isStaff = userType === 'staff' || userType === 'admin';
  const params = useLocalSearchParams<{ tab?: string; id?: string; type?: string; _t?: string }>();
  const openedParamRef = useRef<string | null>(null);
  const lastParamNavRef = useRef<string>(`${params.tab || ''}:${params._t || ''}`);
  const scrollRef = useRef<ScrollView>(null);

  // Active Tab: 'announcements' | 'events' | 'polls'
  const [activeTab, setActiveTab] = useState<'announcements' | 'events' | 'polls'>(
    params.tab === 'polls' ? 'polls' : params.tab === 'events' ? 'events' : 'announcements'
  );

  const PAGE_SIZE = 10;

  // Loading state per tab (shows skeleton loader when true)
  const [loadingMap, setLoadingMap] = useState<{
    announcements: boolean;
    events: boolean;
    polls: boolean;
  }>({
    announcements: true,
    events: true,
    polls: true,
  });

  // Tracks whether each tab has loaded its initial data
  const hasLoadedRef = useRef<{
    announcements: boolean;
    events: boolean;
    polls: boolean;
  }>({
    announcements: false,
    events: false,
    polls: false,
  });

  const [refreshing, setRefreshing] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);

  // Pagination states
  const [hasMoreMap, setHasMoreMap] = useState<{
    announcements: boolean;
    events: boolean;
  }>({
    announcements: false,
    events: false,
  });
  const [loadingMoreMap, setLoadingMoreMap] = useState<{
    announcements: boolean;
    events: boolean;
  }>({
    announcements: false,
    events: false,
  });

  const announcementsRef = useRef<Announcement[]>([]);
  announcementsRef.current = announcements;

  const eventsRef = useRef<any[]>([]);
  eventsRef.current = events;
  const eventsOffsetRef = useRef<number>(0);

  const [selectedPollOptions, setSelectedPollOptions] = useState<{ [pollId: string | number]: number }>({});
  const [votingPollId, setVotingPollId] = useState<number | string | null>(null);
  const [registeringEventId, setRegisteringEventId] = useState<number | string | null>(null);
  const [hasPermission, setHasPermission] = useState(true);

  // Detail Modal state (for full image and full description)
  const [selectedDetail, setSelectedDetail] = useState<{
    type: 'announcement' | 'event';
    data: any;
  } | null>(null);

  // Full Screen Image Viewer Modal state
  const [fullScreenImageUrl, setFullScreenImageUrl] = useState<string | null>(null);

  const sortEventsNewestFirst = (list: any[]) => {
    return (list || []).slice().sort((a, b) => {
      const timeA = new Date(a.event_date || a.createdAt || 0).getTime();
      const timeB = new Date(b.event_date || b.createdAt || 0).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  };

  // Reset tab cache if active user or ward changes
  useEffect(() => {
    hasLoadedRef.current = {
      announcements: false,
      events: false,
      polls: false,
    };
    eventsOffsetRef.current = 0;
  }, [activeUserKey]);

  // Fetch data specifically for a requested tab on-demand
  const fetchTabData = useCallback(
    async (tab: 'announcements' | 'events' | 'polls', isRefresh = false) => {
      if (!isRefresh) {
        setLoadingMap((prev) => ({ ...prev, [tab]: true }));
      }

      try {
        if (tab === 'announcements') {
          const res = isStaff
            ? await announcementService.getAdminAnnouncementsPaginated({ limit: PAGE_SIZE, offset: 0 })
            : await announcementService.getStudentAnnouncementsPaginated({ limit: PAGE_SIZE, offset: 0 });
          const filteredAnnouncements = (res.data || []).filter((item: any) => !isExamRelated(item));
          setAnnouncements(filteredAnnouncements);
          setHasMoreMap((prev) => ({ ...prev, announcements: res.hasMore }));
        } else if (tab === 'events') {
          const res = await studentService.getEventsPaginated({ limit: PAGE_SIZE, offset: 0 });
          const filteredEvents = sortEventsNewestFirst(
            (res.data || []).filter((item: any) => !isExamRelated(item))
          );
          setEvents(filteredEvents);
          eventsOffsetRef.current = res.nextOffset;
          setHasMoreMap((prev) => ({ ...prev, events: res.hasMore }));
        } else if (tab === 'polls') {
          const pollsData = isStaff
            ? await announcementService.getAdminPolls()
            : await announcementService.getStudentPolls();
          setPolls(pollsData || []);
        }
        hasLoadedRef.current[tab] = true;
      } catch (e: any) {
        console.warn(`[ANNOUNCEMENTS] Failed to load ${tab}:`, e);
        if (tab === 'announcements') setAnnouncements([]);
        if (tab === 'events') {
          setEvents([]);
          eventsOffsetRef.current = 0;
        }
        if (tab === 'polls') setPolls([]);
      } finally {
        setLoadingMap((prev) => ({ ...prev, [tab]: false }));
      }
    },
    [isStaff]
  );

  // Tab switching: renders page and loading first, then loads the data on first click
  const handleTabChange = useCallback(
    (newTab: 'announcements' | 'events' | 'polls') => {
      setActiveTab(newTab);
      requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      });

      // If this tab was never loaded, show page + loading skeleton first, then fetch in next tick
      if (!hasLoadedRef.current[newTab]) {
        setLoadingMap((prev) => ({ ...prev, [newTab]: true }));
        setTimeout(() => {
          fetchTabData(newTab);
        }, 50);
      }
    },
    [fetchTabData]
  );

  useEffect(() => {
    const paramNavKey = `${params.tab || ''}:${params._t || ''}`;
    if (paramNavKey === lastParamNavRef.current) return;
    lastParamNavRef.current = paramNavKey;

    const targetTab =
      params.tab === 'polls' ? 'polls' : params.tab === 'events' ? 'events' : params.tab === 'announcements' ? 'announcements' : null;
    if (targetTab) {
      handleTabChange(targetTab);
    }
  }, [params.tab, params._t, handleTabChange]);

  // Automatically open detail modal when params.id is provided
  useEffect(() => {
    if (!params.id) return;
    const navKey = `${params.id}-${params._t || ''}`;
    if (openedParamRef.current === navKey) return;

    const targetId = String(params.id).replace(/^(ann-|evt-)/, '');
    const targetType = params.type || (params.tab === 'events' ? 'event' : 'announcement');

    if (targetType === 'event') {
      const match = events.find((e) => String(e.id) === targetId) || announcements.find((a) => String(a.id) === targetId);
      if (match) {
        openedParamRef.current = navKey;
        const resolvedType = events.some((e) => String(e.id) === targetId) ? 'event' : 'announcement';
        setSelectedDetail({ type: resolvedType, data: match });
      }
    } else {
      const match = announcements.find((a) => String(a.id) === targetId) || events.find((e) => String(e.id) === targetId);
      if (match) {
        openedParamRef.current = navKey;
        const resolvedType = announcements.some((a) => String(a.id) === targetId) ? 'announcement' : 'event';
        setSelectedDetail({ type: resolvedType, data: match });
      }
    }
  }, [params.id, params.type, params.tab, params._t, announcements, events]);

  useFocusEffect(
    useCallback(() => {
      notificationService.markAllAsSeen().catch(() => {});
      notificationService.checkHasPermission().then(setHasPermission).catch(() => {});

      // On screen focus: if current active tab is not loaded yet, show page + loading, then fetch
      const currentTab = activeTab;
      if (!hasLoadedRef.current[currentTab]) {
        setLoadingMap((prev) => ({ ...prev, [currentTab]: true }));
        const timer = setTimeout(() => {
          fetchTabData(currentTab);
        }, 50);
        return () => clearTimeout(timer);
      }
    }, [activeTab, fetchTabData])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchTabData(activeTab, true);
    setRefreshing(false);
  };

  const loadMore = useCallback(async (tab: 'announcements' | 'events') => {
    if (loadingMoreMap[tab] || !hasMoreMap[tab] || loadingMap[tab]) return;

    setLoadingMoreMap((prev) => ({ ...prev, [tab]: true }));
    try {
      if (tab === 'announcements') {
        const currentLength = announcementsRef.current.length;
        const res = isStaff
          ? await announcementService.getAdminAnnouncementsPaginated({ limit: PAGE_SIZE, offset: currentLength })
          : await announcementService.getStudentAnnouncementsPaginated({ limit: PAGE_SIZE, offset: currentLength });
        const filteredNew = (res.data || []).filter((item: any) => !isExamRelated(item));
        setAnnouncements((prev) => {
          const existingIds = new Set(prev.map((a) => a.id));
          const uniqueNew = filteredNew.filter((a) => !existingIds.has(a.id));
          return [...prev, ...uniqueNew];
        });
        setHasMoreMap((prev) => ({ ...prev, announcements: res.hasMore }));
      } else if (tab === 'events') {
        const res = await studentService.getEventsPaginated({ limit: PAGE_SIZE, offset: eventsOffsetRef.current });
        const filteredNew = sortEventsNewestFirst(
          (res.data || []).filter((item: any) => !isExamRelated(item))
        );
        setEvents((prev) => {
          const existingIds = new Set(prev.map((e) => e.id));
          const uniqueNew = filteredNew.filter((e) => !existingIds.has(e.id));
          return [...prev, ...uniqueNew];
        });
        eventsOffsetRef.current = res.nextOffset;
        setHasMoreMap((prev) => ({ ...prev, events: res.hasMore }));
      }
    } catch (e: any) {
      console.warn(`[PAGINATION] Failed to load more ${tab}`, e);
    } finally {
      setLoadingMoreMap((prev) => ({ ...prev, [tab]: false }));
    }
  }, [loadingMoreMap, hasMoreMap, loadingMap, isStaff]);

  const openAttachment = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (error: any) {
      SweetAlert.error(pt('Unable to open attachment'), error.message || pt('Please try again later.'));
    }
  };

  const handleEventRegistration = async (event: any) => {
    const eventId = event.id;
    const isRegistered = event.is_registered || event.registered;
    setRegisteringEventId(eventId);

    try {
      if (isRegistered) {
        await api.delete(`/events/${eventId}/register`);
        SweetAlert.info(pt('Registration Cancelled'), pt('Your registration has been cancelled.'));
      } else {
        await api.post(`/events/${eventId}/register`);
        SweetAlert.success(pt('Registered Successfully!'), pt('You are registered for this event.'));
      }
      // Optimistically update event status in current list without losing pagination
      setEvents((prev) =>
        prev.map((e) => {
          if (e.id === eventId) {
            const nextStatus = !isRegistered;
            const currentCount = Number(e.registered_count || 0);
            const nextCount = Math.max(0, currentCount + (nextStatus ? 1 : -1));
            return {
              ...e,
              is_registered: nextStatus,
              registered: nextStatus,
              registered_count: nextCount,
              is_full: e.max_seats ? nextCount >= Number(e.max_seats) : false,
            };
          }
          return e;
        })
      );
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || pt('Action failed. Please try again.');
      SweetAlert.error(pt('Event Action'), msg);
    } finally {
      setRegisteringEventId(null);
    }
  };

  const handleVote = async (pollId: number | string, optionIndex: number, optionText?: string) => {
    SweetAlert.confirm({
      title: pt('Confirm Your Vote'),
      message: isParentTelugu
        ? `"${optionText || 'ఈ ఆప్షన్'}" కోసం ఓటు వేయాలనుకుంటున్నారా? ఒక్కసారి ఓటు వేసిన తర్వాత మార్చడం కుదరదు.`
        : `Are you sure you want to vote for "${optionText || 'this option'}"? Once recorded, your vote cannot be changed.`,
      icon: 'question',
      confirmText: pt('Confirm & Submit'),
      cancelText: pt('Cancel'),
      onConfirm: async () => {
        setVotingPollId(pollId);
        try {
          await announcementService.votePoll(pollId, optionIndex);
          SweetAlert.success(pt('Vote Recorded!'), pt('Thank you! Your response has been recorded.'));
          // Optimistically update local poll state
          setPolls((prev) =>
            prev.map((p) => {
              if (p.id === pollId) {
                const newCounts = Array.isArray(p.vote_counts) ? [...p.vote_counts] : [];
                newCounts[optionIndex] = (newCounts[optionIndex] || 0) + 1;
                return {
                  ...p,
                  has_voted: true,
                  selected_option: optionIndex,
                  total_votes: (p.total_votes || 0) + 1,
                  vote_counts: newCounts,
                };
              }
              return p;
            })
          );
          // Fetch fresh polls from backend
          const freshPolls = isStaff
            ? await announcementService.getAdminPolls()
            : await announcementService.getStudentPolls();
          if (Array.isArray(freshPolls) && freshPolls.length > 0) {
            setPolls(freshPolls);
          }
        } catch (err: any) {
          const msg = err.response?.data?.message || err.message || pt('Failed to submit vote. Please try again.');
          SweetAlert.error(pt('Voting Notice'), msg);
        } finally {
          setVotingPollId(null);
        }
      },
    });
  };

  const getPriorityStyle = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'urgent':
        return { bg: '#FEE2E2', text: '#B91C1C' };
      case 'high':
        return { bg: '#FFEDD5', text: '#C2410C' };
      default:
        return { bg: '#EFF6FF', text: '#1D4ED8' };
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Top Notifications Header */}
      <View style={[styles.notifHeader, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
        <TouchableOpacity
          style={styles.notifBackBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <ChevronLeft size={22} color="#0B1E36" />
        </TouchableOpacity>
        <Text style={styles.notifScreenTitle}>
          {isStaff ? 'Campus Circulars' : 'Notifications'}
        </Text>
      </View>

      {/* Filter Pills Row */}
      <View style={styles.tabBarContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBarPills}
        >
          <TouchableOpacity
            style={[styles.filterChip, activeTab === 'announcements' && styles.filterChipActive]}
            onPress={() => handleTabChange('announcements')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeTab === 'announcements' && styles.filterChipTextActive]}>
              {pt('Circulars')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, activeTab === 'events' && styles.filterChipActive]}
            onPress={() => handleTabChange('events')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeTab === 'events' && styles.filterChipTextActive]}>
              {pt('Events')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, activeTab === 'polls' && styles.filterChipActive]}
            onPress={() => handleTabChange('polls')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterChipText, activeTab === 'polls' && styles.filterChipTextActive]}>
              {pt('Polls')}
            </Text>
            {polls.some((p) => !p.has_voted) ? (
              <View style={styles.tabUnvotedDot} />
            ) : null}
          </TouchableOpacity>
        </ScrollView>

        <View style={styles.notifMetaRow}>
          <Text style={styles.notifMetaCount}>
            {activeTab === 'announcements'
              ? `${announcements.length} notices`
              : activeTab === 'events'
              ? `${events.length} events`
              : `${polls.length} polls`}
          </Text>
          <TouchableOpacity
            onPress={() => {
              notificationService.markAllAsSeen();
              SweetAlert.success(pt('Done'), pt('All notifications marked as read.'));
            }}
            activeOpacity={0.75}
          >
            <Text style={styles.markAllReadText}>Mark all as read</Text>
          </TouchableOpacity>
        </View>
      </View>

      {loadingMap[activeTab] ? (
        <AnnouncementsSkeleton />
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 84 }]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={150}
          onScroll={({ nativeEvent }) => {
            const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
            const paddingToBottom = 160;
            if (layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom) {
              if (activeTab === 'announcements' && hasMoreMap.announcements && !loadingMoreMap.announcements) {
                loadMore('announcements');
              } else if (activeTab === 'events' && hasMoreMap.events && !loadingMoreMap.events) {
                loadMore('events');
              }
            }
          }}
          overScrollMode="never"
        >
          {/* Permission Notice Banner if disabled */}
          {!hasPermission && (
            <View style={styles.permissionCard}>
              <View style={styles.permissionCardLeft}>
                <View style={styles.permissionIconBadge}>
                  <Bell size={15} color="#D97706" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.permissionCardTitle}>{pt('Notifications Disabled')}</Text>
                  <Text style={styles.permissionCardSubtitle}>
                    {pt('Enable notifications to get instant alerts for circulars and events')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.permissionCardBtn}
                onPress={async () => {
                  const granted = await notificationService.requestPermissionWithPrompt();
                  if (granted) {
                    setHasPermission(true);
                    SweetAlert.success(
                      pt('Notifications Enabled'),
                      pt('You are now set up to receive instant alerts for important college circulars and events.')
                    );
                  }
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.permissionCardBtnText}>{pt('Enable')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* TAB 1: ANNOUNCEMENTS */}
          <View style={{ display: activeTab === 'announcements' ? 'flex' : 'none' }}>
            {announcements.length > 0 ? (
              announcements.map((item, idx) => {
                  const pStyle = getPriorityStyle(item.priority);
                  const formattedDate = new Date(item.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  });

                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={styles.card}
                      activeOpacity={0.9}
                      onPress={() => setSelectedDetail({ type: 'announcement', data: item })}
                    >
                      <View style={styles.cardHeader}>
                        <View style={[styles.priorityBadge, { backgroundColor: pStyle.bg }]}>
                          <AlertCircle size={12} color={pStyle.text} />
                          <Text style={[styles.priorityText, { color: pStyle.text }]}>
                            {String(item.priority || 'NORMAL').toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.dateRow}>
                          <Calendar size={12} color="#94A3B8" />
                          <Text style={styles.dateText}>{formattedDate}</Text>
                        </View>
                      </View>

                      <Text style={styles.title} numberOfLines={2}>
                        {item.title}
                      </Text>

                      <View style={styles.cardImageWrapper}>
                        <SafeAnnouncementImage uri={item.imageUrl} style={styles.cardImage} index={idx} />
                        <View style={styles.imageTapHint}>
                          <Maximize2 size={11} color="#FFFFFF" />
                          <Text style={styles.imageTapHintText}>{pt('Tap for full view')}</Text>
                        </View>
                      </View>

                      {item.content ? (
                        <View style={styles.bodyContainer}>
                          <Text style={styles.body} numberOfLines={3} ellipsizeMode="tail">
                            {item.content}
                          </Text>
                          <View style={styles.readMoreRow}>
                            <Text style={styles.readMoreText}>{pt('Read more')}</Text>
                            <ChevronRight size={14} color="#1E3A8A" />
                          </View>
                        </View>
                      ) : null}

                      {item.attachmentUrl ? (
                        <TouchableOpacity
                          style={styles.attachmentButton}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            openAttachment(item.attachmentUrl!);
                          }}
                          activeOpacity={0.8}
                        >
                          <ExternalLink size={15} color="#FFFFFF" />
                          <Text style={styles.attachmentButtonText}>{pt('Open Attachment')}</Text>
                        </TouchableOpacity>
                      ) : null}

                      {item.category && (
                        <View style={styles.footerRow}>
                          <View style={styles.categoryPill}>
                            <Text style={styles.categoryText}>#{item.category}</Text>
                          </View>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })
              ) : (
                <View style={styles.emptyContainer}>
                  <Bell size={36} color="#CBD5E1" />
                  <Text style={styles.emptyTitle}>{pt('No Circulars Available')}</Text>
                  <Text style={styles.emptyText}>
                    {pt('There are no active announcements posted in SDMS at this time.')}
                  </Text>
                </View>
              )}

            {/* Pagination footer for Circulars */}
            {hasMoreMap.announcements ? (
              <TouchableOpacity
                style={styles.loadMoreButton}
                onPress={() => loadMore('announcements')}
                disabled={loadingMoreMap.announcements}
                activeOpacity={0.8}
              >
                {loadingMoreMap.announcements ? (
                  <View style={styles.loadMoreLoadingRow}>
                    <ActivityIndicator size="small" color="#1E3A8A" />
                    <Text style={styles.loadMoreLoadingText}>{pt('Loading more circulars...')}</Text>
                  </View>
                ) : (
                  <View style={styles.loadMoreRow}>
                    <Text style={styles.loadMoreText}>{pt('Load More Circulars')}</Text>
                    <ChevronRight size={16} color="#1E3A8A" />
                  </View>
                )}
              </TouchableOpacity>
            ) : announcements.length > 0 ? (
              <View style={styles.endOfListRow}>
                <CheckCircle2 size={14} color="#94A3B8" />
                <Text style={styles.endOfListText}>{pt("You've reached the end of circulars")}</Text>
              </View>
            ) : null}
          </View>

          {/* TAB 2: CAMPUS EVENTS */}
          <View style={{ display: activeTab === 'events' ? 'flex' : 'none' }}>
            {events.length > 0 ? (
              events.map((event: any, idx: number) => {
                  const formattedDate = event.event_date
                    ? new Date(event.event_date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })
                    : 'Scheduled';

                  const isRegistered = event.is_registered || event.registered;
                  const isProcessing = registeringEventId === event.id;

                  return (
                    <TouchableOpacity
                      key={event.id || idx}
                      style={styles.card}
                      activeOpacity={0.9}
                      onPress={() => setSelectedDetail({ type: 'event', data: event })}
                    >
                      <View style={styles.cardHeader}>
                        <View style={[styles.priorityBadge, { backgroundColor: '#EFF6FF' }]}>
                          <Sparkles size={12} color="#2563EB" />
                          <Text style={[styles.priorityText, { color: '#1D4ED8' }]}>
                            {String(event.event_type || 'CAMPUS EVENT').toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.dateRow}>
                          <Calendar size={12} color="#94A3B8" />
                          <Text style={styles.dateText}>{formattedDate}</Text>
                        </View>
                      </View>

                      <Text style={styles.title} numberOfLines={2}>
                        {event.title}
                      </Text>

                      {/* Event Poster */}
                      <View style={styles.cardImageWrapper}>
                        <SafeAnnouncementImage
                          uri={event.image_url || event.poster_url}
                          style={styles.cardImage}
                          resizeMode="contain"
                          index={idx}
                        />
                        <View style={styles.imageTapHint}>
                          <Maximize2 size={11} color="#FFFFFF" />
                          <Text style={styles.imageTapHintText}>{pt('Tap for full view')}</Text>
                        </View>
                      </View>

                      {/* Event Meta Row (Time & Venue) */}
                      <View style={styles.eventMetaRow}>
                        {event.start_time ? (
                          <View style={styles.metaItem}>
                            <Clock size={13} color="#64748B" />
                            <Text style={styles.metaItemText}>
                              {event.start_time} {event.end_time ? `- ${event.end_time}` : ''}
                            </Text>
                          </View>
                        ) : null}

                        {event.location || event.venue ? (
                          <View style={styles.metaItem}>
                            <MapPin size={13} color="#64748B" />
                            <Text style={styles.metaItemText}>
                              {event.location || event.venue}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {event.description ? (
                        <View style={styles.bodyContainer}>
                          <Text style={styles.body} numberOfLines={3} ellipsizeMode="tail">
                            {event.description}
                          </Text>
                          <View style={styles.readMoreRow}>
                            <Text style={styles.readMoreText}>{pt('Read more')}</Text>
                            <ChevronRight size={14} color="#1E3A8A" />
                          </View>
                        </View>
                      ) : null}

                      {/* Event Registration Action */}
                      <TouchableOpacity
                        style={[
                          styles.eventActionBtn,
                          isRegistered && styles.eventActionBtnRegistered,
                        ]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          handleEventRegistration(event);
                        }}
                        disabled={isProcessing}
                        activeOpacity={0.8}
                      >
                        {isProcessing ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : isRegistered ? (
                          <>
                            <CheckCircle2 size={16} color="#FFFFFF" />
                            <Text style={styles.eventActionBtnText}>{pt('Registered • Tap to Cancel')}</Text>
                          </>
                        ) : (
                          <>
                            <CalendarDays size={16} color="#FFFFFF" />
                            <Text style={styles.eventActionBtnText}>{pt('Register for Event')}</Text>
                          </>
                        )}
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <View style={styles.emptyContainer}>
                  <Calendar size={36} color="#CBD5E1" />
                  <Text style={styles.emptyTitle}>{pt('No Upcoming Events')}</Text>
                  <Text style={styles.emptyText}>
                    {pt('There are no scheduled campus events at this moment. Check back soon!')}
                  </Text>
                </View>
              )}

            {/* Pagination footer for Campus Events */}
            {hasMoreMap.events ? (
              <TouchableOpacity
                style={styles.loadMoreButton}
                onPress={() => loadMore('events')}
                disabled={loadingMoreMap.events}
                activeOpacity={0.8}
              >
                {loadingMoreMap.events ? (
                  <View style={styles.loadMoreLoadingRow}>
                    <ActivityIndicator size="small" color="#1E3A8A" />
                    <Text style={styles.loadMoreLoadingText}>{pt('Loading more events...')}</Text>
                  </View>
                ) : (
                  <View style={styles.loadMoreRow}>
                    <Text style={styles.loadMoreText}>{pt('Load More Events')}</Text>
                    <ChevronRight size={16} color="#1E3A8A" />
                  </View>
                )}
              </TouchableOpacity>
            ) : events.length > 0 ? (
              <View style={styles.endOfListRow}>
                <CheckCircle2 size={14} color="#94A3B8" />
                <Text style={styles.endOfListText}>{pt("You've reached the end of events")}</Text>
              </View>
            ) : null}
          </View>

          {/* TAB 3: CAMPUS POLLS & VOTING */}
          <View style={{ display: activeTab === 'polls' ? 'flex' : 'none' }}>
            {polls.length > 0 ? (
              polls.map((poll: any) => {
                  const options: string[] = Array.isArray(poll.options) ? poll.options : [];
                  const totalVotes = poll.total_votes || 0;
                  const voteCounts: number[] = Array.isArray(poll.vote_counts) ? poll.vote_counts : [];
                  const timeLeft = poll.end_time ? new Date(poll.end_time).getTime() - Date.now() : null;
                  const isUrgent = timeLeft !== null && timeLeft > 0 && timeLeft < 86400000;
                  const isEnded = timeLeft !== null && timeLeft <= 0;
                  const isVotingThis = votingPollId === poll.id;

                  const formattedCreated = poll.created_at
                    ? new Date(poll.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '';
                  const formattedEnd = poll.end_time
                    ? new Date(poll.end_time).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })
                    : '';

                  return (
                    <View key={poll.id} style={styles.pollCard}>
                      {/* Top Header Badge Row */}
                      <View style={styles.pollHeaderRow}>
                        <View style={styles.pollTagBadge}>
                          <Vote size={12} color="#1E3A8A" />
                          <Text style={styles.pollTagText}>{pt('CAMPUS POLL')}</Text>
                        </View>

                        {poll.has_voted ? (
                          <View style={styles.pollStatusBadgeVoted}>
                            <CheckCircle2 size={12} color="#059669" />
                            <Text style={styles.pollStatusTextVoted}>{pt('VOTED')}</Text>
                          </View>
                        ) : isEnded ? (
                          <View style={styles.pollStatusBadgeEnded}>
                            <Clock size={12} color="#64748B" />
                            <Text style={styles.pollStatusTextEnded}>{pt('CLOSED')}</Text>
                          </View>
                        ) : isUrgent ? (
                          <View style={styles.pollStatusBadgeUrgent}>
                            <Clock size={12} color="#DC2626" />
                            <Text style={styles.pollStatusTextUrgent}>{pt('ENDING SOON')}</Text>
                          </View>
                        ) : (
                          <View style={styles.pollStatusBadgeActive}>
                            <Clock size={12} color="#1E3A8A" />
                            <Text style={styles.pollStatusTextActive}>{pt('ACTIVE')}</Text>
                          </View>
                        )}
                      </View>

                      {/* Poll Question */}
                      <Text style={styles.pollQuestionText}>{poll.question}</Text>

                      {/* Meta: Created Date, End Date, Total Votes */}
                      <View style={styles.pollMetaRow}>
                        {formattedCreated ? (
                          <View style={styles.dateRow}>
                            <Calendar size={11} color="#94A3B8" />
                            <Text style={styles.pollDateText}>{formattedCreated}</Text>
                          </View>
                        ) : null}
                        {formattedEnd ? (
                          <View style={styles.dateRow}>
                            <Clock size={11} color={isUrgent ? '#DC2626' : '#94A3B8'} />
                            <Text style={[styles.pollDateText, isUrgent && { color: '#DC2626', fontWeight: '700' }]}>
                              {isEnded ? pt('Closed') : `${pt('Ends')} ${formattedEnd}`}
                            </Text>
                          </View>
                        ) : null}
                        <Text style={styles.pollVotesCountText}>
                          {totalVotes} {totalVotes === 1 ? pt('Vote') : pt('Votes')}
                        </Text>
                      </View>

                      {/* If NOT voted & NOT ended: Interactive Voting Options */}
                      {!poll.has_voted && !isEnded ? (
                        <View style={styles.pollOptionsContainer}>
                          <Text style={styles.pollInstructionText}>{pt('Select an option to cast your vote:')}</Text>
                          {options.map((opt: string, optIdx: number) => {
                            const isSelected = selectedPollOptions[poll.id] === optIdx;
                            return (
                              <TouchableOpacity
                                key={optIdx}
                                style={[
                                  styles.pollOptionBtn,
                                  isSelected && styles.pollOptionBtnSelected,
                                  isVotingThis && { opacity: 0.6 },
                                ]}
                                onPress={() => setSelectedPollOptions((prev) => ({ ...prev, [poll.id]: optIdx }))}
                                disabled={isVotingThis}
                                activeOpacity={0.7}
                              >
                                <Text style={[styles.pollOptionBtnText, isSelected && styles.pollOptionBtnTextSelected]}>
                                  {opt}
                                </Text>
                                <View style={[styles.pollRadioCircle, isSelected && styles.pollRadioCircleSelected]}>
                                  {isVotingThis && isSelected ? (
                                    <ActivityIndicator size="small" color="#FFFFFF" />
                                  ) : isSelected ? (
                                    <View style={styles.pollRadioDotInner} />
                                  ) : null}
                                </View>
                              </TouchableOpacity>
                            );
                          })}

                          {selectedPollOptions[poll.id] !== undefined && (
                            <TouchableOpacity
                              style={[styles.confirmVoteBtn, isVotingThis && { opacity: 0.7 }]}
                              onPress={() => {
                                const selectedIdx = selectedPollOptions[poll.id];
                                const optText = options[selectedIdx];
                                handleVote(poll.id, selectedIdx, optText);
                              }}
                              disabled={isVotingThis}
                              activeOpacity={0.8}
                            >
                              {isVotingThis ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                              ) : (
                                <CheckCircle2 size={16} color="#FFFFFF" />
                              )}
                              <Text style={styles.confirmVoteBtnText}>{pt('Confirm & Cast Vote')}</Text>
                            </TouchableOpacity>
                          )}

                          <Text style={styles.pollConfidentialHint}>
                            {pt('Your response is anonymous and strictly confidential.')}
                          </Text>
                        </View>
                      ) : (
                        /* If VOTED or ENDED: Live Poll Breakdown & Percentages */
                        <View style={styles.pollResultsContainer}>
                          {poll.has_voted && (
                            <View style={styles.pollConfirmedBanner}>
                              <CheckCircle2 size={16} color="#059669" />
                              <Text style={styles.pollConfirmedText}>
                                {pt('Your vote has been recorded! Live breakdown:')}
                              </Text>
                            </View>
                          )}

                          <View style={styles.pollResultsList}>
                            {options.map((opt: string, optIdx: number) => {
                              const count = voteCounts[optIdx] || 0;
                              const divisor = totalVotes > 0 ? totalVotes : 1;
                              const pct = Math.round((count / divisor) * 100);
                              const isMyChoice = poll.selected_option === optIdx;

                              return (
                                <View
                                  key={optIdx}
                                  style={[styles.pollResultItem, isMyChoice && styles.pollResultItemMyChoice]}
                                >
                                  <View style={styles.pollResultItemHeader}>
                                    <View style={styles.pollResultItemLeft}>
                                      <Text
                                        style={[
                                          styles.pollResultOptionText,
                                          isMyChoice && styles.pollResultOptionTextMyChoice,
                                        ]}
                                      >
                                        {opt}
                                      </Text>
                                      {isMyChoice && (
                                        <View style={styles.myChoicePill}>
                                          <Text style={styles.myChoicePillText}>{pt('Your Choice ✓')}</Text>
                                        </View>
                                      )}
                                    </View>
                                    <Text
                                      style={[
                                        styles.pollResultPctText,
                                        isMyChoice && styles.pollResultPctTextMyChoice,
                                      ]}
                                    >
                                      {pct}% <Text style={styles.pollResultCountText}>({count})</Text>
                                    </Text>
                                  </View>

                                  {/* Visual Progress Bar */}
                                  <View style={styles.pollProgressBarTrack}>
                                    <View
                                      style={[
                                        styles.pollProgressBarFill,
                                        { width: `${pct}%` },
                                        isMyChoice ? styles.pollProgressBarFillMyChoice : null,
                                      ]}
                                    />
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyContainer}>
                  <Vote size={36} color="#CBD5E1" />
                  <Text style={styles.emptyTitle}>{pt('No Active Polls')}</Text>
                  <Text style={styles.emptyText}>
                    {pt('There are no open campus polls or voting sessions right now. Check back later!')}
                  </Text>
                </View>
              )}
          </View>
        </ScrollView>
      )}

      {/* ── DETAIL MODAL (FULL IMAGE & FULL DESCRIPTION) ── */}
      <Modal
        visible={!!selectedDetail}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setSelectedDetail(null)}
        statusBarTranslucent
      >
        <View style={styles.modalBackdrop}>
          <TouchableOpacity
            style={styles.modalBackdropTouchDismiss}
            activeOpacity={1}
            onPress={() => setSelectedDetail(null)}
          />
          <View style={[styles.modalCard, { maxHeight: Dimensions.get('window').height * 0.9 }]}>
            {/* Top Handle Pill */}
            <View style={styles.modalHandlePill} />

            {/* Header Row: Badge, Date, Close Button */}
            <View style={styles.modalHeaderRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <View style={styles.modalCategoryRow}>
                  {selectedDetail?.type === 'announcement' ? (
                    <View
                      style={[
                        styles.priorityBadge,
                        { backgroundColor: getPriorityStyle(selectedDetail.data.priority).bg },
                      ]}
                    >
                      <AlertCircle size={12} color={getPriorityStyle(selectedDetail.data.priority).text} />
                      <Text
                        style={[
                          styles.priorityText,
                          { color: getPriorityStyle(selectedDetail.data.priority).text },
                        ]}
                      >
                        {String(selectedDetail.data.priority || 'NORMAL').toUpperCase()}
                      </Text>
                    </View>
                  ) : (
                    <View style={[styles.priorityBadge, { backgroundColor: '#EFF6FF' }]}>
                      <Sparkles size={12} color="#2563EB" />
                      <Text style={[styles.priorityText, { color: '#1D4ED8' }]}>
                        {String(selectedDetail?.data.event_type || 'CAMPUS EVENT').toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View style={styles.dateRow}>
                    <Calendar size={12} color="#94A3B8" />
                    <Text style={styles.dateText}>
                      {selectedDetail?.type === 'announcement'
                        ? new Date(selectedDetail.data.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : selectedDetail?.data.event_date
                        ? new Date(selectedDetail.data.event_date).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Scheduled'}
                    </Text>
                  </View>
                </View>
              </View>

              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setSelectedDetail(null)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                activeOpacity={0.7}
              >
                <X size={18} color="#475569" />
              </TouchableOpacity>
            </View>

            {/* Scrollable Content */}
            <ScrollView
              showsVerticalScrollIndicator={true}
              contentContainerStyle={styles.modalScrollContent}
              overScrollMode="never"
            >
              {/* Full Title */}
              <Text style={styles.modalTitle}>{selectedDetail?.data.title}</Text>

              {/* Event Time & Venue (if Event) */}
              {selectedDetail?.type === 'event' && (
                <View style={styles.eventMetaRow}>
                  {selectedDetail.data.start_time ? (
                    <View style={styles.metaItem}>
                      <Clock size={13} color="#64748B" />
                      <Text style={styles.metaItemText}>
                        {selectedDetail.data.start_time}{' '}
                        {selectedDetail.data.end_time ? `- ${selectedDetail.data.end_time}` : ''}
                      </Text>
                    </View>
                  ) : null}

                  {selectedDetail.data.location || selectedDetail.data.venue ? (
                    <View style={styles.metaItem}>
                      <MapPin size={13} color="#64748B" />
                      <Text style={styles.metaItemText}>
                        {selectedDetail.data.location || selectedDetail.data.venue}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}

              {/* FULL IMAGE (Non-cropped full view) */}
              {(() => {
                const imgUri =
                  selectedDetail?.type === 'announcement'
                    ? selectedDetail.data.imageUrl
                    : selectedDetail?.data.image_url || selectedDetail?.data.poster_url;

                if (!imgUri) return null;

                return (
                  <View style={styles.modalImageWrapper}>
                    <SafeAnnouncementImage
                      uri={imgUri}
                      style={styles.modalFullImage}
                      resizeMode="contain"
                      immediate={true}
                    />
                    <TouchableOpacity
                      style={styles.zoomButton}
                      onPress={() => setFullScreenImageUrl(getStaticFileUrl(imgUri))}
                      activeOpacity={0.85}
                    >
                      <Maximize2 size={13} color="#FFFFFF" />
                      <Text style={styles.zoomButtonText}>{pt('Full Screen')}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })()}

              {/* FULL DESCRIPTION CONTAINER */}
              <View style={styles.modalBodyContainer}>
                <Text style={styles.modalBodyHeading}>
                  {selectedDetail?.type === 'announcement'
                    ? pt('Official Circular Details')
                    : pt('Event Overview & Information')}
                </Text>
                <Text style={styles.modalBodyText}>
                  {selectedDetail?.type === 'announcement'
                    ? selectedDetail?.data.content || pt('No additional content provided.')
                    : selectedDetail?.data.description || pt('No additional description provided.')}
                </Text>
              </View>

              {/* Category Pill */}
              {selectedDetail?.data.category && (
                <View style={[styles.footerRow, { marginBottom: 12 }]}>
                  <View style={styles.categoryPill}>
                    <Text style={styles.categoryText}>#{selectedDetail.data.category}</Text>
                  </View>
                </View>
              )}

              {/* Actions: Attachment Button for Circular */}
              {selectedDetail?.type === 'announcement' && selectedDetail.data.attachmentUrl ? (
                <TouchableOpacity
                  style={styles.attachmentButton}
                  onPress={() => openAttachment(selectedDetail.data.attachmentUrl)}
                  activeOpacity={0.8}
                >
                  <ExternalLink size={15} color="#FFFFFF" />
                  <Text style={styles.attachmentButtonText}>{pt('Open Official Attachment')}</Text>
                </TouchableOpacity>
              ) : null}

              {/* Actions: Event Registration Button for Events */}
              {selectedDetail?.type === 'event' && (
                <TouchableOpacity
                  style={[
                    styles.eventActionBtn,
                    (selectedDetail.data.is_registered || selectedDetail.data.registered) &&
                      styles.eventActionBtnRegistered,
                    { marginTop: 10, marginBottom: 16 },
                  ]}
                  onPress={async () => {
                    await handleEventRegistration(selectedDetail.data);
                    setSelectedDetail((prev) => {
                      if (!prev) return null;
                      const isNowReg = !(prev.data.is_registered || prev.data.registered);
                      return {
                        ...prev,
                        data: {
                          ...prev.data,
                          is_registered: isNowReg,
                          registered: isNowReg,
                        },
                      };
                    });
                  }}
                  disabled={registeringEventId === selectedDetail.data.id}
                  activeOpacity={0.8}
                >
                  {registeringEventId === selectedDetail.data.id ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (selectedDetail.data.is_registered || selectedDetail.data.registered) ? (
                    <>
                      <CheckCircle2 size={16} color="#FFFFFF" />
                      <Text style={styles.eventActionBtnText}>{pt('Registered • Tap to Cancel')}</Text>
                    </>
                  ) : (
                    <>
                      <CalendarDays size={16} color="#FFFFFF" />
                      <Text style={styles.eventActionBtnText}>{pt('Register for Event')}</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── FULL SCREEN IMAGE VIEWER MODAL ── */}
      <Modal
        visible={!!fullScreenImageUrl}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setFullScreenImageUrl(null)}
        statusBarTranslucent
      >
        <View style={styles.fullscreenBackdrop}>
          <TouchableOpacity
            style={styles.fullscreenCloseBtn}
            onPress={() => setFullScreenImageUrl(null)}
            hitSlop={{ top: 16, bottom: 16, left: 16, right: 16 }}
            activeOpacity={0.8}
          >
            <X size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <ScrollView
            maximumZoomScale={4}
            minimumZoomScale={1}
            contentContainerStyle={styles.fullscreenScrollContainer}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            centerContent
          >
            {fullScreenImageUrl && (
              <Image
                source={{ uri: fullScreenImageUrl }}
                style={styles.fullscreenImage}
                resizeMode="contain"
              />
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#F1F5F9',
  },
  notifBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifScreenTitle: {
    fontSize: 26,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.4,
  },
  tabBarContainer: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: '#F1F5F9',
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
  },
  tabBarPills: {
    gap: 8,
    paddingBottom: 12,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
  },
  filterChipActive: {
    backgroundColor: '#0B1E36',
  },
  filterChipText: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  notifMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  notifMetaCount: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  markAllReadText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 9,
    gap: 6,
  },
  tabButtonActive: {
    backgroundColor: '#FFFFFF',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#1E3A8A',
    fontWeight: '700',
  },
  tabBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabBadgeActive: {
    backgroundColor: '#EFF6FF',
  },
  tabBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  tabBadgeTextActive: {
    color: '#1D4ED8',
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loaderText: {
    fontSize: 13,
    color: '#64748B',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
  },
  permissionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 14,
    gap: 8,
  },
  permissionCardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  permissionIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionCardTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#92400E',
  },
  permissionCardSubtitle: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 1,
  },
  permissionCardBtn: {
    backgroundColor: '#92400E',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  permissionCardBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  cardImageWrapper: {
    width: '100%',
    height: 165,
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 10,
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  progressiveImageWrapper: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  posterSkeletonPlaceholder: {
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  posterSkeletonIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#334155',
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  eventMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginVertical: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  metaItemText: {
    fontSize: 11.5,
    color: '#475569',
    fontWeight: '500',
  },
  bodyContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  body: {
    fontSize: 13,
    color: '#334155',
    lineHeight: 20,
    fontWeight: '400',
  },
  attachmentButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E3A8A',
    borderRadius: 10,
    paddingVertical: 11,
    marginBottom: 10,
  },
  attachmentButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  eventActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 4,
  },
  eventActionBtnRegistered: {
    backgroundColor: '#059669',
  },
  eventActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  footerRow: {
    flexDirection: 'row',
    marginTop: 2,
  },
  categoryPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  categoryText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  emptyContainer: {
    padding: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginTop: 8,
  },
  emptyText: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
  },
  imageTapHint: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  imageTapHintText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  readMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  readMoreText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  // Detail Modal Styles
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'flex-end',
  },
  modalBackdropTouchDismiss: {
    flex: 1,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.15,
        shadowRadius: 12,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  modalHandlePill: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  modalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScrollContent: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 25,
    marginBottom: 8,
  },
  modalImageWrapper: {
    width: '100%',
    height: 270,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#0B1120',
    marginVertical: 12,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalFullImage: {
    width: '100%',
    height: '100%',
  },
  zoomButton: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  zoomButtonText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  modalBodyContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 14,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalBodyHeading: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1E3A8A',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  modalBodyText: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 22,
    fontWeight: '400',
  },
  // Fullscreen Image Viewer Modal Styles
  fullscreenBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.96)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenCloseBtn: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 52 : 36,
    right: 20,
    zIndex: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenScrollContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenImage: {
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height * 0.82,
  },
  tabUnvotedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D97706',
    marginLeft: -2,
  },
  // Polls Card Styling
  pollCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  pollHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pollTagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  pollTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E3A8A',
    letterSpacing: 0.5,
  },
  pollStatusBadgeActive: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pollStatusTextActive: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  pollStatusBadgeVoted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  pollStatusTextVoted: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  pollStatusBadgeUrgent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  pollStatusTextUrgent: {
    fontSize: 10,
    fontWeight: '700',
    color: '#DC2626',
  },
  pollStatusBadgeEnded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pollStatusTextEnded: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  pollQuestionText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 22,
  },
  pollMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  pollDateText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  pollVotesCountText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E3A8A',
    marginLeft: 'auto',
  },
  pollOptionsContainer: {
    gap: 8,
    paddingTop: 4,
  },
  pollInstructionText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 2,
  },
  pollOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  pollOptionBtnSelected: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1E3A8A',
  },
  pollOptionBtnText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    marginRight: 10,
  },
  pollOptionBtnTextSelected: {
    color: '#1E3A8A',
    fontWeight: '700',
  },
  pollRadioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  pollRadioCircleSelected: {
    borderColor: '#1E3A8A',
    backgroundColor: '#1E3A8A',
  },
  pollRadioDotInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  confirmVoteBtn: {
    backgroundColor: '#1E3A8A',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  confirmVoteBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  pollConfidentialHint: {
    fontSize: 10.5,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 4,
  },
  pollResultsContainer: {
    gap: 12,
    paddingTop: 4,
  },
  pollConfirmedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  pollConfirmedText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  pollResultsList: {
    gap: 10,
  },
  pollResultItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  pollResultItemMyChoice: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  pollResultItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pollResultItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  pollResultOptionText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#334155',
  },
  pollResultOptionTextMyChoice: {
    fontWeight: '700',
    color: '#1E3A8A',
  },
  myChoicePill: {
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  myChoicePillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pollResultPctText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
  },
  pollResultPctTextMyChoice: {
    color: '#1E3A8A',
  },
  pollResultCountText: {
    fontSize: 10.5,
    fontWeight: '500',
    color: '#94A3B8',
  },
  pollProgressBarTrack: {
    height: 7,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
    width: '100%',
  },
  pollProgressBarFill: {
    height: '100%',
    backgroundColor: '#64748B',
    borderRadius: 4,
  },
  pollProgressBarFillMyChoice: {
    backgroundColor: '#1E3A8A',
  },
  loadMoreButton: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginTop: 10,
    marginBottom: 20,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  loadMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  loadMoreLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadMoreLoadingText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  endOfListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 18,
    marginTop: 4,
    marginBottom: 16,
  },
  endOfListText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#94A3B8',
  },
});
