import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  useWindowDimensions,
  Image,
  ImageBackground,
  Modal,
  Platform,
  Alert,
  Text,
  TextInput,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import RegistrationPendingModal from '../../src/components/RegistrationPendingModal';
import DigitalStudentIdCardModal from '../../src/components/DigitalStudentIdCardModal';
import NotificationPopupModal from '../../src/components/NotificationPopupModal';
import { OfflineDashboardBanner } from '../../src/components/OfflineNotice';
import MakerSpaceArtwork from '../../src/components/MakerSpaceArtwork';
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
  Cake,
  PartyPopper,
  Trophy,
  Lock,
  MapPin,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import {
  SDMS_STUDENT_SECTIONS,
  STUDENT_MODULE_ALLOWLIST,
} from '../../src/components/StudentSidebarDrawer';
import StaffDashboard from '../../src/components/StaffDashboard';
import ParentDashboardView from '../../src/components/ParentDashboardView';
import { DashboardSkeleton } from '../../src/components/SkeletonLoader';
import DefaultEventPoster from '../../src/components/DefaultEventPoster';
import { computeYearFeeDue } from '../../src/components/StudentFeesView';
import studentService from '../../src/services/studentService';
import notificationService from '../../src/services/notificationService';
import {
  StudentUser,
  StudentAttendanceData,
  StudentFeeDetails,
  Announcement,
  AnnouncementAchievementData,
  AnnouncementAchievementStudent,
} from '../../src/types';
import logger from '../../src/utils/logger';
import { getStaticFileUrl } from '../../src/config/api';
import api from '../../src/config/api';
import {
  classifyAnnouncement,
  isCircularItem,
  isExamRelated,
} from '../../src/utils/filterUtils';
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

function examGradeToPoints(gradeRaw: any, totalMarksRaw: any): number | null {
  const g = String(gradeRaw || '').trim().toUpperCase();
  const map: Record<string, number> = {
    O: 10,
    S: 10,
    'A+': 9,
    A: 8,
    'B+': 7,
    B: 6,
    C: 5,
    D: 4,
    P: 5,
    F: 0,
    AB: 0,
  };
  if (g in map) return map[g];
  const m = Number(totalMarksRaw);
  if (!Number.isFinite(m)) return null;
  if (m >= 90) return 10;
  if (m >= 80) return 9;
  if (m >= 70) return 8;
  if (m >= 60) return 7;
  if (m >= 50) return 6;
  if (m >= 40) return 5;
  return 0;
}

function computeExamSgpa(rows: any[]): string | null {
  let weighted = 0;
  let totalCredits = 0;
  for (const r of rows) {
    const pts = examGradeToPoints(r.grade || r.result, r.totalMarks ?? r.marksObtained);
    const cr = Number(r.subCredits ?? r.credits ?? 0);
    if (pts != null && cr > 0) {
      weighted += pts * cr;
      totalCredits += cr;
    }
  }
  if (totalCredits === 0) return null;
  return (weighted / totalCredits).toFixed(2);
}

function parseExamDeskDate(value: any, endOfDay = false): Date | null {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw || /^(TBD|TBA|NULL|UNDEFINED|—)$/i.test(raw)) return null;
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly
    ? new Date(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3]),
        endOfDay ? 23 : 0,
        endOfDay ? 59 : 0,
        endOfDay ? 59 : 0
      )
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatExamDeskDate(value: any, includeWeekday = false): string {
  const d = parseExamDeskDate(value);
  if (!d) return '';
  return d.toLocaleDateString('en-IN', {
    ...(includeWeekday ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
  });
}

function getExamDaysFromToday(value: any): number | null {
  const target = parseExamDeskDate(value);
  if (!target) return null;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  return Math.round((targetStart - todayStart) / (1000 * 60 * 60 * 24));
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
  const spotlightCardWidth = Math.max(contentMaxWidth - horizontalPadding * 2, 260);
  const spotlightArtworkSize = Math.min(168, Math.max(132, Math.round(spotlightCardWidth * 0.42)));
  const highlightCardWidth = Math.min(
    Math.max(Math.floor((contentMaxWidth - horizontalPadding * 2 - 12) / 2), 145),
    200
  );
  const { user, userType, updateUser } = useAuth();
  const { isOffline, retry: retryNetwork } = useNetworkStatus();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<StudentUser | null>(user as StudentUser);
  const [attendance, setAttendance] = useState<StudentAttendanceData | null>(null);
  const [feeDetails, setFeeDetails] = useState<StudentFeeDetails | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [academicSummary, setAcademicSummary] = useState<any>(null);
  const [layoutSettings, setLayoutSettings] = useState<Record<string, boolean>>({});
  const [hasTransportPass, setHasTransportPass] = useState(false);
  const [transportInfo, setTransportInfo] = useState<any>(null);
  const [hasHostelAccount, setHasHostelAccount] = useState(false);
  const [hasInternship, setHasInternship] = useState(false);
  const [timetableEntries, setTimetableEntries] = useState<any[]>([]);
  const [internalMarks, setInternalMarks] = useState<any[]>([]);
  const [emsExams, setEmsExams] = useState<any[]>([]);
  const [emsMarks, setEmsMarks] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [feedbackPublications, setFeedbackPublications] = useState<any[]>([]);
  const [timeTick, setTimeTick] = useState(0);
  const [classBirthdays, setClassBirthdays] = useState<
    Array<{ id: number; studentName: string; pinNo?: string; alreadyWished?: boolean }>
  >([]);
  const [receivedWishes, setReceivedWishes] = useState<
    Array<{ id: number; senderId: number; senderName: string }>
  >([]);
  const [wishingId, setWishingId] = useState<number | null>(null);
  const [showWishListModal, setShowWishListModal] = useState(false);
  const [showBirthdayPopup, setShowBirthdayPopup] = useState(false);

  const [unreadCount, setUnreadCount] = useState(0);
  const [showIdModal, setShowIdModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showRestrictionModal, setShowRestrictionModal] = useState(false);
  const [activeHighlightIdx, setActiveHighlightIdx] = useState(0);
  const [activeSpotlightIdx, setActiveSpotlightIdx] = useState(0);
  const [failedEventImages, setFailedEventImages] = useState<Record<string, boolean>>({});
  const [activeAchievementId, setActiveAchievementId] = useState<number | null>(null);

  useEffect(() => {
    notificationService.getUnreadCount().then(setUnreadCount);
    const unsubscribe = notificationService.subscribeBadge(setUnreadCount);
    const unsubLayout = studentService.subscribeLayoutSettings((settings) => {
      if (settings) setLayoutSettings(settings);
    });
    const timer = setInterval(() => setTimeTick((t) => t + 1), 60000);
    return () => {
      unsubscribe();
      unsubLayout();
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
        academicRes,
        layoutRes,
        transRes,
        hostelRes,
        internshipRes,
        ttRes,
        bdayRes,
        marksRes,
        emsExamsRes,
        emsMarksRes,
        assignmentsRes,
        pollsRes,
        feedbackRes,
      ] = await Promise.allSettled([
        admissionNo ? studentService.getProfile(admissionNo) : Promise.resolve(null),
        studentService.getAttendance(),
        admissionNo ? studentService.getFeeDetails(admissionNo) : Promise.resolve(null),
        studentService.getAnnouncements(),
        studentService.getEvents(),
        studentService.getAcademicContent(),
        studentService.getLayoutSettings(),
        studentService.getTransportDetails(),
        studentService.getHostelDetails(),
        studentService.getInternshipAssignment(),
        api
          .get('/timetable/my-timetable', {
            params: {
              branch_id: (user as any)?.branch_id,
              branch: (user as any)?.branch,
              year: (user as any)?.current_year,
              semester: (user as any)?.current_semester,
              section: (user as any)?.section,
              batch: (user as any)?.batch,
            },
          })
          .catch(() => null),
        api.get('/students/class-birthdays').catch(() => null),
        api.get('/internal-marks/student/me').catch(() => null),
        api.get('/examinations/my-exams-and-fees').catch(() => null),
        api.get('/examinations/my-marks').catch(() => null),
        api.get('/academic-content', { params: { type: 'assignment' } }).catch(() => null),
        api.get('/polls/student').catch(() => null),
        api.get('/student-feedback/publications').catch(() => null),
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
      if (hostelRes.status === 'fulfilled' && hostelRes.value?.hasHostelAccount) {
        setHasHostelAccount(true);
      } else {
        setHasHostelAccount(false);
      }
      if (internshipRes.status === 'fulfilled' && internshipRes.value) {
        setHasInternship(true);
      } else {
        setHasInternship(false);
      }
      if (ttRes.status === 'fulfilled' && ttRes.value?.data) {
        const list =
          ttRes.value.data?.data ||
          ttRes.value.data?.timetable ||
          ttRes.value.data?.slots ||
          ttRes.value.data ||
          [];
        setTimetableEntries(Array.isArray(list) ? list : []);
      }
      if (bdayRes.status === 'fulfilled' && bdayRes.value?.data?.success) {
        const bData = bdayRes.value.data;
        setClassBirthdays(Array.isArray(bData.birthdays) ? bData.birthdays : []);
        const wishes = Array.isArray(bData.receivedWishes) ? bData.receivedWishes : [];
        setReceivedWishes(wishes);
        if (wishes.length > 0 && bData.today) {
          const dismissKey = `bday_popup_seen_${bData.today}_${wishes.length}`;
          const seen = await AsyncStorage.getItem(dismissKey);
          if (!seen) {
            setShowBirthdayPopup(true);
            AsyncStorage.setItem(dismissKey, '1').catch(() => { });
          }
        }
      }
      if (marksRes.status === 'fulfilled' && marksRes.value?.data) {
        const mList = marksRes.value.data?.data || marksRes.value.data || [];
        setInternalMarks(Array.isArray(mList) ? mList : []);
      } else {
        setInternalMarks([]);
      }
      if (emsExamsRes.status === 'fulfilled' && emsExamsRes.value?.data) {
        const eList = emsExamsRes.value.data?.exams || [];
        setEmsExams(Array.isArray(eList) ? eList : []);
      } else {
        setEmsExams([]);
      }
      if (emsMarksRes.status === 'fulfilled' && emsMarksRes.value?.data) {
        const emList = emsMarksRes.value.data?.data || [];
        setEmsMarks(Array.isArray(emList) ? emList : []);
      } else {
        setEmsMarks([]);
      }
      if (assignmentsRes.status === 'fulfilled' && assignmentsRes.value?.data) {
        const aList = assignmentsRes.value.data?.data || [];
        setAssignments(Array.isArray(aList) ? aList : []);
      } else {
        setAssignments([]);
      }
      if (pollsRes.status === 'fulfilled' && pollsRes.value?.data) {
        const pList = pollsRes.value.data?.data || [];
        setPolls(Array.isArray(pList) ? pList : []);
      } else {
        setPolls([]);
      }
      if (feedbackRes.status === 'fulfilled' && feedbackRes.value?.data) {
        const fbList =
          feedbackRes.value.data?.data ||
          feedbackRes.value.data?.publications ||
          feedbackRes.value.data ||
          [];
        setFeedbackPublications(Array.isArray(fbList) ? fbList : []);
      } else {
        setFeedbackPublications([]);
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

  useFocusEffect(
    useCallback(() => {
      const admissionNo = (user as any)?.admission_number || (user as any)?.pin_no;
      if (!admissionNo) return;
      let cancelled = false;
      studentService
        .getFeeDetails(admissionNo)
        .then((res) => {
          if (!cancelled && res) setFeeDetails(res);
        })
        .catch(() => { });
      api
        .get('/polls/student')
        .then((res) => {
          if (!cancelled && Array.isArray(res?.data?.data)) {
            setPolls(res.data.data);
          }
        })
        .catch(() => { });
      api
        .get('/student-feedback/publications')
        .then((res) => {
          const fbList = res?.data?.data || res?.data?.publications || res?.data || [];
          if (!cancelled && Array.isArray(fbList)) {
            setFeedbackPublications(fbList);
          }
        })
        .catch(() => { });
      return () => {
        cancelled = true;
      };
    }, [user])
  );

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

  const currentAcademicYear = useMemo(() => {
    const details = (feeDetails as any)?.studentDetails;
    const feesList: any[] = Array.isArray((feeDetails as any)?.fees)
      ? (feeDetails as any).fees
      : [];
    const txList: any[] = Array.isArray((feeDetails as any)?.transactions)
      ? (feeDetails as any).transactions
      : [];
    const rawDuration = Number(
      details?.totalYears ||
      details?.courseDuration ||
      (user as any)?.total_years ||
      (user as any)?.course_duration ||
      0
    );
    const maxObservedYear = Math.max(
      0,
      Number(details?.currentYear || 0),
      Number((user as any)?.current_year || (user as any)?.currentYear || 0),
      ...feesList.map((f: any) => Number(f?.studentYear) || 0),
      ...txList.map((t: any) => Number(t?.studentYear) || 0)
    );
    const totalCourseYears = Math.max(1, rawDuration || maxObservedYear || 4);
    const curr =
      Number(details?.currentYear) ||
      Number((user as any)?.current_year) ||
      Number((user as any)?.currentYear) ||
      1;
    return Math.min(Math.max(1, curr), totalCourseYears);
  }, [feeDetails, user]);

  // Dashboard uses the active due as on date (matching the Fee Page hero card)
  const feeDueAmount = useMemo(() => {
    const apiActiveDue = (feeDetails as any)?.summary?.activeDue;
    if (apiActiveDue !== undefined && apiActiveDue !== null) {
      return Number(apiActiveDue) || 0;
    }

    const feesList: any[] = Array.isArray((feeDetails as any)?.fees)
      ? (feeDetails as any).fees
      : [];
    const txList: any[] = Array.isArray((feeDetails as any)?.rawTransactions)
      ? (feeDetails as any).rawTransactions
      : Array.isArray((feeDetails as any)?.transactions)
        ? (feeDetails as any).transactions
        : [];

    if (feesList.length > 0) {
      return computeYearFeeDue(
        feesList,
        txList,
        currentAcademicYear,
        currentAcademicYear
      );
    }

    return Number(
      (feeDetails as any)?.dueAmount ?? (feeDetails as any)?.summary?.dueAmount ?? 0
    );
  }, [feeDetails, currentAcademicYear]);

  const noticeItems = useMemo(() => {
    return (announcements || [])
      .filter((a) => classifyAnnouncement(a) === 'notice')
      .slice(0, 3)
      .map((a) => {
        const isCircular = isCircularItem(a);
        const typeLabel = isCircular ? 'Circular' : 'Notice';
        return {
          id: a.id,
          badge: isCircular ? 'PDF' : 'NEW',
          title: a.title,
          subtitle: `${(a as any).circular_designation || a.category || typeLabel} • ${a.createdAt
            ? new Date(a.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            : 'Recent'
            }`,
          raw: a,
        };
      });
  }, [announcements]);

  const todayAnnouncement = useMemo(() => {
    const now = new Date();
    const isSameLocalDay = (dateValue?: string | Date | null) => {
      if (!dateValue) return false;
      const d = new Date(dateValue);
      if (Number.isNaN(d.getTime())) return false;
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    };

    return (
      (announcements || []).find(
        (a) =>
          !isExamRelated(a) &&
          String(a.announcement_type || '').toLowerCase() !== 'achievement' &&
          isSameLocalDay(a.createdAt)
      ) || null
    );
  }, [announcements]);

  const isEnabled = (key: string) => {
    if (!layoutSettings || Object.keys(layoutSettings).length === 0) return true;
    if (key === 'fees') return layoutSettings.pay !== false && layoutSettings.fees !== false;
    return layoutSettings[key] !== false;
  };

  const showLockedNotice = (title: string) => {
    Alert.alert('Feature Locked', `${title} is currently turned off by your institution.`);
  };

  const eventItems = useMemo(() => {
    const mappedEvents = isEnabled('events')
      ? (events || [])
          .filter((e) => !isExamRelated(e))
          .map((e) => {
            const rawCat = String(e.event_type || 'EVENT').toUpperCase();
            return {
              id: `event-${e.id}`,
              itemId: String(e.id),
              kind: 'event' as const,
              title: e.title,
              category: rawCat === 'EVENT' ? 'EVENT' : `EVENT · ${rawCat}`,
              dateText: e.event_date
                ? new Date(e.event_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                : 'Upcoming',
              venue: e.venue || e.location || 'Campus',
              cta: 'Register',
              sortTime: new Date(e.event_date || e.createdAt || 0).getTime(),
              raw: e,
            };
          })
      : [];

    const mappedAnnouncements = isEnabled('events')
      ? (announcements || [])
          .filter((a) => !isExamRelated(a) && classifyAnnouncement(a) === 'event')
          .map((a) => ({
            id: `announcement-${a.id}`,
            itemId: String(a.id),
            kind: 'event' as const,
            title: a.title,
            category: 'EVENT',
            dateText: a.createdAt
              ? new Date(a.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
              : 'Upcoming',
            venue: a.category || 'Campus',
            cta: 'View',
            sortTime: new Date(a.createdAt || 0).getTime(),
            raw: a,
          }))
      : [];

    return [...mappedEvents, ...mappedAnnouncements]
      .sort((a, b) => b.sortTime - a.sortTime)
      .slice(0, 6);
  }, [events, announcements, layoutSettings]);

  const achievementItems = useMemo(() => {
    const items: Array<{
      announcement: Announcement;
      data: AnnouncementAchievementData;
      students: AnnouncementAchievementStudent[];
    }> = [];

    announcements.forEach((announcement) => {
      const data = announcement.achievement_data;
      const type = String(announcement.announcement_type || '').trim().toLowerCase();
      const isLeaderboardType =
        type === 'achievement' ||
        type === 'leaderboard' ||
        type === 'leader_board' ||
        type === 'leader board';
      if (!isLeaderboardType || !data) return;

      const students = data.students?.length
        ? data.students
        : data.student_name
          ? [{
            id: data.id,
            student_name: data.student_name,
            branch: data.branch,
            year_sem: data.year_sem,
            roll_no: data.roll_no,
            student_photo: data.student_photo,
          }]
          : [];
      const namedStudents = students.filter((student) => student.student_name?.trim());
      if (namedStudents.length) items.push({ announcement, data, students: namedStudents });
    });

    return items.sort(
      (left, right) =>
        new Date(right.announcement.createdAt).getTime() -
        new Date(left.announcement.createdAt).getTime()
    );
  }, [announcements]);
  const selectedAchievement =
    achievementItems.find((item) => item.announcement.id === activeAchievementId) || achievementItems[0];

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
    if (target && typeof target === 'object' && target.params) {
      router.push({
        ...target,
        params: { ...target.params, _t: String(Date.now()) },
      } as any);
      return;
    }
    router.push(target as any);
  };

  const isProfileVerified = useMemo(() => {
    return Boolean(student?.email && (student?.phone || student?.student_mobile));
  }, [student]);

  const examDesk = useMemo(() => {
    type ExamDeskRow = {
      key: string;
      tag: string;
      tagBg: string;
      tagColor: string;
      meta?: string;
      metaColor?: string;
      title: string;
      subtitle: string;
      ctaLabel: string;
      ctaVariant: 'mint' | 'navy';
      route: any;
    };

    const rows: ExamDeskRow[] = [];

    // 1. Countdown Banner: prioritize real upcoming exam subject date -> open registration close -> pending assignment due -> academicSummary.upcomingExam
    let countdown: { num: string; label: string } | null = null;
    const now = new Date();
    const upcomingExamDates: Array<{ days: number; label: string }> = [];

    for (const exam of emsExams) {
      const subjects = Array.isArray(exam?.subjects) ? exam.subjects : [];
      const examLabel = String(exam?.name || exam?.title || exam?.type || 'exams').trim();
      for (const sub of subjects) {
        const d = getExamDaysFromToday(sub?.examDate);
        if (d !== null && d >= 0) {
          upcomingExamDates.push({ days: d, label: examLabel });
        }
      }
    }

    if (upcomingExamDates.length > 0) {
      upcomingExamDates.sort((a, b) => a.days - b.days);
      const next = upcomingExamDates[0];
      countdown = {
        num: String(next.days),
        label:
          next.days === 0
            ? `${next.label} starts today`
            : `${next.days === 1 ? 'day' : 'days'} to ${next.label}`,
      };
    }

    if (!countdown) {
      const openRegDates: Array<{ days: number; label: string }> = [];
      for (const exam of emsExams) {
        if (exam?.alreadyApplied) continue;
        const start = parseExamDeskDate(exam?.applicationStartDate);
        const end = parseExamDeskDate(exam?.applicationEndDate, true);
        if (start && now < start) continue;
        if (!end || now > end) continue;
        const d = getExamDaysFromToday(exam?.applicationEndDate);
        if (d !== null && d >= 0) {
          openRegDates.push({
            days: d,
            label: String(exam?.name || exam?.title || 'exam registration').trim(),
          });
        }
      }
      if (openRegDates.length > 0) {
        openRegDates.sort((a, b) => a.days - b.days);
        const next = openRegDates[0];
        countdown = {
          num: String(next.days),
          label:
            next.days === 0
              ? `Last day · ${next.label}`
              : `${next.days === 1 ? 'day' : 'days'} left for ${next.label}`,
        };
      }
    }

    if (!countdown) {
      const upcomingAssignments: Array<{ days: number; title: string }> = [];
      for (const a of assignments) {
        const submitted = Boolean(a?.submission?.submitted_at || a?.submission?.file_url);
        if (submitted) continue;
        const d = getExamDaysFromToday(a?.due_date);
        if (d !== null && d >= 0) {
          upcomingAssignments.push({
            days: d,
            title: String(a?.title || 'assignment').trim(),
          });
        }
      }
      if (upcomingAssignments.length > 0) {
        upcomingAssignments.sort((a, b) => a.days - b.days);
        const next = upcomingAssignments[0];
        countdown = {
          num: String(next.days),
          label:
            next.days === 0
              ? `${next.title} due today`
              : `${next.days === 1 ? 'day' : 'days'} to ${next.title}`,
        };
      }
    }

    if (!countdown && academicSummary?.upcomingExam) {
      countdown = {
        num: student?.current_semester ? String(student.current_semester) : '—',
        label: String(academicSummary.upcomingExam),
      };
    }

    // 2. RESULTS row (latest published semester from EMS marks)
    if (emsMarks.length > 0) {
      const seenMarks = new Set<string>();
      const grouped = new Map<string, { label: string; sortKey: string; rows: any[] }>();
      for (const m of emsMarks) {
        const code = String(m?.subjectCode || m?.subName || m?.subjectName || '')
          .trim()
          .toUpperCase();
        const yr = Number(m?.subYear ?? m?.yearOfStudy ?? 0);
        const sem = Number(m?.subSem ?? m?.semester ?? 0);
        const dedupeKey = `${yr}::${sem}::${code}`;
        if (code && seenMarks.has(dedupeKey)) continue;
        if (code) seenMarks.add(dedupeKey);

        const groupKey = yr && sem ? `Y${yr}-S${sem}` : sem ? `S${sem}` : 'All';
        const label = sem
          ? `Semester ${sem} results published`
          : 'Latest results published';
        const sortKey = `${String(yr).padStart(2, '0')}-${String(sem).padStart(2, '0')}`;
        const existing = grouped.get(groupKey);
        if (existing) {
          existing.rows.push(m);
        } else {
          grouped.set(groupKey, { label, sortKey, rows: [m] });
        }
      }

      const latest = Array.from(grouped.values()).sort((a, b) =>
        b.sortKey.localeCompare(a.sortKey)
      )[0];

      if (latest && latest.rows.length > 0) {
        const sgpa = computeExamSgpa(latest.rows);
        const passedCount = latest.rows.filter((m) => {
          const res = String(m?.result || m?.status || '').toUpperCase();
          return (
            res === 'PASS' ||
            res === 'P' ||
            (examGradeToPoints(m?.grade, m?.totalMarks ?? m?.marksObtained) ?? 0) > 0
          );
        }).length;

        const latestDateRaw = latest.rows
          .map((m) => m?.publishedAt || m?.published_at || m?.declaredAt || m?.updatedAt || m?.createdAt)
          .find(Boolean);
        const latestDateText = latestDateRaw ? formatExamDeskDate(latestDateRaw) : '';
        const daysSincePublished = latestDateRaw ? getExamDaysFromToday(latestDateRaw) : null;
        const isRecent =
          daysSincePublished !== null && daysSincePublished <= 0 && daysSincePublished >= -14;

        const subParts: string[] = [];
        if (sgpa) subParts.push(`SGPA ${sgpa}`);
        else subParts.push(`${passedCount}/${latest.rows.length} passed`);
        if (latestDateText) subParts.push(`published ${latestDateText}`);

        rows.push({
          key: 'ems-latest-result',
          tag: 'RESULTS',
          tagBg: '#CCFBF1',
          tagColor: '#0F766E',
          meta: isRecent ? 'New' : undefined,
          metaColor: '#0F766E',
          title: latest.label,
          subtitle: subParts.join(' · '),
          ctaLabel: 'View',
          ctaVariant: 'mint',
          route: '/(tabs)/exams',
        });
      }
    }

    // 3. ASSIGNMENT rows (up to 2 soonest pending assignments)
    if (isEnabled('assignments') && assignments.length > 0) {
      const pending = assignments
        .filter((a) => !(a?.submission?.submitted_at || a?.submission?.file_url))
        .map((a) => ({
          item: a,
          days: getExamDaysFromToday(a?.due_date),
        }))
        .sort((a, b) => {
          if (a.days === null && b.days === null) return 0;
          if (a.days === null) return 1;
          if (b.days === null) return -1;
          return a.days - b.days;
        })
        .slice(0, 2);

      for (const { item, days } of pending) {
        let meta = '';
        let metaColor = '#64748B';
        if (days === 0) {
          meta = 'Today';
          metaColor = '#B91C1C';
        } else if (days === 1) {
          meta = 'Tomorrow';
          metaColor = '#B91C1C';
        } else if (days !== null && days < 0) {
          meta = 'Overdue';
          metaColor = '#B91C1C';
        } else if (item?.due_date) {
          meta = formatExamDeskDate(item.due_date, true);
        }

        const facultyName =
          item?.faculty_name ||
          item?.created_by_name ||
          item?.teacher_name ||
          item?.uploaded_by_name ||
          '';
        const subText = [item?.subject_name || 'Course assignment', facultyName]
          .filter(Boolean)
          .join(' · ');

        rows.push({
          key: `assignment-${item?.id}`,
          tag: 'ASSIGNMENT',
          tagBg: '#FCE7F3',
          tagColor: '#BE185D',
          meta: meta || undefined,
          metaColor,
          title: item?.title || 'Assignment',
          subtitle: subText,
          ctaLabel: 'Submit',
          ctaVariant: 'navy',
          route: '/student-module/assignments',
        });
      }
    }

    // 4. REGISTRATION rows (open, not-yet-applied exams from EMS)
    const openExams = emsExams
      .filter((exam) => {
        if (!exam || exam.alreadyApplied) return false;
        const start = parseExamDeskDate(exam.applicationStartDate);
        const end = parseExamDeskDate(exam.applicationEndDate, true);
        if (start && now < start) return false;
        if (end && now > end) return false;
        return Boolean(end || exam.hasPendingApplication || exam.canApply);
      })
      .slice(0, 2);

    for (const exam of openExams) {
      const endText = exam.applicationEndDate
        ? `By ${formatExamDeskDate(exam.applicationEndDate)}`
        : undefined;
      const examTypeRaw = String(
        exam?.openTypes?.[0] || exam?.allowedTypes?.[0] || exam?.type || 'Regular'
      )
        .replace(/_/g, ' ')
        .toLowerCase();
      const examTypeLabel = examTypeRaw.charAt(0).toUpperCase() + examTypeRaw.slice(1);
      const lateFeeText = exam.lateFeeStartDate
        ? `late fee from ${formatExamDeskDate(exam.lateFeeStartDate)}`
        : '';
      const subParts = [examTypeLabel, lateFeeText].filter(Boolean);

      rows.push({
        key: `exam-reg-${exam.id}`,
        tag: 'REGISTRATION',
        tagBg: '#FFEDD5',
        tagColor: '#C2410C',
        meta: endText,
        metaColor: '#64748B',
        title: exam.name || exam.title || 'Exam registration',
        subtitle: subParts.join(' · '),
        ctaLabel: 'Register',
        ctaVariant: 'navy',
        route: '/(tabs)/exams',
      });
    }

    // 5. Fallback to internal marks / exam notices only when primary sections have no rows
    if (rows.length === 0) {
      internalMarks.slice(0, 2).forEach((mark: any, idx: number) => {
        const obtained = Number(mark.marks_obtained ?? mark.marks ?? 0);
        const max = Number(mark.max_marks ?? mark.total_marks ?? 100);
        rows.push({
          key: `internal-${mark.id || idx}`,
          tag: (mark.exam_type || mark.exam_name || 'CIE').toUpperCase(),
          tagBg: '#CCFBF1',
          tagColor: '#0F766E',
          meta: mark.semester ? `Sem ${mark.semester}` : undefined,
          metaColor: '#64748B',
          title: mark.subject_name || mark.subject || 'Subject',
          subtitle: `Score: ${obtained} / ${max}`,
          ctaLabel: 'View',
          ctaVariant: 'mint',
          route: '/(tabs)/exams',
        });
      });

      announcements
        .filter((a) => isExamRelated(a))
        .slice(0, 2)
        .forEach((ex: any, idx: number) => {
          rows.push({
            key: `exam-notice-${ex.id || idx}`,
            tag: 'EXAM',
            tagBg: '#FFEDD5',
            tagColor: '#C2410C',
            meta: ex.createdAt ? formatExamDeskDate(ex.createdAt) : undefined,
            metaColor: '#64748B',
            title: ex.title,
            subtitle: ex.category || 'Examination notice',
            ctaLabel: 'View',
            ctaVariant: 'navy',
            route: '/(tabs)/exams',
          });
        });
    }

    return { countdown, rows };
  }, [emsExams, emsMarks, assignments, academicSummary, internalMarks, announcements, student?.current_semester, layoutSettings]);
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
    if (!isProfileVerified) {
      items.push({
        key: 'profile-verify',
        title: 'Verify contact & profile details',
        subtitle: 'Keep your email and mobile up to date',
        cta: 'Update',
        route: '/(tabs)/profile',
      });
    }
    if (isEnabled('polls') && Array.isArray(polls) && polls.length > 0) {
      polls
        .filter((p) => p && !p.has_voted)
        .forEach((p) => {
          const endText = p.end_time ? formatExamDeskDate(p.end_time) : '';
          items.push({
            key: `poll-${p.id}`,
            title: p.question || p.title || 'New campus poll',
            subtitle: endText ? `Campus poll • Closes ${endText}` : 'Campus poll • Cast your vote',
            cta: 'Vote',
            route: {
              pathname: '/(tabs)/announcements',
              params: { tab: 'polls', id: String(p.id), type: 'poll' },
            },
          });
        });
    }
    if (isEnabled('feedback') && Array.isArray(feedbackPublications) && feedbackPublications.length > 0) {
      feedbackPublications
        .filter((pub) => pub && pub.status !== 'closed' && pub.status !== 'scheduled')
        .forEach((pub) => {
          const subjects: any[] = Array.isArray(pub.subjects) ? pub.subjects : [];
          const submittedNames = new Set(
            (Array.isArray(pub.submittedSubjects) ? pub.submittedSubjects : []).map((s: any) =>
              String(s || '').trim().toLowerCase()
            )
          );
          const pendingCount =
            subjects.length > 0
              ? subjects.filter(
                  (s: any) =>
                    !submittedNames.has(
                      String(typeof s === 'string' ? s : s?.name || s?.subjectName || '')
                        .trim()
                        .toLowerCase()
                    )
                ).length
              : submittedNames.size === 0
              ? 1
              : 0;
          if (pendingCount <= 0) return;
          const endText = pub.endDate ? formatExamDeskDate(pub.endDate) : '';
          const subParts: string[] = [
            subjects.length > 0
              ? `${pendingCount} subject${pendingCount === 1 ? '' : 's'} pending`
              : 'Feedback pending',
          ];
          if (endText) subParts.push(`Closes ${endText}`);
          items.push({
            key: `feedback-${pub.id}`,
            title: pub.title || pub.name || 'Student feedback open',
            subtitle: subParts.join(' • '),
            cta: 'Start',
            route: '/student-module/feedback',
          });
        });
    }
    return items.slice(0, 8);
  }, [isRegistrationCompleted, feeDueAmount, isProfileVerified, polls, feedbackPublications, layoutSettings]);

  const menuActions = useMemo(() => {
    const iconPalette = [
      { bg: '#CCFBF1', color: '#0F766E' }, // Teal
      { bg: '#EEF2FF', color: '#4338CA' }, // Indigo
      { bg: '#FFF7ED', color: '#EA580C' }, // Orange
      { bg: '#FCE7F3', color: '#DB2777' }, // Pink
      { bg: '#F3E8FF', color: '#7E22CE' }, // Purple
      { bg: '#DCFCE7', color: '#15803D' }, // Emerald
      { bg: '#FEF3C7', color: '#D97706' }, // Amber
      { bg: '#E0F2FE', color: '#0284C7' }, // Sky
      { bg: '#FEE2E2', color: '#DC2626' }, // Rose
      { bg: '#ECFEFF', color: '#0891B2' }, // Cyan
      { bg: '#FEF9C3', color: '#CA8A04' }, // Gold
      { bg: '#EDE9FE', color: '#6D28D9' }, // Violet
    ];

    return SDMS_STUDENT_SECTIONS.flatMap((section) => section.items)
      .filter((item) => {
        if (!STUDENT_MODULE_ALLOWLIST.has(item.id)) return false;
        if (item.id === 'events') return false;
        if (!isEnabled(item.layoutKey)) return false;
        if (item.id === 'transport' && !hasTransportPass) return false;
        if (item.id === 'hostel' && !hasHostelAccount) return false;
        if (item.id === 'internship' && !hasInternship) return false;
        return true;
      })
      .map((item, idx) => {
        const palette = iconPalette[(idx * 5 + item.id.length) % iconPalette.length];
        let route: any = `/student-module/${item.id}`;
        if (item.id === 'timetable') {
          route = '/(tabs)/attendance';
        } else if (item.id === 'announcements') {
          route = { pathname: '/(tabs)/announcements', params: { tab: 'announcements' } };
        } else if (item.id === 'placements') {
          route = '/student-module/placements';
        } else if (item.isTab && item.tabRoute) {
          route = item.tabParam
            ? { pathname: item.tabRoute, params: { tab: item.tabParam } }
            : item.tabRoute;
        }
        return {
          key: item.id,
          label: item.title,
          route,
          iconName: item.iconName,
          iconBg: palette.bg,
          iconColor: palette.color,
        };
      });
  }, [layoutSettings, hasTransportPass, hasHostelAccount, hasInternship]);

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
      case 'MapPin':
        return <MapPin size={size} color={color} />;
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
      case 'CreditCard':
        return <CreditCard size={size} color={color} />;
      case 'CalendarCheck':
        return <CalendarCheck size={size} color={color} />;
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
      .filter((t) => {
        const typeStr = String(t.type || t.entry_type || t.slot_type || '').toUpperCase();
        return !t.is_break && typeStr !== 'BREAK';
      })
      .map((t) => ({
        raw: t,
        startMins: parseTimeToMinutes(t.start_time || t.startTime),
        endMins: parseTimeToMinutes(t.end_time || t.endTime),
      }))
      .filter((item) => item.startMins !== null)
      .sort((a, b) => (a.startMins ?? 0) - (b.startMins ?? 0));

    // Show next upcoming class today with time remaining
    const upcoming = todaySlots.find((s) => s.startMins! > nowMins);
    if (!upcoming) return null;

    const slot = upcoming.raw;
    const subject = slot.subject_name || slot.subjectName || slot.subject || 'Class';
    const startLabel = formatShortTime(slot.start_time || slot.startTime);
    const room = slot.room_number || slot.room || slot.room_no || slot.roomLabel;
    const faculty = slot.faculty_name || slot.teacher_name || slot.staff_name || slot.facultyName;
    const subLine = [startLabel, room, faculty].filter(Boolean).join(' • ');

    const diff = upcoming.startMins! - nowMins;
    const countdown = diff < 60 ? `IN ${diff}M` : `IN ${Math.floor(diff / 60)}H ${diff % 60}M`;
    const label = `NEXT CLASS • ${countdown}`;

    return { label, title: subject, subLine };
  }, [timetableEntries, timeTick]);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {loading ? (
        <DashboardSkeleton paddingHorizontal={horizontalPadding} />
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
                  onPress={() => navigateGuarded('/id-card')}
                  activeOpacity={0.8}
                >
                  <Contact2 size={20} color="#FFFFFF" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.heroIconBtn}
                  onPress={() => setShowNotificationsModal(true)}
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
              style={[
                styles.searchPill,
                {
                  width: '100%',
                  maxWidth: contentMaxWidth - horizontalPadding * 2,
                  alignSelf: 'center',
                  paddingHorizontal: screenWidth < 360 ? 12 : 16,
                  minHeight: screenWidth < 360 ? 44 : 48,
                },
              ]}
              onPress={() => {
                setSearchQuery('');
                setShowSearchModal(true);
              }}
              activeOpacity={0.92}
            >
              <View style={styles.searchPillDot} />
              <Text
                style={[styles.searchPillText, { fontSize: screenWidth < 360 ? 13 : 14 }]}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                Ask Campo Anything...
              </Text>
              <Search size={screenWidth < 360 ? 16 : 17} color="#94A3B8" style={{ flexShrink: 0 }} />
            </TouchableOpacity>
          </LinearGradient>

          <View style={{ paddingHorizontal: horizontalPadding }}>
            <OfflineDashboardBanner isOffline={isOffline} onRetry={retryNetwork} />

            {/* 2. "YOUR DAY" DARK NAVY CARD */}
            <View style={styles.yourDayCard}>
              <View style={styles.yourDayHeader}>
                <Text style={styles.yourDayTitle}>Your day</Text>
                {isEnabled('timetable') ? (
                  <TouchableOpacity
                    onPress={() => navigateGuarded('/(tabs)/attendance')}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.yourDayLink}>Full timetable ›</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => showLockedNotice('Timetable')}
                    activeOpacity={0.75}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                  >
                    <Lock size={12} color="#94A3B8" />
                    <Text style={[styles.yourDayLink, { color: '#94A3B8' }]}>Locked</Text>
                  </TouchableOpacity>
                )}
              </View>

              {todayAnnouncement ? (
                <Text style={styles.yourDayHighlight} numberOfLines={2}>
                  {todayAnnouncement.title}
                </Text>
              ) : null}

              {hasTransportPass && (
                isEnabled('transport') || isEnabled('live-bus') ? (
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
                ) : (
                  <TouchableOpacity
                    style={[styles.busPill, { opacity: 0.72 }]}
                    onPress={() => showLockedNotice('Live Bus')}
                    activeOpacity={0.85}
                  >
                    <View style={styles.busPillLeft}>
                      <Lock size={15} color="#94A3B8" />
                      <Text style={[styles.busPillText, { color: '#94A3B8' }]} numberOfLines={1}>
                        Live bus tracking
                      </Text>
                    </View>
                    <Text style={[styles.busPillTrack, { color: '#94A3B8' }]}>Locked</Text>
                  </TouchableOpacity>
                )
              )}

              {Boolean(nextClassInfo) && (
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
              )}

              {classBirthdays.length > 0 && (
                <TouchableOpacity
                  style={styles.birthdayRow}
                  onPress={() => {
                    if (classBirthdays.length > 1) {
                      setShowWishListModal(true);
                    }
                  }}
                  activeOpacity={classBirthdays.length > 1 ? 0.8 : 1}
                >
                  <View style={styles.birthdayLeft}>
                    <Cake size={18} color="#FBBF24" />
                    <Text style={styles.birthdayText} numberOfLines={1} ellipsizeMode="tail">
                      <Text style={{ color: '#94A3B8' }}>
                        {classBirthdays.length > 1 ? `${classBirthdays.length} Birthdays: ` : 'Birthdays: '}
                      </Text>
                      <Text style={{ color: '#F9A8D4', fontFamily: FontFamily.semiBold }}>
                        {classBirthdays.map((b) => b.studentName).join(', ')}
                      </Text>
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[
                      styles.birthdayWishBtn,
                      classBirthdays.every((b) => b.alreadyWished) && styles.birthdayWishBtnDone,
                    ]}
                    onPress={async () => {
                      if (classBirthdays.length === 1 && !classBirthdays[0].alreadyWished) {
                        const target = classBirthdays[0];
                        try {
                          setWishingId(target.id);
                          await api.post('/students/birthday-wish', { recipientId: target.id });
                          setClassBirthdays((prev) =>
                            prev.map((b) => (b.id === target.id ? { ...b, alreadyWished: true } : b))
                          );
                        } catch {
                          // ignore
                        } finally {
                          setWishingId(null);
                        }
                      } else {
                        setShowWishListModal(true);
                      }
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.birthdayWishBtnText}>
                      {classBirthdays.every((b) => b.alreadyWished)
                        ? 'Wished ✓'
                        : classBirthdays.length > 1
                        ? 'Wish All'
                        : 'Wish'}
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              )}
            </View>

            {/* 3. "NEEDS YOUR ATTENTION" WHITE CARD */}
            {attentionItems.length > 0 && (
              <View style={[styles.sectionCard, screenWidth < 380 && { padding: 14 }]}>
                <View style={styles.sectionCardHeader}>
                  <View style={styles.sectionTitleGroup}>
                    <View style={styles.tealAccentBar} />
                    <Text style={styles.sectionTitleDark} numberOfLines={1}>
                      Needs your attention
                    </Text>
                  </View>
                  <Text style={styles.sectionCountTeal} numberOfLines={1}>
                    {attentionItems.length} to do
                  </Text>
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
                      <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
                        <Text
                          style={styles.attentionTitle}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={styles.attentionSub}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {item.subtitle}
                        </Text>
                      </View>
                      <TouchableOpacity
                        style={[styles.navyActionPill, screenWidth < 380 && { paddingHorizontal: 11, paddingVertical: 7 }]}
                        onPress={() => navigateGuarded(item.route)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.navyActionPillText} numberOfLines={1}>
                          {item.cta}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* 4. ATTENDANCE & FEES DUE 2-COLUMN ROW */}
            <View style={styles.twoColRow}>
              {/* Attendance Card */}
              {isEnabled('attendance') ? (
                <TouchableOpacity
                  key="attendance-unlocked"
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
              ) : (
                <TouchableOpacity
                  key="attendance-locked"
                  style={[styles.attendanceCard, styles.lockedTileCard]}
                  onPress={() => showLockedNotice('Attendance')}
                  activeOpacity={0.88}
                >
                  <Text style={styles.metricLabel}>Attendance</Text>
                  <View style={styles.lockedPill}>
                    <Lock size={13} color="#64748B" />
                    <Text style={styles.lockedPillText}>Locked</Text>
                  </View>
                  <Text style={styles.lockedTileSubText} numberOfLines={2}>
                    Disabled by institution
                  </Text>
                </TouchableOpacity>
              )}

              {/* Fees Due Card */}
              {isEnabled('fees') ? (
                <View key="fees-unlocked" style={styles.feesDueCard}>
                  <Text style={styles.feesDueLabel}>Active due</Text>
                  <Text style={styles.metricBigValue} numberOfLines={1} adjustsFontSizeToFit>
                    ₹{feeDueAmount.toLocaleString('en-IN')}
                  </Text>
                  <Text style={styles.feesDueSub} numberOfLines={1}>
                    {feeDueAmount > 0 ? 'Active balance due' : 'No active dues'}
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
              ) : (
                <TouchableOpacity
                  key="fees-locked"
                  style={[styles.feesDueCard, styles.lockedTileCard]}
                  onPress={() => showLockedNotice('Fees')}
                  activeOpacity={0.88}
                >
                  <Text style={styles.feesDueLabel}>Active due</Text>
                  <View style={styles.lockedPill}>
                    <Lock size={13} color="#64748B" />
                    <Text style={styles.lockedPillText}>Locked</Text>
                  </View>
                  <Text style={styles.lockedTileSubText} numberOfLines={2}>
                    Disabled by institution
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* 5. NOTICE BOARD CARD */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionCardHeader}>
                <View style={styles.sectionTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.sectionTitleDark}>Notice board</Text>
                </View>
                {isEnabled('announcements') ? (
                  <TouchableOpacity
                    onPress={() => navigateGuarded('/notice-board')}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.sectionCountTeal}>See all ›</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={styles.lockedPill}>
                    <Lock size={12} color="#64748B" />
                    <Text style={styles.lockedPillText}>Locked</Text>
                  </View>
                )}
              </View>

              {!isEnabled('announcements') ? (
                <TouchableOpacity
                  style={styles.lockedCardBox}
                  onPress={() => showLockedNotice('Notice board')}
                  activeOpacity={0.85}
                >
                  <Lock size={16} color="#64748B" />
                  <Text style={styles.lockedSubText}>
                    Notice board is locked by your institution.
                  </Text>
                </TouchableOpacity>
              ) : noticeItems.length > 0 ? (
                  <View style={styles.noticeList}>
                    {noticeItems.map((n, idx) => {
                      const rawNoticeImg = String(
                        (n.raw as any)?.imageUrl || (n.raw as any)?.image_url || ''
                      ).trim();
                      const hasNoticeImg =
                        rawNoticeImg.length > 0 &&
                        !/\.pdf(\?|$)/i.test(rawNoticeImg) &&
                        !failedEventImages[`notice:${n.id}`];

                      return (
                        <TouchableOpacity
                          key={n.id}
                          style={[
                            styles.noticeRow,
                            idx < noticeItems.length - 1 && styles.rowDivider,
                          ]}
                          onPress={() =>
                            navigateGuarded({
                              pathname: '/notice-detail',
                              params: { id: String(n.id) },
                            })
                          }
                          activeOpacity={0.8}
                        >
                          {hasNoticeImg ? (
                            <Image
                              source={{ uri: getStaticFileUrl(rawNoticeImg) }}
                              style={[
                                styles.pdfBadge,
                                { backgroundColor: '#F1F5F9', overflow: 'hidden' },
                              ]}
                              resizeMode="cover"
                              onError={() =>
                                setFailedEventImages((prev) => ({
                                  ...prev,
                                  [`notice:${n.id}`]: true,
                                }))
                              }
                            />
                          ) : (
                            <View style={styles.pdfBadge}>
                              <Text style={styles.pdfBadgeText}>{n.badge}</Text>
                              <View style={styles.pdfBadgeDot} />
                            </View>
                          )}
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
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptyCardNote}>No recent notices posted.</Text>
                )}
            </View>

            {/* 6. EXAM DESK CARD (real EMS results, assignments, and exam registrations) */}
            {(() => {
              const examDeskUnlocked = isEnabled('exams') && isEnabled('internal-marks');
              if (examDeskUnlocked && !examDesk.countdown && examDesk.rows.length === 0) {
                return null;
              }
              return (
                <View style={styles.sectionCard}>
                  <View style={styles.sectionCardHeader}>
                    <View style={styles.sectionTitleGroup}>
                      <View style={styles.tealAccentBar} />
                      <Text style={styles.sectionTitleDark}>Exam Desk</Text>
                    </View>
                    {examDeskUnlocked ? (
                      <TouchableOpacity
                        onPress={() => navigateGuarded('/(tabs)/exams')}
                        activeOpacity={0.75}
                      >
                        <Text style={styles.sectionCountTeal}>See all ›</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.lockedPill}>
                        <Lock size={12} color="#64748B" />
                        <Text style={styles.lockedPillText}>Locked</Text>
                      </View>
                    )}
                  </View>

                  {!examDeskUnlocked ? (
                    <TouchableOpacity
                      style={styles.lockedCardBox}
                      onPress={() => showLockedNotice('Exam Desk')}
                      activeOpacity={0.85}
                    >
                      <Lock size={16} color="#64748B" />
                      <Text style={styles.lockedSubText}>
                        Exam Desk is locked by your institution.
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <>

                  {examDesk.countdown ? (
                    <View style={styles.examBanner}>
                      <Text style={styles.examBannerNum}>{examDesk.countdown.num}</Text>
                      <Text style={styles.examBannerText} numberOfLines={2}>
                        {examDesk.countdown.label}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.examRows}>
                    {examDesk.rows.map((row, idx) => (
                      <View
                        key={row.key}
                        style={[
                          styles.examRow,
                          idx < examDesk.rows.length - 1 && styles.rowDivider,
                        ]}
                      >
                        <View style={{ flex: 1, paddingRight: 12 }}>
                          <View style={styles.examTagRow}>
                            <View style={[styles.examTagPill, { backgroundColor: row.tagBg }]}>
                              <Text style={[styles.examTagText, { color: row.tagColor }]}>
                                {row.tag}
                              </Text>
                            </View>
                            {row.meta ? (
                              <Text
                                style={[
                                  styles.examMetaText,
                                  row.metaColor ? { color: row.metaColor } : undefined,
                                ]}
                                numberOfLines={1}
                              >
                                {row.meta}
                              </Text>
                            ) : null}
                          </View>
                          <Text style={styles.examRowTitle} numberOfLines={2}>
                            {row.title}
                          </Text>
                          {row.subtitle ? (
                            <Text style={styles.examRowSub} numberOfLines={1}>
                              {row.subtitle}
                            </Text>
                          ) : null}
                        </View>
                        <TouchableOpacity
                          style={
                            row.ctaVariant === 'mint'
                              ? styles.mintActionPill
                              : styles.navyActionPill
                          }
                          onPress={() => navigateGuarded(row.route)}
                          activeOpacity={0.85}
                        >
                          <Text
                            style={
                              row.ctaVariant === 'mint'
                                ? styles.mintActionPillText
                                : styles.navyActionPillText
                            }
                          >
                            {row.ctaLabel}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                    </>
                  )}
                </View>
              );
            })()}

            {/* 7. CAMPUS HIGHLIGHTS CAROUSEL (events and announcements) */}
            {(() => {
              const highlightsUnlocked = isEnabled('events');
              if (highlightsUnlocked && eventItems.length === 0) return null;
              return (
                <View style={styles.highlightsSection}>
                  <View style={styles.sectionPlainHeader}>
                    <View style={styles.sectionTitleGroup}>
                      <View style={styles.tealAccentBar} />
                      <Text style={styles.sectionTitleDark}>Campus highlights</Text>
                    </View>
                    {highlightsUnlocked ? (
                      <TouchableOpacity
                        onPress={() => navigateGuarded('/campus-highlights')}
                        activeOpacity={0.75}
                      >
                        <Text style={styles.sectionCountTeal}>See all ›</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.lockedPill}>
                        <Lock size={12} color="#64748B" />
                        <Text style={styles.lockedPillText}>Locked</Text>
                      </View>
                    )}
                  </View>

                  {!highlightsUnlocked ? (
                    <TouchableOpacity
                      style={[styles.sectionCard, styles.lockedCardBox, { marginBottom: 0 }]}
                      onPress={() => showLockedNotice('Campus highlights')}
                      activeOpacity={0.85}
                    >
                      <Lock size={16} color="#64748B" />
                      <Text style={styles.lockedSubText}>
                        Campus highlights are locked by your institution.
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={highlightCardWidth + 12}
                  decelerationRate="fast"
                  onMomentumScrollEnd={(e) => {
                    const idx = Math.round(e.nativeEvent.contentOffset.x / (highlightCardWidth + 12));
                    setActiveHighlightIdx(idx);
                  }}
                  contentContainerStyle={{ gap: 12, paddingRight: 8 }}
                >
                  {eventItems.map((ev) => {
                    const rawImg = String(
                      ev.raw?.image_url ||
                        ev.raw?.imageUrl ||
                        ev.raw?.poster_url ||
                        ev.raw?.banner_image ||
                        ''
                    ).trim();
                    const isRenderableUrl =
                      rawImg.length > 0 &&
                      rawImg.toLowerCase() !== 'null' &&
                      rawImg.toLowerCase() !== 'undefined' &&
                      !/\.svg(\?.*)?$/i.test(rawImg);
                    const resolvedEventUri = isRenderableUrl ? getStaticFileUrl(rawImg) : '';
                    const eventImageKey = `${ev.id}:${resolvedEventUri}`;
                    const showRemoteImage =
                      Boolean(resolvedEventUri) && !failedEventImages[eventImageKey];
                    return (
                      <TouchableOpacity
                        key={ev.id}
                        style={[styles.highlightCard, { width: highlightCardWidth }]}
                        onPress={() =>
                          navigateGuarded({
                            pathname: '/(tabs)/announcements',
                            params: {
                              tab: ev.kind === 'event' ? 'events' : 'announcements',
                              id: ev.itemId,
                              type: ev.kind,
                              _t: String(Date.now()),
                            },
                          })
                        }
                        activeOpacity={0.9}
                      >
                        <View style={styles.highlightImage}>
                          <DefaultEventPoster
                            style={[StyleSheet.absoluteFillObject, styles.highlightImageStyle]}
                          />
                          {showRemoteImage && (
                            <>
                              <Image
                                key={eventImageKey}
                                source={{ uri: resolvedEventUri }}
                                style={[StyleSheet.absoluteFillObject, styles.highlightImageStyle]}
                                resizeMode="cover"
                                onError={() =>
                                  setFailedEventImages((previous) => ({
                                    ...previous,
                                    [eventImageKey]: true,
                                  }))
                                }
                              />
                              <LinearGradient
                                colors={['rgba(11,30,54,0.32)', 'rgba(13,59,70,0.12)']}
                                style={StyleSheet.absoluteFillObject}
                              />
                            </>
                          )}
                          <View style={styles.highlightPill}>
                            <Text style={styles.highlightPillText} numberOfLines={1}>
                              {ev.category}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.highlightCardBody}>
                          <Text style={styles.highlightTitle} numberOfLines={1}>
                            {ev.title}
                          </Text>
                          <Text style={styles.highlightSub} numberOfLines={1}>
                            {ev.dateText} · {ev.venue}
                          </Text>
                          <View style={styles.highlightBtn}>
                            <Text style={styles.highlightBtnText}>{ev.cta}</Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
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
                </View>
              );
            })()}

            {/* 8. SPOTLIGHT CAROUSEL (Maker Space, Startup Factory, Clubs) */}
            <View style={styles.spotlightSection}>
              <View style={styles.sectionPlainHeader}>
                <View style={styles.sectionTitleGroup}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.sectionTitleDark}>Spotlight</Text>
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={spotlightCardWidth + 12}
                decelerationRate="fast"
                onMomentumScrollEnd={(e) => {
                  const cardW = spotlightCardWidth + 12;
                  setActiveSpotlightIdx(
                    Math.round(e.nativeEvent.contentOffset.x / cardW)
                  );
                }}
                contentContainerStyle={{ gap: 12, paddingRight: 4 }}
              >
                {/* Slide 1: Maker Space */}
                <TouchableOpacity
                  style={[
                    styles.makerSpaceSpotlightCard,
                    { width: spotlightCardWidth, opacity: isEnabled('maker-space') ? 1 : 0.78 },
                  ]}
                  onPress={() =>
                    isEnabled('maker-space')
                      ? navigateGuarded('/student-module/maker-space')
                      : showLockedNotice('Maker Space')
                  }
                  activeOpacity={0.9}
                >
                  <View style={styles.makerSpaceSpotlightCopy}>
                    <Text style={styles.makerSpaceSpotlightKicker} numberOfLines={1}>✦ MAKER SPACE</Text>
                    <Text style={styles.makerSpaceSpotlightTitle} numberOfLines={1}>Build anything</Text>
                    <Text style={styles.makerSpaceSpotlightDesc} numberOfLines={2}>
                      {isEnabled('maker-space')
                        ? '3D printers, laser cutter, IoT kits and mentors. Open to all.'
                        : 'Locked by your institution.'}
                    </Text>
                    <View style={styles.makerSpaceExploreButton}>
                      {!isEnabled('maker-space') && <Lock size={12} color="#0D806F" />}
                      <Text style={styles.makerSpaceExploreText} numberOfLines={1}>
                        {isEnabled('maker-space') ? 'Explore' : 'Locked'}
                      </Text>
                      {isEnabled('maker-space') && <ArrowRight size={13} color="#0D806F" />}
                    </View>
                  </View>
                  <View style={styles.makerSpaceSpotlightArtwork} pointerEvents="none">
                    <MakerSpaceArtwork />
                  </View>
                </TouchableOpacity>

                {/* Slide 2: Startup Factory */}
                <TouchableOpacity
                  style={[
                    styles.spotlightPromoCard,
                    {
                      width: spotlightCardWidth,
                      backgroundColor: '#4F3CC9',
                      opacity: isEnabled('internship') ? 1 : 0.78,
                    },
                  ]}
                  onPress={() =>
                    isEnabled('internship')
                      ? navigateGuarded('/startup-factory')
                      : showLockedNotice('Startup Factory')
                  }
                  activeOpacity={0.9}
                >
                  <View style={styles.spotlightPromoCopy}>
                    <Text style={styles.spotlightPromoKicker} numberOfLines={1}>✦ STARTUP FACTORY</Text>
                    <Text style={styles.spotlightPromoTitle} numberOfLines={1}>Got an idea?</Text>
                    <Text style={styles.spotlightPromoDesc} numberOfLines={2}>
                      {isEnabled('internship')
                        ? 'Turn it into a startup. Mentors, workspace and seed support...'
                        : 'Locked by your institution.'}
                    </Text>
                    <View style={styles.spotlightPromoBtn}>
                      {!isEnabled('internship') && <Lock size={12} color="#4F3CC9" />}
                      <Text style={[styles.spotlightPromoBtnText, { color: '#4F3CC9' }]} numberOfLines={1}>
                        {isEnabled('internship') ? 'Apply for internship' : 'Locked'}
                      </Text>
                      {isEnabled('internship') && <ArrowRight size={13} color="#4F3CC9" />}
                    </View>
                  </View>
                  <View
                    style={[
                      styles.spotlightArtworkCircle,
                      {
                        width: spotlightArtworkSize,
                        height: spotlightArtworkSize,
                        borderRadius: spotlightArtworkSize / 2,
                        right: -Math.round(spotlightArtworkSize * 0.14),
                        top: '50%',
                        marginTop: -Math.round(spotlightArtworkSize / 2),
                      },
                    ]}
                    pointerEvents="none"
                  >
                    <Image
                      source={require('../../assets/startup-factory-spotlight.jpg')}
                      style={styles.spotlightArtworkImg}
                      resizeMode="cover"
                    />
                  </View>
                </TouchableOpacity>

                {/* Slide 3: Clubs */}
                <TouchableOpacity
                  style={[
                    styles.spotlightPromoCard,
                    {
                      width: spotlightCardWidth,
                      backgroundColor: '#D15B3E',
                      opacity: isEnabled('clubs') ? 1 : 0.78,
                    },
                  ]}
                  onPress={() =>
                    isEnabled('clubs')
                      ? navigateGuarded('/clubs')
                      : showLockedNotice('Clubs')
                  }
                  activeOpacity={0.9}
                >
                  <View style={styles.spotlightPromoCopy}>
                    <Text style={styles.spotlightPromoKicker} numberOfLines={1}>✦ CLUBS</Text>
                    <Text style={styles.spotlightPromoTitle} numberOfLines={1}>Find your tribe</Text>
                    <Text style={styles.spotlightPromoDesc} numberOfLines={2}>
                      {isEnabled('clubs')
                        ? 'Join student clubs, build projects and meet your peers.'
                        : 'Locked by your institution.'}
                    </Text>
                    <View style={styles.spotlightPromoBtn}>
                      {!isEnabled('clubs') && <Lock size={12} color="#D15B3E" />}
                      <Text style={[styles.spotlightPromoBtnText, { color: '#D15B3E' }]} numberOfLines={1}>
                        {isEnabled('clubs') ? 'Explore clubs' : 'Locked'}
                      </Text>
                      {isEnabled('clubs') && <ArrowRight size={13} color="#D15B3E" />}
                    </View>
                  </View>
                  <View
                    style={[
                      styles.spotlightArtworkCircle,
                      {
                        width: spotlightArtworkSize,
                        height: spotlightArtworkSize,
                        borderRadius: spotlightArtworkSize / 2,
                        right: -Math.round(spotlightArtworkSize * 0.14),
                        top: '50%',
                        marginTop: -Math.round(spotlightArtworkSize / 2),
                      },
                    ]}
                    pointerEvents="none"
                  >
                    <Image
                      source={require('../../assets/clubs-spotlight.jpg')}
                      style={styles.spotlightArtworkImg}
                      resizeMode="cover"
                    />
                  </View>
                </TouchableOpacity>
              </ScrollView>

              <View style={styles.dotsRow}>
                {[0, 1, 2].map((i) => (
                  <View
                    key={i}
                    style={[
                      styles.dotIndicator,
                      i === activeSpotlightIdx ? styles.dotActive : styles.dotInactive,
                    ]}
                  />
                ))}
              </View>
            </View>

            {/* 9. ACHIEVEMENT LEADERBOARD */}
            <TouchableOpacity
              style={styles.leaderboardCard}
              onPress={() =>
                isEnabled('achievements')
                  ? navigateGuarded('/student-module/achievements')
                  : showLockedNotice('Leaderboard')
              }
              activeOpacity={1}
              accessibilityRole="button"
              accessibilityLabel="Open student achievement leaderboard"
            >
              <View style={styles.leaderboardHeader}>
                <View style={styles.leaderboardHeading}>
                  <Trophy size={17} color="#D97706" fill="#FBBF24" />
                  <Text style={styles.leaderboardTitle}>Leaderboard</Text>
                </View>
                {isEnabled('achievements') ? (
                  <TouchableOpacity
                    onPress={() => navigateGuarded('/student-module/achievements')}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                  >
                    <Text style={styles.leaderboardSeeAll}>See all ›</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={styles.lockedPill}>
                    <Lock size={12} color="#64748B" />
                    <Text style={styles.lockedPillText}>Locked</Text>
                  </View>
                )}
              </View>

              {!isEnabled('achievements') ? (
                <View style={styles.lockedCardBox}>
                  <Lock size={16} color="#64748B" />
                  <Text style={styles.lockedSubText}>
                    Leaderboard is locked by your institution.
                  </Text>
                </View>
              ) : selectedAchievement ? (
                  <>
                    <Text style={styles.leaderboardSubtitle}>
                      {new Date(selectedAchievement.announcement.createdAt).toLocaleDateString('en-US', {
                        month: 'long',
                      })}
                      {' · '}
                      {selectedAchievement.students[0]?.branch || 'Campus'}
                    </Text>
                    {achievementItems.length > 1 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.leaderboardTabs}
                      >
                        {achievementItems.map((item) => {
                          const isActive = item.announcement.id === selectedAchievement.announcement.id;
                          return (
                            <TouchableOpacity
                              key={item.announcement.id}
                              style={[styles.leaderboardTab, isActive && styles.leaderboardTabActive]}
                              onPress={(event) => {
                                event.stopPropagation();
                                setActiveAchievementId(item.announcement.id);
                              }}
                              activeOpacity={0.8}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isActive }}
                            >
                              <Text
                                style={[styles.leaderboardTabText, isActive && styles.leaderboardTabTextActive]}
                                numberOfLines={1}
                              >
                                {item.announcement.title}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    )}

                    <Text style={styles.leaderboardEventTitle} numberOfLines={1}>
                      {selectedAchievement.announcement.title}
                    </Text>
                    <View style={styles.leaderboardStudents}>
                      {selectedAchievement.students.slice(0, 3).map((student, index) => {
                        const photo = student.student_photo || selectedAchievement.announcement.imageUrl;
                        return (
                          <View
                            key={student.id || `${student.student_name}-${index}`}
                            style={styles.leaderboardStudent}
                          >
                            <View style={styles.leaderboardAvatarFrame}>
                              {photo ? (
                                <Image
                                  source={{ uri: getStaticFileUrl(photo) }}
                                  style={styles.leaderboardAvatar}
                                  resizeMode="cover"
                                  accessibilityLabel={`${student.student_name} photo`}
                                />
                              ) : (
                                <View style={styles.leaderboardAvatarFallback}>
                                  <Text style={styles.leaderboardInitial}>
                                    {student.student_name.trim().charAt(0).toUpperCase()}
                                  </Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.leaderboardStudentName} numberOfLines={1}>
                              {student.student_name}
                            </Text>
                            <Text style={styles.leaderboardStudentMeta} numberOfLines={1}>
                              {[student.branch, student.year_sem].filter(Boolean).join(' · ') || 'Student'}
                            </Text>
                          </View>
                        );
                      })}
                    </View>

                    {(selectedAchievement.data.rank_title || selectedAchievement.data.topper_prize) && (
                      <View style={styles.leaderboardAwardRow}>
                        {selectedAchievement.data.rank_title && (
                          <Text style={styles.leaderboardAward} numberOfLines={1}>
                            {selectedAchievement.data.rank_title}
                          </Text>
                        )}
                        {selectedAchievement.data.topper_prize && (
                          <Text style={styles.leaderboardPrize} numberOfLines={1}>
                            {selectedAchievement.data.topper_prize}
                          </Text>
                        )}
                      </View>
                    )}
                    {selectedAchievement.students.length > 3 && (
                      <Text style={styles.leaderboardMore}>
                        +{selectedAchievement.students.length - 3} more achievers
                      </Text>
                    )}
                  </>
              ) : (
                <Text style={styles.leaderboardEmpty}>
                  No student achievement announcements have been published yet.
                </Text>
              )}
            </TouchableOpacity>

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

      {/* Full-Screen Notifications Modal */}
      <NotificationPopupModal
        visible={showNotificationsModal}
        onClose={() => setShowNotificationsModal(false)}
        onMarkAllAsRead={() => setUnreadCount(0)}
      />

      {/* Quick Module Search Modal */}
      <Modal
        visible={showSearchModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSearchModal(false)}
      >
        <View
          style={[
            styles.searchBackdrop,
            {
              paddingTop: Math.max(insets.top, 20) + 16,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          <View
            style={[
              styles.searchModalCard,
              {
                width: '100%',
                maxWidth: contentMaxWidth - horizontalPadding * 2,
                alignSelf: 'center',
              },
            ]}
          >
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

      {/* Classmate Birthdays Wish Modal */}
      <Modal
        visible={showWishListModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWishListModal(false)}
      >
        <View style={styles.bdayOverlay}>
          <View style={styles.bdayModalCard}>
            <View style={styles.bdayModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Cake size={20} color="#F59E0B" />
                <Text style={styles.bdayModalTitle}>
                  Classmate Birthdays ({classBirthdays.length})
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowWishListModal(false)} style={styles.searchCloseBtn}>
                <X size={18} color="#475569" />
              </TouchableOpacity>
            </View>
            {classBirthdays.filter((b) => !b.alreadyWished).length > 1 && (
              <TouchableOpacity
                style={[styles.bdaySendBtn, { alignSelf: 'stretch', alignItems: 'center', marginBottom: 10, paddingVertical: 10 }]}
                disabled={wishingId !== null}
                onPress={async () => {
                  const unwished = classBirthdays.filter((b) => !b.alreadyWished);
                  for (const mate of unwished) {
                    try {
                      setWishingId(mate.id);
                      await api.post('/students/birthday-wish', { recipientId: mate.id });
                      setClassBirthdays((prev) =>
                        prev.map((b) => (b.id === mate.id ? { ...b, alreadyWished: true } : b))
                      );
                    } catch {
                      // ignore individual error
                    }
                  }
                  setWishingId(null);
                }}
              >
                <Text style={styles.bdaySendBtnText}>
                  {wishingId !== null ? 'Sending wishes...' : 'Wish Everyone'}
                </Text>
              </TouchableOpacity>
            )}
            <ScrollView style={{ maxHeight: 300 }}>
              {classBirthdays.map((mate) => (
                <View key={mate.id} style={styles.bdayMateRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bdayMateName}>{mate.studentName}</Text>
                    {mate.pinNo ? <Text style={styles.bdayMatePin}>{mate.pinNo}</Text> : null}
                  </View>
                  <TouchableOpacity
                    disabled={mate.alreadyWished || wishingId === mate.id}
                    style={[
                      styles.bdaySendBtn,
                      mate.alreadyWished && styles.bdaySendBtnDone,
                    ]}
                    onPress={async () => {
                      try {
                        setWishingId(mate.id);
                        await api.post('/students/birthday-wish', { recipientId: mate.id });
                        setClassBirthdays((prev) =>
                          prev.map((b) => (b.id === mate.id ? { ...b, alreadyWished: true } : b))
                        );
                      } catch {
                        // ignore
                      } finally {
                        setWishingId(null);
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.bdaySendBtnText,
                        mate.alreadyWished && { color: '#0F766E' },
                      ]}
                    >
                      {mate.alreadyWished ? 'Wished ✓' : wishingId === mate.id ? 'Sending...' : 'Send Wish'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Received Birthday Wishes Celebration Popup */}
      <Modal
        visible={showBirthdayPopup && receivedWishes.length > 0}
        transparent
        animationType="fade"
        onRequestClose={() => setShowBirthdayPopup(false)}
      >
        <View style={styles.bdayOverlay}>
          <View style={styles.bdayPopupCard}>
            <View style={styles.bdayPopupIconWrap}>
              <PartyPopper size={34} color="#F59E0B" />
            </View>
            <Text style={styles.bdayPopupTitle}>Happy Birthday, {firstName}!</Text>
            <Text style={styles.bdayPopupSub}>
              {receivedWishes.length === 1
                ? `${receivedWishes[0]?.senderName || 'A classmate'} wished you a very happy birthday!`
                : receivedWishes.length > 1
                  ? `${receivedWishes[0]?.senderName || 'A classmate'} and ${receivedWishes.length - 1
                  } other classmate${receivedWishes.length > 2 ? 's' : ''
                  } wished you a very happy birthday!`
                  : ''}
            </Text>
            <TouchableOpacity
              style={styles.bdayPopupCloseBtn}
              onPress={() => setShowBirthdayPopup(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.bdayPopupCloseText}>Thank you!</Text>
            </TouchableOpacity>
          </View>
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
  scrollContent: {
    flexGrow: 1,
  },

  // Hero Header
  heroCard: {
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    marginBottom: 16,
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
    width: '100%',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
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
    flexShrink: 0,
  },
  searchPillText: {
    flex: 1,
    flexShrink: 1,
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
    flexShrink: 0,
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
    flexShrink: 0,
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
    minWidth: 0,
    overflow: 'hidden',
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
    minWidth: 0,
    overflow: 'hidden',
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
    paddingVertical: 12,
    marginBottom: 8,
  },
  examBannerNum: {
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: '#3730A3',
  },
  examBannerText: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#312E81',
  },
  examRows: {
    gap: 0,
  },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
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
  highlightsSection: {
    marginBottom: 24,
  },
  highlightCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    minHeight: 210,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  highlightImage: {
    height: 100,
    padding: 8,
    justifyContent: 'flex-start',
  },
  highlightImageStyle: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  highlightCardBody: {
    flex: 1,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 10,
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
    maxWidth: '100%',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  highlightPillText: {
    color: '#0B1E36',
    fontSize: 8,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.35,
  },
  highlightTitle: {
    color: '#0B1E36',
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    marginBottom: 5,
  },
  highlightSub: {
    color: '#64748B',
    fontSize: 10,
    fontFamily: FontFamily.regular,
    marginBottom: 8,
  },
  highlightBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#1E2B50',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  highlightBtnText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontFamily: FontFamily.bold,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    marginBottom: 0,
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
  spotlightSection: {
    marginBottom: 8,
  },
  spotlightPromoCard: {
    height: 156,
    borderRadius: 22,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  spotlightPromoCopy: {
    width: '66%',
    paddingRight: 8,
    gap: 4,
    zIndex: 2,
  },
  spotlightArtworkCircle: {
    position: 'absolute',
    right: -24,
    top: -18,
    width: 170,
    height: 170,
    borderRadius: 85,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  spotlightArtworkImg: {
    width: '100%',
    height: '100%',
  },
  spotlightPromoKicker: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.8,
    color: 'rgba(255,255,255,0.88)',
  },
  spotlightPromoTitle: {
    fontSize: 19,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  spotlightPromoDesc: {
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    color: 'rgba(255,255,255,0.88)',
    lineHeight: 16,
    marginBottom: 6,
  },
  spotlightPromoBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
  },
  spotlightPromoBtnText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
  },
  makerSpaceSpotlightCard: {
    width: '100%',
    height: 156,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#0D806F',
    justifyContent: 'center',
  },
  makerSpaceSpotlightCopy: {
    width: '66%',
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 4,
    zIndex: 2,
  },
  makerSpaceSpotlightKicker: {
    color: '#C4FFF3',
    fontSize: 10,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.8,
  },
  makerSpaceSpotlightTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontFamily: FontFamily.bold,
  },
  makerSpaceSpotlightDesc: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    lineHeight: 16,
    marginBottom: 6,
  },
  makerSpaceExploreButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
  },
  makerSpaceExploreText: {
    color: '#0D806F',
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
  },
  makerSpaceSpotlightArtwork: {
    position: 'absolute',
    right: -38,
    top: 0,
    height: '100%',
    width: '47%',
    borderTopLeftRadius: 120,
    borderBottomLeftRadius: 120,
    overflow: 'hidden',
    backgroundColor: '#0B1E36',
  },
  leaderboardCard: {
    backgroundColor: '#FFFDF3',
    borderColor: '#FCD34D',
    borderWidth: 1,
    borderRadius: 22,
    padding: 14,
    marginBottom: 16,
  },
  leaderboardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leaderboardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  leaderboardTitle: {
    color: '#0B1E36',
    fontSize: 15,
    fontFamily: FontFamily.bold,
  },
  leaderboardSeeAll: {
    color: '#B45309',
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
  },
  leaderboardSubtitle: {
    color: '#64748B',
    fontSize: 11,
    fontFamily: FontFamily.medium,
    marginTop: 1,
  },
  leaderboardTabs: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 10,
  },
  leaderboardTab: {
    maxWidth: 150,
    borderWidth: 1,
    borderColor: '#FCD34D',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  leaderboardTabActive: {
    backgroundColor: '#1E2B50',
    borderColor: '#1E2B50',
  },
  leaderboardTabText: {
    color: '#92400E',
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
  },
  leaderboardTabTextActive: {
    color: '#FFFFFF',
  },
  leaderboardEventTitle: {
    color: '#1E2B50',
    fontSize: 12,
    fontFamily: FontFamily.bold,
    textAlign: 'center',
    marginTop: 12,
  },
  leaderboardStudents: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    gap: 6,
    marginTop: 14,
  },
  leaderboardStudent: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  leaderboardAvatarFrame: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    borderColor: '#FBBF24',
    padding: 2,
    marginBottom: 5,
    backgroundColor: '#FFFFFF',
  },
  leaderboardAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 25,
  },
  leaderboardAvatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF3C7',
  },
  leaderboardInitial: {
    color: '#92400E',
    fontSize: 18,
    fontFamily: FontFamily.bold,
  },
  leaderboardStudentName: {
    maxWidth: '100%',
    color: '#1E2B50',
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
    textAlign: 'center',
  },
  leaderboardStudentMeta: {
    maxWidth: '100%',
    color: '#64748B',
    fontSize: 9,
    fontFamily: FontFamily.regular,
    textAlign: 'center',
    marginTop: 2,
  },
  leaderboardAwardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  leaderboardAward: {
    color: '#92400E',
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontSize: 9,
    fontFamily: FontFamily.bold,
  },
  leaderboardPrize: {
    color: '#1E2B50',
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
  },
  leaderboardMore: {
    color: '#64748B',
    fontSize: 10,
    fontFamily: FontFamily.medium,
    textAlign: 'center',
    marginTop: 8,
  },
  leaderboardEmpty: {
    color: '#64748B',
    fontSize: 12,
    fontFamily: FontFamily.medium,
    textAlign: 'center',
    paddingVertical: 22,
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
    minWidth: 0,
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

  // Classmate Birthdays
  birthdayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  birthdayLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  birthdayText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: FontFamily.regular,
  },
  birthdayWishBtn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
  },
  birthdayWishBtnDone: {
    backgroundColor: 'rgba(45,212,191,0.2)',
  },
  birthdayWishBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
  },
  bdayOverlay: {
    flex: 1,
    backgroundColor: 'rgba(11,30,54,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  bdayModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
  },
  bdayModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  bdayModalTitle: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  bdayMateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 10,
  },
  bdayMateName: {
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
  },
  bdayMatePin: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 2,
  },
  bdaySendBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  bdaySendBtnDone: {
    backgroundColor: '#CCFBF1',
  },
  bdaySendBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
  },
  bdayPopupCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  bdayPopupIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 22,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  bdayPopupTitle: {
    fontSize: 20,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    textAlign: 'center',
    marginBottom: 8,
  },
  bdayPopupSub: {
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  bdayPopupCloseBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 14,
    width: '100%',
    alignItems: 'center',
  },
  bdayPopupCloseText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
  },
  lockedTileCard: {
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  lockedCardBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  lockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  lockedPillText: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  lockedSubText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  lockedTileSubText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    marginTop: 8,
  },
});
