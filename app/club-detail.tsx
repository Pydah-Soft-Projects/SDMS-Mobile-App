import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  BookOpen,
  ChevronLeft,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react-native';
import api, { getStaticFileUrl } from '../src/config/api';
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
  const [cancelling, setCancelling] = useState(false);
  const [detailTab, setDetailTab] = useState<'about' | 'activities' | 'chat'>('about');
  const [heroImageFailed, setHeroImageFailed] = useState(false);

  // Club Chat state
  const [clubChannel, setClubChannel] = useState<any | null>(null);
  const [clubMessages, setClubMessages] = useState<any[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [studentsCanSend, setStudentsCanSend] = useState(true);
  const [newMessage, setNewMessage] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadClub = useCallback(async () => {
    try {
      const [clubsRes, detailRes, eventsRes] = await Promise.allSettled([
        studentService.getClubs(),
        params.id ? api.get(`/clubs/${params.id}`) : Promise.resolve(null),
        studentService.getEvents(),
      ]);

      let found: any = null;
      if (clubsRes.status === 'fulfilled' && Array.isArray(clubsRes.value)) {
        found = clubsRes.value.find((c: any) => String(c.id) === String(params.id)) || null;
      }
      if (detailRes.status === 'fulfilled' && detailRes.value?.data?.data) {
        const detail = detailRes.value.data.data;
        found = found ? { ...detail, ...found, clubAdmins: found.clubAdmins?.length ? found.clubAdmins : detail.clubAdmins } : detail;
      }
      setClub(found);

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
    club?.userStatus === 'approved' ||
    club?.is_member ||
    club?.isMember ||
    club?.joined ||
    club?.membership_status === 'active'
  );
  const isPending = club?.userStatus === 'pending';
  const isPaymentDue = club?.payment_status === 'payment_due';

  const loadClubChat = useCallback(async (targetClub: any) => {
    if (!targetClub?.id) return;
    setChatLoading(true);
    try {
      let chan: any = null;
      try {
        const byClubRes = await api.get(`/chat/channels/by-club/${targetClub.id}`);
        if (byClubRes.data?.success && byClubRes.data?.data) {
          chan = byClubRes.data.data;
        }
      } catch {}

      if (!chan) {
        const listRes = await api.get('/chat/channels');
        const channels = listRes.data?.data || [];
        chan = channels.find(
          (c: any) => String(c.club_id) === String(targetClub.id)
        ) || null;
      }

      if (chan?.id) {
        setClubChannel(chan);
        const [msgRes, setRes] = await Promise.allSettled([
          api.get(`/chat/channels/${chan.id}/messages`),
          api.get(`/chat/channels/${chan.id}/settings`),
        ]);
        if (msgRes.status === 'fulfilled' && msgRes.value?.data?.success) {
          setClubMessages(Array.isArray(msgRes.value.data.data) ? msgRes.value.data.data : []);
        }
        if (
          setRes.status === 'fulfilled' &&
          setRes.value?.data?.success &&
          setRes.value.data.data?.students_can_send === false
        ) {
          setStudentsCanSend(false);
        } else {
          setStudentsCanSend(true);
        }
      } else {
        setClubChannel(null);
        setClubMessages([]);
      }
    } catch {
      setClubChannel(null);
    } finally {
      setChatLoading(false);
    }
  }, []);

  useEffect(() => {
    if (detailTab === 'chat' && club?.id && isJoined && !isPaymentDue) {
      loadClubChat(club);
    }
  }, [detailTab, club, isJoined, isPaymentDue, loadClubChat]);

  const handleSendMessage = async () => {
    if (!clubChannel?.id || !newMessage.trim() || sendingMsg) return;
    setSendingMsg(true);
    try {
      await api.post(`/chat/channels/${clubChannel.id}/messages`, {
        content: newMessage.trim(),
        message: newMessage.trim(),
      });
      setNewMessage('');
      await loadClubChat(club);
    } catch (err: any) {
      SweetAlert.error(
        'Message Failed',
        err?.response?.data?.message || 'Unable to send message.'
      );
    } finally {
      setSendingMsg(false);
    }
  };

  const handleJoin = async () => {
    if (!club?.id || isJoined || isPending) return;
    setJoining(true);
    try {
      const res = await studentService.joinClub(club.id);
      const isPaidOrApproval = Number(club?.membership_fee || 0) > 0 || Boolean(club?.requires_approval);
      setClub((prev: any) =>
        prev
          ? {
              ...prev,
              userStatus: isPaidOrApproval ? 'pending' : 'approved',
              payment_status: Number(club?.membership_fee || 0) > 0 ? 'payment_due' : 'NA',
              is_member: !isPaidOrApproval,
              joined: !isPaidOrApproval,
              member_count: isPaidOrApproval
                ? Number(prev.member_count || prev.members_count || 0)
                : Number(prev.member_count || prev.members_count || 0) + 1,
            }
          : prev
      );
      SweetAlert.success(
        isPaidOrApproval ? 'Application Submitted' : 'Joined!',
        res?.message || `You joined ${club.name || club.title}.`
      );
    } catch (err: any) {
      SweetAlert.error(
        'Unable to Join',
        err?.response?.data?.message || err?.message || 'Please try again later.'
      );
    } finally {
      setJoining(false);
    }
  };

  const handleCancel = () => {
    if (!club?.id || !isPending) return;
    const clubName = club.name || club.title || 'this club';
    SweetAlert.confirm({
      title: 'Cancel Application',
      message: `Are you sure you want to cancel your application for ${clubName}?`,
      icon: 'warning',
      confirmText: 'Yes, Cancel',
      cancelText: 'Keep',
      onConfirm: async () => {
        setCancelling(true);
        try {
          const res = await studentService.cancelClubApplication(club.id);
          setClub((prev: any) =>
            prev
              ? {
                  ...prev,
                  userStatus: null,
                  payment_status: null,
                  is_member: false,
                  isMember: false,
                  joined: false,
                }
              : prev
          );
          SweetAlert.success(
            'Application Cancelled',
            res?.message || `Your application for ${clubName} has been cancelled.`
          );
        } catch (err: any) {
          SweetAlert.error(
            'Unable to Cancel',
            err?.response?.data?.message || err?.message || 'Please try again later.'
          );
        } finally {
          setCancelling(false);
        }
      },
    });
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
  const memberCount = Number(club.memberCount ?? club.member_count ?? club.members_count ?? 0);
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

  const clubImageUrl = club.image_url && !heroImageFailed ? getStaticFileUrl(club.image_url) : '';
  const activitiesList: any[] = Array.isArray(club.activities) ? [...club.activities].reverse() : [];
  const feeAmount = Number(club.membership_fee || 0);
  const parsedAudience = (() => {
    if (!club.target_audience) return null;
    if (typeof club.target_audience === 'object') return club.target_audience;
    try {
      return JSON.parse(club.target_audience);
    } catch {
      return null;
    }
  })();

  const highlights: string[] = Array.isArray(club.achievements)
    ? club.achievements
    : club.achievement
    ? [String(club.achievement)]
    : [];

  const leaders: Array<{
    name: string;
    role: string;
    isStudent?: boolean;
    metaLine?: string;
    empNo?: string;
  }> = [];
  const rawAdminsList =
    Array.isArray(club.clubAdmins) && club.clubAdmins.length > 0
      ? club.clubAdmins
      : Array.isArray(club.admin_roles)
      ? club.admin_roles
      : [];
  for (const adm of rawAdminsList) {
    if (!adm) continue;
    const displayName = adm.name || adm.fullName || adm.displayName || adm.username || adm.empNo;
    if (!displayName) continue;
    const roleLabel = String(adm.roleName || adm.roleLabel || adm.role || adm.roleCode || 'Club Admin');
    const yearSem = [
      adm.year ? `Year ${adm.year}` : '',
      adm.semester ? `Sem ${adm.semester}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const metaParts = [
      adm.course ? String(adm.course) : '',
      adm.programme || adm.branch || adm.designation || adm.department
        ? String(adm.programme || adm.branch || adm.designation || adm.department)
        : '',
      yearSem,
    ].filter(Boolean);

    leaders.push({
      name: String(displayName),
      role: roleLabel,
      isStudent: Boolean(adm.isStudent),
      metaLine: metaParts.join(' • '),
      empNo: adm.empNo ? String(adm.empNo) : undefined,
    });
  }
  const facultyName = club.faculty_coordinator || club.coordinator_name || club.advisor_name;
  if (facultyName && !leaders.some((l) => l.name.toLowerCase() === String(facultyName).toLowerCase())) {
    leaders.push({
      name: String(facultyName),
      role: 'Faculty coordinator',
      isStudent: false,
      metaLine: [club.faculty_course, club.faculty_department].filter(Boolean).join(' • '),
    });
  }
  const leadName = club.student_lead || club.president_name || club.lead_name;
  if (leadName && !leaders.some((l) => l.name.toLowerCase() === String(leadName).toLowerCase())) {
    leaders.push({
      name: String(leadName),
      role: club.lead_role || 'Student lead',
      isStudent: true,
      metaLine: [club.lead_course, club.lead_branch].filter(Boolean).join(' • '),
    });
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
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
        keyboardShouldPersistTaps="handled"
      >
        {/* Colored Club Hero Card with Cover Image */}
        <View style={[styles.heroCard, { backgroundColor: accentColor, overflow: 'hidden' }]}>
          {clubImageUrl ? (
            <>
              <Image
                source={{ uri: clubImageUrl }}
                style={styles.heroCoverImg}
                resizeMode="cover"
                onError={() => setHeroImageFailed(true)}
              />
              <View style={styles.heroCoverScrim} />
            </>
          ) : null}

          <View style={styles.heroTopRow}>
            <View style={[styles.heroBadge, { overflow: 'hidden' }]}>
              {clubImageUrl ? (
                <Image
                  source={{ uri: clubImageUrl }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                  onError={() => setHeroImageFailed(true)}
                />
              ) : (
                <Text style={styles.heroBadgeText}>{getInitials(name)}</Text>
              )}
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
            style={[styles.heroCtaBtn, (isJoined || isPending) && styles.heroCtaBtnJoined]}
            onPress={handleJoin}
            disabled={joining || isJoined || isPending}
            activeOpacity={0.85}
          >
            {joining ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={[styles.heroCtaText, (isJoined || isPending) && { color: '#0F766E' }]}>
                {isJoined
                  ? 'Active Member ✓'
                  : isPending
                  ? isPaymentDue
                    ? 'Payment Pending'
                    : 'Request Pending'
                  : club.requires_approval
                  ? 'Request to join'
                  : 'Join club'}
              </Text>
            )}
          </TouchableOpacity>

          {isPending && (
            <TouchableOpacity
              style={styles.heroCancelBtn}
              onPress={handleCancel}
              disabled={cancelling}
              activeOpacity={0.85}
            >
              {cancelling ? (
                <ActivityIndicator size="small" color="#DC2626" />
              ) : (
                <Text style={styles.heroCancelText}>Cancel Application</Text>
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* Membership Fee Card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <Wallet size={17} color="#0D9488" />
            <Text style={styles.sectionTitle}>Membership Fee</Text>
          </View>
          <Text style={styles.feeAmountText}>
            {feeAmount > 0
              ? `₹${feeAmount.toLocaleString('en-IN')} / ${club.fee_type === 'Semesterly' ? 'Semester' : 'Year'}`
              : 'Free Membership'}
          </Text>
          <Text style={styles.aboutText}>
            {feeAmount > 0
              ? `A membership fee of ₹${feeAmount.toLocaleString('en-IN')} is billed under Student Fee Management upon registration.`
              : 'No membership fee is required for this club. All eligible students are welcome.'}
          </Text>
          {isPaymentDue && (
            <View style={styles.warningNote}>
              <Text style={styles.warningNoteText}>
                Fee pending: ₹{Number(club.balance_due || feeAmount).toLocaleString('en-IN')}
              </Text>
            </View>
          )}
        </View>

        {/* 3-Tab Pill Bar: Overview | Activities | Chat */}
        <View style={styles.tabsTrack}>
          {(
            [
              { id: 'about', label: 'Overview', icon: Users },
              { id: 'activities', label: `Activities${activitiesList.length ? ` (${activitiesList.length})` : ''}`, icon: BookOpen },
              { id: 'chat', label: 'Chat', icon: MessageSquare },
            ] as const
          ).map((tab) => {
            const active = detailTab === tab.id;
            const TabIcon = tab.icon;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => setDetailTab(tab.id)}
                activeOpacity={0.85}
              >
                <TabIcon size={14} color={active ? '#0B1E36' : '#64748B'} />
                <Text style={[styles.tabPillText, active && styles.tabPillTextActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {detailTab === 'about' && (
          <>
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

            {/* Who Runs It */}
            {leaders.length > 0 && (
              <View style={styles.sectionCard}>
                <View style={styles.sectionHeader}>
                  <ShieldCheck size={17} color="#0D9488" />
                  <Text style={styles.sectionTitle}>Who Runs It</Text>
                </View>
                <View style={styles.leadersList}>
                  {leaders.map((leader, idx) => (
                    <View key={idx} style={styles.officerCard}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <Text style={styles.officerRoleTitle}>{leader.role}</Text>
                          <View style={styles.officerTypePill}>
                            <Text style={styles.officerTypeText}>
                              {leader.isStudent ? 'Student' : 'Faculty'}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.leaderName}>
                          {leader.name || leader.empNo || 'Assigned Officer'}
                        </Text>
                        {leader.metaLine ? (
                          <Text style={styles.officerMeta} numberOfLines={2}>
                            {leader.metaLine}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Eligibility & Target Audience */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <ShieldCheck size={17} color="#0D9488" />
                <Text style={styles.sectionTitle}>Eligibility</Text>
              </View>
              {parsedAudience &&
              (parsedAudience.courses?.length > 0 ||
                parsedAudience.branches?.length > 0 ||
                parsedAudience.years?.length > 0) ? (
                <View style={{ gap: 6 }}>
                  {parsedAudience.courses?.length > 0 && (
                    <Text style={styles.aboutText}>
                      Courses: {parsedAudience.courses.join(', ')}
                    </Text>
                  )}
                  {parsedAudience.branches?.length > 0 && (
                    <Text style={styles.aboutText}>
                      Branches: {parsedAudience.branches.join(', ')}
                    </Text>
                  )}
                  {parsedAudience.years?.length > 0 && (
                    <Text style={styles.aboutText}>
                      Years: {parsedAudience.years.map((y: any) => `Year ${y}`).join(', ')}
                    </Text>
                  )}
                </View>
              ) : (
                <Text style={styles.aboutText}>
                  Open to all enrolled students across all departments and years.
                </Text>
              )}
            </View>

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
          </>
        )}

        {detailTab === 'activities' && (
          <View style={{ gap: 14 }}>
            {!isJoined ? (
              <View style={styles.sectionCard}>
                <View style={styles.lockedBanner}>
                  <Lock size={20} color="#64748B" />
                  <Text style={styles.emptyTitle}>Members Only</Text>
                  <Text style={styles.emptySub}>
                    Join this club and get coordinator approval to view club activities and uploaded photos.
                  </Text>
                </View>
              </View>
            ) : activitiesList.length === 0 ? (
              <View style={styles.sectionCard}>
                <View style={styles.lockedBanner}>
                  <BookOpen size={24} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No Activities Yet</Text>
                  <Text style={styles.emptySub}>
                    Club admins have not uploaded any activities for this club yet.
                  </Text>
                </View>
              </View>
            ) : (
              activitiesList.map((activity, idx) => {
                const imagesList: string[] =
                  Array.isArray(activity.images) && activity.images.length > 0
                    ? activity.images
                    : activity.image_url
                    ? [activity.image_url]
                    : [];
                const actDate = activity.date || activity.created_at;
                return (
                  <View key={activity.id || idx} style={styles.sectionCard}>
                    <View style={styles.activityHeaderRow}>
                      <View style={[styles.activityMiniAvatar, { backgroundColor: accentColor }]}>
                        {clubImageUrl ? (
                          <Image
                            source={{ uri: clubImageUrl }}
                            style={{ width: '100%', height: '100%' }}
                            resizeMode="cover"
                          />
                        ) : (
                          <Text style={styles.activityMiniAvatarText}>{getInitials(name)}</Text>
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.activityTitle}>
                          {activity.title || 'Club Activity'}
                        </Text>
                        <Text style={styles.activityDate}>
                          {actDate
                            ? new Date(actDate).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : name}
                        </Text>
                      </View>
                    </View>

                    {activity.description ? (
                      <Text style={styles.aboutText}>{activity.description}</Text>
                    ) : null}

                    {imagesList.length > 0 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 10, paddingTop: 4 }}
                      >
                        {imagesList.map((imgPath, imgIdx) => (
                          <Image
                            key={imgIdx}
                            source={{ uri: getStaticFileUrl(imgPath) }}
                            style={styles.activityPhoto}
                            resizeMode="cover"
                          />
                        ))}
                      </ScrollView>
                    )}
                  </View>
                );
              })
            )}
          </View>
        )}

        {detailTab === 'chat' && (
          <View style={styles.sectionCard}>
            {!isJoined || isPaymentDue ? (
              <View style={styles.lockedBanner}>
                <Lock size={20} color="#D97706" />
                <Text style={styles.emptyTitle}>Chat Locked</Text>
                <Text style={styles.emptySub}>
                  {isPaymentDue
                    ? 'Please complete your membership fee payment to unlock club chat.'
                    : 'Only approved club members can access the club chat.'}
                </Text>
              </View>
            ) : chatLoading ? (
              <View style={{ paddingVertical: 28, alignItems: 'center' }}>
                <ActivityIndicator size="small" color="#0B1E36" />
              </View>
            ) : !clubChannel ? (
              <View style={styles.lockedBanner}>
                <MessageSquare size={22} color="#94A3B8" />
                <Text style={styles.emptyTitle}>No Chat Channel</Text>
                <Text style={styles.emptySub}>
                  A chat channel has not been created for this club yet.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                <View style={styles.sectionHeader}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.sectionTitle}>
                    {clubChannel.name || `${name} Chat`}
                  </Text>
                </View>

                {clubMessages.length === 0 ? (
                  <Text style={styles.emptySub}>No messages yet. Say hello!</Text>
                ) : (
                  <View style={{ gap: 10 }}>
                    {clubMessages.map((msg, idx) => (
                      <View key={msg.id || idx} style={styles.chatMsgBubble}>
                        <View style={styles.chatMsgHeader}>
                          <Text style={styles.chatSender}>
                            {msg.sender_name || msg.senderName || 'Member'}
                          </Text>
                          {msg.created_at ? (
                            <Text style={styles.chatTime}>
                              {new Date(msg.created_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </Text>
                          ) : null}
                        </View>
                        {msg.content || msg.message ? (
                          <Text style={styles.chatBody}>{msg.content || msg.message}</Text>
                        ) : null}
                        {msg.attachment_url ? (
                          <Image
                            source={{ uri: getStaticFileUrl(msg.attachment_url) }}
                            style={styles.chatAttachmentImg}
                            resizeMode="cover"
                          />
                        ) : null}
                      </View>
                    ))}
                  </View>
                )}

                {studentsCanSend ? (
                  <View style={styles.chatInputRow}>
                    <TextInput
                      style={styles.chatInput}
                      value={newMessage}
                      onChangeText={setNewMessage}
                      placeholder="Write a message..."
                      placeholderTextColor="#94A3B8"
                      multiline
                    />
                    <TouchableOpacity
                      style={[
                        styles.chatSendBtn,
                        (!newMessage.trim() || sendingMsg) && { opacity: 0.5 },
                      ]}
                      onPress={handleSendMessage}
                      disabled={!newMessage.trim() || sendingMsg}
                    >
                      {sendingMsg ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Send size={16} color="#FFFFFF" />
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.chatReadOnlyText}>
                    Only admins can send messages in this chat.
                  </Text>
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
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
  heroCancelBtn: {
    backgroundColor: '#FEE2E2',
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  heroCancelText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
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
  officerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  officerRoleTitle: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
    marginBottom: 2,
  },
  officerMeta: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#475569',
    marginTop: 3,
  },
  officerTypePill: {
    backgroundColor: '#E6FBF6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  officerTypeText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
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
  tabsTrack: {
    flexDirection: 'row',
    marginBottom: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 11,
  },
  tabPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  tabPillText: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  tabPillTextActive: {
    color: '#0B1E36',
  },
  heroCoverImg: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.35,
  },
  heroCoverScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(11, 30, 54, 0.42)',
  },
  feeAmountText: {
    fontSize: 20,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 4,
  },
  warningNote: {
    marginTop: 8,
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  warningNoteText: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#DC2626',
  },
  lockedBanner: {
    alignItems: 'center',
    paddingVertical: 18,
    gap: 6,
  },
  activityHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  activityMiniAvatar: {
    width: 36,
    height: 36,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityMiniAvatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FontFamily.bold,
  },
  activityTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  activityDate: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  activityPhoto: {
    width: 220,
    height: 150,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  chatMsgBubble: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  chatMsgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chatSender: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  chatTime: {
    fontSize: 11,
    fontFamily: FontFamily.regular,
    color: '#94A3B8',
  },
  chatBody: {
    fontSize: 13.5,
    fontFamily: FontFamily.regular,
    color: '#334155',
    lineHeight: 19,
  },
  chatAttachmentImg: {
    width: '100%',
    height: 160,
    borderRadius: 10,
    marginTop: 6,
    backgroundColor: '#E2E8F0',
  },
  chatInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 6,
  },
  chatInput: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: '#0B1E36',
    maxHeight: 100,
  },
  chatSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#0B1E36',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatReadOnlyText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 6,
  },
});
