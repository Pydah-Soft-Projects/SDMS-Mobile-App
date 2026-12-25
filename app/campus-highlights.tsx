import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CalendarDays,
  ChevronLeft,
  Trophy,
} from 'lucide-react-native';
import api, { getStaticFileUrl } from '../src/config/api';
import studentService from '../src/services/studentService';
import DefaultEventPoster from '../src/components/DefaultEventPoster';
import SweetAlert from '../src/components/SweetAlert';
import { classifyAnnouncement, isExamRelated } from '../src/utils/filterUtils';
import { FontFamily } from '../src/theme/typography';
import {
  Announcement,
  AnnouncementAchievementData,
  AnnouncementAchievementStudent,
} from '../src/types';

type TabKey = 'events' | 'achievements';

function formatCategoryLabel(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Event';
  return cleaned
    .toLowerCase()
    .split(/[\s_-]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function getSpotsMeta(event: any): string {
  const parts: string[] = [];
  const teamSize = Number(event?.max_team_size || event?.team_size || 0);
  if (teamSize > 1) {
    parts.push(`Teams of ${teamSize}`);
  }
  const maxSeats = Number(event?.max_seats || event?.max_participants || 0);
  const regCount = Number(event?.registered_count || 0);
  if (maxSeats > 0) {
    const left = Math.max(0, maxSeats - regCount);
    parts.push(left === 0 ? 'Full' : `${left} spot${left === 1 ? '' : 's'} left`);
  } else if (event?.is_registered || event?.registered) {
    parts.push('You are registered');
  } else if (parts.length === 0) {
    parts.push('Open for registration');
  }
  return parts.join(' · ');
}

function getEventImageUri(event: any): string {
  const raw = String(
    event?.image_url || event?.poster_url || event?.banner_image || ''
  ).trim();
  if (
    !raw ||
    raw.toLowerCase() === 'null' ||
    raw.toLowerCase() === 'undefined' ||
    /\.svg(\?.*)?$/i.test(raw)
  ) {
    return '';
  }
  return getStaticFileUrl(raw);
}

function buildCalendarUrl(event: any): string {
  const title = encodeURIComponent(String(event?.title || 'Campus Event'));
  const venue = encodeURIComponent(String(event?.location || event?.venue || ''));
  const details = encodeURIComponent(String(event?.description || event?.content || ''));
  const evDate = event?.event_date ? new Date(event.event_date) : null;
  let datesParam = '';
  if (evDate && !Number.isNaN(evDate.getTime())) {
    const y = evDate.getFullYear();
    const m = String(evDate.getMonth() + 1).padStart(2, '0');
    const d = String(evDate.getDate()).padStart(2, '0');
    const start = `${y}${m}${d}`;
    const next = new Date(evDate.getTime() + 86400000);
    const end = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(
      next.getDate()
    ).padStart(2, '0')}`;
    datesParam = `&dates=${start}/${end}`;
  }
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}${datesParam}&location=${venue}&details=${details}`;
}

function getOrganizerLines(event: any): { club: string; people: string[] } {
  const club = String(
    event?.club_name || event?.organized_by || event?.department || ''
  ).trim();
  const people: string[] = [];
  const lead = event?.organizer_name || event?.organizer || event?.faculty_coordinator || '';
  if (lead) people.push(String(lead).trim());
  const studentLead = event?.student_lead || event?.student_coordinator || '';
  if (studentLead) people.push(`${String(studentLead).trim()} (student lead)`);
  if (people.length === 0 && club) people.push(club);
  return { club, people };
}

function getEligibilityText(event: any): string {
  if (event?.eligibility) return String(event.eligibility).trim();
  if (event?.target_audience) return String(event.target_audience).trim();
  const parts: string[] = [];
  if (event?.target_year && String(event.target_year).toLowerCase() !== 'all') {
    parts.push(`Year ${event.target_year}`);
  }
  if (event?.target_branch && String(event.target_branch).toLowerCase() !== 'all') {
    parts.push(String(event.target_branch));
  }
  return parts.length > 0 ? parts.join(', ') : 'All students';
}

export default function CampusHighlightsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ tab?: string }>();

  const [activeTab, setActiveTab] = useState<TabKey>(
    params.tab === 'achievements' ? 'achievements' : 'events'
  );
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [events, setEvents] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [registeringId, setRegisteringId] = useState<number | string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<any | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [evRes, annRes] = await Promise.allSettled([
        studentService.getEvents(),
        studentService.getAnnouncements(),
      ]);

      if (annRes.status === 'fulfilled' && Array.isArray(annRes.value)) {
        setAnnouncements(annRes.value);
      }
      if (evRes.status === 'fulfilled' && Array.isArray(evRes.value)) {
        const annEvents = (annRes.status === 'fulfilled' && Array.isArray(annRes.value)
          ? annRes.value
          : []
        )
          .filter((a: any) => !isExamRelated(a) && classifyAnnouncement(a) === 'event')
          .map((a: any) => ({
            ...a,
            id: `announcement-${a.id}`,
            event_type: 'EVENT',
            event_date: a.createdAt,
            venue: a.category || 'Campus',
            description: a.content,
            image_url: a.imageUrl,
            _isAnnouncement: true,
          }));
        const rawEvents = evRes.value.filter((e: any) => !isExamRelated(e));
        const combined = [...rawEvents, ...annEvents].sort((a: any, b: any) => {
          const tA = new Date(a.event_date || a.createdAt || 0).getTime();
          const tB = new Date(b.event_date || b.createdAt || 0).getTime();
          if (tB !== tA) return tB - tA;
          return Number(String(b.id).replace(/\D/g, '') || 0) - Number(String(a.id).replace(/\D/g, '') || 0);
        });
        setEvents(combined);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  // Dynamic category chips from real events
  const eventCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = ['All'];
    for (const ev of events) {
      const raw = String(ev?.event_type || '').trim();
      if (!raw) continue;
      const formatted = formatCategoryLabel(raw);
      const key = formatted.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(formatted);
      }
    }
    return list;
  }, [events]);

  const filteredEvents = useMemo(() => {
    if (selectedCategory === 'All') return events;
    const target = selectedCategory.toLowerCase();
    return events.filter(
      (ev) => formatCategoryLabel(String(ev?.event_type || '')).toLowerCase() === target
    );
  }, [events, selectedCategory]);

  // Real student achievement / leaderboard announcements
  const achievementItems = useMemo(() => {
    const items: Array<{
      announcement: Announcement;
      data: AnnouncementAchievementData;
      students: AnnouncementAchievementStudent[];
    }> = [];

    for (const announcement of announcements) {
      const data = announcement.achievement_data;
      const type = String(announcement.announcement_type || '').trim().toLowerCase();
      const isLeaderboardType =
        type === 'achievement' ||
        type === 'leaderboard' ||
        type === 'leader_board' ||
        type === 'leader board';
      if (!isLeaderboardType || !data) continue;

      const students = data.students?.length
        ? data.students
        : data.student_name
          ? [
              {
                id: data.id,
                student_name: data.student_name,
                branch: data.branch,
                year_sem: data.year_sem,
                roll_no: data.roll_no,
                student_photo: data.student_photo,
              },
            ]
          : [];
      const named = students.filter((s) => s.student_name?.trim());
      if (named.length) items.push({ announcement, data, students: named });
    }

    return items.sort(
      (a, b) =>
        new Date(b.announcement.createdAt).getTime() -
        new Date(a.announcement.createdAt).getTime()
    );
  }, [announcements]);

  const handleToggleRegistration = async (event: any) => {
    const eventId = event.id;
    const isRegistered = Boolean(event.is_registered || event.registered);
    setRegisteringId(eventId);
    try {
      if (isRegistered) {
        await api.delete(`/events/${eventId}/register`);
        SweetAlert.info('Registration Cancelled', 'Your registration has been cancelled.');
      } else {
        await api.post(`/events/${eventId}/register`);
        SweetAlert.success('Registered!', 'You are registered for this event.');
      }
      setEvents((prev) =>
        prev.map((e) => {
          if (e.id !== eventId) return e;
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
        })
      );
      setSelectedEvent((prev: any) => {
        if (!prev || prev.id !== eventId) return prev;
        const nextStatus = !isRegistered;
        const currentCount = Number(prev.registered_count || 0);
        const nextCount = Math.max(0, currentCount + (nextStatus ? 1 : -1));
        return {
          ...prev,
          is_registered: nextStatus,
          registered: nextStatus,
          registered_count: nextCount,
          is_full: prev.max_seats ? nextCount >= Number(prev.max_seats) : false,
        };
      });
    } catch (err: any) {
      const msg =
        err.response?.data?.message || err.message || 'Action failed. Please try again.';
      SweetAlert.error('Event Registration', msg);
    } finally {
      setRegisteringId(null);
    }
  };

  const handleShareEvent = async (event: any) => {
    try {
      const evDate = event.event_date
        ? new Date(event.event_date).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })
        : '';
      const when = [evDate, event.start_time].filter(Boolean).join(' · ');
      const venue = event.location || event.venue || '';
      await Share.share({
        message: [event.title, when, venue ? `Venue: ${venue}` : '']
          .filter(Boolean)
          .join('\n'),
      });
    } catch {
      // user cancelled share
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ChevronLeft size={22} color="#0B1E36" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Campus highlights</Text>
      </View>

      {/* Segmented Tabs: Events | Achievements */}
      <View style={styles.segmentTrack}>
        <TouchableOpacity
          style={[styles.segmentBtn, activeTab === 'events' && styles.segmentBtnActive]}
          onPress={() => setActiveTab('events')}
          activeOpacity={0.85}
        >
          <Text style={[styles.segmentText, activeTab === 'events' && styles.segmentTextActive]}>
            Events
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segmentBtn, activeTab === 'achievements' && styles.segmentBtnActive]}
          onPress={() => setActiveTab('achievements')}
          activeOpacity={0.85}
        >
          <Text
            style={[
              styles.segmentText,
              activeTab === 'achievements' && styles.segmentTextActive,
            ]}
          >
            Achievements
          </Text>
        </TouchableOpacity>
      </View>

      {/* Category Chips (Events tab) */}
      {activeTab === 'events' && (
        <View style={styles.chipsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {eventCategories.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[styles.chip, isActive && styles.chipActive]}
                  onPress={() => setSelectedCategory(cat)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Body */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#0B1E36" />
          </View>
        ) : activeTab === 'events' ? (
          filteredEvents.length > 0 ? (
            filteredEvents.map((event, idx) => {
              const evDate = event.event_date ? new Date(event.event_date) : null;
              const hasDate = Boolean(evDate && !Number.isNaN(evDate.getTime()));
              const dayNum = hasDate ? String(evDate!.getDate()) : '—';
              const monStr = hasDate
                ? evDate!.toLocaleDateString('en-US', { month: 'short' })
                : 'Soon';
              const imgUri = getEventImageUri(event);
              const imgKey = `${event.id}:${imgUri}`;
              const showRemote = Boolean(imgUri) && !failedImages[imgKey];
              const isRegistered = Boolean(event.is_registered || event.registered);
              const metaLine = [event.start_time || '', event.location || event.venue || 'Campus']
                .filter(Boolean)
                .join(' · ');

              return (
                <TouchableOpacity
                  key={event.id || idx}
                  style={styles.eventCard}
                  activeOpacity={0.94}
                  onPress={() => setSelectedEvent(event)}
                >
                  <View style={styles.bannerWrap}>
                    <DefaultEventPoster style={styles.bannerImg} />
                    {showRemote && (
                      <>
                        <Image
                          source={{ uri: imgUri }}
                          style={styles.bannerImg}
                          resizeMode="cover"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [imgKey]: true }))
                          }
                        />
                        <LinearGradient
                          colors={['rgba(11,30,54,0.28)', 'rgba(11,30,54,0.06)']}
                          style={StyleSheet.absoluteFillObject}
                        />
                      </>
                    )}

                    {/* Top-left category badge */}
                    <View style={styles.catBadge}>
                      <Text style={styles.catBadgeText} numberOfLines={1}>
                        {String(event.event_type || 'EVENT').toUpperCase()}
                      </Text>
                    </View>

                    {/* Bottom-right floating date badge */}
                    <View style={styles.dateBadge}>
                      <Text style={styles.dateDay}>{dayNum}</Text>
                      <Text style={styles.dateMon}>{monStr}</Text>
                    </View>
                  </View>

                  <View style={styles.cardBody}>
                    <Text style={styles.cardTitle} numberOfLines={2}>
                      {event.title}
                    </Text>
                    {metaLine ? (
                      <Text style={styles.cardMeta} numberOfLines={1}>
                        {metaLine}
                      </Text>
                    ) : null}

                    <View style={styles.cardFooter}>
                      <Text style={styles.spotsText} numberOfLines={1}>
                        {getSpotsMeta(event)}
                      </Text>
                      <TouchableOpacity
                        style={[
                          styles.registerBtn,
                          isRegistered && styles.registerBtnDone,
                        ]}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          setSelectedEvent(event);
                        }}
                        activeOpacity={0.85}
                      >
                        <Text
                          style={[
                            styles.registerBtnText,
                            isRegistered && styles.registerBtnTextDone,
                          ]}
                        >
                          {event._isAnnouncement
                            ? 'View'
                            : isRegistered
                            ? 'Registered ✓'
                            : 'View & register'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={styles.emptyCard}>
              <CalendarDays size={32} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No events found</Text>
              <Text style={styles.emptySub}>
                {selectedCategory === 'All'
                  ? 'Upcoming campus events will appear here.'
                  : `No events under "${selectedCategory}" right now.`}
              </Text>
            </View>
          )
        ) : achievementItems.length > 0 ? (
          achievementItems.map(({ announcement, data, students }) => {
            const createdStr = announcement.createdAt
              ? new Date(announcement.createdAt).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : '';

            return (
              <View key={announcement.id} style={styles.achievementCard}>
                <View style={styles.achHeader}>
                  <View style={styles.achIconBox}>
                    <Trophy size={18} color="#D97706" fill="#FBBF24" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.achTitle} numberOfLines={2}>
                      {announcement.title}
                    </Text>
                    {createdStr ? (
                      <Text style={styles.achDate}>{createdStr}</Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.achStudentsRow}>
                  {students.slice(0, 4).map((st, sIdx) => {
                    const photo = st.student_photo || announcement.imageUrl;
                    return (
                      <View
                        key={st.id || `${st.student_name}-${sIdx}`}
                        style={styles.achStudent}
                      >
                        {photo ? (
                          <Image
                            source={{ uri: getStaticFileUrl(photo) }}
                            style={styles.achAvatar}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.achAvatarFallback}>
                            <Text style={styles.achInitial}>
                              {st.student_name.trim().charAt(0).toUpperCase()}
                            </Text>
                          </View>
                        )}
                        <Text style={styles.achName} numberOfLines={1}>
                          {st.student_name}
                        </Text>
                        <Text style={styles.achMeta} numberOfLines={1}>
                          {[st.branch, st.year_sem].filter(Boolean).join(' · ') || 'Student'}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {(data.rank_title || data.topper_prize) && (
                  <View style={styles.achAwardBar}>
                    {data.rank_title ? (
                      <Text style={styles.achAwardText} numberOfLines={1}>
                        {data.rank_title}
                      </Text>
                    ) : null}
                    {data.topper_prize ? (
                      <Text style={styles.achPrizeText} numberOfLines={1}>
                        {data.topper_prize}
                      </Text>
                    ) : null}
                  </View>
                )}
              </View>
            );
          })
        ) : (
          <View style={styles.emptyCard}>
            <Trophy size={32} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No achievements yet</Text>
            <Text style={styles.emptySub}>
              Student achievement leaderboards published by your campus will appear here.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Full-Screen Event Detail & Register Page */}
      <Modal
        visible={Boolean(selectedEvent)}
        animationType="slide"
        onRequestClose={() => setSelectedEvent(null)}
      >
        <View style={styles.detailScreen}>
          <StatusBar style="light" />
          {selectedEvent && (() => {
            const ev = selectedEvent;
            const imgUri = getEventImageUri(ev);
            const isRegistered = Boolean(ev.is_registered || ev.registered);
            const isProcessing = registeringId === ev.id;
            const teamSize = Number(ev.max_team_size || ev.team_size || 0);
            const evDateStr = ev.event_date
              ? new Date(ev.event_date).toLocaleDateString('en-IN', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })
              : '';
            const endDateStr = ev.end_date
              ? new Date(ev.end_date).toLocaleDateString('en-IN', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                })
              : '';
            const whenText = endDateStr
              ? `${[evDateStr, ev.start_time].filter(Boolean).join(', ')} to ${[
                  endDateStr,
                  ev.end_time,
                ]
                  .filter(Boolean)
                  .join(', ')}`
              : [
                  evDateStr,
                  [ev.start_time, ev.end_time].filter(Boolean).join(' – '),
                ]
                  .filter(Boolean)
                  .join(', ');
            const venueStr = ev.location || ev.venue || 'Campus';
            const { club, people } = getOrganizerLines(ev);
            const eligibilityStr = getEligibilityText(ev);
            const formatStr = teamSize > 1 ? `Team of ${teamSize}` : 'Individual';
            const feeAmount = Number(ev.registration_fee || 0);
            const feeStr = feeAmount > 0 ? `₹${feeAmount.toLocaleString('en-IN')}` : 'Free';
            const ctaLabel = isRegistered
              ? 'Cancel registration'
              : teamSize > 1
              ? 'Create team & register'
              : 'Register now';

            return (
              <>
                <ScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={{ paddingBottom: 24 }}
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                >
                  {/* Full-bleed Hero Banner */}
                  <View style={[styles.detailHero, { paddingTop: insets.top + 10 }]}>
                    <DefaultEventPoster style={styles.detailHeroImg} />
                    {imgUri ? (
                      <Image
                        source={{ uri: imgUri }}
                        style={styles.detailHeroImg}
                        resizeMode="cover"
                      />
                    ) : null}
                    <LinearGradient
                      colors={[
                        'rgba(11,30,54,0.45)',
                        'rgba(11,30,54,0.22)',
                        'rgba(11,30,54,0.88)',
                      ]}
                      locations={[0, 0.45, 1]}
                      style={StyleSheet.absoluteFillObject}
                    />

                    {/* Top Floating Controls */}
                    <View style={styles.detailTopBar}>
                      <TouchableOpacity
                        style={styles.detailBackBtn}
                        onPress={() => setSelectedEvent(null)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                      >
                        <ChevronLeft size={22} color="#0B1E36" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.detailSharePill}
                        onPress={() => handleShareEvent(ev)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.detailShareText}>Share</Text>
                      </TouchableOpacity>
                    </View>

                    {/* Hero Title Overlay */}
                    <View style={styles.detailHeroCopy}>
                      <View style={styles.detailCatPill}>
                        <Text style={styles.detailCatPillText}>
                          {String(ev.event_type || 'EVENT').toUpperCase()}
                        </Text>
                      </View>
                      <Text style={styles.detailHeroTitle} numberOfLines={2}>
                        {ev.title}
                      </Text>
                      {club ? (
                        <Text style={styles.detailHeroBy}>by {club} ›</Text>
                      ) : null}
                    </View>
                  </View>

                  {/* Structured Info Card */}
                  <View style={styles.detailCard}>
                    {/* When */}
                    <View style={[styles.detailRow, styles.detailRowDivider]}>
                      <Text style={styles.detailLabel}>When</Text>
                      <Text style={styles.detailValue}>
                        {whenText || 'Schedule TBA'}
                      </Text>
                    </View>

                    {/* + Add to calendar */}
                    <TouchableOpacity
                      style={[styles.detailRow, styles.detailRowDivider]}
                      onPress={() => Linking.openURL(buildCalendarUrl(ev)).catch(() => {})}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.detailLabel} />
                      <Text style={styles.detailCalendarLink}>+ Add to calendar</Text>
                    </TouchableOpacity>

                    {/* Venue */}
                    <View style={[styles.detailRow, styles.detailRowDivider]}>
                      <Text style={styles.detailLabel}>Venue</Text>
                      <Text style={styles.detailValue}>{venueStr}</Text>
                    </View>

                    {/* Organiser */}
                    {people.length > 0 ? (
                      <View style={[styles.detailRow, styles.detailRowDivider]}>
                        <Text style={styles.detailLabel}>Organiser</Text>
                        <Text style={styles.detailValue}>{people.join('\n')}</Text>
                      </View>
                    ) : null}

                    {/* Who can join */}
                    <View style={[styles.detailRow, styles.detailRowDivider]}>
                      <Text style={styles.detailLabel}>Who can join</Text>
                      <Text style={styles.detailValue}>{eligibilityStr}</Text>
                    </View>

                    {/* Format */}
                    <View style={[styles.detailRow, styles.detailRowDivider]}>
                      <Text style={styles.detailLabel}>Format</Text>
                      <Text style={styles.detailValue}>{formatStr}</Text>
                    </View>

                    {/* Fee */}
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Fee</Text>
                      <Text style={styles.detailValue}>{feeStr}</Text>
                    </View>
                  </View>

                  {/* Description Card (only when present) */}
                  {ev.description || ev.content ? (
                    <View style={styles.detailDescCard}>
                      <Text style={styles.detailDescHeading}>About this event</Text>
                      <Text style={styles.detailDescBody}>
                        {ev.description || ev.content}
                      </Text>
                    </View>
                  ) : null}
                </ScrollView>

                {/* Sticky Bottom CTA Bar (only for registrable events, not announcements) */}
                {!ev._isAnnouncement ? (
                  <View
                    style={[
                      styles.detailStickyBar,
                      { paddingBottom: Math.max(insets.bottom, 14) },
                    ]}
                  >
                    <TouchableOpacity
                      style={[
                        styles.detailCtaBtn,
                        isRegistered && styles.detailCtaBtnCancel,
                      ]}
                      onPress={() => handleToggleRegistration(ev)}
                      disabled={isProcessing}
                      activeOpacity={0.85}
                    >
                      {isProcessing ? (
                        <ActivityIndicator
                          size="small"
                          color={isRegistered ? '#B91C1C' : '#FFFFFF'}
                        />
                      ) : (
                        <Text
                          style={[
                            styles.detailCtaText,
                            isRegistered && { color: '#B91C1C' },
                          ]}
                        >
                          {ctaLabel}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                ) : null}
              </>
            );
          })()}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  headerTitle: {
    fontSize: 23,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },

  // Segmented Tabs
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#E9EEF5',
    borderRadius: 16,
    padding: 4,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  segmentText: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#0B1E36',
  },

  // Category Chips
  chipsWrap: {
    marginBottom: 14,
  },
  chipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  chipText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },

  scrollContent: {
    paddingHorizontal: 16,
    gap: 16,
  },
  centerState: {
    paddingTop: 60,
    alignItems: 'center',
  },

  // Event Card
  eventCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  bannerWrap: {
    height: 170,
    position: 'relative',
    backgroundColor: '#0B1E36',
  },
  bannerImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  catBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  catBadgeText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: 0.5,
  },
  dateBadge: {
    position: 'absolute',
    right: 14,
    bottom: -22,
    width: 54,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
    zIndex: 4,
  },
  dateDay: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    lineHeight: 20,
  },
  dateMon: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  cardBody: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    paddingRight: 64,
    marginBottom: 4,
  },
  cardMeta: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginBottom: 14,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  spotsText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  registerBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 14,
  },
  registerBtnDone: {
    backgroundColor: '#CCFBF1',
  },
  registerBtnText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  registerBtnTextDone: {
    color: '#0F766E',
  },

  // Achievement Card
  achievementCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  achHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  achIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  achTitle: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  achDate: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 2,
  },
  achStudentsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  achStudent: {
    width: '30%',
    minWidth: 88,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  achAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginBottom: 6,
  },
  achAvatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  achInitial: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0369A1',
  },
  achName: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    textAlign: 'center',
  },
  achMeta: {
    fontSize: 10.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
  },
  achAwardBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  achAwardText: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#B45309',
  },
  achPrizeText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },

  // Empty State
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 44,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  emptySub: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
  },

  // Full-Screen Event Detail View
  detailScreen: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  detailHero: {
    minHeight: 270,
    paddingHorizontal: 16,
    paddingBottom: 20,
    justifyContent: 'space-between',
    position: 'relative',
    backgroundColor: '#0B1E36',
  },
  detailHeroImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  detailTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailSharePill: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
  },
  detailShareText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  detailHeroCopy: {
    marginTop: 54,
  },
  detailCatPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginBottom: 8,
  },
  detailCatPillText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: 0.5,
  },
  detailHeroTitle: {
    fontSize: 26,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
    lineHeight: 32,
  },
  detailHeroBy: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#2DD4BF',
    marginTop: 4,
  },
  detailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    marginHorizontal: 16,
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 4,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 14,
    gap: 12,
  },
  detailRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailLabel: {
    width: 104,
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  detailValue: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    lineHeight: 20,
  },
  detailCalendarLink: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  detailDescCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
  },
  detailDescHeading: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 6,
  },
  detailDescBody: {
    fontSize: 13.5,
    fontFamily: FontFamily.regular,
    color: '#475569',
    lineHeight: 20,
  },
  detailStickyBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  detailCtaBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailCtaBtnCancel: {
    backgroundColor: '#FEE2E2',
  },
  detailCtaText: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
});
