import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, Users } from 'lucide-react-native';
import studentService from '../src/services/studentService';
import SweetAlert from '../src/components/SweetAlert';
import { isExamRelated } from '../src/utils/filterUtils';
import { FontFamily } from '../src/theme/typography';

function getInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'CL';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export default function ClubDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string; color?: string }>();
  const accentColor = params.color || '#0F766E';

  const [club, setClub] = useState<any | null>(null);
  const [clubEvents, setClubEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  const loadClub = useCallback(async () => {
    try {
      const [clubsRes, eventsRes] = await Promise.allSettled([
        studentService.getClubs(),
        studentService.getEvents(),
      ]);

      let found: any = null;
      if (clubsRes.status === 'fulfilled' && Array.isArray(clubsRes.value)) {
        found = clubsRes.value.find((c: any) => String(c.id) === String(params.id)) || null;
        setClub(found);
      }

      if (eventsRes.status === 'fulfilled' && Array.isArray(eventsRes.value) && found) {
        const clubNameLower = String(found.name || found.title || '').trim().toLowerCase();
        const catLower = String(found.category || found.club_type || '').trim().toLowerCase();
        const matched = eventsRes.value
          .filter((ev: any) => {
            if (isExamRelated(ev)) return false;
            const hay = [ev.club_name, ev.organized_by, ev.title, ev.description, ev.event_type]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return (
              (clubNameLower && hay.includes(clubNameLower)) ||
              (catLower && String(ev.event_type || '').toLowerCase() === catLower)
            );
          })
          .slice(0, 3);
        setClubEvents(matched);
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    loadClub();
  }, [loadClub]);

  const isJoined = Boolean(
    club?.is_member || club?.isMember || club?.joined || club?.membership_status === 'active'
  );

  const handleJoin = async () => {
    if (!club?.id || isJoined) return;
    setJoining(true);
    try {
      await studentService.joinClub(club.id);
      setClub((prev: any) =>
        prev
          ? {
              ...prev,
              is_member: true,
              joined: true,
              member_count: Number(prev.member_count || prev.members_count || 0) + 1,
            }
          : prev
      );
      SweetAlert.success('Joined!', `You joined ${club.name || club.title}.`);
    } catch (err: any) {
      SweetAlert.error(
        'Unable to Join',
        err?.response?.data?.message || err?.message || 'Please try again later.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleContact = (phone?: string, email?: string) => {
    if (phone) {
      Linking.openURL(`tel:${String(phone).replace(/\s+/g, '')}`).catch(() => {});
    } else if (email) {
      Linking.openURL(`mailto:${email}`).catch(() => {});
    }
  };

  if (loading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ChevronLeft size={22} color="#0B1E36" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Club</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#0B1E36" />
        </View>
      </View>
    );
  }

  if (!club) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <ChevronLeft size={22} color="#0B1E36" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Club</Text>
        </View>
        <View style={styles.emptyCard}>
          <Users size={32} color="#94A3B8" />
          <Text style={styles.emptyTitle}>Club not found</Text>
          <Text style={styles.emptySub}>This club may no longer be active.</Text>
        </View>
      </View>
    );
  }

  const name = String(club.name || club.title || 'Club');
  const category = String(club.category || club.club_type || 'CLUB').toUpperCase();
  const memberCount = Number(club.member_count ?? club.members_count ?? 0);
  const joinMode =
    club.join_mode || (club.requires_approval ? 'Selection based' : 'Open to all');
  const metaLine = [memberCount > 0 ? `${memberCount} members` : '', joinMode]
    .filter(Boolean)
    .join(' · ');
  const scheduleLine = [
    club.meeting_schedule || club.schedule,
    club.venue || club.location,
  ]
    .filter(Boolean)
    .join(' · ');

  const highlights: string[] = Array.isArray(club.achievements)
    ? club.achievements
    : club.achievement
    ? [String(club.achievement)]
    : [];

  const leaders: Array<{ name: string; role: string; phone?: string; email?: string }> = [];
  const facultyName = club.faculty_coordinator || club.coordinator_name || club.advisor_name;
  if (facultyName) {
    leaders.push({
      name: String(facultyName),
      role: 'Faculty coordinator',
      phone: club.faculty_phone || club.coordinator_phone || club.contact_phone,
      email: club.faculty_email || club.coordinator_email || club.contact_email,
    });
  }
  const leadName = club.student_lead || club.president_name || club.lead_name;
  if (leadName) {
    leaders.push({
      name: String(leadName),
      role: club.lead_role || 'Student lead',
      phone: club.lead_phone,
      email: club.lead_email,
    });
  }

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
        <Text style={styles.headerTitle} numberOfLines={1}>
          {name}
        </Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Colored Club Hero Card */}
        <View style={[styles.heroCard, { backgroundColor: accentColor }]}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <Text style={styles.heroBadgeText}>{getInitials(name)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroCategory}>{category}</Text>
              <Text style={styles.heroName} numberOfLines={2}>
                {name}
              </Text>
              <Text style={styles.heroMeta}>{metaLine}</Text>
            </View>
          </View>

          {scheduleLine ? <Text style={styles.heroSchedule}>{scheduleLine}</Text> : null}

          <TouchableOpacity
            style={[styles.heroCtaBtn, isJoined && styles.heroCtaBtnJoined]}
            onPress={handleJoin}
            disabled={joining || isJoined}
            activeOpacity={0.85}
          >
            {joining ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={[styles.heroCtaText, isJoined && { color: '#0F766E' }]}>
                {isJoined
                  ? 'Member ✓'
                  : club.requires_approval
                  ? 'Request to join'
                  : 'Join club'}
              </Text>
            )}
          </TouchableOpacity>
        </View>

        {/* About Card */}
        {(club.description || highlights.length > 0) && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.tealAccentBar} />
              <Text style={styles.sectionTitle}>About</Text>
            </View>
            {club.description ? (
              <Text style={styles.aboutText}>{club.description}</Text>
            ) : null}
            {highlights.map((item, idx) => (
              <View key={idx} style={styles.highlightRow}>
                <View style={styles.highlightDot} />
                <Text style={styles.highlightText}>{item}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Who runs it Card */}
        {leaders.length > 0 && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.tealAccentBar} />
              <Text style={styles.sectionTitle}>Who runs it</Text>
            </View>
            <View style={styles.leadersList}>
              {leaders.map((leader, idx) => {
                const canContact = Boolean(leader.phone || leader.email);
                return (
                  <View key={idx} style={styles.leaderRow}>
                    <View style={styles.leaderAvatar}>
                      <Text style={styles.leaderInitial}>
                        {leader.name.replace(/^(Mr\.|Ms\.|Mrs\.|Dr\.)\s*/i, '').charAt(0).toUpperCase() || 'L'}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.leaderName}>{leader.name}</Text>
                      <Text style={styles.leaderRole}>{leader.role}</Text>
                      {leader.phone ? (
                        <Text style={styles.leaderPhone}>{leader.phone}</Text>
                      ) : leader.email ? (
                        <Text style={styles.leaderPhone}>{leader.email}</Text>
                      ) : null}
                    </View>
                    {canContact && (
                      <TouchableOpacity
                        style={styles.contactBtn}
                        onPress={() => handleContact(leader.phone, leader.email)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.contactBtnText}>Contact</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Upcoming events Card */}
        {clubEvents.length > 0 && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.tealAccentBar} />
              <Text style={styles.sectionTitle}>Upcoming events</Text>
            </View>
            <View style={styles.eventsList}>
              {clubEvents.map((ev, idx) => {
                const evDate = ev.event_date ? new Date(ev.event_date) : null;
                const hasDate = Boolean(evDate && !Number.isNaN(evDate.getTime()));
                const dayNum = hasDate ? String(evDate!.getDate()) : '—';
                const monStr = hasDate
                  ? evDate!.toLocaleDateString('en-US', { month: 'short' })
                  : 'Soon';
                const evMeta = [ev.start_time || '', ev.location || ev.venue || 'Campus']
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <TouchableOpacity
                    key={ev.id || idx}
                    style={[
                      styles.eventRow,
                      idx < clubEvents.length - 1 && styles.eventDivider,
                    ]}
                    onPress={() => router.push('/campus-highlights' as any)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.eventDateBox}>
                      <Text style={styles.eventDateDay}>{dayNum}</Text>
                      <Text style={styles.eventDateMon}>{monStr}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.eventTitle} numberOfLines={1}>
                        {ev.title}
                      </Text>
                      <Text style={styles.eventMeta} numberOfLines={1}>
                        {evMeta}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>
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
    flex: 1,
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    marginHorizontal: 16,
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
  content: {
    paddingHorizontal: 16,
    gap: 14,
  },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    gap: 12,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroBadge: {
    width: 62,
    height: 62,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.4)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBadgeText: {
    fontSize: 20,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  heroCategory: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.9,
    color: 'rgba(255,255,255,0.85)',
  },
  heroName: {
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
    marginTop: 2,
  },
  heroMeta: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: 'rgba(255,255,255,0.9)',
    marginTop: 2,
  },
  heroSchedule: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: 'rgba(255,255,255,0.92)',
  },
  heroCtaBtn: {
    backgroundColor: '#0B1E36',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  heroCtaBtnJoined: {
    backgroundColor: '#E6FBF6',
    borderColor: '#E6FBF6',
  },
  heroCtaText: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  tealAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#13B9A7',
  },
  sectionTitle: {
    fontSize: 16.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  aboutText: {
    fontSize: 13.5,
    fontFamily: FontFamily.regular,
    color: '#334155',
    lineHeight: 20,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  highlightDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#14B8A6',
  },
  highlightText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#334155',
  },
  leadersList: {
    gap: 14,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  leaderAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaderInitial: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#3730A3',
  },
  leaderName: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  leaderRole: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 1,
  },
  leaderPhone: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#0F766E',
    marginTop: 1,
  },
  contactBtn: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
  },
  contactBtnText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  eventsList: {
    gap: 2,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  eventDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  eventDateBox: {
    width: 48,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventDateDay: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    lineHeight: 18,
  },
  eventDateMon: {
    fontSize: 10.5,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  eventTitle: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  eventMeta: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 2,
  },
});
