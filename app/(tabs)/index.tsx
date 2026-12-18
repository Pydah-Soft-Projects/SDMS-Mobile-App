import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  useWindowDimensions,
  Image,
  Modal,
  Platform,
  Text,
  TextInput,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import RegistrationPendingModal from '../../src/components/RegistrationPendingModal';
import DigitalStudentIdCardModal from '../../src/components/DigitalStudentIdCardModal';
import { OfflineDashboardBanner } from '../../src/components/OfflineNotice';
import { useNetworkStatus } from '../../src/utils/networkStatus';
import {
  isAllowedWhenRegistrationPending,
  isRegistrationPendingForUser,
} from '../../src/utils/registrationRestriction';
import {
  CalendarCheck,
  CreditCard,
  Bell,
  BookOpen,
  ChevronRight,
  Clock,
  Award,
  Bus,
  FileText,
  FolderOpen,
  Users,
  Layers,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  X,
  Ticket,
  Calendar,
  ShieldCheck,
  MessageSquare,
  Briefcase,
  Home,
  Megaphone,
  Vote,
  Search,
  Contact2,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import StaffDashboard from '../../src/components/StaffDashboard';
import ParentDashboardView from '../../src/components/ParentDashboardView';
import { DashboardSkeleton } from '../../src/components/SkeletonLoader';
import studentService from '../../src/services/studentService';
import notificationService from '../../src/services/notificationService';
import { StudentUser, StudentAttendanceData, StudentFeeDetails, Announcement } from '../../src/types';
import logger from '../../src/utils/logger';
import { getStaticFileUrl } from '../../src/config/api';
import api from '../../src/config/api';
import { isExamRelated } from '../../src/utils/filterUtils';
import { FontFamily } from '../../src/theme/typography';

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
  if (!t) return '';
  const mins = parseTimeToMinutes(t);
  if (mins === null) return String(t).slice(0, 5);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${m < 10 ? '0' : ''}${m}`;
}

export default function DashboardScreen() {
  const { userType } = useAuth();

  if (userType === 'staff' || userType === 'admin') {
    return <StaffDashboard />;
  }

  if (userType === 'parent') {
    return <ParentDashboardView />;
  }

  return <StudentDashboardView />;
}

function StudentDashboardView() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const horizontalPadding = screenWidth < 360 ? 14 : 16;
  const contentMaxWidth = Math.min(screenWidth, 720);
  const carouselCardWidth = Math.min(Math.max(Math.floor(screenWidth * 0.78), 250), 330);
  const { user, userType, updateUser } = useAuth();
  const { isOffline, retry: retryNetwork } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<StudentUser | null>(user as StudentUser);
  const [attendance, setAttendance] = useState<StudentAttendanceData | null>(null);
  const [feeDetails, setFeeDetails] = useState<StudentFeeDetails | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [clubs, setClubs] = useState<any[]>([]);
  const [academicSummary, setAcademicSummary] = useState<any>(null);
  const [layoutSettings, setLayoutSettings] = useState<Record<string, boolean>>({});
  const [hasInternship, setHasInternship] = useState(false);
  const [hasTransportPass, setHasTransportPass] = useState(false);
  const [transportInfo, setTransportInfo] = useState<any>(null);
  const [hasHostelAccount, setHasHostelAccount] = useState(false);
  const [pendingFeedbackCount, setPendingFeedbackCount] = useState(0);
  const [timetableEntries, setTimetableEntries] = useState<any[]>([]);
  const [timeTick, setTimeTick] = useState(0);

  const [unreadCount, setUnreadCount] = useState(0);
  const [showIdModal, setShowIdModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showRestrictionModal, setShowRestrictionModal] = useState(false);
  const [activeHighlightIdx, setActiveHighlightIdx] = useState(0);

  useEffect(() => {
    notificationService.getUnreadCount().then(setUnreadCount);
    const unsubscribe = notificationService.subscribeBadge(setUnreadCount);
    const timer = setInterval(() => setTimeTick((t) => t + 1), 60000);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, []);

  const loadAllStudentData = async () => {
    const admissionNo = (user as any)?.admission_number || (user as any)?.pin_no;
    logger.info('STUDENT_DASHBOARD', `Loading SDMS student dashboard for: ${admissionNo}`);

    try {
      const [
        profRes,
        attRes,
        feeRes,
        noticesRes,
        eventsRes,
        clubsRes,
        academicRes,
        layoutRes,
        transRes,
        internRes,
        hostelRes,
        fbRes,
        ttRes,
      ] = await Promise.allSettled([
        admissionNo ? studentService.getProfile(admissionNo) : Promise.resolve(null),
        studentService.getAttendance(),
        admissionNo ? studentService.getFeeDetails(admissionNo) : Promise.resolve(null),
        studentService.getAnnouncements(),
        studentService.getEvents(),
        studentService.getClubs(),
        studentService.getAcademicContent(),
        studentService.getLayoutSettings(),
        studentService.getTransportDetails(),
        studentService.getInternshipAssignment(),
        studentService.getHostelDetails(),
        api.get('/student-feedback/publications'),
        api
          .get('/timetable/my-timetable', {
            params: {
              branch: (user as any)?.branch,
              year: (user as any)?.current_year,
              semester: (user as any)?.current_semester,
            },
          })
          .catch(() =>
            api.get('/timetable', {
              params: {
                branch: (user as any)?.branch,
                year: (user as any)?.current_year,
                semester: (user as any)?.current_semester,
              },
            })
          ),
      ]);

      if (profRes.status === 'fulfilled' && profRes.value) {
        setProfile(profRes.value);
        const liveRegStatus = profRes.value?.registration_status;
        if (
          liveRegStatus &&
          String(liveRegStatus).trim().toLowerCase() !==
            String((user as any)?.registration_status || '').trim().toLowerCase()
        ) {
          updateUser({ registration_status: liveRegStatus });
        }
      }
      if (attRes.status === 'fulfilled' && attRes.value) {
        setAttendance(attRes.value);
      }
      if (feeRes.status === 'fulfilled' && feeRes.value) {
        setFeeDetails(feeRes.value);
      }
      if (noticesRes.status === 'fulfilled' && Array.isArray(noticesRes.value)) {
        setAnnouncements(noticesRes.value);
      }
      if (eventsRes.status === 'fulfilled' && Array.isArray(eventsRes.value)) {
        const sortedEvents = (eventsRes.value || []).slice().sort((a: any, b: any) => {
          const timeA = new Date(a.event_date || a.createdAt || 0).getTime();
          const timeB = new Date(b.event_date || b.createdAt || 0).getTime();
          if (timeB !== timeA) return timeB - timeA;
          return Number(b.id || 0) - Number(a.id || 0);
        });
        setEvents(sortedEvents);
      }
      if (clubsRes.status === 'fulfilled' && Array.isArray(clubsRes.value)) {
        setClubs(clubsRes.value);
      }
      if (academicRes.status === 'fulfilled' && academicRes.value) {
        setAcademicSummary(academicRes.value);
      }
      if (layoutRes.status === 'fulfilled' && layoutRes.value) {
        setLayoutSettings(layoutRes.value);
      }
      if (transRes.status === 'fulfilled' && transRes.value?.hasActivePass) {
        setHasTransportPass(true);
        setTransportInfo(transRes.value);
      } else {
        setHasTransportPass(false);
        setTransportInfo(null);
      }
      if (internRes.status === 'fulfilled' && internRes.value) {
        setHasInternship(true);
      } else {
        setHasInternship(false);
      }
      if (hostelRes.status === 'fulfilled' && hostelRes.value?.hasHostelAccount) {
        setHasHostelAccount(true);
      } else {
        setHasHostelAccount(false);
      }
      if (fbRes.status === 'fulfilled' && fbRes.value?.data?.success) {
        const nowMs = Date.now();
        const pubs = fbRes.value.data.data || [];
        let pendingTotal = 0;
        for (const pub of pubs) {
          const startMs = pub.start_date ? new Date(pub.start_date).getTime() : 0;
          const endMs = pub.end_date ? new Date(pub.end_date).getTime() : Infinity;
          if (pub.is_active === 0 || pub.is_active === false) continue;
          if (startMs && nowMs < startMs) continue;
          if (endMs && nowMs > endMs) continue;

          const submitted = new Set(
            (pub.submittedSubjects || []).map((s: string) => String(s).trim().toLowerCase())
          );
          for (const subj of pub.mappedStaffSubjects || []) {
            const name = String(subj?.subjectName || '').trim().toLowerCase();
            if (name && !submitted.has(name)) pendingTotal += 1;
          }
        }
        setPendingFeedbackCount(pendingTotal);
      } else {
        setPendingFeedbackCount(0);
      }
      if (ttRes.status === 'fulfilled' && ttRes.value?.data) {
        const list = ttRes.value.data?.data || ttRes.value.data?.timetable || ttRes.value.data || [];
        setTimetableEntries(Array.isArray(list) ? list : []);
      }
    } catch (e: any) {
      logger.error('STUDENT_DASHBOARD', 'Failed to load SDMS student data', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    loadAllStudentData();
  }, [user]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAllStudentData();
    setRefreshing(false);
  };

  const student = profile || (user as any);

  const greetingText = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const studentPhotoUrl =
    student?.avatarUrl || student?.student_photo
      ? getStaticFileUrl(student.avatarUrl || student.student_photo)
      : null;
  const studentName = student?.name || student?.student_name || 'Student';
  const firstName = useMemo(() => {
    const parts = String(studentName).trim().split(/\s+/);
    return parts[0] || 'Student';
  }, [studentName]);
  const initials = useMemo(() => {
    const parts = String(studentName).trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(studentName).slice(0, 2).toUpperCase() || 'ST';
  }, [studentName]);

  const semesterTotals = attendance?.semester?.totals ?? attendance?.monthly?.totals;
  const attendanceStats = useMemo(() => {
    const present = Number(semesterTotals?.present ?? 0);
    const absent = Number(semesterTotals?.absent ?? 0);
    const total = present + absent;
    let pct: number | null = null;
    if (Number.isFinite(present) && Number.isFinite(absent) && total > 0) {
      pct = Math.round((present / total) * 100);
    } else if (typeof semesterTotals?.percentage === 'number' && Number.isFinite(semesterTotals.percentage)) {
      pct = Math.round(semesterTotals.percentage);
    }
    return {
      pct,
      present,
      total,
    };
  }, [semesterTotals]);

  const todayAttendance = useMemo(() => {
    const now = new Date();
    const isSunday = now.getDay() === 0;
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const dateText = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    const series = attendance?.semester?.series || [];
    const todayEntry = series.find((d: any) => d.date && d.date.startsWith(todayStr));

    let status = isSunday ? 'Holiday' : 'Active Session';
    if (todayEntry) {
      const entryStatus = String(todayEntry.status).toLowerCase();
      if (entryStatus === 'present') status = 'Present';
      else if (entryStatus === 'absent') status = 'Absent';
      else if (todayEntry.isHoliday || entryStatus === 'holiday' || entryStatus === 'weekend') status = 'Holiday';
    }
    return { status, dateText };
  }, [attendance]);

  const feeDueAmount = Number((feeDetails as any)?.dueAmount ?? (feeDetails as any)?.summary?.dueAmount ?? 0);

  const noticeItems = useMemo(() => {
    return (announcements || [])
      .filter((a) => !isExamRelated(a))
      .slice(0, 3)
      .map((a) => ({
        id: a.id,
        title: a.title,
        subtitle: `${a.category || 'Notice'} • ${
          a.createdAt
            ? new Date(a.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            : 'Recent'
        }`,
        raw: a,
      }));
  }, [announcements]);

  const eventItems = useMemo(() => {
    return (events || [])
      .filter((e) => !isExamRelated(e))
      .slice(0, 6)
      .map((e) => ({
        id: e.id,
        title: e.title,
        category: String(e.event_type || 'EVENT').toUpperCase(),
        dateText: e.event_date
          ? new Date(e.event_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
          : 'Upcoming',
        venue: e.venue || e.location || 'Campus',
        raw: e,
      }));
  }, [events]);

  const displayClubs = useMemo(() => {
    if (!Array.isArray(clubs) || clubs.length === 0) return [];
    const joined = clubs.filter((c) => c.userStatus === 'approved');
    return { total: clubs.length, joinedCount: joined.length, joinedNames: joined.map((c) => c.name) };
  }, [clubs]);

  const isRegistrationCompleted = useMemo(() => {
    const reg = String(student?.registration_status || '').toLowerCase();
    return reg === 'completed' || reg === 'regular' || reg === 'temporary';
  }, [student]);

  const isRegPending = useMemo(
    () => isRegistrationPendingForUser(user, userType, student),
    [user, userType, student]
  );

  const navigateGuarded = (target: any) => {
    const routePath = typeof target === 'string' ? target : target?.pathname;
    if (isRegPending && !isAllowedWhenRegistrationPending(routePath)) {
      setShowRestrictionModal(true);
      return;
    }
    router.push(target as any);
  };

  const isProfileVerified = useMemo(() => {
    return Boolean(student?.email && (student?.phone || student?.student_mobile));
  }, [student]);

  const isEnabled = (key: string) => {
    if (!layoutSettings || Object.keys(layoutSettings).length === 0) return true;
    return layoutSettings[key] !== false;
  };

  const attentionItems = useMemo(() => {
    const items: Array<{ key: string; title: string; subtitle: string; cta: string; route: any }> = [];
    if (!isRegistrationCompleted && isEnabled('semester-registration')) {
      items.push({
        key: 'sem-reg',
        title: 'Complete semester registration',
        subtitle: 'Action required to unlock all portal modules',
        cta: 'Continue',
        route: '/student-module/semester-registration',
      });
    }
    if (feeDueAmount > 0 && isEnabled('fees')) {
      items.push({
        key: 'fees-due',
        title: `Clear pending fee balance (₹${feeDueAmount.toLocaleString('en-IN')})`,
        subtitle: 'Pay securely via online fee portal',
        cta: 'Pay',
        route: '/(tabs)/fees',
      });
    }
    if (isEnabled('feedback') && pendingFeedbackCount > 0) {
      items.push({
        key: 'feedback',
        title: 'Faculty feedback is open',
        subtitle: `${pendingFeedbackCount} ${pendingFeedbackCount === 1 ? 'subject' : 'subjects'} pending`,
        cta: 'Start',
        route: '/student-module/feedback',
      });
    }
    if (!isProfileVerified) {
      items.push({
        key: 'profile-verify',
        title: 'Verify contact & profile details',
        subtitle: 'Keep your email and mobile up to date',
        cta: 'Update',
        route: '/(tabs)/profile',
      });
    }
    return items.slice(0, 4);
  }, [isRegistrationCompleted, feeDueAmount, isProfileVerified, layoutSettings, pendingFeedbackCount]);

  const menuActions = useMemo(() => {
    return [
      {
        key: 'transport',
        label: 'Live bus',
        route: '/student-module/transport',
        iconName: 'Bus',
        iconBg: '#E6FBF6',
        iconColor: '#0D9488',
        enabled: hasTransportPass && isEnabled('transport'),
      },
      {
        key: 'hostel',
        label: 'Hostel',
        route: '/student-module/hostel',
        iconName: 'Home',
        iconBg: '#EEF2FF',
        iconColor: '#4F46E5',
        enabled: hasHostelAccount && isEnabled('hostel'),
      },
      {
        key: 'library',
        label: 'Library',
        route: '/student-module/library',
        iconName: 'BookOpen',
        iconBg: '#FFF7ED',
        iconColor: '#EA580C',
        enabled: isEnabled('library'),
      },
      {
        key: 'crt-portal',
        label: 'Placements',
        route: '/student-module/crt',
        iconName: 'Briefcase',
        iconBg: '#EFF6FF',
        iconColor: '#2563EB',
        enabled: true,
      },
      {
        key: 'academic',
        label: 'Academics',
        route: '/student-module/academic',
        iconName: 'Layers',
        iconBg: '#FDF2F8',
        iconColor: '#DB2777',
        enabled: true,
      },
      {
        key: 'timetable',
        label: 'Timetable',
        route: '/(tabs)/attendance',
        iconName: 'Calendar',
        iconBg: '#F3E8FF',
        iconColor: '#7E22CE',
        enabled: isEnabled('timetable'),
      },
      {
        key: 'my-tickets',
        label: 'Requests',
        route: '/student-module/my-tickets',
        iconName: 'Ticket',
        iconBg: '#ECFDF5',
        iconColor: '#059669',
        enabled: isEnabled('my-tickets'),
      },
      {
        key: 'scholarship',
        label: 'Scholarship',
        route: '/student-module/scholarship',
        iconName: 'Award',
        iconBg: '#FEF3C7',
        iconColor: '#D97706',
        enabled: isEnabled('scholarship'),
      },
      {
        key: 'internal-marks',
        label: 'Results',
        route: '/student-module/internal-marks',
        iconName: 'FileText',
        iconBg: '#F1F5F9',
        iconColor: '#334155',
        enabled: true,
      },
      {
        key: 'services',
        label: 'Services',
        route: '/student-module/services',
        iconName: 'Sparkles',
        iconBg: '#FEF9C3',
        iconColor: '#CA8A04',
        enabled: isEnabled('services'),
      },
      {
        key: 'feedback',
        label: 'Feedback',
        route: '/student-module/feedback',
        iconName: 'MessageSquare',
        iconBg: '#E0F2FE',
        iconColor: '#0284C7',
        enabled: isEnabled('feedback'),
      },
      {
        key: 'polls',
        label: 'Polls',
        route: { pathname: '/(tabs)/announcements', params: { tab: 'polls' } },
        iconName: 'Vote',
        iconBg: '#EDE9FE',
        iconColor: '#6D28D9',
        enabled: true,
      },
    ].filter((item) => item.enabled);
  }, [layoutSettings, hasInternship, hasTransportPass, hasHostelAccount]);

  const filteredSearchActions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return menuActions;
    return menuActions.filter((a) => a.label.toLowerCase().includes(q));
  }, [searchQuery, menuActions]);

  const renderActionIcon = (iconName: string, color: string, size = 22) => {
    switch (iconName) {
      case 'CheckCircle2':
        return <CheckCircle2 size={size} color={color} />;
      case 'BookOpen':
        return <BookOpen size={size} color={color} />;
      case 'Calendar':
        return <Calendar size={size} color={color} />;
      case 'FileText':
        return <FileText size={size} color={color} />;
      case 'ShieldCheck':
        return <ShieldCheck size={size} color={color} />;
      case 'Megaphone':
        return <Megaphone size={size} color={color} />;
      case 'Award':
        return <Award size={size} color={color} />;
      case 'Users':
        return <Users size={size} color={color} />;
      case 'Briefcase':
        return <Briefcase size={size} color={color} />;
      case 'Sparkles':
        return <Sparkles size={size} color={color} />;
      case 'Ticket':
        return <Ticket size={size} color={color} />;
      case 'Bus':
        return <Bus size={size} color={color} />;
      case 'Home':
        return <Home size={size} color={color} />;
      case 'MessageSquare':
        return <MessageSquare size={size} color={color} />;
      case 'Vote':
        return <Vote size={size} color={color} />;
      case 'FolderOpen':
        return <FolderOpen size={size} color={color} />;
      default:
        return <Layers size={size} color={color} />;
    }
  };

  const course = student?.course || student?.course_name || '';
  const branch = student?.branch || student?.branch_name || '';
  const semester = student?.current_semester || '';
  const section = student?.section || '';

  const nextClassInfo = useMemo(() => {
    if (!Array.isArray(timetableEntries) || timetableEntries.length === 0) return null;
    const dayKeys = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const now = new Date();
    const todayKey = dayKeys[now.getDay()];
    if (todayKey === 'SUN') return null;

    const nowMins = now.getHours() * 60 + now.getMinutes();
    const todaySlots = timetableEntries
      .filter((t) => {
        const rawDay = String(t.day_of_week || t.day || '').trim().toUpperCase();
        return rawDay.startsWith(todayKey);
      })
      .filter((t) => !t.is_break && String(t.slot_type || '').toLowerCase() !== 'break')
      .map((t) => ({
        raw: t,
        startMins: parseTimeToMinutes(t.start_time || t.startTime),
        endMins: parseTimeToMinutes(t.end_time || t.endTime),
      }))
      .filter((item) => item.startMins !== null)
      .sort((a, b) => (a.startMins ?? 0) - (b.startMins ?? 0));

    // Prefer ongoing class, then next upcoming class today
    const ongoing = todaySlots.find(
      (s) => s.startMins! <= nowMins && nowMins < (s.endMins ?? s.startMins! + 60)
    );
    const upcoming = todaySlots.find((s) => s.startMins! > nowMins);
    const target = ongoing || upcoming;
    if (!target) return null;

    const slot = target.raw;
    const subject = slot.subject_name || slot.subjectName || slot.subject || 'Class';
    const startLabel = formatShortTime(slot.start_time || slot.startTime);
    const room = slot.room_no || slot.roomLabel;
    const faculty = slot.faculty_name || slot.facultyName;
    const subLine = [startLabel, room, faculty].filter(Boolean).join(' • ');

    let label = 'NEXT CLASS';
    if (ongoing) {
      const rem = (ongoing.endMins ?? ongoing.startMins! + 60) - nowMins;
      label = rem > 0 ? `CURRENT CLASS • ${rem}M LEFT` : 'CURRENT CLASS • ONGOING';
    } else if (upcoming) {
      const diff = upcoming.startMins! - nowMins;
      const countdown = diff < 60 ? `IN ${diff}M` : `IN ${Math.floor(diff / 60)}H ${diff % 60}M`;
      label = `NEXT CLASS • ${countdown}`;
    }

    return { label, title: subject, subLine };
  }, [timetableEntries, timeTick]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {loading ? (
        <View style={{ paddingTop: insets.top + 16 }}>
          <DashboardSkeleton paddingHorizontal={horizontalPadding} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: Math.max(insets.bottom, 16) + 92,
              maxWidth: contentMaxWidth,
              alignSelf: 'center',
              width: '100%',
            },
          ]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#2DD4BF" />}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
        >
          {/* 1. HERO NAVY-TEAL GRADIENT HEADER */}
          <LinearGradient
            colors={['#0B1E36', '#0D3B46', '#0F766E']}
            start={{ x: 0.1, y: 0.1 }}
            end={{ x: 1, y: 0.9 }}
            style={[
              styles.heroCard,
              { paddingTop: Math.max(insets.top, 16) + 12 },
            ]}
          >
            {/* Subtle circular arc accent */}
            <View style={styles.heroArcOuter} pointerEvents="none" />
            <View style={styles.heroArcInner} pointerEvents="none" />

            {/* Top Bar: Avatar + Greeting + ID / Bell buttons */}
            <View style={styles.heroTopRow}>
              <TouchableOpacity
                style={styles.heroUserLeft}
                onPress={() => navigateGuarded('/(tabs)/profile')}
                activeOpacity={0.85}
              >
                <View style={styles.heroAvatarBox}>
                  {studentPhotoUrl ? (
                    <Image source={{ uri: studentPhotoUrl }} style={styles.heroAvatarImg} />
                  ) : (
                    <Text style={styles.heroAvatarInitials}>{initials}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroGreeting}>{greetingText}</Text>
                  <Text style={styles.heroName} numberOfLines={1}>
                    {firstName}
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={styles.heroActionsRight}>
                <TouchableOpacity
                  style={styles.heroIconBtn}
                  onPress={() => setShowIdModal(true)}
                  activeOpacity={0.8}
                >
                  <Contact2 size={20} color="#FFFFFF" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.heroIconBtn}
                  onPress={() => {
                    notificationService.markAllAsSeen();
                    navigateGuarded('/(tabs)/announcements');
                  }}
                  activeOpacity={0.8}
                >
                  <Bell size={20} color="#FFFFFF" />
                  {unreadCount > 0 && (
                    <View style={styles.heroBellBadge}>
                      <Text style={styles.heroBellBadgeText}>
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Next Class / Academic Focus Highlight */}
            <TouchableOpacity
              style={styles.heroFocusBlock}
              onPress={() => navigateGuarded('/(tabs)/attendance')}
              activeOpacity={0.85}
            >
              {nextClassInfo ? (
                <>
                  <Text style={styles.heroFocusLabel}>{nextClassInfo.label}</Text>
                  <Text style={styles.heroFocusTitle} numberOfLines={1}>
                    {nextClassInfo.title}
                  </Text>
                  <Text style={styles.heroFocusSub} numberOfLines={1}>
                    {nextClassInfo.subLine}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={styles.heroFocusLabel}>
                    {semester ? `SEMESTER ${semester}` : 'STUDENT PORTAL'} • {todayAttendance.status.toUpperCase()}
                  </Text>
                  <Text style={styles.heroFocusTitle} numberOfLines={1}>
                    {course && branch ? `${course} • ${branch}` : course || branch || studentName}
                  </Text>
                  <Text style={styles.heroFocusSub} numberOfLines={1}>
                    PIN: {student?.pin_no || student?.admission_number || 'N/A'}
                    {section ? ` • Sec ${section}` : ''}
                    {` • ${todayAttendance.dateText}`}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            {/* Floating Search / Campo AI Pill */}
            <TouchableOpacity
              style={styles.searchPill}
              onPress={() => {
                setSearchQuery('');
                setShowSearchModal(true);
              }}
              activeOpacity={0.92}
            >
              <View style={styles.searchPillDot} />
              <Text style={styles.searchPillText}>Ask Campo AI or search modules...</Text>
              <Search size={17} color="#94A3B8" />
            </TouchableOpacity>
          </LinearGradient>

          <View style={{ paddingHorizontal: horizontalPadding }}>
            <OfflineDashboardBanner isOffline={isOffline} onRetry={retryNetwork} />

            {/* 2. "YOUR DAY" DARK NAVY CARD */}
            <View style={styles.yourDayCard}>
              <View style={styles.yourDayHeader}>
                <Text style={styles.yourDayTitle}>Your day</Text>
                <TouchableOpacity
                  onPress={() => navigateGuarded('/(tabs)/attendance')}
                  activeOpacity={0.75}
                >
                  <Text style={styles.yourDayLink}>Full timetable ›</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.yourDayHighlight} numberOfLines={2}>
                {noticeItems[0]?.title || `Today's session: ${todayAttendance.status} (${todayAttendance.dateText})`}
              </Text>

              {hasTransportPass && isEnabled('transport') && (
                <TouchableOpacity
                  style={styles.busPill}
                  onPress={() => navigateGuarded('/student-module/transport')}
                  activeOpacity={0.85}
                >
                  <View style={styles.busPillLeft}>
                    <Bus size={17} color="#2DD4BF" />
                    <Text style={styles.busPillText} numberOfLines={1}>
                      {transportInfo?.route?.route_name
                        ? `Bus: ${transportInfo.route.route_name}`
                        : 'Bus pass active • Live route'}
                    </Text>
                  </View>
                  <Text style={styles.busPillTrack}>Track ›</Text>
                </TouchableOpacity>
              )}

              <View style={styles.yourDayFooter}>
                <View style={styles.yourDayFooterLeft}>
                  <CalendarCheck size={16} color="#2DD4BF" />
                  <Text style={styles.yourDayFooterText} numberOfLines={1}>
                    Today: {todayAttendance.status} • {todayAttendance.dateText}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.yourDayViewBtn}
                  onPress={() => navigateGuarded('/(tabs)/attendance')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.yourDayViewBtnText}>View</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 3. "NEEDS YOUR ATTENTION" WHITE CARD */}
            {attentionItems.length > 0 && (
              <View style={styles.sectionCard}>
                <View style={styles.sectionCardHeader}>
                  <View style={styles.sectionTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.sectionTitleDark}>Needs your attention</Text>
                  </View>
                  <Text style={styles.sectionCountTeal}>{attentionItems.length} to do</Text>
                </View>

                <View style={styles.attentionList}>
                  {attentionItems.map((item, idx) => (
                    <View
                      key={item.key}
                      style={[
                        styles.attentionRow,
                        idx < attentionItems.length - 1 && styles.rowDivider,
                      ]}
                    >
                      <View style={styles.orangeDot} />
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <Text style={styles.attentionTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <Text style={styles.attentionSub} numberOfLines={1}>
                          {item.subtitle}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={styles.navyActionPill}
                        onPress={() => navigateGuarded(item.route)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.navyActionPillText}>{item.cta}</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* 4. ATTENDANCE & FEES DUE 2-COLUMN ROW */}
            <View style={styles.twoColRow}>
              {/* Attendance Card */}
              <TouchableOpacity
                style={styles.attendanceCard}
                onPress={() => navigateGuarded('/(tabs)/attendance')}
                activeOpacity={0.88}
              >
                <Text style={styles.metricLabel}>Attendance</Text>
                <View style={styles.attendanceRingRow}>
                  <View style={styles.ringOuter}>
                    <View style={styles.ringInner} />
                  </View>
                  <Text style={styles.metricBigValue}>
                    {attendanceStats.pct === null ? '—' : `${attendanceStats.pct}%`}
                  </Text>
                </View>
                <Text style={styles.attendanceSubTeal} numberOfLines={1}>
                  {attendanceStats.total > 0
                    ? `${attendanceStats.present} of ${attendanceStats.total} classes`
                    : todayAttendance.status}
                </Text>
              </TouchableOpacity>

              {/* Fees Due Card */}
              <View style={styles.feesDueCard}>
                <Text style={styles.feesDueLabel}>Fees due</Text>
                <Text style={styles.metricBigValue} numberOfLines={1} adjustsFontSizeToFit>
                  ₹{feeDueAmount.toLocaleString('en-IN')}
                </Text>
                <Text style={styles.feesDueSub} numberOfLines={1}>
                  {feeDueAmount > 0 ? 'Pending balance' : 'All dues cleared'}
                </Text>
                <TouchableOpacity
                  style={styles.payNowBtn}
                  onPress={() => navigateGuarded('/(tabs)/fees')}
                  activeOpacity={0.88}
                >
                  <Text style={styles.payNowBtnText}>
                    {feeDueAmount > 0 ? 'Pay now' : 'View fees'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* 5. NOTICE BOARD CARD */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.sectionTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.sectionTitleDark}>Notice board</Text>
                </View>
                <TouchableOpacity
                  onPress={() => navigateGuarded('/(tabs)/announcements')}
                  activeOpacity={0.75}
                >
                  <Text style={styles.sectionCountTeal}>See all ›</Text>
                </TouchableOpacity>
              </View>

              {noticeItems.length > 0 ? (
                <View style={styles.noticeList}>
                  {noticeItems.map((n, idx) => (
                    <TouchableOpacity
                      key={n.id}
                      style={[
                        styles.noticeRow,
                        idx < noticeItems.length - 1 && styles.rowDivider,
                      ]}
                      onPress={() =>
                        navigateGuarded({
                          pathname: '/(tabs)/announcements',
                          params: {
                            tab: 'announcements',
                            id: String(n.id),
                            type: 'announcement',
                            _t: String(Date.now()),
                          },
                        })
                      }
                      activeOpacity={0.8}
                    >
                      <View style={styles.pdfBadge}>
                        <Text style={styles.pdfBadgeText}>NEW</Text>
                        <View style={styles.pdfBadgeDot} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.noticeTitle} numberOfLines={1}>
                          {n.title}
                        </Text>
                        <Text style={styles.noticeSub} numberOfLines={1}>
                          {n.subtitle}
                        </Text>
                      </View>
                      <ChevronRight size={17} color="#64748B" />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyCardNote}>No recent notices posted.</Text>
              )}
            </View>

            {/* 6. EXAM DESK CARD */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.sectionTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.sectionTitleDark}>Exam Desk</Text>
                </View>
                <TouchableOpacity
                  onPress={() => navigateGuarded('/student-module/internal-marks')}
                  activeOpacity={0.75}
                >
                  <Text style={styles.sectionCountTeal}>See all ›</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.examBanner}>
                <Text style={styles.examBannerNum}>{semester || '—'}</Text>
                <Text style={styles.examBannerText}>
                  {academicSummary?.upcomingExam || 'Current semester academics & marks'}
                </Text>
              </View>

              <View style={styles.examRows}>
                <View style={[styles.examRow, styles.rowDivider]}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <View style={styles.examTagRow}>
                      <View style={[styles.examTagPill, { backgroundColor: '#CCFBF1' }]}>
                        <Text style={[styles.examTagText, { color: '#0F766E' }]}>RESULTS</Text>
                      </View>
                      <Text style={styles.examMetaText}>Live</Text>
                    </View>
                    <Text style={styles.examRowTitle}>Internal marks & results</Text>
                    <Text style={styles.examRowSub}>View subject-wise scores & SGPA</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.mintActionPill}
                    onPress={() => navigateGuarded('/student-module/internal-marks')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.mintActionPillText}>View</Text>
                  </TouchableOpacity>
                </View>

                <View style={[styles.examRow, styles.rowDivider]}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <View style={styles.examTagRow}>
                      <View style={[styles.examTagPill, { backgroundColor: '#FCE7F3' }]}>
                        <Text style={[styles.examTagText, { color: '#BE185D' }]}>ACADEMICS</Text>
                      </View>
                      <Text style={styles.examMetaText}>Materials</Text>
                    </View>
                    <Text style={styles.examRowTitle}>Syllabus & study resources</Text>
                    <Text style={styles.examRowSub}>Notes, units & lab manuals</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.navyActionPill}
                    onPress={() => navigateGuarded('/student-module/academic')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.navyActionPillText}>Open</Text>
                  </TouchableOpacity>
                </View>

                {isEnabled('semester-registration') && (
                  <View style={styles.examRow}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <View style={styles.examTagRow}>
                        <View style={[styles.examTagPill, { backgroundColor: '#FFEDD5' }]}>
                          <Text style={[styles.examTagText, { color: '#C2410C' }]}>REGISTRATION</Text>
                        </View>
                        <Text style={styles.examMetaText}>
                          {isRegistrationCompleted ? 'Completed' : 'Pending'}
                        </Text>
                      </View>
                      <Text style={styles.examRowTitle}>Semester registration</Text>
                      <Text style={styles.examRowSub}>Enrollment & academic clearance</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.navyActionPill}
                      onPress={() => navigateGuarded('/student-module/semester-registration')}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.navyActionPillText}>
                        {isRegistrationCompleted ? 'View' : 'Register'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>

            {/* 7. CAMPUS HIGHLIGHTS CAROUSEL (only shown when events exist) */}
            {eventItems.length > 0 && (
              <>
                <View style={styles.sectionPlainHeader}>
                  <View style={styles.sectionTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.sectionTitleDark}>Campus highlights</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => navigateGuarded({ pathname: '/(tabs)/announcements', params: { tab: 'events' } })}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.sectionCountTeal}>See all ›</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={carouselCardWidth + 12}
                  decelerationRate="fast"
                  onMomentumScrollEnd={(e) => {
                    const idx = Math.round(e.nativeEvent.contentOffset.x / (carouselCardWidth + 12));
                    setActiveHighlightIdx(idx);
                  }}
                  contentContainerStyle={{ gap: 12, paddingRight: 8 }}
                >
                  {eventItems.map((ev) => (
                    <LinearGradient
                      key={ev.id}
                      colors={['#0B1E36', '#0D3B46']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[styles.highlightCard, { width: carouselCardWidth }]}
                    >
                      <View style={styles.highlightPill}>
                        <Text style={styles.highlightPillText}>{ev.category}</Text>
                      </View>
                      <Text style={styles.highlightTitle} numberOfLines={2}>
                        {ev.title}
                      </Text>
                      <Text style={styles.highlightSub} numberOfLines={1}>
                        {ev.dateText} • {ev.venue}
                      </Text>
                      <TouchableOpacity
                        style={styles.highlightBtn}
                        onPress={() =>
                          navigateGuarded({
                            pathname: '/(tabs)/announcements',
                            params: {
                              tab: 'events',
                              id: String(ev.id),
                              type: 'event',
                              _t: String(Date.now()),
                            },
                          })
                        }
                        activeOpacity={0.85}
                      >
                        <Text style={styles.highlightBtnText}>Explore</Text>
                      </TouchableOpacity>
                    </LinearGradient>
                  ))}
                </ScrollView>

                {eventItems.length > 1 && (
                  <View style={styles.dotsRow}>
                    {eventItems.map((ev, i) => (
                      <View
                        key={ev.id}
                        style={[
                          styles.dotIndicator,
                          i === activeHighlightIdx ? styles.dotActive : styles.dotInactive,
                        ]}
                      />
                    ))}
                  </View>
                )}
              </>
            )}

            {/* 8. SPOTLIGHT CARD */}
            <LinearGradient
              colors={['#0B1E36', '#102A43']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.spotlightCard}
            >
              <View style={styles.spotlightBadge}>
                <Text style={styles.spotlightBadgeText}>✦ SPOTLIGHT</Text>
              </View>
              <Text style={styles.spotlightKicker}>CRT & PLACEMENTS</Text>
              <Text style={styles.spotlightTitle}>Build your career</Text>
              <Text style={styles.spotlightDesc}>
                Coding practice, mock tests, internships and placement drives.
              </Text>
              <TouchableOpacity
                style={styles.mintExploreBtn}
                onPress={() => navigateGuarded('/student-module/crt')}
                activeOpacity={0.88}
              >
                <Text style={styles.mintExploreBtnText}>Explore</Text>
                <ArrowRight size={15} color="#0B1E36" />
              </TouchableOpacity>
            </LinearGradient>

            {/* 9. CLUBS CARD */}
            {isEnabled('clubs') && (
              <LinearGradient
                colors={['#0F3D3E', '#0B1E36']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.clubsCard}
              >
                <Text style={styles.clubsKicker}>CLUBS</Text>
                <Text style={styles.clubsTitle}>Find your tribe</Text>
                <Text style={styles.clubsDesc}>
                  {displayClubs && 'total' in displayClubs && displayClubs.total > 0
                    ? `Want to join a club? ${displayClubs.total} clubs are waiting for you.`
                    : 'Join campus clubs, workshops and student communities.'}
                </Text>

                {displayClubs && 'joinedNames' in displayClubs && displayClubs.joinedNames.length > 0 && (
                  <View style={styles.joinedClubPill}>
                    <Text style={styles.joinedClubPillText} numberOfLines={1}>
                      Your clubs: {displayClubs.joinedNames.slice(0, 2).join(', ')}
                    </Text>
                  </View>
                )}

                <View style={styles.clubsFooterRow}>
                  <Text style={styles.clubsJoinedCount}>
                    {displayClubs && 'total' in displayClubs
                      ? `${displayClubs.joinedCount} of ${displayClubs.total} joined`
                      : 'Explore communities'}
                  </Text>
                  <TouchableOpacity
                    style={styles.mintExploreBtn}
                    onPress={() => navigateGuarded('/student-module/clubs')}
                    activeOpacity={0.88}
                  >
                    <Text style={styles.mintExploreBtnText}>Explore clubs</Text>
                    <ArrowRight size={15} color="#0B1E36" />
                  </TouchableOpacity>
                </View>
              </LinearGradient>
            )}

            {/* 10. QUICK ACCESS 4-COLUMN GRID */}
            <View style={styles.sectionPlainHeader}>
              <View style={styles.sectionTitleGroup}>
                <View style={styles.tealAccentBar} />
                <Text style={styles.sectionTitleDark}>Quick access</Text>
              </View>
            </View>

            <View style={styles.quickAccessCard}>
              <View style={styles.quickAccessGrid}>
                {menuActions.map((action) => (
                  <TouchableOpacity
                    key={action.key}
                    style={styles.quickAccessItem}
                    onPress={() => navigateGuarded(action.route)}
                    activeOpacity={0.78}
                  >
                    <View style={[styles.quickAccessIconBox, { backgroundColor: action.iconBg }]}>
                      {renderActionIcon(action.iconName, action.iconColor, 22)}
                    </View>
                    <Text style={styles.quickAccessLabel} numberOfLines={1}>
                      {action.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        </ScrollView>
      )}

      {/* Digital Student ID Card Modal */}
      <DigitalStudentIdCardModal
        visible={showIdModal}
        onClose={() => setShowIdModal(false)}
        student={student}
      />

      {/* Quick Module Search Modal */}
      <Modal
        visible={showSearchModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSearchModal(false)}
      >
        <View style={styles.searchBackdrop}>
          <View style={styles.searchModalCard}>
            <View style={styles.searchModalHeader}>
              <View style={styles.searchInputRow}>
                <View style={styles.searchPillDot} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search modules (e.g. library, bus, results)..."
                  placeholderTextColor="#94A3B8"
                  autoFocus
                  style={styles.searchModalInput}
                />
              </View>
              <TouchableOpacity onPress={() => setShowSearchModal(false)} style={styles.searchCloseBtn}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
              {filteredSearchActions.map((action) => (
                <TouchableOpacity
                  key={action.key}
                  style={styles.searchResultRow}
                  onPress={() => {
                    setShowSearchModal(false);
                    navigateGuarded(action.route);
                  }}
                >
                  <View style={[styles.searchResultIcon, { backgroundColor: action.iconBg }]}>
                    {renderActionIcon(action.iconName, action.iconColor, 18)}
                  </View>
                  <Text style={styles.searchResultLabel}>{action.label}</Text>
                  <ChevronRight size={16} color="#94A3B8" />
                </TouchableOpacity>
              ))}
              {filteredSearchActions.length === 0 && (
                <Text style={styles.searchEmptyText}>No matching modules found.</Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <RegistrationPendingModal
        visible={showRestrictionModal}
        onClose={() => setShowRestrictionModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  scrollContent: {
    flexGrow: 1,
  },

  // Hero Header
  heroCard: {
    paddingHorizontal: 18,
    paddingBottom: 0,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    marginBottom: 34,
    position: 'relative',
  },
  heroArcOuter: {
    position: 'absolute',
    right: -40,
    top: 30,
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 28,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  heroArcInner: {
    position: 'absolute',
    right: 20,
    top: 90,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(45, 212, 191, 0.08)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  heroUserLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    paddingRight: 10,
  },
  heroAvatarBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  heroAvatarImg: {
    width: '100%',
    height: '100%',
  },
  heroAvatarInitials: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: FontFamily.bold,
  },
  heroGreeting: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
  },
  heroName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontFamily: FontFamily.bold,
    letterSpacing: -0.3,
  },
  heroActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  heroIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  heroBellBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: '#F97316',
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#0D3B46',
  },
  heroBellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
  },
  heroFocusBlock: {
    marginBottom: 18,
  },
  heroFocusLabel: {
    color: '#2DD4BF',
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  heroFocusTitle: {
    color: '#FFFFFF',
    fontSize: 24,
    fontFamily: FontFamily.bold,
    letterSpacing: -0.4,
    marginBottom: 3,
  },
  heroFocusSub: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.regular,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    height: 48,
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: -22,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 6,
  },
  searchPillDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#14B8A6',
  },
  searchPillText: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },

  // Your Day Dark Card
  yourDayCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 22,
    padding: 18,
    marginBottom: 16,
  },
  yourDayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  yourDayTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontFamily: FontFamily.bold,
  },
  yourDayLink: {
    color: '#2DD4BF',
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
  },
  yourDayHighlight: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    marginBottom: 12,
    lineHeight: 20,
  },
  busPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(20, 184, 166, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(45, 212, 191, 0.32)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 12,
  },
  busPillLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    paddingRight: 8,
  },
  busPillText: {
    color: '#E2E8F0',
    fontSize: 13.5,
    fontFamily: FontFamily.medium,
  },
  busPillTrack: {
    color: '#2DD4BF',
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
  },
  yourDayFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  yourDayFooterLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  yourDayFooterText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.medium,
  },
  yourDayViewBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
  },
  yourDayViewBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
  },

  // Generic White Section Card
  sectionCard: {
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
  sectionCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionPlainHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    marginTop: 4,
    paddingHorizontal: 2,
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
    backgroundColor: '#14B8A6',
  },
  sectionTitleDark: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.2,
  },
  sectionCountTeal: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },

  // Needs Your Attention
  attentionList: {
    gap: 2,
  },
  attentionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  orangeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#F97316',
    marginRight: 12,
  },
  attentionTitle: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  attentionSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  navyActionPill: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  navyActionPillText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
  },
  mintActionPill: {
    backgroundColor: '#5EEAD4',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  mintActionPillText: {
    color: '#0B1E36',
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
  },

  // 2-Column Attendance & Fees Due
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  attendanceCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    justifyContent: 'space-between',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  metricLabel: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    marginBottom: 10,
  },
  attendanceRingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  ringOuter: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 5,
    borderColor: '#14B8A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F0FDFA',
  },
  metricBigValue: {
    fontSize: 23,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.5,
  },
  attendanceSubTeal: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
  },
  feesDueCard: {
    flex: 1,
    backgroundColor: '#FFF7ED',
    borderRadius: 22,
    padding: 16,
    justifyContent: 'space-between',
  },
  feesDueLabel: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#9A3412',
    marginBottom: 4,
  },
  feesDueSub: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#B45309',
    marginTop: 2,
    marginBottom: 10,
  },
  payNowBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 12,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payNowBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
  },

  // Notice Board
  noticeList: {
    gap: 2,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    gap: 12,
  },
  pdfBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pdfBadgeText: {
    color: '#DC2626',
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
  },
  pdfBadgeDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#14B8A6',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  noticeTitle: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  noticeSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  emptyCardNote: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#94A3B8',
  },

  // Exam Desk
  examBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EEF2FF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 10,
  },
  examBannerNum: {
    fontSize: 19,
    fontFamily: FontFamily.bold,
    color: '#3730A3',
  },
  examBannerText: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#4338CA',
  },
  examRows: {
    gap: 2,
  },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  examTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  examTagPill: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  examTagText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.4,
  },
  examMetaText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  examRowTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  examRowSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },

  // Campus Highlights
  highlightCard: {
    borderRadius: 22,
    padding: 18,
    minHeight: 165,
    justifyContent: 'space-between',
  },
  highlightCardFull: {
    borderRadius: 22,
    padding: 18,
    minHeight: 155,
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  highlightPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginBottom: 12,
  },
  highlightPillText: {
    color: '#0B1E36',
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.4,
  },
  highlightTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontFamily: FontFamily.bold,
    marginBottom: 4,
  },
  highlightSub: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    marginBottom: 14,
  },
  highlightBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 12,
  },
  highlightBtnText: {
    color: '#0B1E36',
    fontSize: 13,
    fontFamily: FontFamily.bold,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    marginBottom: 16,
  },
  dotIndicator: {
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 18,
    backgroundColor: '#0B1E36',
  },
  dotInactive: {
    width: 6,
    backgroundColor: '#CBD5E1',
  },

  // Spotlight & Clubs Cards
  spotlightCard: {
    borderRadius: 22,
    padding: 20,
    marginBottom: 16,
  },
  spotlightBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginBottom: 14,
  },
  spotlightBadgeText: {
    color: '#0B1E36',
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
  },
  spotlightKicker: {
    color: '#2DD4BF',
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  spotlightTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontFamily: FontFamily.bold,
    marginBottom: 6,
  },
  spotlightDesc: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.regular,
    lineHeight: 19,
    marginBottom: 16,
  },
  mintExploreBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#5EEAD4',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  mintExploreBtnText: {
    color: '#0B1E36',
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
  },
  clubsCard: {
    borderRadius: 22,
    padding: 20,
    marginBottom: 16,
  },
  clubsKicker: {
    color: '#2DD4BF',
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  clubsTitle: {
    color: '#FFFFFF',
    fontSize: 22,
    fontFamily: FontFamily.bold,
    marginBottom: 6,
  },
  clubsDesc: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.regular,
    marginBottom: 12,
  },
  joinedClubPill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 14,
  },
  joinedClubPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: FontFamily.medium,
  },
  clubsFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  clubsJoinedCount: {
    color: '#CBD5E1',
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
  },

  // Quick Access 4-Column Grid
  quickAccessCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  quickAccessGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  quickAccessItem: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  quickAccessIconBox: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  quickAccessLabel: {
    fontSize: 11.5,
    fontFamily: FontFamily.medium,
    color: '#334155',
    textAlign: 'center',
  },

  // Quick Search Modal
  searchBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 30, 54, 0.55)',
    justifyContent: 'flex-start',
    paddingTop: 80,
    paddingHorizontal: 16,
  },
  searchModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  searchModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 10,
    marginBottom: 8,
  },
  searchInputRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  searchModalInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.medium,
    color: '#0B1E36',
  },
  searchCloseBtn: {
    padding: 6,
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  searchResultIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchResultLabel: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
  },
  searchEmptyText: {
    textAlign: 'center',
    paddingVertical: 20,
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#94A3B8',
  },
});
