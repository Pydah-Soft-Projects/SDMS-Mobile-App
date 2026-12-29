import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  BackHandler,
  useWindowDimensions,
  Text,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  ChevronRight,
  Check,
  BookOpen,
  FileText,
  User,
  Clock,
  MapPin,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import StaffAttendanceView from '../../src/components/StaffAttendanceView';
import { AttendanceSkeleton } from '../../src/components/SkeletonLoader';
import studentService from '../../src/services/studentService';
import parentService from '../../src/services/parentService';
import api from '../../src/config/api';
import { StudentAttendanceData, PeriodDayRecord } from '../../src/types';
import logger from '../../src/utils/logger';
import { FontFamily } from '../../src/theme/typography';

const WEEKDAYS_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_KEYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function parseTimeToMinutes(t?: string | null): number | null {
  if (!t) return null;
  const str = String(t).trim().toUpperCase();
  const match = str.match(/(\d+):(\d+)(?::\d+)?\s*(AM|PM)?/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridian = match[3];
  if (meridian === 'PM' && hours < 12) hours += 12;
  if (meridian === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function formatShortTime(t?: string | null): string {
  if (!t) return '--:--';
  const mins = parseTimeToMinutes(t);
  if (mins === null) return String(t).slice(0, 5);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m < 10 ? '0' : ''}${m}`;
}

function formatTimeAmPm(t?: string | null): string {
  if (!t) return '';
  const mins = parseTimeToMinutes(t);
  if (mins === null) return String(t);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const meridian = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m < 10 ? '0' : ''}${m} ${meridian}`;
}

function normalizeDayKey(raw?: string | null): string {
  const s = String(raw || '').trim().toUpperCase();
  if (s.startsWith('MON')) return 'MON';
  if (s.startsWith('TUE')) return 'TUE';
  if (s.startsWith('WED')) return 'WED';
  if (s.startsWith('THU')) return 'THU';
  if (s.startsWith('FRI')) return 'FRI';
  if (s.startsWith('SAT')) return 'SAT';
  return s;
}

interface SubjectPeriodRecord {
  id: string;
  dateStr: string;
  weekday: string;
  dayNum: string;
  monthLabel: string;
  periodNumber: number;
  timeLabel: string;
  topic: string;
  status: 'present' | 'absent' | 'pending';
}

interface SubjectSummary {
  key: string;
  name: string;
  code: string;
  faculty: string;
  room: string;
  present: number;
  total: number;
  percentage: number;
  classesNeededFor75: number;
  records: SubjectPeriodRecord[];
  topics: string[];
}

export default function AttendanceScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, userType } = useAuth();

  if (userType === 'staff' || userType === 'admin') {
    return <StaffAttendanceView />;
  }

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mainTab, setMainTab] = useState<'timetable' | 'subjects'>('timetable');
  const [attendanceData, setAttendanceData] = useState<StudentAttendanceData | null>(null);
  const [timetableEntries, setTimetableEntries] = useState<any[]>([]);
  const [pendingFeedbackSubjects, setPendingFeedbackSubjects] = useState<Set<string>>(new Set());
  const [feedbackModuleEnabled, setFeedbackModuleEnabled] = useState(true);
  const [attendanceModuleEnabled, setAttendanceModuleEnabled] = useState(true);
  const [timetableModuleEnabled, setTimetableModuleEnabled] = useState(true);

  const weekStripRef = useRef<ScrollView>(null);
  const { width: screenWidth } = useWindowDimensions();

  // Scrollable date strip (-14 days to +21 days, Mon-Sat, centered on today when opened)
  const { weekDates, defaultIso, todayIndex } = useMemo(() => {
    const now = new Date();
    const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayIsoStr = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;

    const items: Array<{
      label: string;
      dayKey: string;
      dayNum: string;
      monthLabel: string;
      iso: string;
      isToday: boolean;
    }> = [];

    for (let offset = -14; offset <= 21; offset++) {
      const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() + offset);
      const jsDay = d.getDay(); // 0=Sun, 1=Mon..6=Sat
      if (jsDay === 0) continue; // Skip Sundays in class timetable strip
      const idx = jsDay - 1;
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      items.push({
        label: WEEKDAYS_SHORT[idx],
        dayKey: DAY_KEYS[idx],
        dayNum: String(d.getDate()),
        monthLabel: d.toLocaleDateString('en-US', { month: 'short' }),
        iso,
        isToday: iso === todayIsoStr,
      });
    }

    let tIdx = items.findIndex((item) => item.isToday);
    if (tIdx === -1) {
      tIdx = items.findIndex((item) => item.iso >= todayIsoStr);
      if (tIdx === -1) tIdx = 0;
    }

    return {
      weekDates: items,
      defaultIso: items[tIdx]?.iso || todayIsoStr,
      todayIndex: tIdx,
    };
  }, []);

  const [selectedIso, setSelectedIso] = useState<string>(defaultIso);

  const centerWeekStripOnToday = useMemo(
    () => (stripWidth?: number) => {
      if (!weekStripRef.current || todayIndex < 0) return;
      const containerW = stripWidth || Math.max(screenWidth - 32, 260);
      const cardStride = 64; // 56 width + 8 gap
      const targetX = Math.max(0, todayIndex * cardStride - (containerW - 56) / 2);
      weekStripRef.current.scrollTo({ x: targetX, animated: false });
    },
    [todayIndex, screenWidth]
  );

  // Subject Detail Modal state
  const [selectedSubject, setSelectedSubject] = useState<SubjectSummary | null>(null);
  const [detailTab, setDetailTab] = useState<'attendance' | 'topics' | 'materials' | 'about'>('attendance');
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [calendarMonthDate, setCalendarMonthDate] = useState<Date>(() => new Date());

  const fetchAllData = async () => {
    logger.info('CLASSES_SCREEN', 'Fetching attendance & timetable records');
    try {
      const student = user as any;
      const [attRes, ttRes, fbRes, layoutRes] = await Promise.allSettled([
        userType === 'parent' ? parentService.getAttendance() : studentService.getAttendance(),
        api
          .get('/timetable/my-timetable', {
            params: {
              branch_id: student?.branch_id,
              branch: student?.branch,
              year: student?.current_year,
              semester: student?.current_semester,
              section: student?.section,
              batch: student?.batch,
            },
          })
          .catch(() => null),
        userType === 'student'
          ? api.get('/student-feedback/publications')
          : Promise.resolve(null),
        userType === 'student'
          ? studentService.getLayoutSettings()
          : Promise.resolve(null),
      ]);

      if (layoutRes.status === 'fulfilled' && layoutRes.value) {
        const fbOn = layoutRes.value.feedback !== false;
        const attOn = layoutRes.value.attendance !== false;
        const ttOn = layoutRes.value.timetable !== false;
        setFeedbackModuleEnabled(fbOn);
        setAttendanceModuleEnabled(attOn);
        setTimetableModuleEnabled(ttOn);
        setMainTab((prev) => {
          if (prev === 'timetable' && !ttOn) return 'subjects';
          return prev;
        });
      }

      if (attRes.status === 'fulfilled' && attRes.value) {
        setAttendanceData(attRes.value);
      }
      if (ttRes.status === 'fulfilled' && ttRes.value?.data) {
        const list = ttRes.value.data?.data || ttRes.value.data?.timetable || ttRes.value.data || [];
        setTimetableEntries(Array.isArray(list) ? list : []);
      }
      if (fbRes.status === 'fulfilled' && fbRes.value?.data?.success) {
        const nowMs = Date.now();
        const pubs = fbRes.value.data.data || [];
        const pendingSet = new Set<string>();
        for (const pub of pubs) {
          if (pub.status && pub.status !== 'active') continue;
          const rawStart = pub.startDate || pub.start_date;
          const rawEnd = pub.endDate || pub.end_date;
          const startMs = rawStart ? new Date(rawStart).getTime() : 0;
          const endMs = rawEnd ? new Date(rawEnd).getTime() : Infinity;
          if (pub.is_active === 0 || pub.is_active === false) continue;
          if (startMs && nowMs < startMs) continue;
          if (endMs && nowMs > endMs) continue;

          const submitted = new Set(
            (pub.submittedSubjects || []).map((s: string) => String(s).trim().toLowerCase())
          );
          for (const subj of pub.mappedStaffSubjects || []) {
            const name = String(subj?.subjectName || '').trim().toLowerCase();
            if (name && !submitted.has(name)) {
              pendingSet.add(name);
            }
          }
        }
        setPendingFeedbackSubjects(pendingSet);
      } else {
        setPendingFeedbackSubjects(new Set());
      }
    } catch (e: any) {
      logger.error('CLASSES_SCREEN', 'Failed to load classes data', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAllData();
    setRefreshing(false);
  };

  // Overall Attendance Totals
  const overallTotals = useMemo(() => {
    const pwTotals = attendanceData?.periodWise?.semester?.totals;
    const semTotals = attendanceData?.semester?.totals ?? attendanceData?.monthly?.totals;
    const raw = pwTotals && Number(pwTotals.present || 0) + Number(pwTotals.absent || 0) > 0
      ? pwTotals
      : semTotals;

    const present = Number(raw?.present ?? 0);
    const absent = Number(raw?.absent ?? 0);
    const workingDays = Number(raw?.workingDays ?? present + absent);
    const pctRaw = raw?.percentage;
    const pct =
      pctRaw !== undefined && pctRaw !== null && !isNaN(Number(pctRaw))
        ? Math.round(Number(pctRaw))
        : workingDays > 0
        ? Math.round((present / workingDays) * 100)
        : 0;

    return { present, absent, workingDays, percentage: pct };
  }, [attendanceData]);

  // Period-wise records mapped by ISO date
  const periodRecordsByDate = useMemo(() => {
    const map = new Map<string, PeriodDayRecord>();
    const records = attendanceData?.periodWise?.records || [];
    for (const r of records) {
      if (!r?.date) continue;
      map.set(String(r.date).split('T')[0], r);
    }
    return map;
  }, [attendanceData]);

  // Build subject-wise summaries from periodWise / daily / timetable
  const subjectSummaries = useMemo<SubjectSummary[]>(() => {
    const map = new Map<string, SubjectSummary>();

    const ensureSubject = (
      name: string,
      code?: string | null,
      faculty?: string | null,
      room?: string | null
    ) => {
      const cleanName = String(name || 'General Session').trim();
      const key = cleanName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: cleanName,
          code: String(code || '').trim(),
          faculty: String(faculty || 'Faculty').trim(),
          room: String(room || '').trim(),
          present: 0,
          total: 0,
          percentage: 0,
          classesNeededFor75: 0,
          records: [],
          topics: [],
        });
      } else {
        const existing = map.get(key)!;
        if (!existing.code && code) existing.code = String(code).trim();
        if (existing.faculty === 'Faculty' && faculty) existing.faculty = String(faculty).trim();
        if (!existing.room && room) existing.room = String(room).trim();
      }
      return map.get(key)!;
    };

    // Populate from periodWise.records
    const pwRecords = attendanceData?.periodWise?.records || [];
    for (const dayRec of pwRecords) {
      if (!dayRec?.date) continue;
      const dateStr = String(dayRec.date).split('T')[0];
      const dObj = new Date(`${dateStr}T00:00:00`);
      const weekday = dObj.toLocaleDateString('en-US', { weekday: 'short' });
      const dayNum = String(dObj.getDate());
      const monthLabel = dObj.toLocaleDateString('en-US', { month: 'short' });

      for (const h of dayRec.hours || []) {
        if (!h.subjectName || h.subjectCode === 'DAILY' || (h as any).isPlaceholder) continue;
        const sub = ensureSubject(h.subjectName, h.subjectCode, h.facultyName, h.roomLabel);
        const st = String(h.status || '').trim().toLowerCase();
        if (st === 'present' || st === 'absent') {
          sub.total += 1;
          if (st === 'present') sub.present += 1;
        }
        const topicText = h.remarks || h.subjectName;
        if (topicText && !sub.topics.includes(topicText)) sub.topics.push(topicText);

        sub.records.push({
          id: `${dateStr}_${h.periodNumber}_${sub.records.length}`,
          dateStr,
          weekday,
          dayNum,
          monthLabel,
          periodNumber: h.periodNumber,
          timeLabel: h.startTime ? formatTimeAmPm(h.startTime) : `Period ${h.periodNumber}`,
          topic: topicText,
          status: st === 'present' ? 'present' : st === 'absent' ? 'absent' : 'pending',
        });
      }
    }

    // Merge timetable subjects (so subjects appear even before period logs)
    for (const tt of timetableEntries) {
      const name = tt.subject_name || tt.subjectName || tt.subject;
      if (!name || tt.is_break || tt.slot_type === 'break') continue;
      const sub = ensureSubject(
        name,
        tt.subject_code || tt.subjectCode,
        tt.faculty_name || tt.facultyName,
        tt.room_no || tt.roomLabel
      );
      if (tt.topic && !sub.topics.includes(tt.topic)) {
        sub.topics.push(tt.topic);
      }
    }

    // Fallback to overall attendance card if no subject-level records exist yet
    if (map.size === 0 && overallTotals.workingDays > 0) {
      const overallSub = ensureSubject('Overall Semester Attendance', 'ALL', 'All Faculty', '');
      overallSub.present = overallTotals.present;
      overallSub.total = overallTotals.workingDays;
      const series = attendanceData?.semester?.series || [];
      for (const s of series) {
        if (!s?.date) continue;
        const dateStr = String(s.date).split('T')[0];
        const stLower = String(s.status || '').toLowerCase();
        if (stLower !== 'present' && stLower !== 'absent') continue;
        const dObj = new Date(`${dateStr}T00:00:00`);
        overallSub.records.push({
          id: `${dateStr}_${overallSub.records.length}`,
          dateStr,
          weekday: dObj.toLocaleDateString('en-US', { weekday: 'short' }),
          dayNum: String(dObj.getDate()),
          monthLabel: dObj.toLocaleDateString('en-US', { month: 'short' }),
          periodNumber: 1,
          timeLabel: 'Full Day',
          topic: 'Daily Attendance',
          status: stLower === 'present' ? 'present' : 'absent',
        });
      }
    }

    const list = Array.from(map.values()).map((sub) => {
      const pct = sub.total > 0 ? Math.round((sub.present / sub.total) * 100) : 0;
      // Classes needed consecutively to reach 75%: (present + x) / (total + x) >= 0.75 => x >= 3*total - 4*present
      const needed = sub.total > 0 && pct < 75 ? Math.max(1, 3 * sub.total - 4 * sub.present) : 0;
      sub.records.sort((a, b) => b.dateStr.localeCompare(a.dateStr) || b.periodNumber - a.periodNumber);
      return {
        ...sub,
        percentage: pct,
        classesNeededFor75: needed,
      };
    });

    list.sort((a, b) => a.percentage - b.percentage || a.name.localeCompare(b.name));
    return list;
  }, [attendanceData, timetableEntries, overallTotals]);

  const lowSubjects = useMemo(
    () => subjectSummaries.filter((s) => s.total > 0 && s.percentage < 75),
    [subjectSummaries]
  );

  // Selected day timetable slots
  const selectedDayInfo = useMemo(
    () => weekDates.find((d) => d.iso === selectedIso) || weekDates[todayIndex] || weekDates[0],
    [weekDates, selectedIso, todayIndex]
  );
  const selectedDayKey = selectedDayInfo?.dayKey || 'MON';

  const selectedDaySlots = useMemo(() => {
    const dayTt = timetableEntries
      .filter((t) => normalizeDayKey(t.day_of_week || t.day) === selectedDayKey)
      .filter((t) => !t.is_break && String(t.slot_type || '').toLowerCase() !== 'break')
      .sort((a, b) => {
        const ma = parseTimeToMinutes(a.start_time || a.startTime) ?? 0;
        const mb = parseTimeToMinutes(b.start_time || b.startTime) ?? 0;
        return ma - mb;
      });

    const dayAtt = selectedDayInfo ? periodRecordsByDate.get(selectedDayInfo.iso) : undefined;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const isToday = Boolean(selectedDayInfo?.isToday);

    if (dayTt.length > 0) {
      let nextMarked = false;
      return dayTt.map((slot, idx) => {
        const startStr = slot.start_time || slot.startTime;
        const endStr = slot.end_time || slot.endTime;
        const startMins = parseTimeToMinutes(startStr);
        const endMins = parseTimeToMinutes(endStr);
        const subjectName = slot.subject_name || slot.subjectName || slot.subject || 'Class';

        const matchingHour = dayAtt?.hours?.find(
          (h) =>
            h.periodNumber === idx + 1 ||
            (h.subjectName && h.subjectName.toLowerCase() === subjectName.toLowerCase())
        );

        const isDone =
          matchingHour?.status === 'present' ||
          matchingHour?.status === 'absent' ||
          (isToday && endMins !== null && nowMins > endMins);

        let isNext = false;
        if (isToday && !isDone && !nextMarked && startMins !== null && nowMins <= (endMins ?? startMins + 60)) {
          isNext = true;
          nextMarked = true;
        }

        return {
          id: String(slot.id || idx),
          time: formatShortTime(startStr),
          subject: subjectName,
          topic: slot.topic || slot.subject_code || slot.subjectCode || 'Scheduled session',
          meta: [slot.room_no || slot.roomLabel, slot.faculty_name || slot.facultyName]
            .filter(Boolean)
            .join(' • '),
          isDone,
          isNext,
          attendanceStatus: matchingHour?.status || null,
        };
      });
    }

    return [];
  }, [timetableEntries, selectedDayKey, selectedDayInfo, periodRecordsByDate]);

  const monthFilterOptions = useMemo(() => {
    if (!selectedSubject) return [];
    const set = new Set<string>();
    selectedSubject.records.forEach((r) => {
      if (r.monthLabel) set.add(r.monthLabel);
    });
    return Array.from(set).slice(0, 3);
  }, [selectedSubject]);

  const filteredSubjectRecords = useMemo(() => {
    if (!selectedSubject) return [];
    if (periodFilter === 'all') return selectedSubject.records;
    if (periodFilter === 'absent') {
      return selectedSubject.records.filter((r) => r.status === 'absent');
    }
    return selectedSubject.records.filter((r) => r.monthLabel === periodFilter);
  }, [selectedSubject, periodFilter]);

  // Daily status map for Monthly trend, Day of week, and Calendar
  const dailyStatusMap = useMemo(() => {
    const map = new Map<string, 'present' | 'absent' | 'holiday'>();
    const series = [
      ...(attendanceData?.semester?.series || []),
      ...(attendanceData?.monthly?.series || []),
    ];
    for (const s of series) {
      if (!s?.date) continue;
      const key = String(s.date).split('T')[0];
      const st = String(s.status || '').toLowerCase();
      if (s.isHoliday || st === 'holiday' || st === 'weekend') {
        map.set(key, 'holiday');
      } else if (st === 'present') {
        map.set(key, 'present');
      } else if (st === 'absent') {
        map.set(key, 'absent');
      }
    }
    const pwRecords = attendanceData?.periodWise?.records || [];
    for (const rec of pwRecords) {
      if (!rec?.date) continue;
      const key = String(rec.date).split('T')[0];
      if (rec.dayStatus === 'holiday') map.set(key, 'holiday');
      else if (rec.absentCount > 0) map.set(key, 'absent');
      else if (rec.presentCount > 0) map.set(key, 'present');
    }
    return map;
  }, [attendanceData]);

  // Sync calendar month to latest available attendance date
  useEffect(() => {
    const keys = Array.from(dailyStatusMap.keys()).sort();
    if (keys.length > 0) {
      const [y, m] = keys[keys.length - 1].split('-').map(Number);
      if (y && m) setCalendarMonthDate(new Date(y, m - 1, 1));
    }
  }, [dailyStatusMap]);

  // Monthly Trend (last 5 months)
  const monthlyTrend = useMemo(() => {
    const buckets = new Map<string, { label: string; present: number; total: number }>();
    const entries = Array.from(dailyStatusMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    for (const [dateStr, status] of entries) {
      if (status !== 'present' && status !== 'absent') continue;
      const monthKey = dateStr.slice(0, 7);
      const dObj = new Date(`${dateStr}T00:00:00`);
      const label = dObj.toLocaleDateString('en-US', { month: 'short' });
      if (!buckets.has(monthKey)) buckets.set(monthKey, { label, present: 0, total: 0 });
      const b = buckets.get(monthKey)!;
      b.total += 1;
      if (status === 'present') b.present += 1;
    }
    return Array.from(buckets.entries())
      .slice(-5)
      .map(([key, b]) => ({
        key,
        label: b.label,
        pct: b.total > 0 ? Math.round((b.present / b.total) * 100) : 0,
      }));
  }, [dailyStatusMap]);

  // By Day of the Week (Mon-Sat)
  const weekdayBreakdown = useMemo(() => {
    const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const fullNames = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
    const stats = dayNames.map((label, i) => ({
      label,
      fullName: fullNames[i],
      present: 0,
      total: 0,
      pct: 0,
    }));

    for (const [dateStr, status] of dailyStatusMap.entries()) {
      if (status !== 'present' && status !== 'absent') continue;
      const d = new Date(`${dateStr}T00:00:00`).getDay(); // 1=Mon..6=Sat
      if (d >= 1 && d <= 6) {
        stats[d - 1].total += 1;
        if (status === 'present') stats[d - 1].present += 1;
      }
    }

    let lowestDay: { fullName: string; pct: number } | null = null;
    for (const s of stats) {
      s.pct = s.total > 0 ? Math.round((s.present / s.total) * 100) : 0;
      if (s.total > 0 && (!lowestDay || s.pct < lowestDay.pct)) {
        lowestDay = { fullName: s.fullName, pct: s.pct };
      }
    }
    return { stats, lowestDay };
  }, [dailyStatusMap]);

  // Calendar Grid & Streak
  const calendarInfo = useMemo(() => {
    const year = calendarMonthDate.getFullYear();
    const month = calendarMonthDate.getMonth();
    const title = calendarMonthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ key: string; dayNum: number | null; status: 'present' | 'absent' | 'holiday' | 'none' }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ key: `empty-${i}`, dayNum: null, status: 'none' });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(year, month, d).getDay();
      const mapped = dailyStatusMap.get(iso);
      const status = mapped || (dow === 0 ? 'holiday' : 'none');
      cells.push({ key: iso, dayNum: d, status });
    }

    // Current consecutive present streak
    let streak = 0;
    const sorted = Array.from(dailyStatusMap.entries())
      .filter(([, st]) => st === 'present' || st === 'absent')
      .sort((a, b) => b[0].localeCompare(a[0]));
    for (const [, st] of sorted) {
      if (st === 'present') streak += 1;
      else break;
    }

    return { title, cells, streak };
  }, [calendarMonthDate, dailyStatusMap]);

  useEffect(() => {
    if (!selectedSubject) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelectedSubject(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedSubject]);

  if (selectedSubject) {
    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
        <StatusBar style="dark" />
        {/* Detail Header */}
        <View style={styles.detailHeader}>
          <TouchableOpacity
            style={styles.backIconBtn}
            onPress={() => setSelectedSubject(null)}
            activeOpacity={0.8}
          >
            <ChevronLeft size={22} color="#0B1E36" />
          </TouchableOpacity>
          <Text style={styles.detailTitle} numberOfLines={1}>
            {selectedSubject.name}
          </Text>
        </View>

        {/* 4-Tab Pill Bar (3 tabs if Attendance module is disabled) */}
        <View style={styles.detailTabsTrack}>
          {(
            attendanceModuleEnabled
              ? (['attendance', 'topics', 'materials', 'about'] as const)
              : (['topics', 'materials', 'about'] as const)
          ).map((tabKey) => {
            const isActive = detailTab === tabKey;
            const label = tabKey.charAt(0).toUpperCase() + tabKey.slice(1);
            return (
              <TouchableOpacity
                key={tabKey}
                style={[styles.detailTabPill, isActive && styles.detailTabPillActive]}
                onPress={() => setDetailTab(tabKey)}
                activeOpacity={0.85}
              >
                <Text
                  style={[
                    styles.detailTabText,
                    isActive && styles.detailTabTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 20 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Give Feedback CTA (only when feedback is open for this subject) */}
          {feedbackModuleEnabled && pendingFeedbackSubjects.has(selectedSubject.name.toLowerCase()) && (
            <TouchableOpacity
              style={styles.detailFeedbackBtn}
              onPress={() => {
                setSelectedSubject(null);
                router.push('/student-module/feedback' as any);
              }}
              activeOpacity={0.88}
            >
              <Text style={styles.detailFeedbackBtnText}>Give feedback for this subject</Text>
            </TouchableOpacity>
          )}

          {detailTab === 'attendance' && (
            <>
              {/* Dark Navy Subject Attendance Card */}
              <View style={styles.detailNavyCard}>
                <Text style={styles.detailFaculty}>{selectedSubject.faculty}</Text>
                <View style={styles.detailPctRow}>
                  <Text
                    style={[
                      styles.detailPctBig,
                      {
                        color:
                          selectedSubject.total === 0
                            ? '#94A3B8'
                            : selectedSubject.percentage < 75
                            ? '#FDBA74'
                            : '#2DD4BF',
                      },
                    ]}
                  >
                    {selectedSubject.total > 0 ? `${selectedSubject.percentage}%` : '—'}
                  </Text>
                  <Text style={styles.detailClassesCount}>
                    {selectedSubject.total > 0
                      ? `${selectedSubject.present} of ${selectedSubject.total} classes`
                      : 'No classes posted yet'}
                  </Text>
                </View>

                <View style={styles.detailProgressTrack}>
                  <View
                    style={[
                      styles.detailProgressFill,
                      {
                        width:
                          selectedSubject.total > 0
                            ? `${Math.min(100, Math.max(0, selectedSubject.percentage))}%`
                            : '0%',
                        backgroundColor:
                          selectedSubject.total === 0
                            ? '#64748B'
                            : selectedSubject.percentage < 75
                            ? '#FDBA74'
                            : '#2DD4BF',
                      },
                    ]}
                  />
                  <View style={styles.detailThresholdTick} />
                </View>

                <Text style={styles.detailStatusNote}>
                  {selectedSubject.total === 0
                    ? 'Attendance has not been posted for this subject yet.'
                    : selectedSubject.percentage < 75
                    ? `Below 75%. Attend the next ${selectedSubject.classesNeededFor75} classes to reach 75%.`
                    : 'Great! You are above the 75% attendance requirement.'}
                </Text>
              </View>

              {/* Filter Pills */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterPillsRow}
              >
                <TouchableOpacity
                  style={[styles.filterPill, periodFilter === 'all' && styles.filterPillActive]}
                  onPress={() => setPeriodFilter('all')}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      periodFilter === 'all' && styles.filterPillTextActive,
                    ]}
                  >
                    All
                  </Text>
                </TouchableOpacity>

                {monthFilterOptions.map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.filterPill, periodFilter === m && styles.filterPillActive]}
                    onPress={() => setPeriodFilter(m)}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        periodFilter === m && styles.filterPillTextActive,
                      ]}
                    >
                      {m}
                    </Text>
                  </TouchableOpacity>
                ))}

                <TouchableOpacity
                  style={[styles.filterPill, periodFilter === 'absent' && styles.filterPillActive]}
                  onPress={() => setPeriodFilter('absent')}
                >
                  <Text
                    style={[
                      styles.filterPillText,
                      periodFilter === 'absent' && styles.filterPillTextActive,
                    ]}
                  >
                    Absent only
                  </Text>
                </TouchableOpacity>
              </ScrollView>

              {/* Period-wise Card */}
              <View style={styles.subjectsCard}>
                <View style={styles.subjectsHeader}>
                  <View style={styles.subjectsTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.subjectsTitle}>Period-wise</Text>
                  </View>
                  <Text style={styles.min75Text}>
                    {filteredSubjectRecords.length} periods
                  </Text>
                </View>

                {filteredSubjectRecords.length > 0 ? (
                  <View style={{ marginTop: 8 }}>
                    {filteredSubjectRecords.map((rec, idx) => (
                      <View
                        key={rec.id}
                        style={[
                          styles.periodRow,
                          idx < filteredSubjectRecords.length - 1 && styles.rowDivider,
                        ]}
                      >
                        <View style={styles.periodDateBox}>
                          <Text style={styles.periodWeekday}>{rec.weekday}</Text>
                          <Text style={styles.periodDayNum}>{rec.dayNum}</Text>
                          {rec.monthLabel ? (
                            <Text style={styles.periodMonth}>{rec.monthLabel}</Text>
                          ) : null}
                        </View>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <Text style={styles.periodTopic} numberOfLines={1}>
                            {rec.topic}
                          </Text>
                          <Text style={styles.periodMeta}>
                            Period {rec.periodNumber} • {rec.timeLabel}
                          </Text>
                        </View>
                        {rec.status === 'present' ? (
                          <View style={styles.presentPill}>
                            <Text style={styles.presentPillText}>Present</Text>
                          </View>
                        ) : rec.status === 'absent' ? (
                          <View style={styles.absentPill}>
                            <Text style={styles.absentPillText}>Absent</Text>
                          </View>
                        ) : (
                          <View style={styles.pendingPill}>
                            <Text style={styles.pendingPillText}>Not posted</Text>
                          </View>
                        )}
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.emptySub}>No period records match this filter.</Text>
                )}
              </View>
            </>
          )}

          {detailTab === 'topics' && (
            <View style={styles.subjectsCard}>
              <View style={styles.subjectsHeader}>
                <View style={styles.subjectsTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.subjectsTitle}>Covered topics</Text>
                </View>
              </View>
              {selectedSubject.topics.length > 0 ? (
                selectedSubject.topics.map((t, i) => (
                  <View key={i} style={[styles.infoListRow, i < selectedSubject.topics.length - 1 && styles.rowDivider]}>
                    <BookOpen size={16} color="#0D9488" />
                    <Text style={styles.infoListText}>{t}</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.emptySub}>No topics logged yet for this subject.</Text>
              )}
            </View>
          )}

          {detailTab === 'materials' && (
            <View style={styles.subjectsCard}>
              <View style={styles.subjectsHeader}>
                <View style={styles.subjectsTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.subjectsTitle}>Study materials</Text>
                </View>
              </View>
              <Text style={styles.subjectsHint}>
                Access notes, syllabus PDFs, and unit resources in Academic Content.
              </Text>
              <TouchableOpacity
                style={styles.detailFeedbackBtn}
                onPress={() => {
                  setSelectedSubject(null);
                  router.push('/student-module/academic' as any);
                }}
              >
                <Text style={styles.detailFeedbackBtnText}>Open Academic Materials</Text>
              </TouchableOpacity>
            </View>
          )}

          {detailTab === 'about' && (
            <View style={styles.subjectsCard}>
              <View style={styles.subjectsHeader}>
                <View style={styles.subjectsTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.subjectsTitle}>Subject details</Text>
                </View>
              </View>
              <View style={[styles.infoListRow, styles.rowDivider]}>
                <User size={16} color="#0D9488" />
                <Text style={styles.infoListText}>Faculty: {selectedSubject.faculty}</Text>
              </View>
              {selectedSubject.code ? (
                <View style={[styles.infoListRow, styles.rowDivider]}>
                  <FileText size={16} color="#0D9488" />
                  <Text style={styles.infoListText}>Subject Code: {selectedSubject.code}</Text>
                </View>
              ) : null}
              {selectedSubject.room ? (
                <View style={styles.infoListRow}>
                  <MapPin size={16} color="#0D9488" />
                  <Text style={styles.infoListText}>Room: {selectedSubject.room}</Text>
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Top Screen Header */}
      <View style={[styles.screenHeader, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
        <Text style={styles.screenTitle}>Classes</Text>

        {/* Segmented Control: Timetable | Subjects */}
        <View style={styles.segmentedTrack}>
          {timetableModuleEnabled && (
            <TouchableOpacity
              style={[styles.segmentedPill, mainTab === 'timetable' && styles.segmentedPillActive]}
              onPress={() => setMainTab('timetable')}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.segmentedText,
                  mainTab === 'timetable' && styles.segmentedTextActive,
                ]}
              >
                Timetable
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.segmentedPill, mainTab === 'subjects' && styles.segmentedPillActive]}
            onPress={() => setMainTab('subjects')}
            activeOpacity={0.85}
          >
            <Text
              style={[
                styles.segmentedText,
                mainTab === 'subjects' && styles.segmentedTextActive,
              ]}
            >
              {attendanceModuleEnabled ? `Subjects • ${overallTotals.percentage}%` : 'Subjects'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <AttendanceSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 92 },
          ]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0B1E36" />}
          showsVerticalScrollIndicator={false}
        >
          {feedbackModuleEnabled && pendingFeedbackSubjects.size > 0 && (
            <View style={styles.feedbackBanner}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.feedbackBannerTitle}>Faculty Feedback</Text>
                <Text style={styles.feedbackBannerSub}>
                  {`${pendingFeedbackSubjects.size} ${pendingFeedbackSubjects.size === 1 ? 'subject' : 'subjects'} pending`}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.feedbackGiveBtn}
                onPress={() => router.push('/student-module/feedback' as any)}
                activeOpacity={0.85}
              >
                <Text style={styles.feedbackGiveBtnText}>Give now</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* TAB 1: TIMETABLE */}
          {timetableModuleEnabled && mainTab === 'timetable' && (
            <>
              {/* Horizontal Scrollable Date Strip (Past, Today centered, Future) */}
              <ScrollView
                ref={weekStripRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.weekStrip}
                onLayout={(e) => centerWeekStripOnToday(e.nativeEvent.layout.width)}
                style={{ marginBottom: 18 }}
              >
                {weekDates.map((d) => {
                  const isActive = d.iso === selectedIso;
                  return (
                    <TouchableOpacity
                      key={d.iso}
                      style={[
                        styles.dayCard,
                        isActive && styles.dayCardActive,
                        d.isToday && !isActive && styles.dayCardToday,
                      ]}
                      onPress={() => setSelectedIso(d.iso)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.dayLabel, isActive && styles.dayLabelActive]}>
                        {d.label}
                      </Text>
                      <Text style={[styles.dayNum, isActive && styles.dayNumActive]}>
                        {d.dayNum}
                      </Text>
                      <Text style={[styles.dayMonth, isActive && styles.dayMonthActive]}>
                        {d.monthLabel}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Timeline Class Cards */}
              {selectedDaySlots.length > 0 ? (
                <View style={styles.timelineList}>
                  {selectedDaySlots.map((slot) => (
                    <View key={slot.id} style={styles.timelineRow}>
                      <Text style={styles.timelineTime}>{slot.time}</Text>

                      <View
                        style={[
                          styles.timelineCard,
                          slot.isNext && styles.timelineCardNext,
                        ]}
                      >
                        <View style={styles.timelineCardTop}>
                          <Text
                            style={[
                              styles.timelineSubject,
                              slot.isNext && styles.timelineTextWhite,
                            ]}
                            numberOfLines={1}
                          >
                            {slot.subject}
                          </Text>
                          {slot.isNext ? (
                            <Text style={styles.timelineStatusNext}>NEXT</Text>
                          ) : slot.isDone ? (
                            <Text style={styles.timelineStatusDone}>DONE</Text>
                          ) : null}
                        </View>

                        <View style={styles.timelineTopicRow}>
                          <Text
                            style={[
                              styles.timelineTopicTag,
                              slot.isNext && { color: '#2DD4BF' },
                            ]}
                          >
                            {slot.isDone ? '✓' : 'TOPIC'}
                          </Text>
                          <Text
                            style={[
                              styles.timelineTopicText,
                              slot.isNext && { color: '#E2E8F0' },
                            ]}
                            numberOfLines={1}
                          >
                            {slot.topic}
                          </Text>
                        </View>

                        <View style={styles.timelineBottomRow}>
                          <Text
                            style={[
                              styles.timelineMeta,
                              slot.isNext && { color: '#94A3B8' },
                            ]}
                            numberOfLines={1}
                          >
                            {slot.meta || 'Scheduled class'}
                          </Text>

                          {slot.attendanceStatus === 'present' && (
                            <View style={styles.presentPill}>
                              <Text style={styles.presentPillText}>✓ Present</Text>
                            </View>
                          )}
                          {slot.attendanceStatus === 'absent' && (
                            <View style={styles.absentPill}>
                              <Text style={styles.absentPillText}>Absent</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyCard}>
                  <Clock size={26} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>
                    {timetableEntries.length === 0 ? 'No timetable found' : 'No classes scheduled'}
                  </Text>
                  <Text style={styles.emptySub}>
                    {timetableEntries.length === 0
                      ? 'No timetable has been published for your class yet.'
                      : `No timetable periods found for ${selectedDayInfo?.label}.`}
                  </Text>
                </View>
              )}
            </>
          )}

          {/* TAB 2: SUBJECTS */}
          {mainTab === 'subjects' && (
            <>
              {/* Low Attendance Warning Banner */}
              {attendanceModuleEnabled && lowSubjects.length > 0 && (
                <View style={styles.warningCard}>
                  <Text style={styles.warningTitle}>
                    {lowSubjects.length} {lowSubjects.length === 1 ? 'subject is' : 'subjects are'} below 75%
                  </Text>
                  <Text style={styles.warningSub}>
                    {lowSubjects[0].name}: {lowSubjects[0].percentage}% • attend the next{' '}
                    {lowSubjects[0].classesNeededFor75} classes to reach 75%
                  </Text>
                </View>
              )}

              {/* Subjects Breakdown Card */}
              <View style={styles.subjectsCard}>
                <View style={styles.subjectsHeader}>
                  <View style={styles.subjectsTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.subjectsTitle}>Subjects</Text>
                  </View>
                  {attendanceModuleEnabled && <Text style={styles.min75Text}>Min 75%</Text>}
                </View>
                <Text style={styles.subjectsHint}>
                  {subjectSummaries.length > 0
                    ? attendanceModuleEnabled
                      ? 'Tap a subject for attendance, study materials and details.'
                      : 'Tap a subject for topics, study materials and details.'
                    : 'Subjects will appear here once classes or timetable are posted.'}
                </Text>

                {subjectSummaries.length > 0 ? (
                  <View style={styles.subjectList}>
                    {subjectSummaries.map((sub, idx) => {
                      const hasPosted = sub.total > 0;
                      const isLow = hasPosted && sub.percentage < 75;
                      const barColor = !hasPosted ? '#CBD5E1' : isLow ? '#F97316' : '#14B8A6';
                      const pctColor = !hasPosted ? '#64748B' : isLow ? '#C2410C' : '#0D9488';
                      return (
                        <TouchableOpacity
                          key={sub.key}
                          style={[
                            styles.subjectRow,
                            idx < subjectSummaries.length - 1 && styles.rowDivider,
                          ]}
                          onPress={() => {
                            setSelectedSubject(sub);
                            setDetailTab(attendanceModuleEnabled ? 'attendance' : 'topics');
                            setPeriodFilter('all');
                          }}
                          activeOpacity={0.8}
                        >
                          <View style={styles.subjectRowTop}>
                            <Text style={styles.subjectName} numberOfLines={1}>
                              {sub.name}
                            </Text>
                            <View style={styles.subjectPctGroup}>
                              {attendanceModuleEnabled && (
                                <Text style={[styles.subjectPctText, { color: pctColor }]}>
                                  {hasPosted ? `${sub.percentage}%` : '—'}
                                </Text>
                              )}
                              <ChevronRight size={16} color="#64748B" />
                            </View>
                          </View>

                          {attendanceModuleEnabled ? (
                            <>
                              {/* Progress bar with 75% tick */}
                              <View style={styles.progressTrack}>
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: hasPosted ? `${Math.min(100, Math.max(0, sub.percentage))}%` : '0%',
                                      backgroundColor: barColor,
                                    },
                                  ]}
                                />
                                <View style={styles.thresholdTick} />
                              </View>

                              <Text style={[styles.subjectSubText, isLow && { color: '#C2410C' }]}>
                                {sub.total > 0
                                  ? `${sub.present} of ${sub.total} classes${
                                      isLow ? ` • attend next ${sub.classesNeededFor75} to reach 75%` : ''
                                    }`
                                  : 'Scheduled in timetable'}
                              </Text>
                            </>
                          ) : (
                            <Text style={styles.subjectSubText} numberOfLines={1}>
                              {[sub.code, sub.faculty].filter(Boolean).join(' • ') || 'Tap for topics & materials'}
                            </Text>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptySub}>No subjects available yet.</Text>
                )}
              </View>

              {/* Monthly Trend Card */}
              {attendanceModuleEnabled && monthlyTrend.length > 0 && (
                <View style={styles.subjectsCard}>
                  <View style={styles.subjectsHeader}>
                    <View style={styles.subjectsTitleGroup}>
                      <View style={styles.tealAccentBar} />
                      <Text style={styles.subjectsTitle}>Monthly trend</Text>
                    </View>
                    <Text style={styles.min75Text}>Overall</Text>
                  </View>

                  <View style={styles.trendChartArea}>
                    <View style={styles.trend75LineRow} pointerEvents="none">
                      <Text style={styles.trend75Label}>75%</Text>
                      <View style={styles.trend75Dashed} />
                    </View>

                    <View style={styles.trendBarsRow}>
                      {monthlyTrend.map((m, idx) => {
                        const isLatest = idx === monthlyTrend.length - 1;
                        const barHeight = Math.max(20, Math.round((m.pct / 100) * 92));
                        return (
                          <View key={m.key} style={styles.trendBarCol}>
                            <Text style={styles.trendBarValue}>{m.pct}</Text>
                            <View
                              style={[
                                styles.trendBarFill,
                                {
                                  height: barHeight,
                                  backgroundColor: isLatest ? '#0D9488' : '#B5EDE2',
                                },
                              ]}
                            />
                            <Text style={styles.trendBarLabel}>{m.label}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </View>
              )}

              {/* By Day of the Week Card */}
              {attendanceModuleEnabled && (
                <View style={styles.subjectsCard}>
                <View style={styles.subjectsHeader}>
                  <View style={styles.subjectsTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.subjectsTitle}>By day of the week</Text>
                  </View>
                </View>

                <View style={styles.weekdayList}>
                  {weekdayBreakdown.stats.map((d) => {
                    const isLow = d.total > 0 && (d.pct < 80 || d.fullName === weekdayBreakdown.lowestDay?.fullName);
                    return (
                      <View key={d.label} style={styles.weekdayRow}>
                        <Text style={styles.weekdayName}>{d.label}</Text>
                        <View style={styles.weekdayTrack}>
                          <View
                            style={[
                              styles.weekdayFill,
                              {
                                width: `${Math.min(100, Math.max(0, d.pct))}%`,
                                backgroundColor: isLow ? '#F97316' : '#14B8A6',
                              },
                            ]}
                          />
                          <View style={styles.thresholdTick} />
                        </View>
                        <Text style={styles.weekdayPct}>
                          {d.total > 0 ? `${d.pct}%` : '—'}
                        </Text>
                      </View>
                    );
                  })}
                </View>

                {weekdayBreakdown.lowestDay && (
                  <Text style={styles.weekdayInsight}>
                    You miss the most classes on{' '}
                    <Text style={styles.weekdayInsightHighlight}>
                      {weekdayBreakdown.lowestDay.fullName}
                    </Text>
                    .
                  </Text>
                )}
              </View>
              )}

              {/* Monthly Calendar Card */}
              {attendanceModuleEnabled && (
                <View style={styles.subjectsCard}>
                <View style={styles.subjectsHeader}>
                  <View style={styles.subjectsTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.subjectsTitle}>{calendarInfo.title}</Text>
                  </View>
                  <View style={styles.calHeaderRight}>
                    <Text style={styles.min75Text}>{calendarInfo.streak}-day streak</Text>
                    <TouchableOpacity
                      onPress={() =>
                        setCalendarMonthDate(
                          new Date(calendarMonthDate.getFullYear(), calendarMonthDate.getMonth() - 1, 1)
                        )
                      }
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <ChevronLeft size={18} color="#475569" />
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() =>
                        setCalendarMonthDate(
                          new Date(calendarMonthDate.getFullYear(), calendarMonthDate.getMonth() + 1, 1)
                        )
                      }
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <ChevronRight size={18} color="#475569" />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.calWeekRow}>
                  {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => (
                    <Text key={i} style={styles.calWeekLabel}>
                      {w}
                    </Text>
                  ))}
                </View>

                <View style={styles.calGrid}>
                  {calendarInfo.cells.map((cell) => (
                    <View key={cell.key} style={styles.calCellSlot}>
                      {cell.dayNum !== null && (
                        <View
                          style={[
                            styles.calDayTile,
                            cell.status === 'present' && styles.calTilePresent,
                            cell.status === 'absent' && styles.calTileAbsent,
                            cell.status === 'holiday' && styles.calTileHoliday,
                          ]}
                        >
                          <Text
                            style={[
                              styles.calDayText,
                              cell.status === 'present' && styles.calDayTextPresent,
                              cell.status === 'absent' && styles.calDayTextAbsent,
                              cell.status === 'holiday' && styles.calDayTextHoliday,
                            ]}
                          >
                            {cell.dayNum}
                          </Text>
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              </View>
              )}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  screenHeader: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#F1F5F9',
  },
  screenTitle: {
    fontSize: 28,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.5,
    marginBottom: 14,
  },
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
  },
  segmentedPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentedText: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  segmentedTextActive: {
    color: '#0B1E36',
    fontFamily: FontFamily.bold,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },

  // Faculty Feedback Banner
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 16,
  },
  feedbackBannerTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#9A3412',
    marginBottom: 2,
  },
  feedbackBannerSub: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#B45309',
  },
  feedbackGiveBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  feedbackGiveBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FontFamily.bold,
  },

  // Week Strip
  weekStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 2,
  },
  dayCard: {
    width: 56,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCardToday: {
    borderWidth: 1.5,
    borderColor: '#0D9488',
  },
  dayCardActive: {
    backgroundColor: '#0B1E36',
  },
  dayLabel: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    marginBottom: 1,
  },
  dayLabelActive: {
    color: '#CBD5E1',
  },
  dayNum: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  dayMonth: {
    fontSize: 9.5,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
    marginTop: 1,
  },
  dayMonthActive: {
    color: '#5EEAD4',
  },
  dayNumActive: {
    color: '#FFFFFF',
  },

  // Timeline
  timelineList: {
    gap: 12,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  timelineTime: {
    width: 44,
    paddingTop: 14,
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  timelineCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  timelineCardNext: {
    backgroundColor: '#0B1E36',
  },
  timelineCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  timelineSubject: {
    flex: 1,
    fontSize: 15.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  timelineTextWhite: {
    color: '#FFFFFF',
  },
  timelineStatusNext: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#CBD5E1',
    letterSpacing: 0.5,
  },
  timelineStatusDone: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#475569',
    letterSpacing: 0.5,
  },
  timelineTopicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  timelineTopicTag: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#0D9488',
    letterSpacing: 0.4,
  },
  timelineTopicText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#334155',
  },
  timelineBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timelineMeta: {
    flex: 1,
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  presentPill: {
    backgroundColor: '#CCFBF1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  presentPillText: {
    color: '#0F766E',
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
  },
  absentPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  absentPillText: {
    color: '#DC2626',
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
  },
  pendingPill: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  pendingPillText: {
    color: '#475569',
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
  },

  // Overall Card (Subjects Tab)
  overallCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    backgroundColor: '#0B1E36',
    borderRadius: 22,
    padding: 20,
    marginBottom: 14,
  },
  overallRingOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 8,
    borderColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overallRingInner: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0B1E36',
  },
  overallLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.medium,
  },
  overallPct: {
    color: '#FFFFFF',
    fontSize: 32,
    fontFamily: FontFamily.bold,
    letterSpacing: -0.6,
    marginVertical: 2,
  },
  overallSub: {
    color: '#94A3B8',
    fontSize: 12,
    fontFamily: FontFamily.regular,
    lineHeight: 17,
  },

  // Warning Card
  warningCard: {
    backgroundColor: '#FFF7ED',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
  },
  warningTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#9A3412',
    marginBottom: 4,
  },
  warningSub: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#B45309',
    lineHeight: 18,
  },

  // Subjects Breakdown Card
  subjectsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  subjectsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  subjectsTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tealAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  subjectsTitle: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  min75Text: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
  },
  subjectsHint: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginBottom: 14,
  },
  subjectList: {
    gap: 2,
  },
  subjectRow: {
    paddingVertical: 12,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  subjectRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  subjectName: {
    flex: 1,
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    paddingRight: 8,
  },
  subjectPctGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  subjectPctText: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    position: 'relative',
    marginBottom: 6,
    overflow: 'visible',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
  },
  thresholdTick: {
    position: 'absolute',
    left: '75%',
    top: -3,
    width: 2,
    height: 14,
    backgroundColor: '#0B1E36',
  },
  subjectSubText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#0D9488',
  },

  // Empty Card
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  emptySub: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
  },

  // Subject Detail Modal
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  backIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitle: {
    flex: 1,
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  detailTabsTrack: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  detailTabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTabPillActive: {
    backgroundColor: '#FFFFFF',
  },
  detailTabText: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  detailTabTextActive: {
    color: '#0B1E36',
    fontFamily: FontFamily.bold,
  },
  detailFeedbackBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  detailFeedbackBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
  },
  detailNavyCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
  },
  detailFaculty: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.medium,
    marginBottom: 4,
  },
  detailPctRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  detailPctBig: {
    fontSize: 34,
    fontFamily: FontFamily.bold,
  },
  detailClassesCount: {
    color: '#E2E8F0',
    fontSize: 13,
    fontFamily: FontFamily.medium,
  },
  detailProgressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    position: 'relative',
    marginBottom: 12,
  },
  detailProgressFill: {
    height: 8,
    borderRadius: 4,
  },
  detailThresholdTick: {
    position: 'absolute',
    left: '75%',
    top: -3,
    width: 2,
    height: 14,
    backgroundColor: '#FFFFFF',
  },
  detailStatusNote: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
  },
  filterPillsRow: {
    gap: 8,
    paddingBottom: 14,
  },
  filterPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  filterPillText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  periodDateBox: {
    width: 48,
    minHeight: 54,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodWeekday: {
    fontSize: 10,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    lineHeight: 12,
  },
  periodDayNum: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    lineHeight: 18,
  },
  periodMonth: {
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
    lineHeight: 12,
  },
  periodTopic: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  periodMeta: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  infoListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  infoListText: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.medium,
    color: '#0B1E36',
  },

  // Monthly Trend Chart
  trendChartArea: {
    marginTop: 14,
    paddingTop: 10,
    position: 'relative',
  },
  trend75LineRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 24 + Math.round(0.75 * 92),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  trend75Label: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
  },
  trend75Dashed: {
    flex: 1,
    height: 1,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#FCA5A5',
  },
  trendBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    paddingLeft: 28,
    height: 132,
  },
  trendBarCol: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    flex: 1,
  },
  trendBarValue: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    marginBottom: 4,
  },
  trendBarFill: {
    width: 34,
    borderRadius: 9,
  },
  trendBarLabel: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    marginTop: 6,
  },

  // By Day of Week
  weekdayList: {
    marginTop: 10,
    gap: 10,
  },
  weekdayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  weekdayName: {
    width: 32,
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#334155',
  },
  weekdayTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    position: 'relative',
    overflow: 'visible',
  },
  weekdayFill: {
    height: 8,
    borderRadius: 4,
  },
  weekdayPct: {
    width: 38,
    textAlign: 'right',
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
  weekdayInsight: {
    marginTop: 12,
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  weekdayInsightHighlight: {
    color: '#C2410C',
    fontFamily: FontFamily.bold,
  },

  // Calendar Card
  calHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  calWeekRow: {
    flexDirection: 'row',
    marginTop: 12,
    marginBottom: 8,
  },
  calWeekLabel: {
    width: '14.285%',
    textAlign: 'center',
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  calGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calCellSlot: {
    width: '14.285%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  calDayTile: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calTilePresent: {
    backgroundColor: '#14B8A6',
  },
  calTileAbsent: {
    backgroundColor: '#FDBA74',
  },
  calTileHoliday: {
    backgroundColor: '#E2E8F0',
  },
  calDayText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#64748B',
  },
  calDayTextPresent: {
    color: '#FFFFFF',
  },
  calDayTextAbsent: {
    color: '#0B1E36',
  },
  calDayTextHoliday: {
    color: '#475569',
  },
});
