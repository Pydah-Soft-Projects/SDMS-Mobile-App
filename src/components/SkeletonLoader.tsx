import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  ViewStyle,
  DimensionValue,
  useWindowDimensions,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/* ── 1. Base Skeleton Box with Pulsing Shimmer ───────────────────────── */
interface SkeletonBoxProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  style?: ViewStyle | ViewStyle[];
}

export const SkeletonBox: React.FC<SkeletonBoxProps> = ({
  width = '100%',
  height = 16,
  borderRadius = 8,
  style,
}) => {
  const pulseAnim = useRef(new Animated.Value(0.35)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.85,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.35,
          duration: 800,
          useNativeDriver: true,
        }),
      ])
    );
    pulse.start();

    return () => pulse.stop();
  }, [pulseAnim]);

  return (
    <Animated.View
      style={[
        styles.skeletonBox,
        {
          width,
          height,
          borderRadius,
          opacity: pulseAnim,
        },
        style,
      ]}
    />
  );
};

/* ── 2. Full Dashboard Skeleton (Matches app/(tabs)/index.tsx) ────────── */
interface DashboardSkeletonProps {
  paddingHorizontal?: number;
}

export const DashboardSkeleton: React.FC<DashboardSkeletonProps> = ({
  paddingHorizontal = 16,
}) => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const maxW = Math.min(screenWidth, 720);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.newDashContainer,
        { maxWidth: maxW, alignSelf: 'center', width: '100%' },
      ]}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      {/* 1. Navy Hero Card + Floating Search Pill */}
      <View style={[styles.newHeroSkeleton, { paddingTop: Math.max(insets.top, 16) + 12 }]}>
        <View style={styles.newHeroTopRow}>
          <View style={styles.newHeroLeft}>
            <SkeletonBox width={44} height={44} borderRadius={14} style={styles.navyPulse} />
            <View style={{ gap: 6, flex: 1 }}>
              <SkeletonBox width={90} height={11} borderRadius={4} style={styles.navyPulse} />
              <SkeletonBox width={130} height={18} borderRadius={6} style={styles.navyPulse} />
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <SkeletonBox width={42} height={42} borderRadius={14} style={styles.navyPulse} />
            <SkeletonBox width={42} height={42} borderRadius={14} style={styles.navyPulse} />
          </View>
        </View>

        <View style={{ marginBottom: 18, gap: 6 }}>
          <SkeletonBox width={140} height={11} borderRadius={4} style={styles.navyPulse} />
          <SkeletonBox width="70%" height={22} borderRadius={6} style={styles.navyPulse} />
          <SkeletonBox width="55%" height={12} borderRadius={4} style={styles.navyPulse} />
        </View>

        <View style={styles.newSearchPillSkeleton}>
          <SkeletonBox width={10} height={10} borderRadius={5} />
          <SkeletonBox width="70%" height={13} borderRadius={5} />
        </View>
      </View>

      <View style={{ paddingHorizontal }}>
        {/* 2. "Your day" Dark Navy Card */}
        <View style={styles.newYourDaySkeleton}>
          <View style={styles.cardHeaderRow}>
            <SkeletonBox width={90} height={16} borderRadius={6} style={styles.navyPulse} />
            <SkeletonBox width={95} height={13} borderRadius={5} style={styles.navyPulse} />
          </View>
          <SkeletonBox width="80%" height={14} borderRadius={5} style={[styles.navyPulse, styles.mb12]} />
          <SkeletonBox width="100%" height={42} borderRadius={14} style={[styles.navyPulse, styles.mb12]} />
          <View style={styles.cardHeaderRow}>
            <SkeletonBox width="55%" height={13} borderRadius={5} style={styles.navyPulse} />
            <SkeletonBox width={58} height={28} borderRadius={10} style={styles.navyPulse} />
          </View>
        </View>

        {/* 3. "Needs your attention" White Card */}
        <View style={styles.newSectionCardSkeleton}>
          <View style={styles.cardHeaderRow}>
            <SkeletonBox width={160} height={16} borderRadius={6} />
            <SkeletonBox width={48} height={13} borderRadius={5} />
          </View>
          {[1, 2].map((k) => (
            <View key={`att_todo_${k}`} style={styles.newAttentionRowSkeleton}>
              <SkeletonBox width={8} height={8} borderRadius={4} />
              <View style={{ flex: 1, gap: 5 }}>
                <SkeletonBox width="75%" height={14} borderRadius={5} />
                <SkeletonBox width="55%" height={11} borderRadius={4} />
              </View>
              <SkeletonBox width={68} height={32} borderRadius={12} />
            </View>
          ))}
        </View>

        {/* 4. 2-Column Attendance & Fees Due */}
        <View style={styles.metricsRow}>
          <View style={styles.newMetricWhiteCard}>
            <SkeletonBox width={80} height={12} borderRadius={4} style={styles.mb12} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 }}>
              <SkeletonBox width={44} height={44} borderRadius={22} />
              <SkeletonBox width={56} height={24} borderRadius={6} />
            </View>
            <SkeletonBox width={110} height={12} borderRadius={4} />
          </View>

          <View style={styles.newMetricPeachCard}>
            <SkeletonBox width={65} height={12} borderRadius={4} style={styles.mb8} />
            <SkeletonBox width={90} height={24} borderRadius={6} style={styles.mb6} />
            <SkeletonBox width={95} height={11} borderRadius={4} style={styles.mb12} />
            <SkeletonBox width="100%" height={38} borderRadius={12} />
          </View>
        </View>
      </View>
    </ScrollView>
  );
};

/* ── 3. Attendance / Classes Page Skeleton (Matches app/(tabs)/attendance.tsx) */
export const AttendanceSkeleton: React.FC = () => {
  return (
    <ScrollView
      style={styles.fullWidth}
      contentContainerStyle={[styles.pageContainer, { paddingHorizontal: 16 }]}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      {/* Mon - Sat Week Strip */}
      <View style={styles.newWeekStripSkeleton}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <SkeletonBox
            key={`wk_day_${i}`}
            width="14.5%"
            height={60}
            borderRadius={14}
          />
        ))}
      </View>

      {/* Timeline Class Cards */}
      {[1, 2, 3, 4].map((idx) => {
        const isNext = idx === 2;
        return (
          <View key={`tl_skel_${idx}`} style={styles.newTimelineRowSkeleton}>
            <SkeletonBox width={38} height={14} borderRadius={5} style={{ marginTop: 14 }} />
            <View style={[styles.newTimelineCardSkeleton, isNext && styles.newTimelineCardDark]}>
              <View style={[styles.cardHeaderRow, { marginBottom: 8 }]}>
                <SkeletonBox
                  width="60%"
                  height={16}
                  borderRadius={6}
                  style={isNext ? styles.navyPulse : undefined}
                />
                <SkeletonBox
                  width={42}
                  height={12}
                  borderRadius={4}
                  style={isNext ? styles.navyPulse : undefined}
                />
              </View>
              <SkeletonBox
                width="80%"
                height={13}
                borderRadius={4}
                style={[styles.mb8, ...(isNext ? [styles.navyPulse] : [])]}
              />
              <SkeletonBox
                width="55%"
                height={11}
                borderRadius={4}
                style={isNext ? styles.navyPulse : undefined}
              />
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
};

/* ── 4. Fees Page Skeleton (Matches src/components/StudentFeesView.tsx) ─ */
export const FeesSkeleton: React.FC = () => {
  return (
    <ScrollView
      style={styles.fullWidth}
      contentContainerStyle={[styles.pageContainer, { paddingHorizontal: 16, paddingTop: 6 }]}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      {/* Top Dark Navy Hero Card */}
      <View style={styles.newHeroFeeSkeleton}>
        <View style={[styles.cardHeaderRow, { marginBottom: 10 }]}>
          <SkeletonBox width={110} height={13} borderRadius={5} style={styles.navyPulse} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <SkeletonBox width={34} height={24} borderRadius={10} style={styles.navyPulse} />
            <SkeletonBox width={34} height={24} borderRadius={10} style={styles.navyPulse} />
          </View>
        </View>
        <SkeletonBox width={150} height={34} borderRadius={8} style={[styles.navyPulse, styles.mb12]} />
        <SkeletonBox width="100%" height={7} borderRadius={4} style={[styles.navyPulse, styles.mb8]} />
        <SkeletonBox width={170} height={12} borderRadius={4} style={[styles.navyPulse, { marginBottom: 16 }]} />
        <SkeletonBox width="100%" height={48} borderRadius={14} style={styles.navyPulse} />
      </View>

      {/* Breakdown Card */}
      <View style={styles.newSectionCardSkeleton}>
        <View style={styles.cardHeaderRow}>
          <SkeletonBox width={100} height={17} borderRadius={6} />
          <SkeletonBox width={50} height={13} borderRadius={5} />
        </View>
        {[1, 2, 3, 4].map((idx) => (
          <View key={`fee_bd_${idx}`} style={styles.newAttentionRowSkeleton}>
            <View style={{ flex: 1, gap: 5 }}>
              <SkeletonBox width="55%" height={15} borderRadius={5} />
              <SkeletonBox width="38%" height={11} borderRadius={4} />
            </View>
            <View style={{ alignItems: 'flex-end', gap: 5 }}>
              <SkeletonBox width={65} height={15} borderRadius={5} />
              <SkeletonBox width={38} height={11} borderRadius={4} />
            </View>
          </View>
        ))}
      </View>

      {/* Receipts & History Card */}
      <View style={styles.newSectionCardSkeleton}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <SkeletonBox width={40} height={40} borderRadius={12} />
          <View style={{ flex: 1, gap: 5 }}>
            <SkeletonBox width={135} height={15} borderRadius={5} />
            <SkeletonBox width={75} height={11} borderRadius={4} />
          </View>
          <SkeletonBox width={18} height={18} borderRadius={6} />
        </View>
      </View>
    </ScrollView>
  );
};

/* ── 5. Notifications / Announcements Skeleton ─────────────────────────── */
export const AnnouncementsSkeleton: React.FC = () => {
  return (
    <ScrollView
      style={styles.fullWidth}
      contentContainerStyle={[styles.pageContainer, { paddingHorizontal: 16 }]}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      <View style={styles.newSectionCardSkeleton}>
        {[1, 2, 3, 4, 5].map((idx) => (
          <View key={`notif_skel_${idx}`} style={styles.newNotifRowSkeleton}>
            <SkeletonBox width={8} height={8} borderRadius={4} style={{ marginTop: 6 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <SkeletonBox width="82%" height={15} borderRadius={5} />
              <SkeletonBox width="95%" height={12} borderRadius={4} />
              <SkeletonBox width="42%" height={11} borderRadius={4} />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
};

/* ── 6. Profile Page Skeleton (Matches redesigned Me/Profile page) ──── */
export const ProfileSkeleton: React.FC = () => {
  return (
    <ScrollView
      style={styles.fullWidth}
      contentContainerStyle={[styles.pageContainer, { paddingHorizontal: 16, paddingTop: 12, gap: 14 }]}
      showsVerticalScrollIndicator={false}
      scrollEnabled={false}
    >
      {/* Top "Me" Title */}
      <SkeletonBox width={54} height={28} borderRadius={8} style={{ marginBottom: 4 }} />

      {/* 1. Dark Navy Digital Student ID Card */}
      <View
        style={{
          backgroundColor: '#0B1E36',
          borderRadius: 24,
          padding: 18,
          gap: 16,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <SkeletonBox width={34} height={34} borderRadius={10} style={{ backgroundColor: '#1E3A5F' }} />
            <View style={{ gap: 5 }}>
              <SkeletonBox width={120} height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
              <SkeletonBox width={90} height={10} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
            </View>
          </View>
          <SkeletonBox width={88} height={24} borderRadius={12} style={{ backgroundColor: '#134E4A' }} />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <SkeletonBox width={68} height={68} borderRadius={16} style={{ backgroundColor: '#1E3A5F' }} />
          <View style={{ flex: 1, gap: 7 }}>
            <SkeletonBox width="75%" height={18} borderRadius={5} style={{ backgroundColor: '#1E3A5F' }} />
            <SkeletonBox width="60%" height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
            <SkeletonBox width="48%" height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
          </View>
        </View>

        {/* White QR Strip */}
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 16,
            padding: 12,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <SkeletonBox width={60} height={60} borderRadius={8} />
          <View style={{ flex: 1, gap: 6 }}>
            <SkeletonBox width="82%" height={13} borderRadius={4} />
            <SkeletonBox width="50%" height={11} borderRadius={4} />
          </View>
        </View>
      </View>

      {/* 2. Quick Action Cards (Semester registration & My certifications) */}
      {[1, 2].map((idx) => (
        <View
          key={`prof_quick_${idx}`}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 18,
            padding: 14,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
            <SkeletonBox width={36} height={36} borderRadius={12} />
            <View style={{ gap: 6, flex: 1 }}>
              <SkeletonBox width="55%" height={14} borderRadius={4} />
              <SkeletonBox width="70%" height={11} borderRadius={4} />
            </View>
          </View>
          <SkeletonBox width={16} height={16} borderRadius={4} />
        </View>
      ))}

      {/* 3. My Details Card */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 22,
          padding: 16,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          gap: 14,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SkeletonBox width={4} height={18} borderRadius={2} />
          <SkeletonBox width={96} height={18} borderRadius={5} />
        </View>

        {/* 4 Segmented Tabs */}
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: '#F1F5F9',
            borderRadius: 14,
            padding: 4,
            gap: 6,
          }}
        >
          {[1, 2, 3, 4].map((tab) => (
            <SkeletonBox key={`prof_tab_${tab}`} width="23%" height={32} borderRadius={10} />
          ))}
        </View>

        {/* Detail Rows */}
        {[1, 2, 3, 4, 5].map((row) => (
          <View
            key={`detail_skel_${row}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 8,
              borderBottomWidth: row < 5 ? 1 : 0,
              borderBottomColor: '#F1F5F9',
            }}
          >
            <View style={{ gap: 5, flex: 1 }}>
              <SkeletonBox width="35%" height={11} borderRadius={4} />
              <SkeletonBox width="62%" height={14} borderRadius={4} />
            </View>
            <SkeletonBox width={30} height={30} borderRadius={10} />
          </View>
        ))}
      </View>

      {/* 4. Sign Out Card */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 18,
          padding: 14,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        }}
      >
        <SkeletonBox width={18} height={18} borderRadius={6} />
        <SkeletonBox width={70} height={14} borderRadius={4} />
      </View>
    </ScrollView>
  );
};

/* ── 7. Feedback Page Skeleton (Matches new theme) ───────────────────── */
export const FeedbackSkeleton: React.FC = () => {
  return (
    <View style={styles.moduleSkeletonContainer}>
      <View style={{ backgroundColor: '#0B1E36', borderRadius: 22, padding: 18, gap: 10 }}>
        <SkeletonBox width={90} height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
        <SkeletonBox width="65%" height={20} borderRadius={6} style={{ backgroundColor: '#1E3A5F' }} />
        <SkeletonBox width="85%" height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
      </View>

      {[1, 2, 3].map((idx) => (
        <View
          key={`fb_item_${idx}`}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 20,
            padding: 16,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            gap: 12,
          }}
        >
          <View style={styles.bannerPhotoRow}>
            <SkeletonBox width={44} height={44} borderRadius={14} />
            <View style={styles.flex1}>
              <SkeletonBox width="70%" height={15} borderRadius={6} style={styles.mb4} />
              <SkeletonBox width="50%" height={11} borderRadius={4} />
            </View>
          </View>
          <SkeletonBox width="100%" height={40} borderRadius={12} />
        </View>
      ))}
    </View>
  );
};

/* ── 8. Operations & Generic Module Skeleton (Matches new theme) ─────── */
export const OperationsSkeleton: React.FC = () => {
  return (
    <ScrollView style={styles.fullWidth} contentContainerStyle={styles.pageContainer} showsVerticalScrollIndicator={false} scrollEnabled={false}>
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 20,
          padding: 16,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SkeletonBox width={4} height={18} borderRadius={2} />
          <SkeletonBox width={130} height={16} borderRadius={6} />
        </View>
        <SkeletonBox width={68} height={26} borderRadius={12} />
      </View>
      {[1, 2, 3, 4].map((idx) => (
        <View
          key={`op_item_${idx}`}
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 20,
            padding: 16,
            borderWidth: 1,
            borderColor: '#E2E8F0',
            gap: 10,
          }}
        >
          <View style={styles.cardHeaderRow}>
            <SkeletonBox width="55%" height={16} borderRadius={6} />
            <SkeletonBox width={74} height={22} borderRadius={10} />
          </View>
          <SkeletonBox width="80%" height={12} borderRadius={4} />
          <SkeletonBox width="45%" height={11} borderRadius={4} />
        </View>
      ))}
    </ScrollView>
  );
};

export const TransportSkeleton: React.FC = () => {
  return (
    <View style={styles.moduleSkeletonContainer}>
      {/* 1. Top Live Map Card Skeleton */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 22,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          overflow: 'hidden',
          height: 360,
          position: 'relative',
          padding: 12,
        }}
      >
        <SkeletonBox width="100%" height="100%" borderRadius={16} />
        <View
          style={{
            position: 'absolute',
            top: 20,
            right: 20,
            flexDirection: 'row',
            gap: 6,
            backgroundColor: 'rgba(255,255,255,0.9)',
            padding: 4,
            borderRadius: 14,
          }}
        >
          <SkeletonBox width={46} height={24} borderRadius={10} />
          <SkeletonBox width={46} height={24} borderRadius={10} />
          <SkeletonBox width={38} height={24} borderRadius={10} />
        </View>
      </View>

      {/* 2. Dark Navy Live Bus Card Skeleton */}
      <View
        style={{
          backgroundColor: '#0B1E36',
          borderRadius: 22,
          padding: 18,
          gap: 12,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <SkeletonBox width={120} height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
          <SkeletonBox width={78} height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
        </View>
        <SkeletonBox width="62%" height={13} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
        <SkeletonBox width={110} height={34} borderRadius={8} style={{ backgroundColor: '#1E3A5F' }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 4 }}>
          {[1, 2, 3, 4, 5, 6].map((dot) => (
            <React.Fragment key={`t_dot_${dot}`}>
              <SkeletonBox
                width={dot === 3 ? 22 : 10}
                height={dot === 3 ? 22 : 10}
                borderRadius={11}
                style={{ backgroundColor: dot <= 3 ? '#134E4A' : '#1E3A5F' }}
              />
              {dot < 6 && <View style={{ flex: 1, height: 2, backgroundColor: '#1E3A5F' }} />}
            </React.Fragment>
          ))}
        </View>
        <SkeletonBox width="58%" height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
      </View>

      {/* 3. Route Stages Card Skeleton */}
      <View
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 22,
          padding: 16,
          borderWidth: 1,
          borderColor: '#E2E8F0',
          gap: 12,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <SkeletonBox width={4} height={18} borderRadius={2} />
            <SkeletonBox width={104} height={16} borderRadius={5} />
          </View>
          <SkeletonBox width={82} height={12} borderRadius={4} />
        </View>
        {[1, 2, 3].map((row) => (
          <View key={`t_stage_${row}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <SkeletonBox width={12} height={12} borderRadius={6} />
            <SkeletonBox width="55%" height={14} borderRadius={4} />
            <SkeletonBox width={62} height={12} borderRadius={4} style={{ marginLeft: 'auto' }} />
          </View>
        ))}
      </View>
    </View>
  );
};

export const ModuleContentSkeleton: React.FC = () => {
  return (
    <View style={styles.moduleSkeletonContainer}>
      {/* Dark Navy Hero Card Skeleton */}
      <View style={{ backgroundColor: '#0B1E36', borderRadius: 22, padding: 18, gap: 12, marginBottom: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <SkeletonBox width={110} height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
          <SkeletonBox width={70} height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
        </View>
        <SkeletonBox width="55%" height={28} borderRadius={8} style={{ backgroundColor: '#1E3A5F' }} />
        <SkeletonBox width="80%" height={12} borderRadius={4} style={{ backgroundColor: '#1E3A5F' }} />
      </View>

      {/* Two Metric Cards */}
      <View style={styles.metricsRow}>
        <View style={{ width: '48%', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 }}>
          <SkeletonBox width="60%" height={11} borderRadius={4} />
          <SkeletonBox width="45%" height={22} borderRadius={6} />
        </View>
        <View style={{ width: '48%', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 }}>
          <SkeletonBox width="60%" height={11} borderRadius={4} />
          <SkeletonBox width="45%" height={22} borderRadius={6} />
        </View>
      </View>

      {/* Main Content Card */}
      <View style={{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 16, borderWidth: 1, borderColor: '#E2E8F0', gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <SkeletonBox width={4} height={18} borderRadius={2} />
          <SkeletonBox width={120} height={16} borderRadius={5} />
        </View>
        {[1, 2, 3, 4].map((row) => (
          <View key={`mod_row_${row}`} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
            <View style={{ gap: 5, flex: 1 }}>
              <SkeletonBox width="65%" height={14} borderRadius={4} />
              <SkeletonBox width="40%" height={11} borderRadius={4} />
            </View>
            <SkeletonBox width={58} height={24} borderRadius={10} />
          </View>
        ))}
      </View>
    </View>
  );
};

export const QuestionFormSkeleton: React.FC = () => {
  return (
    <View style={styles.moduleSkeletonContainer}>
      {[1, 2, 3].map((idx) => (
        <View key={`q_skel_${idx}`} style={styles.cardContainer}>
          <View style={styles.cardHeaderRow}>
            <SkeletonBox width={100} height={12} borderRadius={4} />
            <SkeletonBox width={60} height={16} borderRadius={8} />
          </View>
          <SkeletonBox width="90%" height={15} borderRadius={4} style={styles.mb6} />
          <SkeletonBox width="60%" height={13} borderRadius={4} style={styles.mb12} />
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
            {[1, 2, 3, 4, 5].map((s) => (
              <SkeletonBox key={`s_${s}`} width={32} height={32} borderRadius={16} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
};

/* ── Stylesheet ──────────────────────────────────────────────────────── */
const styles = StyleSheet.create({
  fullWidth: {
    width: '100%',
  },
  skeletonBox: {
    backgroundColor: '#E2E8F0',
  },
  dashboardContainer: {
    paddingTop: 10,
    paddingBottom: 40,
    gap: 14,
  },
  pageContainer: {
    padding: 16,
    paddingBottom: 40,
    gap: 12,
  },
  moduleSkeletonContainer: {
    width: '100%',
    gap: 12,
    paddingVertical: 4,
  },
  flex1: {
    flex: 1,
  },
  mb4: {
    marginBottom: 4,
  },
  mb6: {
    marginBottom: 6,
  },
  mb8: {
    marginBottom: 8,
  },
  mb12: {
    marginBottom: 12,
  },
  mt8: {
    marginTop: 8,
  },

  /* Card Containers */
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },

  /* Banner Skeleton */
  bannerSkeleton: {
    backgroundColor: '#EFF6FF',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  bannerLeftCol: {
    flex: 1,
    maxWidth: '70%',
  },
  bannerPhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  bannerAvatar: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  bannerTitleCol: {
    flex: 1,
  },
  bannerPillRow: {
    flexDirection: 'row',
    gap: 8,
  },
  bannerRightSilhouette: {
    opacity: 0.6,
  },

  /* Metrics Row Skeleton */
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  metricCardSkeleton: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metricCardBody: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  metricTextCol: {
    flex: 1,
  },

  /* Services Carousel Skeleton */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  servicesScrollSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 8,
  },
  serviceItemSkeleton: {
    alignItems: 'center',
  },

  /* Events Carousel Skeleton */
  eventsScrollSkeleton: {
    flexDirection: 'row',
    gap: 12,
  },
  eventCardSkeleton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  eventCardFooterSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },

  /* Explore Learn Build Banner Skeleton */
  exploreBannerSkeleton: {
    backgroundColor: '#EFF6FF',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  exploreLeft: {
    flex: 1,
  },

  /* Attendance Circle Row */
  attendanceCircleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 8,
  },
  attendanceStatsCol: {
    flex: 1,
    gap: 8,
  },
  statLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  periodCardSkeleton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  /* Fees Summary */
  feesSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  feesSummaryCol: {
    flex: 1,
    alignItems: 'center',
  },
  dividerV: {
    width: 1,
    height: 32,
    backgroundColor: '#E2E8F0',
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  feeInvoiceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  invoiceDetailsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },

  /* Attendance New Skeletons */
  attFilterRowSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    marginTop: 2,
  },
  attMetricsRowSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  attCalendarCardSkeleton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    gap: 12,
  },
  attCalHeaderSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  attWeekdaysRowSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  attCalGridRowSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  attInsightsCardSkeleton: {
    backgroundColor: '#EFF6FF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  attInsightsLeftSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  attLegendRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    paddingVertical: 8,
  },

  /* Profile New Skeletons */
  profileHeroCardSkeleton: {
    backgroundColor: '#0047BA',
    borderRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 42,
    marginBottom: 0,
  },
  profileHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  profileAcademicCardSkeleton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginTop: -28,
    marginHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
    zIndex: 10,
  },
  profileAcademicRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  profileActionsRowSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 14,
  },
  profileTabBarSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  profileDetailsCardSkeleton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
    gap: 10,
  },
  profileDetailsHeaderSkeleton: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  profileDetailRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },

  /* Profile Hero */
  profileHeroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },

  /* Redesigned Dashboard / Classes / Fees / Notifications Skeletons */
  newDashContainer: {
    paddingBottom: 96,
  },
  navyPulse: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  newHeroSkeleton: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 18,
    paddingBottom: 0,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    marginBottom: 34,
  },
  newHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  newHeroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    paddingRight: 10,
  },
  newSearchPillSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    height: 48,
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: -22,
  },
  newYourDaySkeleton: {
    backgroundColor: '#0B1E36',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
  },
  newSectionCardSkeleton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
  },
  newAttentionRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  newMetricWhiteCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
  },
  newMetricPeachCard: {
    flex: 1,
    backgroundColor: '#FFF7ED',
    borderRadius: 22,
    padding: 16,
  },
  newWeekStripSkeleton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  newTimelineRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 12,
  },
  newTimelineCardSkeleton: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
  },
  newTimelineCardDark: {
    backgroundColor: '#0B1E36',
  },
  newHeroFeeSkeleton: {
    backgroundColor: '#0B1E36',
    borderRadius: 24,
    padding: 20,
    marginBottom: 18,
  },
  newNotifRowSkeleton: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
});

export default SkeletonBox;
