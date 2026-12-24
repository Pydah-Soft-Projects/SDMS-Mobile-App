import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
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
  Share,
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
  Newspaper,
  Download,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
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
  const [eventCategory, setEventCategory] = useState<string>('All');
  const [eventScope, setEventScope] = useState<'all' | 'registered'>('all');

  const eventCategories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const ev of events) {
      const cat = String(ev?.event_type || '').trim();
      if (cat) set.add(cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase());
    }
    return Array.from(set);
  }, [events]);

  const filteredEvents = useMemo(() => {
    return (events || []).filter((ev) => {
      if (eventScope === 'registered' && !(ev.is_registered || ev.registered)) return false;
      if (eventCategory !== 'All') {
        const cat = String(ev?.event_type || '').trim().toLowerCase();
        if (cat !== eventCategory.toLowerCase()) return false;
      }
      return true;
    });
  }, [events, eventScope, eventCategory]);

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
  const [selectedIssueKey, setSelectedIssueKey] = useState<string | null>(null);

  // Group real SDMS announcements into monthly Newsletter issues (newest first)
  const newsletterIssues = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        label: string;
        shortLabel: string;
        sortTime: number;
        items: Announcement[];
        coverUrl?: string | null;
        firstAttachmentUrl?: string | null;
      }
    >();

    announcements.forEach((item) => {
      const d = item.createdAt ? new Date(item.createdAt) : new Date();
      const valid = !Number.isNaN(d.getTime()) ? d : new Date();
      const year = valid.getFullYear();
      const month = valid.getMonth();
      const key = `${year}-${String(month + 1).padStart(2, '0')}`;
      const label = valid.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const shortLabel = valid.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          label,
          shortLabel,
          sortTime: new Date(year, month, 1).getTime(),
          items: [],
          coverUrl: null,
          firstAttachmentUrl: null,
        });
      }
      const g = groups.get(key)!;
      g.items.push(item);
      if (!g.coverUrl && item.imageUrl) {
        g.coverUrl = item.imageUrl;
      }
      if (!g.firstAttachmentUrl && item.attachmentUrl) {
        g.firstAttachmentUrl = item.attachmentUrl;
      }
    });

    return Array.from(groups.values()).sort((a, b) => b.sortTime - a.sortTime);
  }, [announcements]);

  const activeIssue = useMemo(() => {
    if (newsletterIssues.length === 0) return null;
    return (
      newsletterIssues.find((g) => g.key === selectedIssueKey) ||
      newsletterIssues[0]
    );
  }, [newsletterIssues, selectedIssueKey]);

  const pastIssues = useMemo(() => {
    if (!activeIssue) return [];
    return newsletterIssues.filter((g) => g.key !== activeIssue.key);
  }, [newsletterIssues, activeIssue]);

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
          setAnnouncements(res.data || []);
          setHasMoreMap((prev) => ({ ...prev, announcements: res.hasMore }));
        } else if (tab === 'events') {
          const res = await studentService.getEventsPaginated({ limit: PAGE_SIZE, offset: 0 });
          const filteredEvents = sortEventsNewestFirst(
            (res.data || []).filter((item: any) => String(item.event_type || '').toLowerCase() === 'event')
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
          {activeTab === 'events'
            ? 'Campus highlights'
            : activeTab === 'polls'
            ? 'Polls'
            : 'Campus Chronicle'}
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

          {/* TAB 1: ANNOUNCEMENTS (CAMPUS CHRONICLE / NEWSLETTER UI) */}
          <View style={{ display: activeTab === 'announcements' ? 'flex' : 'none' }}>
            {activeIssue ? (
              <>
                {/* Featured Monthly Issue Hero Card */}
                <TouchableOpacity
                  style={styles.nlHeroCard}
                  activeOpacity={0.92}
                  onPress={() =>
                    setSelectedDetail({
                      type: 'announcement',
                      data: activeIssue.items[0],
                    })
                  }
                >
                  <SafeAnnouncementImage
                    uri={activeIssue.coverUrl}
                    style={StyleSheet.absoluteFillObject}
                    index={0}
                    immediate
                  />
                  <LinearGradient
                    colors={[
                      'rgba(11, 30, 54, 0.25)',
                      'rgba(11, 30, 54, 0.72)',
                      'rgba(11, 30, 54, 0.94)',
                    ]}
                    locations={[0, 0.52, 1]}
                    style={StyleSheet.absoluteFillObject}
                  />
                  <View style={styles.nlHeroContent}>
                    <View style={styles.nlHeroEyebrowRow}>
                      <Newspaper size={13} color="#5EEAD4" />
                      <Text style={styles.nlHeroEyebrow}>
                        {pt('CAMPUS CHRONICLE')}
                      </Text>
                    </View>
                    <Text style={styles.nlHeroTitle}>
                      {activeIssue.label}
                    </Text>
                    <Text style={styles.nlHeroMeta} numberOfLines={2}>
                      {activeIssue.items.length}{' '}
                      {activeIssue.items.length === 1 ? 'story' : 'stories'} · Official SDMS circulars &amp; updates
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Primary Hero Action Buttons (Real actions only) */}
                <View style={styles.nlHeroActionsRow}>
                  {activeIssue.firstAttachmentUrl ? (
                    <TouchableOpacity
                      style={styles.nlPdfBtn}
                      onPress={() => openAttachment(activeIssue.firstAttachmentUrl!)}
                      activeOpacity={0.85}
                    >
                      <Download size={14} color="#0B1E36" />
                      <Text style={styles.nlPdfBtnText}>{pt('Open PDF')}</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.nlLeadBtn}
                    onPress={() =>
                      setSelectedDetail({
                        type: 'announcement',
                        data: activeIssue.items[0],
                      })
                    }
                    activeOpacity={0.85}
                  >
                    <Text style={styles.nlLeadBtnText}>
                      {activeIssue.firstAttachmentUrl
                        ? pt('Read lead story')
                        : pt('Read latest')}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Current Month Section */}
                <View style={styles.nlSectionHeader}>
                  <View style={styles.nlAccentBar} />
                  <Text style={styles.nlSectionTitle}>
                    {pt('This month')}
                  </Text>
                  <Text style={styles.nlSectionCount}>
                    {activeIssue.items.length}
                  </Text>
                </View>

                <View style={styles.nlStoriesList}>
                  {activeIssue.items.map((item, idx) => {
                    const formattedDate = new Date(item.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    });

                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.nlStoryCard}
                        activeOpacity={0.88}
                        onPress={() =>
                          setSelectedDetail({ type: 'announcement', data: item })
                        }
                      >
                        <View style={styles.nlStoryThumbWrap}>
                          <SafeAnnouncementImage
                            uri={item.imageUrl}
                            style={styles.nlStoryThumb}
                            index={idx}
                          />
                        </View>
                        <View style={styles.nlStoryBody}>
                          <Text style={styles.nlStoryTitle} numberOfLines={2}>
                            {item.title}
                          </Text>
                          <View style={styles.nlStoryTagRow}>
                            <Text style={styles.nlStorySub} numberOfLines={1}>
                              {formattedDate}
                              {(item as any).author ? ` · ${(item as any).author}` : ''}
                            </Text>
                            {item.attachmentUrl ? (
                              <ExternalLink size={12} color="#0D9488" />
                            ) : null}
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Previous months horizontal cover carousel */}
                {pastIssues.length > 0 ? (
                  <View style={styles.nlPastSection}>
                    <View style={styles.nlSectionHeader}>
                      <View style={styles.nlAccentBar} />
                      <Text style={styles.nlSectionTitle}>
                        {pt('Previous months')}
                      </Text>
                      <Text style={styles.nlSectionCount}>
                        {pastIssues.length}
                      </Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.nlPastRow}
                    >
                      {pastIssues.map((issue, idx) => (
                        <TouchableOpacity
                          key={issue.key}
                          style={styles.nlPastCard}
                          activeOpacity={0.86}
                          onPress={() => {
                            setSelectedIssueKey(issue.key);
                            scrollRef.current?.scrollTo({ y: 0, animated: true });
                          }}
                        >
                          <View style={styles.nlPastCoverWrap}>
                            <SafeAnnouncementImage
                              uri={issue.coverUrl}
                              style={styles.nlPastCover}
                              index={idx + 2}
                            />
                            <LinearGradient
                              colors={['transparent', 'rgba(11, 30, 54, 0.72)']}
                              style={StyleSheet.absoluteFillObject}
                            />
                            <View style={styles.nlPastCountBadge}>
                              <Text style={styles.nlPastCountText}>
                                {issue.items.length}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.nlPastLabel} numberOfLines={1}>
                            {issue.label}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </>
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

          {/* TAB 2: CAMPUS EVENTS (Redesigned Campus Highlights UI) */}
          <View style={{ display: activeTab === 'events' ? 'flex' : 'none' }}>
            {/* Segmented Pill Switch (Events | Registered) */}
            <View style={styles.evSegmentTrack}>
              <TouchableOpacity
                style={[styles.evSegmentBtn, eventScope === 'all' && styles.evSegmentBtnActive]}
                onPress={() => setEventScope('all')}
                activeOpacity={0.85}
              >
                <Text style={[styles.evSegmentText, eventScope === 'all' && styles.evSegmentTextActive]}>
                  {pt('Events')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.evSegmentBtn, eventScope === 'registered' && styles.evSegmentBtnActive]}
                onPress={() => setEventScope('registered')}
                activeOpacity={0.85}
              >
                <Text style={[styles.evSegmentText, eventScope === 'registered' && styles.evSegmentTextActive]}>
                  {pt('Registered')}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Category Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.evCatRow}
            >
              {eventCategories.map((cat: string) => {
                const isActive = eventCategory === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.evCatPill, isActive && styles.evCatPillActive]}
                    onPress={() => setEventCategory(cat)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.evCatText, isActive && styles.evCatTextActive]}>{cat}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {filteredEvents.length > 0 ? (
              filteredEvents.map((event: any, idx: number) => {
                  const evDate = event.event_date ? new Date(event.event_date) : null;
                  const dayNum = evDate && !Number.isNaN(evDate.getTime()) ? String(evDate.getDate()) : '—';
                  const monStr = evDate && !Number.isNaN(evDate.getTime())
                    ? evDate.toLocaleDateString('en-US', { month: 'short' })
                    : 'Soon';
                  const isRegistered = event.is_registered || event.registered;
                  const isProcessing = registeringEventId === event.id;

                  return (
                    <TouchableOpacity
                      key={event.id || idx}
                      style={styles.evCard}
                      activeOpacity={0.92}
                      onPress={() => setSelectedDetail({ type: 'event', data: event })}
                    >
                      <View style={styles.evBannerBox}>
                        <SafeAnnouncementImage
                          uri={event.image_url || event.poster_url || event.banner_image}
                          style={styles.evBannerImg}
                          resizeMode="cover"
                          index={idx}
                        />
                        <View style={styles.evCatBadge}>
                          <Text style={styles.evCatBadgeText}>
                            {String(event.event_type || 'EVENT').toUpperCase()}
                          </Text>
                        </View>
                        <View style={styles.evDateFloat}>
                          <Text style={styles.evDateDay}>{dayNum}</Text>
                          <Text style={styles.evDateMon}>{monStr}</Text>
                        </View>
                      </View>

                      <View style={styles.evBody}>
                        <Text style={styles.evTitle} numberOfLines={2}>
                          {event.title}
                        </Text>
                        <Text style={styles.evMetaLine} numberOfLines={1}>
                          {[
                            event.start_time || '',
                            event.location || event.venue || 'Campus',
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </Text>

                        <View style={styles.evFooterRow}>
                          <Text style={styles.evSpotsText} numberOfLines={1}>
                            {event.max_participants
                              ? `${event.max_participants} max spots`
                              : isRegistered
                              ? 'You are registered'
                              : 'Open for students'}
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.evRegisterBtn,
                              isRegistered && styles.evRegisterBtnDone,
                            ]}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              if (isRegistered) {
                                setSelectedDetail({ type: 'event', data: event });
                              } else {
                                handleEventRegistration(event);
                              }
                            }}
                            disabled={isProcessing}
                            activeOpacity={0.85}
                          >
                            {isProcessing ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <Text
                                style={[
                                  styles.evRegisterBtnText,
                                  isRegistered && { color: '#0F766E' },
                                ]}
                              >
                                {isRegistered ? pt('Registered ✓') : pt('View & register')}
                              </Text>
                            )}
                          </TouchableOpacity>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <View style={styles.emptyContainer}>
                  <Calendar size={36} color="#CBD5E1" />
                  <Text style={styles.emptyTitle}>{pt('No Campus Events')}</Text>
                  <Text style={styles.emptyText}>
                    {pt('No matching events found right now.')}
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
        animationType="slide"
        transparent={false}
        onRequestClose={() => setSelectedDetail(null)}
        statusBarTranslucent
      >
        {selectedDetail?.type === 'event' ? (() => {
          const ev = selectedDetail.data;
          const evImgUri = ev.image_url || ev.poster_url || ev.banner_image;
          const evDateStr = ev.event_date
            ? new Date(ev.event_date).toLocaleDateString('en-US', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })
            : '';
          const whenText = [evDateStr, [ev.start_time, ev.end_time].filter(Boolean).join(' to ')]
            .filter(Boolean)
            .join(', ');
          const organizerText = ev.organizer || ev.club_name || ev.coordinator || ev.host || '';
          const venueText = ev.location || ev.venue || '';
          const feeText =
            ev.fee && Number(ev.fee) > 0
              ? `₹${Number(ev.fee).toLocaleString('en-IN')}`
              : ev.registration_fee && Number(ev.registration_fee) > 0
              ? `₹${Number(ev.registration_fee).toLocaleString('en-IN')}`
              : 'Free';
          const formatText = ev.max_team_size
            ? `Team of ${ev.max_team_size}`
            : ev.team_size
            ? `Team of ${ev.team_size}`
            : ev.format || '';
          const isReg = Boolean(ev.is_registered || ev.registered);
          const isBusy = registeringEventId === ev.id;

          return (
            <View style={styles.evDetailScreen}>
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingBottom: 100 }}
                showsVerticalScrollIndicator={false}
              >
                {/* Hero Banner */}
                <View style={styles.evDetailHero}>
                  <SafeAnnouncementImage
                    uri={evImgUri}
                    style={styles.evDetailHeroImg}
                    resizeMode="cover"
                    immediate={true}
                  />
                  <View style={styles.evDetailHeroOverlay} />

                  {/* Top Floating Bar: Back + Share */}
                  <View style={[styles.evDetailTopBar, { paddingTop: Math.max(insets.top, 14) + 8 }]}>
                    <TouchableOpacity
                      style={styles.evDetailCircleBtn}
                      onPress={() => setSelectedDetail(null)}
                      activeOpacity={0.85}
                    >
                      <ChevronLeft size={22} color="#0B1E36" />
                    </TouchableOpacity>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {evImgUri ? (
                        <TouchableOpacity
                          style={styles.evDetailShareBtn}
                          onPress={() => setFullScreenImageUrl(getStaticFileUrl(evImgUri))}
                          activeOpacity={0.85}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                            <Maximize2 size={14} color="#0B1E36" />
                            <Text style={styles.evDetailShareText}>{pt('Full image')}</Text>
                          </View>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.evDetailShareBtn}
                        onPress={() => {
                          Share.share({
                            message: `${ev.title}${whenText ? `\n${whenText}` : ''}${venueText ? `\nVenue: ${venueText}` : ''}`,
                          }).catch(() => {});
                        }}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.evDetailShareText}>{pt('Share')}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Hero Bottom Title & Organizer */}
                  <View style={styles.evDetailHeroBottom}>
                    <View style={styles.evDetailCatPill}>
                      <Text style={styles.evDetailCatText}>
                        {String(ev.event_type || 'EVENT').toUpperCase()}
                      </Text>
                    </View>
                    <Text style={styles.evDetailTitle}>{ev.title}</Text>
                    {organizerText ? (
                      <Text style={styles.evDetailOrg}>by {organizerText} ›</Text>
                    ) : null}
                  </View>
                </View>

                {/* White Rounded Details Card */}
                <View style={styles.evDetailBodyWrap}>
                  <View style={styles.evDetailCard}>
                    {whenText ? (
                      <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                        <Text style={styles.evDetailLabel}>{pt('When')}</Text>
                        <Text style={styles.evDetailValue}>{whenText}</Text>
                      </View>
                    ) : null}

                    {venueText ? (
                      <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                        <Text style={styles.evDetailLabel}>{pt('Venue')}</Text>
                        <Text style={styles.evDetailValue}>{venueText}</Text>
                      </View>
                    ) : null}

                    {organizerText ? (
                      <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                        <Text style={styles.evDetailLabel}>{pt('Organiser')}</Text>
                        <Text style={styles.evDetailValue}>{organizerText}</Text>
                      </View>
                    ) : null}

                    {ev.eligibility || ev.target_audience ? (
                      <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                        <Text style={styles.evDetailLabel}>{pt('Who can join')}</Text>
                        <Text style={styles.evDetailValue}>{ev.eligibility || ev.target_audience}</Text>
                      </View>
                    ) : null}

                    {formatText ? (
                      <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                        <Text style={styles.evDetailLabel}>{pt('Format')}</Text>
                        <Text style={styles.evDetailValue}>{formatText}</Text>
                      </View>
                    ) : null}

                    <View style={[styles.evDetailRow, ev.description ? styles.evDetailDivider : null]}>
                      <Text style={styles.evDetailLabel}>{pt('Fee')}</Text>
                      <Text style={styles.evDetailValue}>{feeText}</Text>
                    </View>

                    {ev.description ? (
                      <View style={{ paddingTop: 14 }}>
                        <Text style={styles.evDetailDesc}>{ev.description}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </ScrollView>

              {/* Sticky Bottom CTA Button */}
              <View style={[styles.evDetailFooter, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
                <TouchableOpacity
                  style={[styles.evDetailCtaBtn, isReg && styles.evDetailCtaBtnDone]}
                  onPress={async () => {
                    await handleEventRegistration(ev);
                    setSelectedDetail((prev) => {
                      if (!prev) return null;
                      const isNowReg = !(prev.data.is_registered || prev.data.registered);
                      return {
                        ...prev,
                        data: { ...prev.data, is_registered: isNowReg, registered: isNowReg },
                      };
                    });
                  }}
                  disabled={isBusy}
                  activeOpacity={0.85}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={[styles.evDetailCtaText, isReg && { color: '#0F766E' }]}>
                      {isReg ? pt('Registered • Tap to Cancel') : pt('Register for event')}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          );
        })() : selectedDetail?.type === 'announcement' ? (() => {
          const ann = selectedDetail.data;
          const annDateStr = ann.createdAt
            ? new Date(ann.createdAt).toLocaleDateString('en-US', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })
            : 'Recent';
          const priorityLabel = String(ann.priority || 'NORMAL').toUpperCase();

          return (
            <View style={styles.evDetailScreen}>
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingBottom: 100 }}
                showsVerticalScrollIndicator={false}
              >
                {/* Hero Banner */}
                <View style={styles.evDetailHero}>
                  <SafeAnnouncementImage
                    uri={ann.imageUrl}
                    style={styles.evDetailHeroImg}
                    resizeMode="cover"
                    immediate={true}
                  />
                  <View style={styles.evDetailHeroOverlay} />

                  {/* Top Floating Bar: Back + Share */}
                  <View style={[styles.evDetailTopBar, { paddingTop: Math.max(insets.top, 14) + 8 }]}>
                    <TouchableOpacity
                      style={styles.evDetailCircleBtn}
                      onPress={() => setSelectedDetail(null)}
                      activeOpacity={0.85}
                    >
                      <ChevronLeft size={22} color="#0B1E36" />
                    </TouchableOpacity>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {ann.imageUrl ? (
                        <TouchableOpacity
                          style={styles.evDetailShareBtn}
                          onPress={() => setFullScreenImageUrl(getStaticFileUrl(ann.imageUrl))}
                          activeOpacity={0.85}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                            <Maximize2 size={14} color="#0B1E36" />
                            <Text style={styles.evDetailShareText}>{pt('Full image')}</Text>
                          </View>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        style={styles.evDetailShareBtn}
                        onPress={() => {
                          Share.share({
                            message: `${ann.title}\n${ann.content || ''}`,
                          }).catch(() => {});
                        }}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.evDetailShareText}>{pt('Share')}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Hero Bottom Title & Category */}
                  <View style={styles.evDetailHeroBottom}>
                    <View style={styles.evDetailCatPill}>
                      <Text style={styles.evDetailCatText}>{priorityLabel}</Text>
                    </View>
                    <Text style={styles.evDetailTitle}>{ann.title}</Text>
                    {ann.category ? (
                      <Text style={styles.evDetailOrg}>#{ann.category} • {annDateStr}</Text>
                    ) : (
                      <Text style={styles.evDetailOrg}>{annDateStr}</Text>
                    )}
                  </View>
                </View>

                {/* White Rounded Details Card */}
                <View style={styles.evDetailBodyWrap}>
                  <View style={styles.evDetailCard}>
                    <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                      <Text style={styles.evDetailLabel}>{pt('Published')}</Text>
                      <Text style={styles.evDetailValue}>{annDateStr}</Text>
                    </View>

                    {ann.category ? (
                      <View style={[styles.evDetailRow, styles.evDetailDivider]}>
                        <Text style={styles.evDetailLabel}>{pt('Category')}</Text>
                        <Text style={styles.evDetailValue}>{ann.category}</Text>
                      </View>
                    ) : null}

                    <View style={[styles.evDetailRow, ann.content ? styles.evDetailDivider : null]}>
                      <Text style={styles.evDetailLabel}>{pt('Priority')}</Text>
                      <Text style={styles.evDetailValue}>{priorityLabel}</Text>
                    </View>

                    {ann.content ? (
                      <View style={{ paddingTop: 14 }}>
                        <Text style={styles.evDetailDesc}>{ann.content}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </ScrollView>

              {/* Sticky Bottom CTA Button */}
              <View style={[styles.evDetailFooter, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
                {ann.attachmentUrl ? (
                  <TouchableOpacity
                    style={styles.evDetailCtaBtn}
                    onPress={() => openAttachment(ann.attachmentUrl)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.evDetailCtaText}>{pt('Open Official Attachment')}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.evDetailCtaBtn}
                    onPress={() => setSelectedDetail(null)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.evDetailCtaText}>{pt('Done')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })() : null}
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
  // Newsletter / Campus Chronicle UI styles
  nlHeroCard: {
    height: 228,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#0B1E36',
    justifyContent: 'flex-end',
    marginBottom: 12,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  nlHeroContent: {
    padding: 18,
    gap: 6,
  },
  nlHeroEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nlHeroEyebrow: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    letterSpacing: 1,
    color: '#5EEAD4',
  },
  nlHeroTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 27,
    lineHeight: 32,
    color: '#FFFFFF',
  },
  nlHeroMeta: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: 'rgba(226, 232, 240, 0.92)',
    lineHeight: 17,
  },
  nlHeroActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  nlPdfBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  nlPdfBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0B1E36',
  },
  nlLeadBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#5EEAD4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nlLeadBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#042F2E',
  },
  nlSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  nlAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#13B9A7',
  },
  nlSectionTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16.5,
    color: '#0B1E36',
    flex: 1,
  },
  nlSectionCount: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0D9488',
  },
  nlStoriesList: {
    gap: 12,
    marginBottom: 20,
  },
  nlStoryCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#EEF2F7',
  },
  nlStoryThumbWrap: {
    width: 102,
    height: 104,
    backgroundColor: '#0B1E36',
    overflow: 'hidden',
  },
  nlStoryThumb: {
    width: '100%',
    height: '100%',
  },
  nlStoryBody: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
    gap: 4,
  },
  nlStoryTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  nlStoryTag: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: '#0D9488',
  },
  nlStoryTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    lineHeight: 19,
    color: '#0B1E36',
  },
  nlStorySub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#64748B',
  },
  nlPastSection: {
    marginBottom: 14,
  },
  nlPastRow: {
    gap: 12,
    paddingRight: 8,
  },
  nlPastCard: {
    width: 118,
    gap: 6,
  },
  nlPastCoverWrap: {
    width: 118,
    height: 144,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0B1E36',
  },
  nlPastCover: {
    width: '100%',
    height: '100%',
  },
  nlPastCountBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(11, 30, 54, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.45)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  nlPastCountText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#5EEAD4',
  },
  nlPastLabel: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: '#0B1E36',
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

  // Campus Highlights (Events) Redesigned Styles
  evSegmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 16,
    padding: 4,
    marginBottom: 12,
  },
  evSegmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: 'center',
  },
  evSegmentBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  evSegmentText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
  },
  evSegmentTextActive: {
    color: '#0B1E36',
    fontWeight: '700',
  },
  evCatRow: {
    gap: 8,
    paddingBottom: 14,
  },
  evCatPill: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  evCatPillActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  evCatText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  evCatTextActive: {
    color: '#FFFFFF',
  },
  evCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  evBannerBox: {
    width: '100%',
    height: 168,
    backgroundColor: '#0B1E36',
    position: 'relative',
  },
  evBannerImg: {
    width: '100%',
    height: '100%',
  },
  evCatBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  evCatBadgeText: {
    color: '#0B1E36',
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  evDateFloat: {
    position: 'absolute',
    bottom: -16,
    right: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
    minWidth: 48,
  },
  evDateDay: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0B1E36',
    lineHeight: 19,
  },
  evDateMon: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  evBody: {
    padding: 16,
    paddingTop: 18,
  },
  evTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0B1E36',
    marginBottom: 4,
    paddingRight: 52,
  },
  evMetaLine: {
    fontSize: 12.5,
    color: '#64748B',
    marginBottom: 14,
  },
  evFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  evSpotsText: {
    flex: 1,
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '500',
  },
  evRegisterBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
  },
  evRegisterBtnDone: {
    backgroundColor: '#CCFBF1',
  },
  evRegisterBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },

  // Event Details Full-Screen Modal
  evDetailScreen: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  evDetailHero: {
    height: 270,
    backgroundColor: '#0B1E36',
    position: 'relative',
    justifyContent: 'space-between',
  },
  evDetailHeroImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  evDetailHeroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11,30,54,0.62)',
  },
  evDetailTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    zIndex: 2,
  },
  evDetailCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  evDetailShareBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
  },
  evDetailShareText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1E36',
  },
  evDetailHeroBottom: {
    paddingHorizontal: 20,
    paddingBottom: 22,
    zIndex: 2,
  },
  evDetailCatPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 10,
  },
  evDetailCatText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0B1E36',
    letterSpacing: 0.4,
  },
  evDetailTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  evDetailOrg: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#2DD4BF',
  },
  evDetailBodyWrap: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  evDetailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  evDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
    gap: 12,
  },
  evDetailDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  evDetailLabel: {
    width: 96,
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  evDetailValue: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1E36',
    lineHeight: 19,
  },
  evDetailDesc: {
    fontSize: 13.5,
    color: '#475569',
    lineHeight: 20,
    paddingBottom: 12,
  },
  evDetailFooter: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  evDetailCtaBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 16,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evDetailCtaBtnDone: {
    backgroundColor: '#E6FBF6',
  },
  evDetailCtaText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
