import React, { useEffect, useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Platform,
  Modal,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronRight,
  ChartColumnIncreasing,
  ChartColumn,
  CheckCircle2,
  AlertTriangle,
  CalendarDays,
  X,
  Clock,
  XCircle,
  BookOpen,
  User,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import Header from '../../src/components/Header';
import StaffAttendanceView from '../../src/components/StaffAttendanceView';
import { AttendanceSkeleton } from '../../src/components/SkeletonLoader';
import studentService from '../../src/services/studentService';
import parentService from '../../src/services/parentService';
import { StudentAttendanceData, AttendanceTotals, PeriodDayRecord } from '../../src/types';
import logger from '../../src/utils/logger';
import { useParentTranslation } from '../../src/utils/parentTranslations';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type DayCalendarStatus = 'Present' | 'Absent' | 'Holiday' | 'Pending' | 'Normal';

const formatTimeRange = (startTime?: string | null, endTime?: string | null) => {
  if (!startTime && !endTime) return 'Scheduled Period';
  const fmt = (t: string) => String(t).slice(0, 5);
  if (startTime && endTime) return `${fmt(startTime)} - ${fmt(endTime)}`;
  return fmt(startTime || endTime || '');
};

export default function AttendanceScreen() {
  const insets = useSafeAreaInsets();
  const { user, userType } = useAuth();
  const { isParentTelugu, pt } = useParentTranslation();

  // If staff or admin user, render Staff Attendance Monitoring view
  if (userType === 'staff' || userType === 'admin') {
    return <StaffAttendanceView />;
  }

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modeTab, setModeTab] = useState<'daywise' | 'periodwise'>('daywise');
  const [activeTab, setActiveTab] = useState<'semester' | 'monthly' | 'weekly'>('semester');
  const [attendanceData, setAttendanceData] = useState<StudentAttendanceData | null>(null);

  // Calendar State
  const [selectedMonthDate, setSelectedMonthDate] = useState<Date>(() => new Date());

  // Insights Modal State
  const [insightsModalVisible, setInsightsModalVisible] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'present' | 'absent' | 'pending' | 'holiday'>('all');

  // 7-Hour Period Detail Modal State
  const [periodModalVisible, setPeriodModalVisible] = useState(false);
  const [selectedPeriodDateKey, setSelectedPeriodDateKey] = useState<string | null>(null);
  const [selectedPeriodDay, setSelectedPeriodDay] = useState<PeriodDayRecord | null>(null);
  const [selectedPeriodIsHoliday, setSelectedPeriodIsHoliday] = useState(false);
  const [selectedPeriodHolidayReason, setSelectedPeriodHolidayReason] = useState<string | null>(null);

  const fetchAttendance = async () => {
    logger.info('ATTENDANCE_SCREEN', 'Fetching live attendance records');
    try {
      const data =
        userType === 'parent'
          ? await parentService.getAttendance()
          : await studentService.getAttendance();
      setAttendanceData(data);
    } catch (e: any) {
      logger.error('ATTENDANCE_SCREEN', 'Failed to fetch attendance', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttendance();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAttendance();
    setRefreshing(false);
  };

  // Sync initial calendar view with the latest record available in student data
  useEffect(() => {
    if (attendanceData) {
      const dates = [
        ...(attendanceData.semester?.series || []),
        ...(attendanceData.monthly?.series || []),
        ...(attendanceData.weekly?.series || []),
        ...(attendanceData.periodWise?.records || []),
        ...(attendanceData.daily?.records || []),
      ]
        .map((r: any) => r?.date?.split('T')[0])
        .filter(Boolean)
        .sort();

      if (dates.length > 0) {
        const latestDateStr = dates[dates.length - 1];
        const [y, m] = latestDateStr.split('-').map(Number);
        if (y && m) {
          setSelectedMonthDate(new Date(y, m - 1, 1));
        }
      }
    }
  }, [attendanceData]);

  const handleModeTabChange = (mode: 'daywise' | 'periodwise') => {
    setModeTab(mode);
    setLogFilter('all');
  };

  // Handle Range Tab Switch: Update active range and navigate calendar to appropriate month
  const handleTabChange = (tab: 'semester' | 'monthly' | 'weekly') => {
    setActiveTab(tab);
    if (tab === 'monthly' || tab === 'weekly') {
      const now = new Date();
      setSelectedMonthDate(new Date(now.getFullYear(), now.getMonth(), 1));
    }
  };

  // Resolve totals safely based on active modeTab ('daywise' | 'periodwise') and range tab
  const getActiveTotals = (): AttendanceTotals => {
    if (modeTab === 'periodwise') {
      const pw = attendanceData?.periodWise;
      let rawTotals: any = null;
      if (activeTab === 'weekly') rawTotals = pw?.weekly?.totals;
      else if (activeTab === 'monthly') rawTotals = pw?.monthly?.totals;
      else rawTotals = pw?.semester?.totals;

      const present = Number(rawTotals?.present ?? 0);
      const absent = Number(rawTotals?.absent ?? 0);
      const pending = Number(rawTotals?.pending ?? 0);
      const workingDays = Number(rawTotals?.workingDays ?? present + absent);
      const rawPct = rawTotals?.percentage;
      const computedPercentage =
        rawPct !== undefined && rawPct !== null && !isNaN(Number(rawPct))
          ? Number(rawPct)
          : workingDays > 0
          ? (present / workingDays) * 100
          : 0;

      return {
        percentage: Number.isFinite(computedPercentage) ? computedPercentage : 0,
        present,
        absent,
        pending,
        workingDays,
      };
    }

    let rawTotals: any = null;
    if (activeTab === 'weekly') {
      rawTotals = attendanceData?.weekly?.totals;
    } else if (activeTab === 'monthly') {
      rawTotals = attendanceData?.monthly?.totals;
    } else {
      rawTotals = attendanceData?.semester?.totals;
    }

    const present = Number(rawTotals?.present ?? 0);
    const absent = Number(rawTotals?.absent ?? 0);
    const pending = Number(rawTotals?.pending ?? rawTotals?.unmarked ?? 0);
    const workingDays = Number(rawTotals?.workingDays ?? present + absent);
    const rawPct = rawTotals?.percentage ?? (rawTotals as any)?.rate;
    const computedPercentage =
      rawPct !== undefined && rawPct !== null && !isNaN(Number(rawPct))
        ? Number(rawPct)
        : workingDays > 0
        ? (present / workingDays) * 100
        : 0;

    return {
      percentage: Number.isFinite(computedPercentage) ? computedPercentage : 0,
      present,
      absent,
      pending,
      workingDays,
    };
  };

  const totals = getActiveTotals();
  const isEligible = (totals.percentage || 0) >= 75;

  // Build Day-wise Lookup Map from SDMS day-wise series
  const daywiseMap = useMemo(() => {
    const map = new Map<string, { status: 'Present' | 'Absent' | 'Holiday' | 'Pending'; reason?: string }>();

    const allSeries = [
      ...(attendanceData?.semester?.series || []),
      ...(attendanceData?.monthly?.series || []),
      ...(attendanceData?.weekly?.series || []),
    ];
    for (const item of allSeries) {
      if (!item?.date) continue;
      const dateKey = String(item.date).split('T')[0];
      const stLower = String(item.status || '').toLowerCase();
      const holidayReason =
        item.holidayReason ||
        item.holiday?.title ||
        item.holiday?.localName ||
        item.holiday?.name;

      if (item.isHoliday || stLower === 'holiday') {
        map.set(dateKey, { status: 'Holiday', reason: holidayReason });
      } else if (stLower === 'present') {
        map.set(dateKey, { status: 'Present' });
      } else if (stLower === 'absent') {
        map.set(dateKey, { status: 'Absent' });
      } else if (stLower === 'pending') {
        map.set(dateKey, { status: 'Pending' });
      }
    }

    return map;
  }, [attendanceData]);

  // Build Period-wise Lookup Map from Academic Portal 7-hour rule
  // Rule:
  //  - Any period absent => whole day Absent
  //  - All 7 hours present (no absent) => Present
  //  - >=1 present (<7) or all pending (no absent) => Pending
  const periodwiseMap = useMemo(() => {
    const map = new Map<
      string,
      { status: 'Present' | 'Absent' | 'Holiday' | 'Pending'; reason?: string; record?: PeriodDayRecord }
    >();

    // First populate known holiday dates from series so holidays show consistently
    const allSeries = [
      ...(attendanceData?.semester?.series || []),
      ...(attendanceData?.monthly?.series || []),
      ...(attendanceData?.weekly?.series || []),
    ];
    for (const item of allSeries) {
      if (!item?.date) continue;
      const dateKey = String(item.date).split('T')[0];
      const stLower = String(item.status || '').toLowerCase();
      if (item.isHoliday || stLower === 'holiday') {
        const reason =
          item.holidayReason ||
          item.holiday?.title ||
          item.holiday?.localName ||
          item.holiday?.name;
        map.set(dateKey, { status: 'Holiday', reason });
      }
    }

    // Apply period-wise records (prefer periodWise.records, fallback to daily.records with sessions > 1 or non-DAILY)
    const periodRecords: PeriodDayRecord[] = attendanceData?.periodWise?.records || [];
    if (periodRecords.length > 0) {
      for (const rec of periodRecords) {
        if (!rec?.date) continue;
        const dateKey = String(rec.date).split('T')[0];
        const status: 'Present' | 'Absent' | 'Holiday' | 'Pending' =
          rec.absentCount > 0
            ? 'Absent'
            : rec.presentCount >= 7
            ? 'Present'
            : rec.dayStatus === 'holiday'
            ? 'Holiday'
            : 'Pending';

        map.set(dateKey, {
          status,
          reason: rec.holidayReason || undefined,
          record: rec,
        });
      }
    } else if (attendanceData?.daily?.records?.length) {
      for (const rec of attendanceData.daily.records) {
        if (!rec?.date) continue;
        const sessions = Array.isArray(rec.sessions) ? rec.sessions : [];
        // Skip legacy single 'DAILY' fallback rows
        if (sessions.length === 1 && sessions[0]?.subjectCode === 'DAILY') continue;
        const dateKey = String(rec.date).split('T')[0];
        const absentCount = Number(rec.absent || 0);
        const presentCount = Number(rec.present || 0);
        const hours = sessions.map((s: any, idx: number) => ({
          id: s.id || `${dateKey}_${idx}`,
          periodNumber: idx + 1,
          slotLabel: s.slotLabel || `H${idx + 1}`,
          subjectCode: s.subjectCode || '-',
          subjectName: s.subjectName || 'Class Session',
          facultyName: s.facultyName || null,
          startTime: s.startTime || null,
          endTime: s.endTime || null,
          roomLabel: s.roomLabel || null,
          status: (s.status === 'present' ? 'present' : s.status === 'absent' ? 'absent' : 'pending') as
            | 'present'
            | 'absent'
            | 'pending',
          remarks: s.remarks || null,
        }));
        while (hours.length < 7) {
          const nextNum = hours.length + 1;
          hours.push({
            id: `placeholder_${dateKey}_${nextNum}`,
            periodNumber: nextNum,
            slotLabel: `H${nextNum}`,
            subjectCode: '—',
            subjectName: 'Period Not Posted',
            facultyName: null,
            startTime: null,
            endTime: null,
            roomLabel: null,
            status: 'pending',
            remarks: null,
          });
        }
        const pendingCount = hours.filter((h) => h.status === 'pending').length;
        const status: 'Present' | 'Absent' | 'Holiday' | 'Pending' =
          absentCount > 0 ? 'Absent' : presentCount >= 7 ? 'Present' : 'Pending';

        map.set(dateKey, {
          status,
          record: {
            date: dateKey,
            dayStatus: status.toLowerCase() as any,
            totalHours: hours.length,
            presentCount,
            absentCount,
            pendingCount,
            hours,
          },
        });
      }
    }

    return map;
  }, [attendanceData]);

  // Active calendar map based on active tab ('daywise' | 'periodwise')
  const activeCalendarMap = modeTab === 'periodwise' ? periodwiseMap : daywiseMap;

  // Comprehensive Daily Activity Log for Insights Modal
  const fullActivityLog = useMemo(() => {
    const entries: Array<{
      date: string;
      status: 'Present' | 'Absent' | 'Pending' | 'Holiday';
      reason?: string;
      record?: PeriodDayRecord;
    }> = [];

    if (modeTab === 'periodwise') {
      periodwiseMap.forEach((val, dateKey) => {
        entries.push({
          date: dateKey,
          status: val.status,
          reason: val.reason,
          record: val.record,
        });
      });
    } else {
      daywiseMap.forEach((val, dateKey) => {
        entries.push({
          date: dateKey,
          status: val.status,
          reason: val.reason,
        });
      });
    }

    return entries.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [modeTab, periodwiseMap, daywiseMap]);

  // Filtered log based on selected logFilter ('all' | 'present' | 'absent' | 'pending' | 'holiday')
  const filteredActivityLog = useMemo(() => {
    if (logFilter === 'all') return fullActivityLog;
    return fullActivityLog.filter(
      (item) => item.status.toLowerCase() === logFilter.toLowerCase()
    );
  }, [fullActivityLog, logFilter]);

  // Calendar Month Navigation
  const handlePrevMonth = () => {
    setSelectedMonthDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
    );
  };

  const handleNextMonth = () => {
    setSelectedMonthDate(
      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
    );
  };

  // Generate 7-column Calendar Grid for selected month (identical layout in both tabs)
  const calendarGrid = useMemo(() => {
    const year = selectedMonthDate.getFullYear();
    const month = selectedMonthDate.getMonth();

    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 = Sun, 1 = Mon ...
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const grid: Array<{
      day: number | null;
      dateKey?: string;
      status?: DayCalendarStatus;
      isSunday?: boolean;
    }> = [];

    for (let i = 0; i < firstDayIndex; i++) {
      grid.push({ day: null });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayOfWeek = new Date(year, month, d).getDay();
      const isSunday = dayOfWeek === 0;

      let status: DayCalendarStatus = 'Normal';
      const record = activeCalendarMap.get(dateKey);

      if (record) {
        status = record.status;
      } else if (isSunday) {
        status = 'Holiday';
      }

      grid.push({
        day: d,
        dateKey,
        status,
        isSunday,
      });
    }

    return grid;
  }, [selectedMonthDate, activeCalendarMap]);

  // Open Period-wise 7-hr detail modal for a given dateKey
  const openPeriodDetailForDate = (dateKey: string, isSunday = false) => {
    const entry = periodwiseMap.get(dateKey);
    setSelectedPeriodDateKey(dateKey);
    setSelectedPeriodDay(entry?.record || null);
    setSelectedPeriodIsHoliday(
      Boolean(entry?.status === 'Holiday' || (!entry?.record && isSunday))
    );
    setSelectedPeriodHolidayReason(
      entry?.reason || (isSunday ? 'Sunday Holiday' : null)
    );
    setPeriodModalVisible(true);
  };

  // Handle Day Cell Click
  const handleDayPress = (dayItem: any) => {
    if (!dayItem.day || !dayItem.dateKey) return;

    if (modeTab === 'periodwise') {
      openPeriodDetailForDate(dayItem.dateKey, Boolean(dayItem.isSunday));
      return;
    }

    const record = daywiseMap.get(dayItem.dateKey);
    const dateFormatted = new Date(dayItem.dateKey).toLocaleDateString('en-IN', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    if (record) {
      Alert.alert(
        `${dateFormatted}`,
        isParentTelugu
          ? `స్థితి: ${pt(record.status)}${record.reason ? `\nకారణం: ${record.reason}` : ''}`
          : `Status: ${record.status}${record.reason ? `\nReason: ${record.reason}` : ''}`
      );
    } else if (dayItem.isSunday) {
      Alert.alert(`${dateFormatted}`, pt('Status: Sunday Holiday'));
    }
  };

  const monthYearTitle = selectedMonthDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <View style={styles.container}>
      {/* 1. TOP HEADER */}
      <Header
        title="Attendance Tracker"
        subtitle={modeTab === 'periodwise' ? 'Academics Period-wise Attendance' : 'SDMS Day-wise Attendance'}
        showBack
      />

      {/* 2. PRIMARY MODE TABS: Day-wise | Period-wise (Full-width Toggle Bar) */}
      <View style={styles.modeTabContainer}>
        <View style={styles.modeTabTrack}>
          <TouchableOpacity
            style={[styles.modeTabBtn, modeTab === 'daywise' && styles.modeTabBtnActive]}
            onPress={() => handleModeTabChange('daywise')}
            activeOpacity={0.85}
          >
            <Text
              style={[styles.modeTabText, modeTab === 'daywise' && styles.modeTabTextActive]}
            >
              Day-wise
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.modeTabBtn, modeTab === 'periodwise' && styles.modeTabBtnActive]}
            onPress={() => handleModeTabChange('periodwise')}
            activeOpacity={0.85}
          >
            <Text
              style={[styles.modeTabText, modeTab === 'periodwise' && styles.modeTabTextActive]}
            >
              Period-wise
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 3. RANGE FILTER PILLS: Semester | This Month | This Week */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'semester' && styles.tabBtnActive]}
          onPress={() => handleTabChange('semester')}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.tabText, activeTab === 'semester' && styles.tabTextActive]}
          >
            {pt('Semester')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'monthly' && styles.tabBtnActive]}
          onPress={() => handleTabChange('monthly')}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.tabText, activeTab === 'monthly' && styles.tabTextActive]}
          >
            {pt('This Month')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'weekly' && styles.tabBtnActive]}
          onPress={() => handleTabChange('weekly')}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.tabText, activeTab === 'weekly' && styles.tabTextActive]}
          >
            {pt('This Week')}
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <AttendanceSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 16) + 72 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#0047BA']}
              tintColor="#0047BA"
            />
          }
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          scrollEventThrottle={16}
          overScrollMode="never"
        >
          {/* 4. 4 METRIC STATS ROW */}
          <View style={styles.metricsRow}>
            {/* Card 1: Percentage */}
            <View style={[styles.metricCard, styles.metricCardBlue]}>
              <Text style={styles.metricCardPercentage}>
                {(totals.percentage ?? 0).toFixed(1)}%
              </Text>
              <View style={styles.metricSubRow}>
                <Text style={styles.metricSubLabelBlue}>
                  {activeTab === 'semester'
                    ? pt('Semester')
                    : activeTab === 'monthly'
                    ? pt('Month')
                    : pt('Week')}
                </Text>
                <ChartColumnIncreasing size={13} color="#0052CC" />
              </View>
            </View>

            {modeTab === 'periodwise' ? (
              <>
                {/* Card 2: Present (7/7 Hrs) */}
                <View style={[styles.metricCard, styles.metricCardGreen]}>
                  <Text style={styles.metricCardNumberGreen}>{totals.present}</Text>
                  <Text style={styles.metricCardLabelGreen}>{pt('Present')}</Text>
                </View>

                {/* Card 3: Absent (>=1 hr absent) */}
                <View style={[styles.metricCard, styles.metricCardRed]}>
                  <Text style={styles.metricCardNumberRed}>{totals.absent}</Text>
                  <Text style={styles.metricCardLabelRed}>{pt('Absent')}</Text>
                </View>

                {/* Card 4: Pending (<7 hrs present) */}
                <View style={[styles.metricCard, styles.metricCardOrange]}>
                  <Text style={styles.metricCardNumberOrange}>{totals.pending ?? 0}</Text>
                  <Text style={styles.metricCardLabelOrange}>{pt('Pending')}</Text>
                </View>
              </>
            ) : (
              <>
                {/* Card 2: Working Days */}
                <View style={[styles.metricCard, styles.metricCardSlate]}>
                  <Text style={styles.metricCardNumberDark}>{totals.workingDays}</Text>
                  <Text style={styles.metricCardLabel}>{pt('Working')}</Text>
                </View>

                {/* Card 3: Present Days */}
                <View style={[styles.metricCard, styles.metricCardGreen]}>
                  <Text style={styles.metricCardNumberGreen}>{totals.present}</Text>
                  <Text style={styles.metricCardLabelGreen}>{pt('Present')}</Text>
                </View>

                {/* Card 4: Absent Days */}
                <View style={[styles.metricCard, styles.metricCardRed]}>
                  <Text style={styles.metricCardNumberRed}>{totals.absent}</Text>
                  <Text style={styles.metricCardLabelRed}>{pt('Absent')}</Text>
                </View>
              </>
            )}
          </View>

          {/* 5. INTERACTIVE MONTHLY CALENDAR CARD (Shared view across Day-wise & Period-wise) */}
          <View style={styles.calendarCard}>
            {/* Calendar Navigation Header */}
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                onPress={handlePrevMonth}
                style={styles.calendarNavBtn}
                hitSlop={12}
                activeOpacity={0.7}
              >
                <ChevronLeft size={22} color="#0F172A" />
              </TouchableOpacity>

              <View style={{ alignItems: 'center' }}>
                <Text style={styles.calendarMonthTitle}>{monthYearTitle}</Text>
                {modeTab === 'periodwise' && (
                  <Text style={styles.calendarHintText}>Tap any date for 7-hr details</Text>
                )}
              </View>

              <TouchableOpacity
                onPress={handleNextMonth}
                style={styles.calendarNavBtn}
                hitSlop={12}
                activeOpacity={0.7}
              >
                <ChevronRight size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            {/* Weekdays Row: Sun Mon Tue Wed Thu Fri Sat */}
            <View style={styles.daysHeaderRow}>
              {WEEKDAYS.map((day) => (
                <View key={day} style={styles.dayHeaderCell}>
                  <Text style={styles.dayHeaderText}>{pt(day)}</Text>
                </View>
              ))}
            </View>

            {/* Calendar 7-Column Days Grid */}
            <View style={styles.calendarGrid}>
              {calendarGrid.map((item, idx) => {
                if (!item.day) {
                  return <View key={`blank_${idx}`} style={styles.dayCellWrapper} />;
                }

                const isPresent = item.status === 'Present';
                const isAbsent = item.status === 'Absent';
                const isPending = item.status === 'Pending';
                const isHoliday = item.status === 'Holiday';

                return (
                  <TouchableOpacity
                    key={`${modeTab}_day_${item.dateKey || idx}`}
                    style={styles.dayCellWrapper}
                    onPress={() => handleDayPress(item)}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.dayCircle,
                        isPresent && styles.dayCirclePresent,
                        isAbsent && styles.dayCircleAbsent,
                        isPending && styles.dayCirclePending,
                        isHoliday && styles.dayCircleHoliday,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          isPresent && styles.dayTextPresent,
                          isAbsent && styles.dayTextAbsent,
                          isPending && styles.dayTextPending,
                          isHoliday && styles.dayTextHoliday,
                        ]}
                      >
                        {item.day}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* 6. ATTENDANCE INSIGHTS CARD */}
          <TouchableOpacity
            style={styles.insightsCard}
            onPress={() => setInsightsModalVisible(true)}
            activeOpacity={0.85}
          >
            <View style={styles.insightsLeft}>
              <View style={styles.insightsIconBox}>
                <ChartColumn size={20} color="#0047BA" />
              </View>
              <View>
                <Text style={styles.insightsTitle}>
                  {modeTab === 'periodwise' ? pt('Period-wise Insights') : pt('Attendance Insights')}
                </Text>
                <Text style={styles.insightsLink}>{pt('View detailed report >')}</Text>
              </View>
            </View>
            <View style={styles.insightsArrowCircle}>
              <ChevronRight size={17} color="#0047BA" />
            </View>
          </TouchableOpacity>

          {/* 7. STATUS LEGEND ROW */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotGreen]} />
              <Text style={styles.legendText}>{pt('Present')}</Text>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotRed]} />
              <Text style={styles.legendText}>{pt('Absent')}</Text>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotOrange]} />
              <Text style={styles.legendText}>Pending</Text>
            </View>

            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendDotYellow]} />
              <Text style={styles.legendText}>{pt('Holiday')}</Text>
            </View>
          </View>
        </ScrollView>
      )}

      {/* DETAILED 7-HOUR PERIOD MODAL (When clicking a date in Period-wise Calendar) */}
      <Modal
        visible={periodModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPeriodModalVisible(false)}
      >
        <View style={styles.periodModalBackdrop}>
          <View style={styles.periodModalCard}>
            {/* Modal Header */}
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalHeaderTitleGroup}>
                <View style={styles.modalIconBox}>
                  <CalendarDays size={20} color="#0047BA" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>
                    {selectedPeriodDateKey
                      ? new Date(selectedPeriodDateKey).toLocaleDateString('en-IN', {
                          weekday: 'long',
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Period-wise Details'}
                  </Text>
                  <Text style={styles.modalSubtitle}>7-Hour Period-wise Breakdown</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setPeriodModalVisible(false)}
                style={styles.modalCloseBtn}
                hitSlop={8}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            {selectedPeriodDay ? (
              <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460 }}>
                {/* Verdict Banner */}
                {(() => {
                  const isPres = selectedPeriodDay.dayStatus === 'present';
                  const isAbs = selectedPeriodDay.dayStatus === 'absent';
                  const isHol = selectedPeriodDay.dayStatus === 'holiday';

                  return (
                    <View
                      style={[
                        styles.periodVerdictBanner,
                        isPres
                          ? styles.periodVerdictPresent
                          : isAbs
                          ? styles.periodVerdictAbsent
                          : isHol
                          ? styles.periodVerdictHoliday
                          : styles.periodVerdictPending,
                      ]}
                    >
                      <View style={styles.periodVerdictTop}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          {isPres ? (
                            <CheckCircle2 size={18} color="#15803D" />
                          ) : isAbs ? (
                            <XCircle size={18} color="#B91C1C" />
                          ) : (
                            <Clock size={18} color={isHol ? '#B45309' : '#C2410C'} />
                          )}
                          <Text
                            style={[
                              styles.periodVerdictTitle,
                              isPres
                                ? styles.textSuccess
                                : isAbs
                                ? styles.textDanger
                                : isHol
                                ? styles.textHoliday
                                : styles.textPending,
                            ]}
                          >
                            Day Status:{' '}
                            {isPres
                              ? 'Present (7/7 Hrs)'
                              : isAbs
                              ? 'Absent'
                              : isHol
                              ? 'Holiday'
                              : 'Pending'}
                          </Text>
                        </View>
                        <Text style={styles.periodVerdictFraction}>
                          {selectedPeriodDay.presentCount}/{selectedPeriodDay.totalHours} Hrs Present
                        </Text>
                      </View>
                      <Text style={styles.periodVerdictRuleText}>
                        {isAbs
                          ? 'Counted as Absent for the day because 1 or more periods were marked absent.'
                          : isPres
                          ? 'Counted as Present after completing all 7 hours without absence.'
                          : isHol
                          ? selectedPeriodDay.holidayReason || 'Holiday'
                          : 'Attendance remains Pending until all 7 hours are marked present without any absence.'}
                      </Text>
                    </View>
                  );
                })()}

                {/* Mini 3 Counts Row */}
                <View style={styles.periodCountsRow}>
                  <View style={[styles.periodCountBox, { backgroundColor: '#F0FDF4', borderColor: '#DCFCE7' }]}>
                    <Text style={[styles.periodCountVal, { color: '#16A34A' }]}>
                      {selectedPeriodDay.presentCount}
                    </Text>
                    <Text style={[styles.periodCountLbl, { color: '#15803D' }]}>Present Hrs</Text>
                  </View>
                  <View style={[styles.periodCountBox, { backgroundColor: '#FEF2F2', borderColor: '#FEE2E2' }]}>
                    <Text style={[styles.periodCountVal, { color: '#DC2626' }]}>
                      {selectedPeriodDay.absentCount}
                    </Text>
                    <Text style={[styles.periodCountLbl, { color: '#B91C1C' }]}>Absent Hrs</Text>
                  </View>
                  <View style={[styles.periodCountBox, { backgroundColor: '#FFF7ED', borderColor: '#FFEDD5' }]}>
                    <Text style={[styles.periodCountVal, { color: '#EA580C' }]}>
                      {selectedPeriodDay.pendingCount}
                    </Text>
                    <Text style={[styles.periodCountLbl, { color: '#C2410C' }]}>Pending Hrs</Text>
                  </View>
                </View>

                {/* 7-Hour Period List */}
                <View style={styles.hoursListContainer}>
                  {selectedPeriodDay.hours.map((hr, hIdx) => {
                    const isHrPres = hr.status === 'present';
                    const isHrAbs = hr.status === 'absent';
                    return (
                      <View
                        key={hr.id || hIdx}
                        style={[
                          styles.hourCard,
                          isHrPres
                            ? styles.hourCardPresent
                            : isHrAbs
                            ? styles.hourCardAbsent
                            : styles.hourCardPending,
                        ]}
                      >
                        <View style={styles.hourBadgeColumn}>
                          <View
                            style={[
                              styles.hourNumberBadge,
                              isHrPres
                                ? { backgroundColor: '#DCFCE7' }
                                : isHrAbs
                                ? { backgroundColor: '#FEE2E2' }
                                : { backgroundColor: '#FFEDD5' },
                            ]}
                          >
                            <Text
                              style={[
                                styles.hourNumberText,
                                isHrPres
                                  ? { color: '#15803D' }
                                  : isHrAbs
                                  ? { color: '#B91C1C' }
                                  : { color: '#C2410C' },
                              ]}
                            >
                              H{hr.periodNumber || hIdx + 1}
                            </Text>
                          </View>
                          {hr.slotLabel ? (
                            <Text style={styles.hourSlotTag}>{hr.slotLabel}</Text>
                          ) : null}
                        </View>

                        <View style={styles.hourBodyColumn}>
                          <View style={styles.hourTopRow}>
                            <Text style={styles.hourSubjectName} numberOfLines={2}>
                              {hr.subjectName || 'Class Session'}
                            </Text>
                            <View
                              style={[
                                styles.hourStatusPill,
                                isHrPres
                                  ? styles.pillPresent
                                  : isHrAbs
                                  ? styles.pillAbsent
                                  : styles.pillPending,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.hourStatusPillText,
                                  isHrPres
                                    ? styles.textPresent
                                    : isHrAbs
                                    ? styles.textAbsent
                                    : styles.textPending,
                                ]}
                              >
                                {isHrPres ? 'Present' : isHrAbs ? 'Absent' : 'Pending'}
                              </Text>
                            </View>
                          </View>

                          <View style={styles.hourMetaRow}>
                            {hr.subjectCode && hr.subjectCode !== '—' ? (
                              <View style={styles.hourMetaChip}>
                                <BookOpen size={11} color="#64748B" />
                                <Text style={styles.hourMetaText}>{hr.subjectCode}</Text>
                              </View>
                            ) : null}
                            <View style={styles.hourMetaChip}>
                              <Clock size={11} color="#64748B" />
                              <Text style={styles.hourMetaText}>
                                {formatTimeRange(hr.startTime, hr.endTime)}
                              </Text>
                            </View>
                            {hr.facultyName ? (
                              <View style={styles.hourMetaChip}>
                                <User size={11} color="#64748B" />
                                <Text style={styles.hourMetaText} numberOfLines={1}>
                                  {hr.facultyName}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            ) : (
              <View style={styles.periodEmptyStateBox}>
                <CalendarDays size={34} color="#94A3B8" />
                <Text style={styles.periodEmptyTitle}>
                  {selectedPeriodIsHoliday
                    ? selectedPeriodHolidayReason || 'Holiday'
                    : 'No Period-wise Classes Found'}
                </Text>
                <Text style={styles.periodEmptySub}>
                  {selectedPeriodIsHoliday
                    ? 'No regular academic classes were scheduled on this holiday.'
                    : 'No period-wise schedule or attendance was posted from Academics for this date.'}
                </Text>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* DETAILED ATTENDANCE INSIGHTS MODAL */}
      <Modal
        visible={insightsModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setInsightsModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {/* Header */}
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalHeaderTitleGroup}>
                <View style={styles.modalIconBox}>
                  <ChartColumnIncreasing size={20} color="#0047BA" />
                </View>
                <View>
                  <Text style={styles.modalTitle}>
                    {modeTab === 'periodwise' ? pt('Period-wise Analysis') : pt('Attendance Analysis')}
                  </Text>
                  <Text style={styles.modalSubtitle}>{pt('Academic Eligibility & Logs')}</Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setInsightsModalVisible(false)}
                style={styles.modalCloseBtn}
                hitSlop={8}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              {/* Examination Eligibility Banner */}
              <View
                style={[
                  styles.eligibilityBanner,
                  isEligible ? styles.eligibilitySuccess : styles.eligibilityWarning,
                ]}
              >
                {isEligible ? (
                  <CheckCircle2 size={18} color="#15803D" />
                ) : (
                  <AlertTriangle size={18} color="#B91C1C" />
                )}
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.eligibilityTitle,
                      isEligible ? styles.textSuccess : styles.textDanger,
                    ]}
                  >
                    {isEligible
                      ? pt('Examination Eligible (≥ 75%)')
                      : pt('Shortage of Attendance (< 75%)')}
                  </Text>
                  <Text style={styles.eligibilitySubtitle}>
                    {isEligible
                      ? isParentTelugu
                        ? `మొత్తం హాజరు ${(totals.percentage || 0).toFixed(1)}% ఉంది. పరీక్షలకు హాజరు కావడానికి అర్హత ఉంది.`
                        : `Your overall attendance of ${(totals.percentage || 0).toFixed(
                            1
                          )}% satisfies college examination guidelines.`
                      : isParentTelugu
                        ? `ప్రస్తుత హాజరు ${(totals.percentage || 0).toFixed(1)}% మాత్రమే ఉంది. రాబోయే క్లాసులకు తప్పకుండా హాజరు కావాలి.`
                        : `Your attendance is ${(totals.percentage || 0).toFixed(
                            1
                          )}%. Regular attendance in upcoming sessions is advised.`}
                  </Text>
                </View>
              </View>

              {/* Summary Stats Grid */}
              <View style={styles.modalStatsGrid}>
                <View style={styles.modalStatItem}>
                  <Text style={styles.modalStatLabel}>{pt('Finalized')}</Text>
                  <Text style={styles.modalStatVal}>{totals.workingDays}</Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={styles.modalStatLabel}>{pt('Present Days')}</Text>
                  <Text style={[styles.modalStatVal, { color: '#16A34A' }]}>
                    {totals.present}
                  </Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={styles.modalStatLabel}>{pt('Absent Days')}</Text>
                  <Text style={[styles.modalStatVal, { color: '#DC2626' }]}>
                    {totals.absent}
                  </Text>
                </View>
                <View style={styles.modalStatItem}>
                  <Text style={styles.modalStatLabel}>{pt('Pending')}</Text>
                  <Text style={[styles.modalStatVal, { color: '#EA580C' }]}>
                    {totals.pending ?? 0}
                  </Text>
                </View>
              </View>

              {/* Daily Records Log Header */}
              <View style={styles.modalLogHeaderRow}>
                <Text style={styles.modalSectionTitle}>
                  {isParentTelugu
                    ? `రోజువారీ హాజరు రికార్డులు (${filteredActivityLog.length} రోజులు)`
                    : `Daily Activity Log (${filteredActivityLog.length} Days)`}
                </Text>
              </View>

              {/* Filter Chips inside Modal: All | Present | Absent | Pending | Holiday */}
              <View style={styles.modalFilterRow}>
                <TouchableOpacity
                  style={[
                    styles.modalFilterChip,
                    logFilter === 'all' && styles.modalFilterChipActive,
                  ]}
                  onPress={() => setLogFilter('all')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modalFilterChipText,
                      logFilter === 'all' && styles.modalFilterChipTextActive,
                    ]}
                  >
                    {pt('All')} ({fullActivityLog.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalFilterChip,
                    logFilter === 'present' && styles.modalFilterChipActiveGreen,
                  ]}
                  onPress={() => setLogFilter('present')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modalFilterChipText,
                      logFilter === 'present' && styles.modalFilterChipTextGreen,
                    ]}
                  >
                    {pt('Present')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalFilterChip,
                    logFilter === 'absent' && styles.modalFilterChipActiveRed,
                  ]}
                  onPress={() => setLogFilter('absent')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modalFilterChipText,
                      logFilter === 'absent' && styles.modalFilterChipTextRed,
                    ]}
                  >
                    {pt('Absent')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalFilterChip,
                    logFilter === 'pending' && styles.modalFilterChipActiveOrange,
                  ]}
                  onPress={() => setLogFilter('pending')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modalFilterChipText,
                      logFilter === 'pending' && styles.modalFilterChipTextOrange,
                    ]}
                  >
                    {pt('Pending')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modalFilterChip,
                    logFilter === 'holiday' && styles.modalFilterChipActiveYellow,
                  ]}
                  onPress={() => setLogFilter('holiday')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modalFilterChipText,
                      logFilter === 'holiday' && styles.modalFilterChipTextYellow,
                    ]}
                  >
                    {pt('Holiday')}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Complete List of Daily Records */}
              {filteredActivityLog.length > 0 ? (
                filteredActivityLog.map((item, idx) => {
                  const stLower = String(item.status).toLowerCase();
                  const isPres = stLower === 'present';
                  const isAbs = stLower === 'absent';
                  const isPend = stLower === 'pending';
                  const isHol = stLower === 'holiday';

                  return (
                    <TouchableOpacity
                      key={item.date || idx}
                      style={styles.logRow}
                      activeOpacity={modeTab === 'periodwise' ? 0.7 : 1}
                      onPress={() => {
                        if (modeTab === 'periodwise') {
                          setInsightsModalVisible(false);
                          openPeriodDetailForDate(item.date, false);
                        }
                      }}
                    >
                      <View style={styles.logLeft}>
                        <CalendarDays size={16} color="#64748B" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.logDate}>
                            {new Date(item.date).toLocaleDateString('en-IN', {
                              weekday: 'short',
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </Text>
                          {item.record ? (
                            <Text style={styles.logReasonSub}>
                              {item.record.presentCount}/{item.record.totalHours} Hrs Present
                              {item.record.absentCount > 0 ? ` • ${item.record.absentCount} Absent` : ''}
                            </Text>
                          ) : item.reason ? (
                            <Text style={styles.logReason}>{item.reason}</Text>
                          ) : null}
                        </View>
                      </View>
                      <View
                        style={[
                          styles.logPill,
                          isPres && styles.pillPresent,
                          isAbs && styles.pillAbsent,
                          isPend && styles.pillPending,
                          isHol && styles.pillHoliday,
                        ]}
                      >
                        <Text
                          style={[
                            styles.logPillText,
                            isPres && styles.textPresent,
                            isAbs && styles.textAbsent,
                            isPend && styles.textPending,
                            isHol && styles.textHoliday,
                          ]}
                        >
                          {pt(item.status)}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              ) : (
                <Text style={styles.emptyLogText}>{pt('No records found for this filter.')}</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  // 0. PRIMARY MODE TABS (Day-wise | Period-wise Full Toggle Bar)
  modeTabContainer: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 2,
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
  },
  modeTabTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modeTabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  modeTabBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  modeTabText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
  },
  modeTabTextActive: {
    color: '#0047BA',
    fontWeight: '800',
  },
  // 1. FILTER TABS (Semester | This Month | This Week)
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
  },
  tabBtnActive: {
    backgroundColor: '#0047BA',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  tabTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  content: {
    padding: 14,
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
  },
  // 2. 4 METRIC CARDS ROW
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  metricCard: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    minHeight: 82,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  metricCardBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#DBEAFE',
  },
  metricCardSlate: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  metricCardGreen: {
    backgroundColor: '#F0FDF4',
    borderColor: '#DCFCE7',
  },
  metricCardRed: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FEE2E2',
  },
  metricCardOrange: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FFEDD5',
  },
  metricCardPercentage: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0A2540',
    letterSpacing: -0.3,
  },
  metricSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  metricSubLabelBlue: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0052CC',
  },
  metricCardNumberDark: {
    fontSize: 20,
    fontWeight: '900',
    color: '#0F172A',
  },
  metricCardLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
    marginTop: 3,
  },
  metricCardNumberGreen: {
    fontSize: 20,
    fontWeight: '900',
    color: '#16A34A',
  },
  metricCardLabelGreen: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#15803D',
    marginTop: 3,
  },
  metricCardNumberRed: {
    fontSize: 20,
    fontWeight: '900',
    color: '#DC2626',
  },
  metricCardLabelRed: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#B91C1C',
    marginTop: 3,
  },
  metricCardNumberOrange: {
    fontSize: 20,
    fontWeight: '900',
    color: '#EA580C',
  },
  metricCardLabelOrange: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#C2410C',
    marginTop: 3,
  },
  // 3. MONTHLY CALENDAR CARD
  calendarCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
    paddingHorizontal: 8,
  },
  calendarMonthTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  calendarHintText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  calendarNavBtn: {
    padding: 6,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
  },
  daysHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 8,
  },
  dayHeaderCell: {
    flex: 1,
    alignItems: 'center',
  },
  dayHeaderText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellWrapper: {
    width: '14.28%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4.5,
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCirclePresent: {
    backgroundColor: '#DCFCE7',
  },
  dayCircleAbsent: {
    backgroundColor: '#FEE2E2',
  },
  dayCirclePending: {
    backgroundColor: '#FFEDD5',
  },
  dayCircleHoliday: {
    backgroundColor: '#FEF3C7',
  },
  dayText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  dayTextPresent: {
    color: '#15803D',
    fontWeight: '800',
  },
  dayTextAbsent: {
    color: '#B91C1C',
    fontWeight: '800',
  },
  dayTextPending: {
    color: '#C2410C',
    fontWeight: '800',
  },
  dayTextHoliday: {
    color: '#B45309',
    fontWeight: '800',
  },
  // 4. ATTENDANCE INSIGHTS CARD
  insightsCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  insightsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  insightsIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightsTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0A2540',
  },
  insightsLink: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0052CC',
    marginTop: 2,
  },
  insightsArrowCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 5. STATUS LEGEND ROW
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendDotGreen: {
    backgroundColor: '#22C55E',
  },
  legendDotRed: {
    backgroundColor: '#EF4444',
  },
  legendDotOrange: {
    backgroundColor: '#F97316',
  },
  legendDotYellow: {
    backgroundColor: '#F59E0B',
  },
  legendText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  // 6. INSIGHTS MODAL
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 8,
    maxHeight: '85%',
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 12,
  },
  modalHeaderTitleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    flexShrink: 0,
    marginRight: 4,
  },
  eligibilityBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  eligibilitySuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#DCFCE7',
  },
  eligibilityWarning: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FEE2E2',
  },
  eligibilityTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  eligibilitySubtitle: {
    fontSize: 11,
    color: '#475569',
    marginTop: 2,
    lineHeight: 16,
  },
  textSuccess: {
    color: '#15803D',
  },
  textDanger: {
    color: '#B91C1C',
  },
  modalStatsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  modalStatItem: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalStatLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '700',
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  modalStatVal: {
    fontSize: 15,
    fontWeight: '900',
    color: '#0F172A',
  },
  modalSectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalLogHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 6,
  },
  modalFilterRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  modalFilterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  modalFilterChipActive: {
    backgroundColor: '#0047BA',
  },
  modalFilterChipActiveGreen: {
    backgroundColor: '#DCFCE7',
  },
  modalFilterChipActiveRed: {
    backgroundColor: '#FEE2E2',
  },
  modalFilterChipActiveOrange: {
    backgroundColor: '#FFEDD5',
  },
  modalFilterChipActiveYellow: {
    backgroundColor: '#FEF3C7',
  },
  modalFilterChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  modalFilterChipTextActive: {
    color: '#FFFFFF',
  },
  modalFilterChipTextGreen: {
    color: '#15803D',
  },
  modalFilterChipTextRed: {
    color: '#B91C1C',
  },
  modalFilterChipTextOrange: {
    color: '#C2410C',
  },
  modalFilterChipTextYellow: {
    color: '#B45309',
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  logLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  logDate: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  logReason: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 1,
  },
  logReasonSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
    fontWeight: '600',
  },
  logPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  pillPresent: {
    backgroundColor: '#DCFCE7',
  },
  pillAbsent: {
    backgroundColor: '#FEE2E2',
  },
  pillPending: {
    backgroundColor: '#FFEDD5',
  },
  pillHoliday: {
    backgroundColor: '#FEF3C7',
  },
  logPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  textPresent: {
    color: '#15803D',
  },
  textAbsent: {
    color: '#B91C1C',
  },
  textPending: {
    color: '#C2410C',
  },
  textHoliday: {
    color: '#B45309',
  },
  emptyLogText: {
    fontSize: 12.5,
    color: '#94A3B8',
    textAlign: 'center',
    paddingVertical: 16,
  },
  // 7. PERIOD-WISE 7-HOUR DETAIL MODAL
  periodModalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
  },
  periodModalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 32 : 24,
    maxHeight: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 10,
  },
  periodVerdictBanner: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  periodVerdictPresent: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  periodVerdictAbsent: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  periodVerdictPending: {
    backgroundColor: '#FFF7ED',
    borderColor: '#FED7AA',
  },
  periodVerdictHoliday: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  periodVerdictTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  periodVerdictTitle: {
    fontSize: 13.5,
    fontWeight: '800',
  },
  periodVerdictFraction: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
  },
  periodVerdictRuleText: {
    fontSize: 11.5,
    color: '#475569',
    lineHeight: 16,
  },
  periodCountsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  periodCountBox: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  periodCountVal: {
    fontSize: 17,
    fontWeight: '900',
  },
  periodCountLbl: {
    fontSize: 10.5,
    fontWeight: '700',
    marginTop: 2,
  },
  hoursListContainer: {
    gap: 8,
    paddingBottom: 10,
  },
  hourCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
  },
  hourCardPresent: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DCFCE7',
  },
  hourCardAbsent: {
    backgroundColor: '#FFF5F5',
    borderColor: '#FECACA',
  },
  hourCardPending: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FED7AA',
  },
  hourBadgeColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 42,
  },
  hourNumberBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourNumberText: {
    fontSize: 13,
    fontWeight: '900',
  },
  hourSlotTag: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#94A3B8',
    marginTop: 3,
  },
  hourBodyColumn: {
    flex: 1,
  },
  hourTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  hourSubjectName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
    lineHeight: 17,
  },
  hourStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  hourStatusPillText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  hourMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 5,
  },
  hourMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hourMetaText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  periodEmptyStateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  periodEmptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 10,
    textAlign: 'center',
  },
  periodEmptySub: {
    fontSize: 12.5,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
    lineHeight: 18,
  },
});
