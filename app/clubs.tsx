import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, Search, Users, X } from 'lucide-react-native';
import { getStaticFileUrl } from '../src/config/api';
import studentService from '../src/services/studentService';
import SweetAlert from '../src/components/SweetAlert';
import { FontFamily } from '../src/theme/typography';

const CLUB_BADGE_COLORS = [
  '#0B1E36',
  '#0F766E',
  '#4338CA',
  '#B45309',
  '#BE185D',
  '#1D4ED8',
  '#6D28D9',
];

function getClubInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'CL';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export default function ClubsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [clubs, setClubs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [listTab, setListTab] = useState<'all' | 'my'>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [joiningId, setJoiningId] = useState<string | number | null>(null);
  const [cancellingId, setCancellingId] = useState<string | number | null>(null);

  const loadClubs = useCallback(async () => {
    try {
      const list = await studentService.getClubs();
      setClubs(Array.isArray(list) ? list : []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadClubs();
  }, [loadClubs]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadClubs();
  }, [loadClubs]);

  const isJoined = (club: any) =>
    Boolean(
      club?.userStatus === 'approved' ||
      club?.is_member ||
      club?.isMember ||
      club?.joined ||
      club?.membership_status === 'active'
    );

  const isPending = (club: any) => club?.userStatus === 'pending';

  const myClubs = useMemo(() => clubs.filter((c) => isJoined(c) || isPending(c)), [clubs]);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list = ['All'];
    for (const c of clubs) {
      const cat = String(c?.category || c?.club_type || '').trim();
      if (cat && !seen.has(cat.toLowerCase())) {
        seen.add(cat.toLowerCase());
        list.push(cat);
      }
    }
    return list;
  }, [clubs]);

  const filteredClubs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = listTab === 'my' ? myClubs : clubs;
    return base.filter((c) => {
      if (selectedCategory !== 'All') {
        const cat = String(c?.category || c?.club_type || '').trim().toLowerCase();
        if (cat !== selectedCategory.toLowerCase()) return false;
      }
      if (!q) return true;
      const hay = [c?.name, c?.title, c?.category, c?.description, c?.venue]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [clubs, myClubs, listTab, searchQuery, selectedCategory]);

  const handleJoin = async (club: any) => {
    const clubId = club?.id;
    if (!clubId || isJoined(club) || isPending(club)) return;
    setJoiningId(clubId);
    try {
      const res = await studentService.joinClub(clubId);
      const isPaidOrApproval = Number(club?.membership_fee || 0) > 0 || Boolean(club?.requires_approval);
      setClubs((prev) =>
        prev.map((c) =>
          c.id === clubId
            ? {
                ...c,
                userStatus: isPaidOrApproval ? 'pending' : 'approved',
                payment_status: Number(club?.membership_fee || 0) > 0 ? 'payment_due' : 'NA',
                is_member: !isPaidOrApproval,
                joined: !isPaidOrApproval,
                member_count: isPaidOrApproval
                  ? Number(c.member_count || c.members_count || 0)
                  : Number(c.member_count || c.members_count || 0) + 1,
              }
            : c
        )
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
      setJoiningId(null);
    }
  };

  const handleCancel = (club: any) => {
    const clubId = club?.id;
    if (!clubId || !isPending(club)) return;
    const clubName = club.name || club.title || 'this club';
    SweetAlert.confirm({
      title: 'Cancel Application',
      message: `Are you sure you want to cancel your application for ${clubName}?`,
      icon: 'warning',
      confirmText: 'Yes, Cancel',
      cancelText: 'Keep',
      onConfirm: async () => {
        setCancellingId(clubId);
        try {
          const res = await studentService.cancelClubApplication(clubId);
          setClubs((prev) =>
            prev.map((c) =>
              c.id === clubId
                ? {
                    ...c,
                    userStatus: null,
                    payment_status: null,
                    is_member: false,
                    isMember: false,
                    joined: false,
                  }
                : c
            )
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
          setCancellingId(null);
        }
      },
    });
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
        <Text style={styles.headerTitle}>Clubs</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* My Clubs */}
        {myClubs.length > 0 && (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleGroup}>
                <View style={styles.tealAccentBar} />
                <Text style={styles.sectionTitle}>My clubs</Text>
              </View>
              <Text style={styles.sectionMeta}>{myClubs.length} joined</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.myClubsRow}
            >
              {myClubs.map((club, idx) => {
                const name = String(club?.name || club?.title || 'Club');
                const color = CLUB_BADGE_COLORS[idx % CLUB_BADGE_COLORS.length];
                const rawImg = club?.image_url ? getStaticFileUrl(club.image_url) : '';
                const hasImg = Boolean(rawImg) && !failedImages[`my_${club.id}`];
                return (
                  <TouchableOpacity
                    key={club.id || idx}
                    style={styles.myClubChip}
                    activeOpacity={0.82}
                    onPress={() =>
                      router.push({
                        pathname: '/club-detail',
                        params: { id: String(club.id), color },
                      } as any)
                    }
                  >
                    <View style={[styles.myClubIcon, { backgroundColor: color, overflow: 'hidden' }]}>
                      {hasImg ? (
                        <Image
                          source={{ uri: rawImg }}
                          style={{ width: '100%', height: '100%' }}
                          resizeMode="cover"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [`my_${club.id}`]: true }))
                          }
                        />
                      ) : (
                        <Text style={styles.myClubIconText}>{getClubInitials(name)}</Text>
                      )}
                    </View>
                    <View>
                      <Text style={styles.myClubName} numberOfLines={1}>
                        {name}
                      </Text>
                      <Text style={styles.myClubRole}>
                        {isPending(club) ? 'Pending' : 'Member'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Search */}
        <View style={styles.searchWrap}>
          <Search size={17} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search clubs"
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <X size={16} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Category Chips */}
        {categories.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
            style={{ marginBottom: 16 }}
          >
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedCategory(cat)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* Club Tabs: All Clubs | My Clubs */}
        <View style={styles.listTabsTrack}>
          <TouchableOpacity
            style={[styles.listTabPill, listTab === 'all' && styles.listTabPillActive]}
            onPress={() => setListTab('all')}
            activeOpacity={0.85}
          >
            <Text style={[styles.listTabText, listTab === 'all' && styles.listTabTextActive]}>
              All Clubs ({clubs.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.listTabPill, listTab === 'my' && styles.listTabPillActive]}
            onPress={() => setListTab('my')}
            activeOpacity={0.85}
          >
            <Text style={[styles.listTabText, listTab === 'my' && styles.listTabTextActive]}>
              My Clubs ({myClubs.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* All Clubs Header */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleGroup}>
            <View style={styles.tealAccentBar} />
            <Text style={styles.sectionTitle}>
              {listTab === 'my' ? `My clubs (${filteredClubs.length})` : `All clubs (${filteredClubs.length})`}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#0B1E36" />
          </View>
        ) : filteredClubs.length > 0 ? (
          <View style={styles.clubsList}>
            {filteredClubs.map((club, idx) => {
              const name = String(club?.name || club?.title || 'Club');
              const joined = isJoined(club);
              const pending = isPending(club);
              const memberCount = Number(club?.memberCount ?? club?.member_count ?? club?.members_count ?? 0);
              const color = CLUB_BADGE_COLORS[idx % CLUB_BADGE_COLORS.length];
              const rawImg = club?.image_url ? getStaticFileUrl(club.image_url) : '';
              const hasImg = Boolean(rawImg) && !failedImages[`card_${club.id}`];
              const feeNum = Number(club?.membership_fee || 0);
              const metaParts = [
                club?.category || club?.club_type || 'Club',
                memberCount > 0 ? `${memberCount} members` : '',
                feeNum > 0 ? `₹${feeNum}` : 'Free',
              ].filter(Boolean);
              const scheduleText = [club?.meeting_schedule || club?.schedule, club?.venue || club?.location]
                .filter(Boolean)
                .join(' · ');
              const isBusy = joiningId === club.id;
              const isCancelling = cancellingId === club.id;

              return (
                <TouchableOpacity
                  key={club.id || idx}
                  style={styles.clubCard}
                  activeOpacity={0.88}
                  onPress={() =>
                    router.push({
                      pathname: '/club-detail',
                      params: { id: String(club.id), color },
                    } as any)
                  }
                >
                  <View style={styles.clubTop}>
                    <View style={[styles.clubBadge, { backgroundColor: color, overflow: 'hidden' }]}>
                      {hasImg ? (
                        <Image
                          source={{ uri: rawImg }}
                          style={{ width: '100%', height: '100%' }}
                          resizeMode="cover"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [`card_${club.id}`]: true }))
                          }
                        />
                      ) : (
                        <Text style={styles.clubBadgeText}>{getClubInitials(name)}</Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.clubName} numberOfLines={1}>
                        {name}
                      </Text>
                      <Text style={styles.clubMeta} numberOfLines={2}>
                        {metaParts.join(' · ')}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.clubFooter}>
                    <Text style={styles.clubSchedule} numberOfLines={2}>
                      {scheduleText || club?.description || 'Campus student club'}
                    </Text>
                    {joined ? (
                      <View style={styles.memberPill}>
                        <Text style={styles.memberPillText}>Member ✓</Text>
                      </View>
                    ) : pending ? (
                      <View style={styles.pendingActions}>
                        <View style={[styles.memberPill, { backgroundColor: '#FEF3C7' }]}>
                          <Text style={[styles.memberPillText, { color: '#B45309' }]}>Pending</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.cancelBtn}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            handleCancel(club);
                          }}
                          disabled={isCancelling}
                          activeOpacity={0.85}
                        >
                          {isCancelling ? (
                            <ActivityIndicator size="small" color="#DC2626" />
                          ) : (
                            <Text style={styles.cancelBtnText}>Cancel</Text>
                          )}
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.joinBtn}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          handleJoin(club);
                        }}
                        disabled={isBusy}
                        activeOpacity={0.85}
                      >
                        {isBusy ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.joinBtnText}>
                            {club?.requires_approval ? 'Request to join' : 'Join'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Users size={32} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No clubs found</Text>
            <Text style={styles.emptySub}>
              {searchQuery.trim()
                ? 'Try a different keyword or category.'
                : 'Campus clubs published by your college will appear here.'}
            </Text>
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
    fontSize: 23,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  content: {
    paddingHorizontal: 16,
  },
  sectionBlock: {
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
  sectionMeta: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  myClubsRow: {
    gap: 10,
    paddingRight: 8,
  },
  myClubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  myClubIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  myClubIconText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: FontFamily.bold,
  },
  myClubName: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  myClubRole: {
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FontFamily.regular,
    color: '#0B1E36',
    paddingVertical: 0,
  },
  chipsRow: {
    gap: 8,
  },
  listTabsTrack: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  listTabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listTabPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  listTabText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  listTabTextActive: {
    color: '#0B1E36',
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
  centerState: {
    paddingTop: 50,
    alignItems: 'center',
  },
  clubsList: {
    gap: 12,
  },
  clubCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    gap: 12,
  },
  clubTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  clubBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clubBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: FontFamily.bold,
  },
  clubName: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  clubMeta: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 2,
  },
  clubFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  clubSchedule: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  memberPill: {
    backgroundColor: '#E6FBF6',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  memberPillText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  pendingActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cancelBtn: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  cancelBtnText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
  },
  joinBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  joinBtnText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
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
});
