import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'expo-router';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  Hotel,
  Bed,
  Utensils,
  ShieldCheck,
  Calendar,
  CheckCircle2,
  XCircle,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Info,
  Coffee,
  Sun,
  Moon,
  Cookie,
  Plus,
  X,
  Send,
  Phone,
} from 'lucide-react-native';
import api, { getStaticFileUrl } from '../config/api';
import SweetAlert from './SweetAlert';
import notificationService from '../services/notificationService';
import { useParentTranslation } from '../utils/parentTranslations';
import AppText from './AppText';
import { FontFamily } from '../theme/typography';

export interface StudentHostelViewProps {
  hostelData: any;
  onRefresh?: () => Promise<void> | void;
  user?: any;
}

function MealItemRow({ item }: { item: any }) {
  const [imgError, setImgError] = useState(false);
  const itemName = typeof item === 'string' ? item : item?.name || '';
  const rawImg =
    typeof item === 'object' && item !== null
      ? item.imageUrl || item.image || item.photo || null
      : null;
  const resolvedUrl = rawImg ? getStaticFileUrl(String(rawImg)) : '';

  if (resolvedUrl && !imgError) {
    return (
      <View style={styles.mealItemWithImgCard}>
        <Image
          source={{ uri: resolvedUrl }}
          style={styles.mealItemThumb}
          resizeMode="cover"
          onError={() => setImgError(true)}
        />
        <AppText style={styles.mealItemWithImgText} numberOfLines={2}>
          {itemName}
        </AppText>
      </View>
    );
  }

  return (
    <View style={styles.mealItemRow}>
      <View style={styles.mealItemBullet} />
      <AppText style={styles.mealItemText}>{itemName}</AppText>
    </View>
  );
}

export default function StudentHostelView({
  hostelData,
  onRefresh,
  user,
}: StudentHostelViewProps) {
  const { pt } = useParentTranslation();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'menu' | 'attendance' | 'leaves'>('menu');
  const [selectedMenuIndex, setSelectedMenuIndex] = useState<number>(0);
  const [showRecentAttendance, setShowRecentAttendance] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Leave Application Form State (Aligned with HMS New Request dialog)
  const [showApplyModal, setShowApplyModal] = useState<boolean>(false);
  const [showTypeDropdown, setShowTypeDropdown] = useState<boolean>(false);
  const [applyType, setApplyType] = useState<string>('Leave');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [outTime, setOutTime] = useState<string>('09:30');
  const [inTime, setInTime] = useState<string>('15:00');
  const [gatePassDateTime, setGatePassDateTime] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [submittingLeave, setSubmittingLeave] = useState<boolean>(false);
  const [pendingSubmitPayload, setPendingSubmitPayload] = useState<any | null>(null);
  const [resendingLeaveId, setResendingLeaveId] = useState<string | null>(null);
  const [qrModalState, setQrModalState] = useState<{ leave: any; mode: 'outgoing' | 'incoming' } | null>(null);
  const [calendarTarget, setCalendarTarget] = useState<'start' | 'end' | 'gatepass' | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  const [gatePassTimePart, setGatePassTimePart] = useState<string>('17:00');

  const hasAccount = Boolean(
    (hostelData?.hasHostelAccount && hostelData?.data) ||
      (hostelData?.data?.allocation?.roomNumber && hostelData?.data?.allocation?.roomNumber !== 'Not Assigned') ||
      hostelData?.allocation ||
      hostelData?.room_no
  );

  const data = hostelData?.data || hostelData || {};
  const student = data.student || {};
  const allocation = data.allocation || {};
  const leaves = Array.isArray(data.leaves) ? data.leaves : [];
  const complaints = Array.isArray(data.complaints) ? data.complaints : [];
  const leaveApplicationTypes: string[] = useMemo(() => {
    const raw = data.leaveApplicationTypes;
    if (Array.isArray(raw) && raw.length > 0) {
      const cleaned = raw
        .map((t: any) => {
          const s = String(t || '').trim();
          return s.toLowerCase() === 'permission' ? 'Outing' : s;
        })
        .filter(Boolean);
      const unique = Array.from(new Set(cleaned));
      if (unique.length > 0) return unique;
    }
    return ['Leave', 'Outing', 'Stay in Hostel'];
  }, [data.leaveApplicationTypes]);
  const attendance = data.attendance || { stats: {}, recentRecords: [] };
  const menus = Array.isArray(data.menus) ? data.menus : [];

  useEffect(() => {
    if (leaves.length > 0) {
      notificationService.checkHostelLeaveStatusAlerts(leaves, true).catch(() => {});
    }
  }, [leaves]);

  // Helper to compare calendar days in local and UTC formats
  const getLocalDateYMD = (d = new Date()) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const isSameCalendarDay = (dateInput: any, targetDate = new Date()) => {
    if (!dateInput) return false;
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return false;
    const targetLocalYMD = getLocalDateYMD(targetDate);
    const dLocalYMD = getLocalDateYMD(d);
    const dUtcYMD = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    return dLocalYMD === targetLocalYMD || dUtcYMD === targetLocalYMD;
  };

  // Resolve today's menu
  const todayMenu = useMemo(() => {
    if (data.todayMenu && isSameCalendarDay(data.todayMenu.date)) {
      return data.todayMenu;
    }
    if (!menus || menus.length === 0) return null;
    const matchToday = menus.find((m: any) => isSameCalendarDay(m.date));
    return matchToday || null;
  }, [data.todayMenu, menus]);

  // Filter out any past/old dates - keep today and upcoming menus
  const activeMenus = useMemo(() => {
    const sourceMenus = menus && menus.length > 0 ? menus : todayMenu ? [todayMenu] : [];
    if (sourceMenus.length === 0) return [];
    const todayLocalYMD = getLocalDateYMD(new Date());

    return sourceMenus
      .filter((m: any) => {
        if (!m?.date) return false;
        const d = new Date(m.date);
        if (isNaN(d.getTime())) return false;
        const dLocalYMD = getLocalDateYMD(d);
        const dUtcYMD = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
        return dLocalYMD >= todayLocalYMD || dUtcYMD >= todayLocalYMD;
      })
      .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [menus, todayMenu]);

  const hasMealsUpdated = (menuObj: any) => {
    if (!menuObj || !menuObj.meals) return false;
    const m = menuObj.meals;
    return Boolean(
      (m.breakfast && m.breakfast.length > 0) ||
        (m.lunch && m.lunch.length > 0) ||
        (m.snacks && m.snacks.length > 0) ||
        (m.dinner && m.dinner.length > 0)
    );
  };

  // Auto-select today's menu tab if present in activeMenus
  useEffect(() => {
    if (activeMenus.length > 0) {
      const todayIdx = activeMenus.findIndex((m: any) => isSameCalendarDay(m.date));
      if (todayIdx >= 0) {
        setSelectedMenuIndex(todayIdx);
      } else {
        setSelectedMenuIndex(0);
      }
    }
  }, [activeMenus]);

  const handleManualRefresh = async () => {
    if (!onRefresh) return;
    try {
      setRefreshing(true);
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const formatDateDDMMYYYY = (d = new Date()) => {
    const day = String(d.getDate()).padStart(2, '0');
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const y = d.getFullYear();
    return `${day}-${m}-${y}`;
  };

  const parseInputDateToISO = (val: string): string | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    // Support dd-mm-yyyy or dd/mm/yyyy
    const dmy = trimmed.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
    }
    // Support yyyy-mm-dd
    const ymd = trimmed.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
    if (ymd) {
      return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
    }
    return null;
  };

  const parseGatePassInputToISO = (val: string): string | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const parts = trimmed.split(/\s+/);
    const isoDate = parseInputDateToISO(parts[0]);
    if (!isoDate) return null;
    const timePart = parts.slice(1).join(' ').trim();
    if (!timePart) return `${isoDate}T16:30:00`;
    return `${isoDate} ${timePart}`;
  };

  const calculatedDays = useMemo(() => {
    const sIso = parseInputDateToISO(startDate);
    const eIso = parseInputDateToISO(endDate);
    if (!sIso || !eIso) return 1;
    const s = new Date(sIso);
    const e = new Date(eIso);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  }, [startDate, endDate]);

  const handleOpenApplyModal = (defaultType?: string) => {
    setApplyType(defaultType || leaveApplicationTypes[0] || 'Leave');
    setShowTypeDropdown(false);
    setStartDate('');
    setEndDate('');
    setOutTime('09:30');
    setInTime('15:00');
    setGatePassDateTime('');
    setReason('');
    setCalendarTarget(null);
    setShowApplyModal(true);
  };

  const openCalendarFor = (target: 'start' | 'end' | 'gatepass') => {
    const rawVal = target === 'start' ? startDate : target === 'end' ? endDate : gatePassDateTime.split(/\s+/)[0] || '';
    const iso = parseInputDateToISO(rawVal);
    const baseDate = iso ? new Date(iso) : new Date();
    setCalendarMonth(isNaN(baseDate.getTime()) ? new Date() : new Date(baseDate.getFullYear(), baseDate.getMonth(), 1));
    setCalendarTarget(target);
  };

  const handleSelectCalendarDate = (day: number) => {
    const picked = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), day);
    const formatted = formatDateDDMMYYYY(picked);
    if (calendarTarget === 'start') {
      setStartDate(formatted);
    } else if (calendarTarget === 'end') {
      setEndDate(formatted);
    } else if (calendarTarget === 'gatepass') {
      setGatePassDateTime(`${formatted} ${gatePassTimePart}`);
    }
    setCalendarTarget(null);
  };

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push({ day: null });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d });
    return cells;
  }, [calendarMonth]);

  const resolvedOtpMobile = String(
    student.parentPhone ||
    student.motherPhone ||
    user?.parent_mobile1 ||
    user?.parent_mobile2 ||
    ''
  ).trim();

  const handleSubmitLeave = async () => {
    const startIso = parseInputDateToISO(startDate);
    if (!startIso) {
      SweetAlert.warning(pt('Date Required'), pt('Please enter a valid date in dd-mm-yyyy format.'));
      return;
    }
    let endIso = startIso;
    if (applyType === 'Leave') {
      const parsedEnd = parseInputDateToISO(endDate);
      if (!parsedEnd) {
        SweetAlert.warning(pt('End Date Required'), pt('Please enter a valid End Date in dd-mm-yyyy format.'));
        return;
      }
      endIso = parsedEnd;
    }
    const isOutingType = applyType === 'Outing' || applyType === 'Permission';
    if (isOutingType && (!outTime.trim() || !inTime.trim())) {
      SweetAlert.warning(pt('Timings Required'), pt('Please enter both Out Time and In Time (e.g. 09:30 and 15:00).'));
      return;
    }
    if (!reason.trim()) {
      SweetAlert.warning(pt('Reason Required'), pt('Please enter your reason for the request.'));
      return;
    }

    const payload: any = {
      applicationType: applyType,
      reason: reason.trim().slice(0, 100),
      parentPhone: resolvedOtpMobile,
    };

    if (applyType === 'Leave') {
      payload.startDate = startIso;
      payload.endDate = endIso;
      const parsedGatePass = parseGatePassInputToISO(gatePassDateTime);
      if (parsedGatePass) {
        payload.gatePassDateTime = parsedGatePass;
      }
      payload.numberOfDays = calculatedDays;
    } else if (isOutingType) {
      payload.permissionDate = startIso;
      payload.startDate = startIso;
      payload.endDate = startIso;
      payload.outTime = outTime.trim();
      payload.inTime = inTime.trim();
      payload.numberOfDays = 1;
    } else {
      payload.stayDate = startIso;
      payload.startDate = startIso;
      payload.endDate = startIso;
      payload.numberOfDays = 1;
    }

    setPendingSubmitPayload(payload);
  };

  const executeConfirmSubmitLeave = async () => {
    if (!pendingSubmitPayload) return;
    try {
      setSubmittingLeave(true);
      const res = await api.post('/hostel/apply-leave', pendingSubmitPayload);
      if (res.data && res.data.success) {
        setPendingSubmitPayload(null);
        setShowApplyModal(false);
        SweetAlert.success(
          pt('Request Submitted'),
          `${pt('Your')} ${pt(pendingSubmitPayload.applicationType)} ${pt('request has been submitted successfully and is pending approval.')}`
        );
        if (onRefresh) {
          await onRefresh();
        }
      } else {
        SweetAlert.error(
          pt('Submission Failed'),
          res.data?.message || pt('Unable to submit leave request.')
        );
      }
    } catch (err: any) {
      SweetAlert.error(
        pt('Submission Error'),
        err.response?.data?.message || pt('Failed to submit leave application. Please check your connection and try again.')
      );
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleResendOtp = async (leaveId: string) => {
    try {
      setResendingLeaveId(leaveId);
      const res = await api.post('/hostel/resend-otp', { leaveId });
      if (res.data?.success) {
        SweetAlert.success('OTP Sent', res.data.message || 'OTP resent to parent mobile.');
        if (onRefresh) await onRefresh();
      } else {
        SweetAlert.warning('Resend OTP', res.data?.message || 'Unable to resend OTP.');
      }
    } catch (err: any) {
      SweetAlert.warning(
        'Resend OTP',
        err.response?.data?.message || 'Please wait 5 minutes after submission before resending OTP.'
      );
    } finally {
      setResendingLeaveId(null);
    }
  };

  const formatDate = (dateStr: any) => {
    if (!dateStr) return 'N/A';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return String(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return String(dateStr);
    }
  };

  const formatDateTime = (dateStr: any) => {
    if (!dateStr) return 'N/A';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return String(dateStr);
      return d.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return String(dateStr);
    }
  };

  // Helper for rendering meal list inside cards
  const renderMealList = (mealItems: any[]) => {
    if (!mealItems || mealItems.length === 0) {
      return (
        <View style={styles.notUpdatedBox}>
          <AppText style={styles.notUpdatedText}>{pt('Not Updated')}</AppText>
        </View>
      );
    }
    return (
      <View style={styles.mealItemsContainer}>
        {mealItems.map((item, idx) => (
          <MealItemRow key={item?._id || item?.name || idx} item={item} />
        ))}
      </View>
    );
  };

  // 1. Empty State if no hostel account found
  if (!hasAccount) {
    return (
      <View style={styles.container}>
        <View style={styles.emptyContainerCard}>
          <View style={styles.emptyIconCircle}>
            <Hotel size={36} color="#0F766E" />
          </View>
          <AppText style={styles.emptyTitle}>{pt('No Hostel Account Found')}</AppText>
          <AppText style={styles.emptyDescription}>
            {pt('There is no active hostel registration or room allocation linked to student ID')}{' '}
            <AppText style={styles.boldText}>
              {student.admissionNumber || user?.admission_number || user?.roll_number || 'N/A'}
            </AppText>
            {pt('. If you recently enrolled or applied for accommodation, your registration may still be under processing by the hostel administration.')}
          </AppText>

          <View style={styles.supportDeskBox}>
            <View style={styles.supportDeskHeader}>
              <Info size={16} color="#0F766E" />
              <AppText style={styles.supportDeskTitle}>{pt('Hostel Warden & Support Desk')}</AppText>
            </View>
            <AppText style={styles.supportDeskText}>
              {pt('For hostel admissions, room vacancy inquiries, or allocation status, please visit the Campus Hostel Office or contact your department coordinator.')}
            </AppText>
          </View>
        </View>
      </View>
    );
  }

  const isActiveStatus = Boolean(allocation.isActive);
  const hostelName = allocation.hostelName || data.hostel_name || pt('Campus Hostel');
  const hostelId = allocation.hostelId || student.hostelId || 'N/A';

  const rawRoom = String(allocation.roomNumber || data.room_no || '').trim();
  const displayRoomNumber = rawRoom
    ? rawRoom.replace(/^room\s*[-:#]?\s*/i, '').trim() || rawRoom
    : '—';

  const rawBed = String(allocation.bedNumber || '').trim();
  let displayBedNumber = rawBed
    ? rawBed.replace(/^bed\s*[-:#]?\s*/i, '').trim() || rawBed
    : '—';
  if (rawRoom && displayBedNumber !== '—') {
    const escapedRoom = displayRoomNumber.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const withoutRoomPrefix = displayBedNumber
      .replace(new RegExp(`^${escapedRoom}\\s*[-/|_:]\\s*`, 'i'), '')
      .trim();
    if (withoutRoomPrefix) {
      displayBedNumber = withoutRoomPrefix;
    }
  }

  const SHOW_LEAVES_SECTION = true;

  const tabList: Array<{
    id: 'menu' | 'attendance' | 'leaves';
    label: string;
    icon: any;
    badge?: string;
    badgeType?: 'success' | 'warning';
  }> = [
    {
      id: 'menu',
      label: pt('Menu'),
      icon: Utensils,
    },
    {
      id: 'attendance',
      label: pt('Attendance'),
      icon: Calendar,
    },
    ...(SHOW_LEAVES_SECTION
      ? [
          {
            id: 'leaves' as const,
            label: pt('Leaves'),
            icon: ShieldCheck,
            badge: leaves.length ? String(leaves.length) : undefined,
          },
        ]
      : []),
  ];

  const currentMenu = activeMenus[selectedMenuIndex] || activeMenus[0] || todayMenu;
  const currentMeals = currentMenu?.meals || {};
  const recentRecords = Array.isArray(attendance.recentRecords) ? attendance.recentRecords : [];
  const latestAtt = recentRecords[0] || null;

  const formatMealNames = (items: any[]): string => {
    if (!Array.isArray(items) || items.length === 0) return pt('Not Updated');
    return items
      .map((item) => (typeof item === 'string' ? item : item?.name || ''))
      .filter(Boolean)
      .join(', ');
  };

  return (
    <View style={styles.container}>
      {/* 1. DARK NAVY ROOM & BED HERO CARD */}
      <View style={styles.hRoomCard}>
        <View style={styles.hHeroTopRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <AppText style={styles.hHeroTitle} numberOfLines={1}>
              {hostelName}
            </AppText>
            {allocation.hostelCode ? (
              <AppText style={styles.hRoomSub} numberOfLines={1}>
                {allocation.hostelCode}
              </AppText>
            ) : null}
          </View>
          <View style={styles.hCategoryPill}>
            <AppText style={styles.hCategoryPillText} numberOfLines={1}>
              {allocation.categoryName || pt('Standard')}
            </AppText>
          </View>
        </View>

        <View style={styles.hHeroTilesRow}>
          <View style={styles.hRoomTile}>
            <AppText style={styles.hRoomLabel}>{pt('Room')}</AppText>
            <AppText style={styles.hRoomNumber} numberOfLines={1} adjustsFontSizeToFit>
              {displayRoomNumber}
            </AppText>
          </View>

          <View style={styles.hBedBox}>
            <AppText style={styles.hBedLabel}>{pt('Bed')}</AppText>
            <AppText style={styles.hBedNum} numberOfLines={1} adjustsFontSizeToFit>
              {displayBedNumber}
            </AppText>
          </View>
        </View>
      </View>

      <View style={styles.hCard}>
        <View style={styles.hCardHeader}>
          <View style={styles.hCardTitleGroup}>
            <View style={styles.hTealBar} />
            <AppText style={styles.hCardTitle}>{pt('My hostel complaints')}</AppText>
          </View>
          <TouchableOpacity
            style={styles.hHeaderActionPill}
            onPress={() => router.push('/student-module/my-tickets' as any)}
            activeOpacity={0.75}
          >
            <AppText style={styles.hLinkTeal}>{pt('Report issue')}</AppText>
          </TouchableOpacity>
        </View>
        {complaints.length === 0 ? (
          <AppText style={styles.hEmptyNote}>{pt('No hostel complaints have been submitted.')}</AppText>
        ) : (
          complaints.slice(0, 5).map((complaint: any, index: number) => {
            const status = String(complaint.currentStatus || 'Open');
            const statusLower = status.toLowerCase();
            const isResolved = ['resolved', 'closed', 'completed'].some((s) => statusLower.includes(s));
            const isInProgress = statusLower.includes('progress');
            const statusColor = isResolved ? '#0F766E' : isInProgress ? '#1D4ED8' : '#C2410C';
            const statusBg = isResolved ? '#E6FBF6' : isInProgress ? '#EFF6FF' : '#FFF7ED';
            return (
              <View
                key={String(complaint.id || index)}
                style={[styles.hostelComplaintRow, index === Math.min(complaints.length, 5) - 1 && styles.hostelComplaintRowLast]}
              >
                <View style={styles.hostelComplaintCopy}>
                  <AppText style={styles.hostelComplaintTitle}>
                    {complaint.category || pt('General')}{complaint.subCategory ? ` · ${complaint.subCategory}` : ''}
                  </AppText>
                  <AppText style={styles.hostelComplaintDescription} numberOfLines={2}>
                    {complaint.description || pt('No description provided')}
                  </AppText>
                  {complaint.createdAt ? (
                    <AppText style={styles.hostelComplaintDate}>{formatDate(complaint.createdAt)}</AppText>
                  ) : null}
                </View>
                <View style={[styles.hostelComplaintStatusPill, { backgroundColor: statusBg }]}>
                  <AppText style={[styles.hostelComplaintStatus, { color: statusColor }]}>{pt(status)}</AppText>
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* 2. HOSTEL ATTENDANCE CARD */}
      <View style={styles.hCard}>
        <View style={styles.hCardHeader}>
          <View style={styles.hCardTitleGroup}>
            <View style={styles.hTealBar} />
            <AppText style={styles.hCardTitle}>{pt('Hostel attendance')}</AppText>
          </View>
          <View style={styles.hHeaderBadge}>
            <AppText style={styles.hCardRightTeal}>
              {attendance.stats?.totalDays ? `${attendance.stats.totalDays} ${pt('days')}` : pt('Roll call')}
            </AppText>
          </View>
        </View>

        <View style={styles.hSessionRow}>
          {[
            {
              key: 'morning',
              label: pt('Morning'),
              count: attendance.stats?.morningPresent ?? 0,
              presentToday: latestAtt ? Boolean(latestAtt.morning) : null,
            },
            {
              key: 'evening',
              label: pt('Evening'),
              count: attendance.stats?.eveningPresent ?? 0,
              presentToday: latestAtt ? Boolean(latestAtt.evening) : null,
            },
            {
              key: 'night',
              label: pt('Night'),
              count: attendance.stats?.nightPresent ?? 0,
              presentToday: latestAtt ? Boolean(latestAtt.night) : null,
            },
          ].map((sess) => {
            const isPresent = sess.presentToday === true;
            return (
              <View
                key={sess.key}
                style={[
                  styles.hSessionTile,
                  isPresent ? styles.hSessionTileMint : styles.hSessionTileNeutral,
                ]}
              >
                <AppText style={styles.hSessionTitle}>{sess.label}</AppText>
                <AppText style={styles.hSessionCount}>
                  {sess.count} {pt('days')}
                </AppText>
                <AppText
                  style={[
                    styles.hSessionStatus,
                    { color: isPresent ? '#0F766E' : '#64748B' },
                  ]}
                >
                  {sess.presentToday === null
                    ? pt('Recorded')
                    : isPresent
                    ? `✓ ${pt('Present')}`
                    : pt('Absent')}
                </AppText>
              </View>
            );
          })}
        </View>

        {recentRecords.length > 0 && (
          <>
            <TouchableOpacity
              onPress={() => setShowRecentAttendance((prev) => !prev)}
              activeOpacity={0.75}
              style={{ marginTop: 12 }}
            >
              <AppText style={styles.hLinkTeal}>
                {showRecentAttendance ? pt('Hide recent days') : pt('Show last 7 days')}
              </AppText>
            </TouchableOpacity>

            {showRecentAttendance && (
              <View style={{ marginTop: 12, gap: 8 }}>
                {recentRecords.slice(0, 7).map((att: any) => (
                  <View key={att.id || att._id || att.date} style={styles.hRecentRow}>
                    <AppText style={styles.hRecentDate}>{formatDate(att.date)}</AppText>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {[
                        { l: 'M', ok: Boolean(att.morning) },
                        { l: 'E', ok: Boolean(att.evening) },
                        { l: 'N', ok: Boolean(att.night) },
                      ].map((s) => (
                        <View
                          key={s.l}
                          style={[
                            styles.hMiniDotPill,
                            { backgroundColor: s.ok ? '#E6FBF6' : '#F1F5F9' },
                          ]}
                        >
                          <AppText
                            style={[
                              styles.hMiniDotText,
                              { color: s.ok ? '#0F766E' : '#94A3B8' },
                            ]}
                          >
                            {s.l}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </View>

      {/* 3. TODAY'S MESS MENU CARD */}
      <View style={styles.hCard}>
        <View style={styles.hCardHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <View style={styles.hTealBar} />
            <AppText style={styles.hCardTitle}>{pt("Today's mess menu")}</AppText>
          </View>
          {activeMenus.length > 1 && (
            <View style={styles.dayNavArrows}>
              <TouchableOpacity
                style={[styles.dayNavBtn, selectedMenuIndex <= 0 && styles.dayNavBtnDisabled]}
                disabled={selectedMenuIndex <= 0}
                onPress={() => setSelectedMenuIndex((prev) => Math.max(0, prev - 1))}
              >
                <ChevronLeft size={15} color={selectedMenuIndex <= 0 ? '#CBD5E1' : '#0F766E'} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.dayNavBtn,
                  selectedMenuIndex >= activeMenus.length - 1 && styles.dayNavBtnDisabled,
                ]}
                disabled={selectedMenuIndex >= activeMenus.length - 1}
                onPress={() =>
                  setSelectedMenuIndex((prev) => Math.min(activeMenus.length - 1, prev + 1))
                }
              >
                <ChevronRight
                  size={15}
                  color={selectedMenuIndex >= activeMenus.length - 1 ? '#CBD5E1' : '#0F766E'}
                />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {activeMenus.length === 0 ? (
          <AppText style={styles.hEmptyNote}>
            {pt('Mess schedule has not been updated yet.')}
          </AppText>
        ) : (
          <View>
            {[
              { key: 'breakfast', label: pt('Breakfast'), items: currentMeals.breakfast, warm: false },
              { key: 'lunch', label: pt('Lunch'), items: currentMeals.lunch, warm: false },
              { key: 'snacks', label: pt('Snacks'), items: currentMeals.snacks, warm: false },
              { key: 'dinner', label: pt('Dinner'), items: currentMeals.dinner, warm: true },
            ].map((meal, idx, arr) => (
              <View
                key={meal.key}
                style={[styles.hMealRow, idx < arr.length - 1 && styles.hRowDivider]}
              >
                <View
                  style={[
                    styles.hMealBadge,
                    meal.warm ? styles.hMealBadgeWarm : styles.hMealBadgeNeutral,
                  ]}
                >
                  <AppText
                    style={[
                      styles.hMealBadgeTitle,
                      meal.warm && { color: '#C2410C' },
                    ]}
                  >
                    {meal.label}
                  </AppText>
                </View>
                <AppText style={styles.hMealItemsText} numberOfLines={2}>
                  {formatMealNames(meal.items)}
                </AppText>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* 4. REQUEST PERMISSION CARD */}
      <TouchableOpacity
        style={styles.hRequestCard}
        onPress={() => handleOpenApplyModal('Leave')}
        activeOpacity={0.85}
      >
        <View style={styles.hRequestIconBox}>
          <Plus size={20} color="#2DD4BF" />
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={styles.hRequestTitle}>{pt('Request permission')}</AppText>
          <AppText style={styles.hRequestSub} numberOfLines={2}>
            {pt('Outpass for the day, or leave for overnight stays')}
          </AppText>
        </View>
        <View style={styles.hRequestNewPill}>
          <AppText style={styles.hRequestNewText}>{pt('New')}</AppText>
        </View>
      </TouchableOpacity>

      {/* 5. MY REQUESTS CARD */}
      <View style={styles.hCard}>
        <View style={styles.hCardHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.hTealBar} />
            <AppText style={styles.hCardTitle}>{pt('My requests')}</AppText>
          </View>
        </View>

        {leaves.length === 0 ? (
          <AppText style={styles.hEmptyNote}>
            {pt('No leave or outing applications submitted yet.')}
          </AppText>
        ) : (
          <View>
            {leaves.map((l: any, idx: number) => {
              const statusStr = (l.status || '').toLowerCase();
              const isApproved = statusStr === 'approved' || statusStr === 'principal approved';
              const isRejected = statusStr.includes('rejected') || statusStr === 'expired';
              const isPendingOtp = statusStr === 'pending otp verification';
              const typeStr = l.applicationType || 'Leave';
              const isPermission = typeStr === 'Permission' || typeStr === 'Outing';
              const displayType = typeStr === 'Permission' ? 'OUTING' : String(typeStr).toUpperCase();
              const isStay = typeStr === 'Stay in Hostel';
              const leaveKey = String(l.id || l._id);

              const qrAvailableFromMs = l.qrAvailableFrom ? new Date(l.qrAvailableFrom).getTime() : 0;
              const isQrWindowOpen = !qrAvailableFromMs || Date.now() >= qrAvailableFromMs;

              const dateRangeText = isPermission
                ? `${formatDate(l.permissionDate || l.startDate)}${
                    l.outTime || l.inTime ? ` • ${l.outTime || '--'} to ${l.inTime || '--'}` : ''
                  }`
                : isStay
                ? `${formatDate(l.stayDate || l.startDate)}`
                : `${formatDate(l.startDate)} to ${formatDate(l.endDate)}`;

              return (
                <View
                  key={leaveKey}
                  style={[styles.hMyReqRow, idx < leaves.length - 1 && styles.hRowDivider]}
                >
                  <View style={styles.hMyReqTop}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <AppText style={styles.hMyReqType}>{displayType}</AppText>
                      <AppText style={styles.hMyReqDate}>{dateRangeText}</AppText>
                      {l.reason ? (
                        <AppText style={styles.hMyReqReason} numberOfLines={2}>
                          {l.reason}
                        </AppText>
                      ) : null}
                    </View>
                    <View
                      style={[
                        styles.hMyReqPill,
                        {
                          backgroundColor: isApproved
                            ? '#E6FBF6'
                            : isRejected
                            ? '#FEE2E2'
                            : '#FFF7ED',
                        },
                      ]}
                    >
                      <AppText
                        style={[
                          styles.hMyReqPillText,
                          {
                            color: isApproved ? '#0F766E' : isRejected ? '#DC2626' : '#C2410C',
                          },
                        ]}
                      >
                        {(l.status ? pt(l.status) : pt('Pending')).toUpperCase()}
                      </AppText>
                    </View>
                  </View>

                  {isPendingOtp && (
                    <View style={styles.leaveActionBar}>
                      <AppText style={styles.leaveActionHint}>Parent OTP verification pending</AppText>
                      <TouchableOpacity
                        style={styles.resendOtpBtn}
                        onPress={() => handleResendOtp(leaveKey)}
                        disabled={resendingLeaveId === leaveKey}
                        activeOpacity={0.8}
                      >
                        <RotateCw size={12} color="#0F766E" />
                        <AppText style={styles.resendOtpBtnText}>
                          {resendingLeaveId === leaveKey ? 'Sending...' : 'Resend OTP'}
                        </AppText>
                      </TouchableOpacity>
                    </View>
                  )}

                  {isApproved && !isStay && l.qrCodeDataUrl && (
                    <View style={styles.leaveActionBar}>
                      <AppText style={styles.leaveActionHint}>
                        {isQrWindowOpen
                          ? `Scans: ${l.visitCount || 0}/${l.maxVisits || 2}`
                          : `QR opens ${formatDateTime(l.qrAvailableFrom)}`}
                      </AppText>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {isQrWindowOpen && (
                          <TouchableOpacity
                            style={styles.qrActionBtn}
                            onPress={() => setQrModalState({ leave: l, mode: 'outgoing' })}
                            activeOpacity={0.8}
                          >
                            <ShieldCheck size={13} color="#FFFFFF" />
                            <AppText style={styles.qrActionBtnText}>Gate Pass QR</AppText>
                          </TouchableOpacity>
                        )}
                        {l.incomingQrGenerated && l.incomingQrDataUrl && (
                          <TouchableOpacity
                            style={styles.incomingQrBtn}
                            onPress={() => setQrModalState({ leave: l, mode: 'incoming' })}
                            activeOpacity={0.8}
                          >
                            <AppText style={styles.incomingQrBtnText}>Return QR</AppText>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* New Request Dialog Box (Aligned with HMS) */}
      <Modal
        visible={showApplyModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!submittingLeave) setShowApplyModal(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContainer}>
            {/* Dialog Header */}
            <View style={styles.modalHeader}>
              <AppText style={styles.modalTitle}>{pt('New Request')}</AppText>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setShowApplyModal(false)}
                disabled={submittingLeave}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalBodyScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 12 }}
            >
              {/* 1. Application Type Dropdown */}
              <AppText style={styles.formFieldLabel}>{pt('Application Type')}</AppText>
              <TouchableOpacity
                style={[styles.dropdownTrigger, showTypeDropdown && styles.dropdownTriggerActive]}
                onPress={() => setShowTypeDropdown(true)}
                activeOpacity={0.8}
              >
                <AppText style={styles.dropdownTriggerText}>{pt(applyType)}</AppText>
                <ChevronDown size={18} color="#475569" />
              </TouchableOpacity>

              {/* 2. Date & Time Inputs */}
              {applyType === 'Leave' ? (
                <>
                  <AppText style={styles.formFieldLabel}>{pt('Start Date')}</AppText>
                  <View style={styles.inputWithIconBox}>
                    <TextInput
                      style={styles.inputInsideBox}
                      placeholder="dd-mm-yyyy"
                      placeholderTextColor="#64748B"
                      value={startDate}
                      onChangeText={setStartDate}
                    />
                    <TouchableOpacity
                      onPress={() => openCalendarFor('start')}
                      hitSlop={10}
                    >
                      <Calendar size={18} color="#0F766E" />
                    </TouchableOpacity>
                  </View>

                  <AppText style={styles.formFieldLabel}>{pt('End Date')}</AppText>
                  <View style={styles.inputWithIconBox}>
                    <TextInput
                      style={styles.inputInsideBox}
                      placeholder="dd-mm-yyyy"
                      placeholderTextColor="#64748B"
                      value={endDate}
                      onChangeText={setEndDate}
                    />
                    <TouchableOpacity
                      onPress={() => openCalendarFor('end')}
                      hitSlop={10}
                    >
                      <Calendar size={18} color="#0F766E" />
                    </TouchableOpacity>
                  </View>

                  <AppText style={styles.formFieldLabel}>{pt('Gate Pass Date and Time (Optional)')}</AppText>
                  <AppText style={styles.fieldHelperNote}>
                    {pt('Optional • Time must be after 4:30 PM for future dates.')}
                  </AppText>
                  <View style={styles.inputWithIconBox}>
                    <TextInput
                      style={styles.inputInsideBox}
                      placeholder="dd-mm-yyyy --:--"
                      placeholderTextColor="#64748B"
                      value={gatePassDateTime}
                      onChangeText={setGatePassDateTime}
                    />
                    <TouchableOpacity
                      onPress={() => openCalendarFor('gatepass')}
                      hitSlop={10}
                    >
                      <Calendar size={18} color="#0F766E" />
                    </TouchableOpacity>
                  </View>
                </>
              ) : applyType === 'Permission' || applyType === 'Outing' ? (
                <>
                  <AppText style={styles.formFieldLabel}>{pt('Outing Date')}</AppText>
                  <View style={styles.inputWithIconBox}>
                    <TextInput
                      style={styles.inputInsideBox}
                      placeholder="dd-mm-yyyy"
                      placeholderTextColor="#64748B"
                      value={startDate}
                      onChangeText={setStartDate}
                    />
                    <TouchableOpacity
                      onPress={() => openCalendarFor('start')}
                      hitSlop={10}
                    >
                      <Calendar size={18} color="#0F766E" />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.formRow}>
                    <View style={{ flex: 1 }}>
                      <AppText style={styles.formFieldLabel}>{pt('Out Time')}</AppText>
                      <TextInput
                        style={styles.formInput}
                        placeholder="09:30"
                        placeholderTextColor="#94A3B8"
                        value={outTime}
                        onChangeText={setOutTime}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={styles.formFieldLabel}>{pt('In Time')}</AppText>
                      <TextInput
                        style={styles.formInput}
                        placeholder="15:00"
                        placeholderTextColor="#94A3B8"
                        value={inTime}
                        onChangeText={setInTime}
                      />
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <AppText style={styles.formFieldLabel}>{pt('Stay Date')}</AppText>
                  <View style={styles.inputWithIconBox}>
                    <TextInput
                      style={styles.inputInsideBox}
                      placeholder="dd-mm-yyyy"
                      placeholderTextColor="#64748B"
                      value={startDate}
                      onChangeText={setStartDate}
                    />
                    <TouchableOpacity
                      onPress={() => openCalendarFor('start')}
                      hitSlop={10}
                    >
                      <Calendar size={18} color="#0F766E" />
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* 3. Reason */}
              <AppText style={styles.formFieldLabel}>{pt('Reason')}</AppText>
              <TextInput
                style={[styles.formInput, styles.formTextArea]}
                placeholder={pt('Enter your reason for leave (max 100 characters)')}
                placeholderTextColor="#94A3B8"
                value={reason}
                onChangeText={setReason}
                maxLength={100}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
              <View style={styles.reasonFooterRow}>
                <AppText style={styles.reasonHelperText}>{pt('Keep it brief and specific')}</AppText>
                <AppText style={styles.reasonCounterText}>{reason.length}/100</AppText>
              </View>
            </ScrollView>

            {/* Right-aligned Dialog Footer Actions */}
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, submittingLeave && { opacity: 0.7 }]}
                onPress={handleSubmitLeave}
                disabled={submittingLeave}
                activeOpacity={0.85}
              >
                {submittingLeave ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : null}
                <AppText style={styles.modalSubmitBtnText}>
                  {submittingLeave ? pt('Submitting...') : pt('Submit Request')}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowApplyModal(false)}
                disabled={submittingLeave}
              >
                <AppText style={styles.modalCancelBtnText}>{pt('Cancel')}</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Application Type Floating Dropdown Modal */}
      <Modal
        visible={showTypeDropdown}
        transparent
        animationType="fade"
        onRequestClose={() => setShowTypeDropdown(false)}
      >
        <TouchableOpacity
          style={styles.dropdownOverlay}
          activeOpacity={1}
          onPress={() => setShowTypeDropdown(false)}
        >
          <View style={styles.dropdownModalCard}>
            <View style={styles.dropdownModalHeader}>
              <AppText style={styles.dropdownModalTitle}>{pt('Select Application Type')}</AppText>
              <TouchableOpacity onPress={() => setShowTypeDropdown(false)} hitSlop={10}>
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
            {leaveApplicationTypes.map((typeOption, idx) => {
              const active = applyType === typeOption;
              return (
                <TouchableOpacity
                  key={typeOption}
                  style={[
                    styles.dropdownOption,
                    active && styles.dropdownOptionActive,
                    idx === leaveApplicationTypes.length - 1 && { borderBottomWidth: 0 },
                  ]}
                  onPress={() => {
                    setApplyType(typeOption);
                    setShowTypeDropdown(false);
                  }}
                  activeOpacity={0.75}
                >
                  <AppText style={[styles.dropdownOptionText, active && styles.dropdownOptionTextActive]}>
                    {pt(typeOption)}
                  </AppText>
                  {active ? <CheckCircle2 size={18} color="#0F766E" /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* OTP Mobile Confirmation Modal */}
      <Modal
        visible={pendingSubmitPayload !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!submittingLeave) setPendingSubmitPayload(null);
        }}
      >
        <View style={styles.otpConfirmOverlay}>
          <View style={styles.otpConfirmCard}>
            <View style={styles.otpConfirmHeader}>
              <View style={styles.otpConfirmIconBox}>
                <Phone size={20} color="#0F766E" />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={styles.otpConfirmTitle}>{pt('Confirm OTP Mobile Number')}</AppText>
                <AppText style={styles.otpConfirmSub}>
                  {pt('Parent verification OTP will be sent to this mobile number')}
                </AppText>
              </View>
            </View>

            <View style={styles.otpPhoneBanner}>
              <AppText style={styles.otpPhoneLabel}>{pt('Parent Mobile Number')}</AppText>
              <AppText style={styles.otpPhoneValue}>
                {resolvedOtpMobile || pt('No parent mobile number on file')}
              </AppText>
            </View>

            {pendingSubmitPayload ? (
              <View style={styles.otpSummaryBox}>
                <AppText style={styles.otpSummaryLine}>
                  <AppText style={styles.otpSummaryKey}>{pt('Type')}: </AppText>
                  {pt(pendingSubmitPayload.applicationType)}
                </AppText>
                <AppText style={styles.otpSummaryLine}>
                  <AppText style={styles.otpSummaryKey}>{pt('Dates')}: </AppText>
                  {pendingSubmitPayload.startDate === pendingSubmitPayload.endDate
                    ? pendingSubmitPayload.startDate
                    : `${pendingSubmitPayload.startDate} to ${pendingSubmitPayload.endDate}`}
                </AppText>
                <AppText style={styles.otpSummaryLine} numberOfLines={2}>
                  <AppText style={styles.otpSummaryKey}>{pt('Reason')}: </AppText>
                  {pendingSubmitPayload.reason}
                </AppText>
              </View>
            ) : null}

            <View style={styles.otpConfirmActions}>
              <TouchableOpacity
                style={[styles.otpConfirmPrimaryBtn, submittingLeave && { opacity: 0.7 }]}
                onPress={executeConfirmSubmitLeave}
                disabled={submittingLeave}
                activeOpacity={0.85}
              >
                {submittingLeave ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
                <AppText style={styles.otpConfirmPrimaryText}>
                  {submittingLeave ? pt('Submitting...') : pt('Confirm & Submit')}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.otpCancelBtn}
                onPress={() => setPendingSubmitPayload(null)}
                disabled={submittingLeave}
                activeOpacity={0.8}
              >
                <AppText style={styles.otpCancelBtnText}>{pt('Go Back')}</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Interactive Calendar Picker Modal */}
      <Modal
        visible={calendarTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarTarget(null)}
      >
        <View style={styles.calendarOverlay}>
          <View style={styles.calendarDialog}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                style={styles.calendarArrowBtn}
                onPress={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                  )
                }
              >
                <ChevronLeft size={18} color="#0F172A" />
              </TouchableOpacity>
              <AppText style={styles.calendarMonthText}>
                {calendarMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </AppText>
              <TouchableOpacity
                style={styles.calendarArrowBtn}
                onPress={() =>
                  setCalendarMonth(
                    (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                  )
                }
              >
                <ChevronRight size={18} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <View style={styles.calendarWeekRow}>
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((w) => (
                <AppText key={w} style={styles.calendarWeekText}>
                  {w}
                </AppText>
              ))}
            </View>

            <View style={styles.calendarDaysGrid}>
              {calendarDays.map((cell, idx) => {
                if (!cell.day) {
                  return <View key={`blank_${idx}`} style={styles.calendarDayCell} />;
                }
                const cellDateStr = formatDateDDMMYYYY(
                  new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), cell.day)
                );
                const todayStr = formatDateDDMMYYYY(new Date());
                const activeVal =
                  calendarTarget === 'start'
                    ? startDate
                    : calendarTarget === 'end'
                    ? endDate
                    : gatePassDateTime.split(/\s+/)[0] || '';
                const isSelected = activeVal === cellDateStr;
                const isToday = cellDateStr === todayStr;

                return (
                  <TouchableOpacity
                    key={`cal_${cell.day}`}
                    style={styles.calendarDayCell}
                    onPress={() => handleSelectCalendarDate(cell.day!)}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.calendarDayCircle,
                        isToday && !isSelected && styles.calendarDayToday,
                        isSelected && styles.calendarDaySelected,
                      ]}
                    >
                      <AppText
                        style={[
                          styles.calendarDayText,
                          isToday && !isSelected && styles.calendarDayTodayText,
                          isSelected && styles.calendarDaySelectedText,
                        ]}
                      >
                        {cell.day}
                      </AppText>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {calendarTarget === 'gatepass' && (
              <View style={styles.calendarTimeRow}>
                <AppText style={styles.calendarTimeLabel}>Time:</AppText>
                {['16:30', '17:00', '17:30', '18:00'].map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[
                      styles.calendarTimeChip,
                      gatePassTimePart === t && styles.calendarTimeChipActive,
                    ]}
                    onPress={() => setGatePassTimePart(t)}
                  >
                    <AppText
                      style={[
                        styles.calendarTimeChipText,
                        gatePassTimePart === t && styles.calendarTimeChipTextActive,
                      ]}
                    >
                      {t}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <View style={styles.calendarFooterRow}>
              <TouchableOpacity
                style={styles.calendarQuickBtn}
                onPress={() => {
                  const todayStr = formatDateDDMMYYYY(new Date());
                  if (calendarTarget === 'start') setStartDate(todayStr);
                  else if (calendarTarget === 'end') setEndDate(todayStr);
                  else if (calendarTarget === 'gatepass') setGatePassDateTime(`${todayStr} ${gatePassTimePart}`);
                  setCalendarTarget(null);
                }}
              >
                <AppText style={styles.calendarQuickBtnText}>Today</AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.calendarCancelBtn}
                onPress={() => setCalendarTarget(null)}
              >
                <AppText style={styles.calendarCancelBtnText}>Close</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Gate Pass QR Code Modal */}
      <Modal
        visible={qrModalState !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setQrModalState(null)}
      >
        <View style={styles.calendarOverlay}>
          <View style={styles.qrModalCard}>
            <View style={styles.modalHeader}>
              <AppText style={styles.modalTitle}>
                {qrModalState?.mode === 'incoming' ? 'Return Gate Pass QR' : 'Gate Pass QR'}
              </AppText>
              <TouchableOpacity onPress={() => setQrModalState(null)} hitSlop={10}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <View style={styles.qrModalBody}>
              <AppText style={styles.qrPassTypeText}>
                {qrModalState?.leave?.applicationType === 'Permission'
                  ? 'Outing'
                  : qrModalState?.leave?.applicationType || 'Leave'}
              </AppText>
              {(qrModalState?.mode === 'incoming'
                ? qrModalState?.leave?.incomingQrDataUrl
                : qrModalState?.leave?.qrCodeDataUrl) ? (
                <Image
                  source={{
                    uri:
                      qrModalState?.mode === 'incoming'
                        ? qrModalState?.leave?.incomingQrDataUrl
                        : qrModalState?.leave?.qrCodeDataUrl,
                  }}
                  style={styles.qrImage}
                  resizeMode="contain"
                />
              ) : null}
              <AppText style={styles.qrMetaText}>
                Status: {qrModalState?.leave?.status} • Verification: {qrModalState?.leave?.verificationStatus || 'Not Verified'}
              </AppText>
              <AppText style={styles.qrMetaSubText}>
                Visits: {qrModalState?.leave?.visitCount || 0} / {qrModalState?.leave?.maxVisits || 2}
              </AppText>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingBottom: 24,
  },
  boldText: {
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  boldDarkText: {
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },

  /* Empty State */
  emptyContainerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 12,
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptyDescription: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 20,
  },
  supportDeskBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  supportDeskHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  supportDeskTitle: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  supportDeskText: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
  },
  checkAgainButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#F0FDFA',
  },
  checkAgainText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },

  /* Hero Banner Card */
  heroCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#071D49',
    minHeight: 156,
    marginBottom: 14,
    position: 'relative',
    justifyContent: 'center',
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  heroBgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  heroContentOverlay: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    maxWidth: '60%',
    justifyContent: 'center',
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    marginBottom: 8,
  },
  heroEyebrowText: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#CCFBF1',
    letterSpacing: 0.7,
  },
  heroTitle: {
    fontSize: 21,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
    lineHeight: 25,
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  heroSubtitle: {
    fontSize: 11.5,
    fontFamily: FontFamily.medium,
    color: 'rgba(255, 255, 255, 0.88)',
    lineHeight: 16,
    marginTop: 5,
  },

  /* Header Card */
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  headerIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  hostelNameText: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  hostelSubtext: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
  },

  /* Room Details Grid inside Top Card */
  roomDetailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  roomDetailItemHighlight: {
    width: '31.5%',
    backgroundColor: '#F0FDFA',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  roomDetailItem: {
    width: '31.5%',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  roomDetailHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  roomDetailLabel: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    letterSpacing: 0.4,
  },
  roomDetailPrimaryVal: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
    marginTop: 3,
  },
  roomDetailVal: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 3,
  },

  /* 3-Tab Segmented Bar */
  segmentedTabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    gap: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  segmentedTabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  segmentedTabButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentedTabText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  segmentedTabTextActive: {
    color: '#0F766E',
    fontFamily: FontFamily.bold,
  },

  /* KPI Grid */
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  kpiCard: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  kpiCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  kpiCardTag: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  kpiIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kpiCardMainVal: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  kpiCardSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 3,
  },
  kpiCardFooter: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kpiCardFooterText: {
    fontSize: 11,
    color: '#64748B',
  },
  feeSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 3,
  },
  miniStatusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniStatusText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
  },

  /* Today's Mess Menu Card */
  todayMenuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  todayMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 8,
  },
  todayMenuHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  todayMenuIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayMenuTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  todayMenuTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  todayMenuDateText: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  menuStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
  },
  menuStatusPillText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
  },
  weeklyMenuLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  weeklyMenuLinkText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  notUpdatedNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  notUpdatedNoticeText: {
    fontSize: 11.5,
    color: '#B45309',
    flex: 1,
    lineHeight: 16,
  },
  mealSessionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  mealSessionBox: {
    width: '48.5%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mealSessionBoxHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sessionTitle: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    textTransform: 'uppercase',
  },
  sessionTime: {
    fontSize: 9.5,
    color: '#64748B',
    fontFamily: FontFamily.medium,
  },
  notUpdatedBox: {
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    alignItems: 'center',
  },
  notUpdatedText: {
    fontSize: 10.5,
    fontFamily: FontFamily.semiBold,
    color: '#94A3B8',
  },
  mealItemsContainer: {
    gap: 8,
  },
  mealItemWithImgCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mealItemThumb: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  mealItemWithImgText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    flex: 1,
    lineHeight: 18,
  },
  mealItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  mealItemBullet: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#0F766E',
    marginTop: 5,
  },
  mealItemText: {
    fontSize: 11.5,
    color: '#1E293B',
    flex: 1,
    lineHeight: 15,
  },

  /* Tabs Horizontal Scroll */
  tabsContainer: {
    marginBottom: 14,
  },
  tabsScrollContent: {
    gap: 8,
    paddingRight: 10,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabButtonActive: {
    backgroundColor: '#F0FDFA',
    borderColor: '#BFDBFE',
  },
  tabButtonText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  tabButtonTextActive: {
    color: '#0F766E',
    fontFamily: FontFamily.bold,
  },
  tabBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabBadgeText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
  },

  /* Tab Content */
  tabContentSection: {
    width: '100%',
    gap: 14,
  },

  /* Resident Profile */
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  profilePhoto: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#0F766E',
  },
  profileAvatarPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  profileAvatarText: {
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  profileName: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  profileAdmission: {
    fontSize: 11.5,
    fontFamily: 'monospace',
    color: '#64748B',
    marginTop: 2,
  },
  profileCourse: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#0F766E',
    marginTop: 2,
  },
  profileDetailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  profileDetailBox: {
    width: '48.5%',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  profileDetailLabel: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#94A3B8',
  },
  profileDetailValue: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 3,
  },
  reportIssueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 14,
  },
  reportIssueBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },

  /* Announcements */
  announcementsSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  announcementsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  announcementsTitle: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  announcementCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  announcementCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  noticeTag: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  noticeTagText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  announcementDate: {
    fontSize: 10.5,
    color: '#64748B',
  },
  announcementTitle: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginBottom: 3,
  },
  announcementDesc: {
    fontSize: 11.5,
    color: '#475569',
    lineHeight: 16,
  },

  /* Tab 2: Full Day Menu Detail */
  daySelectorScroll: {
    gap: 8,
    paddingBottom: 4,
  },
  dayTabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayTabButtonActive: {
    backgroundColor: '#0F766E',
    borderColor: '#0F766E',
  },
  dayTabButtonText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#64748B',
  },
  dayTabButtonTextActive: {
    color: '#FFFFFF',
  },
  miniNotUpdatedBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  miniNotUpdatedBadgeText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#B45309',
  },
  dayMenuDetailContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dayMenuHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  dayMenuDateHeader: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  todayPill: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  todayPillText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  dietSubtext: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 4,
  },
  dayNavArrows: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dayNavBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNavBtnDisabled: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  fullDaySessionsContainer: {
    gap: 10,
  },
  fullDaySessionCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },

  /* Tab 3: Fees */
  termsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  termCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  termHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  termTitle: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#94A3B8',
  },
  lateFeeBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  lateFeeBadgeText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
  },
  termAmount: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  lateFineText: {
    fontSize: 10,
    color: '#DC2626',
    marginTop: 3,
    fontFamily: FontFamily.semiBold,
  },
  noLateFineText: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 3,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  sectionCardTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  sectionCardSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  countBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  countBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#64748B',
  },
  itemListContainer: {
    gap: 10,
  },
  receiptCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  receiptCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 8,
  },
  receiptNumber: {
    fontSize: 13,
    color: '#0F172A',
    fontFamily: 'monospace',
  },
  receiptDate: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  receiptAmount: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  receiptMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  receiptMetaItem: {
    width: '48%',
  },
  receiptMetaItemFull: {
    width: '100%',
    marginTop: 2,
  },
  receiptMetaLabel: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#94A3B8',
  },
  receiptMetaVal: {
    fontSize: 11.5,
    color: '#1E293B',
    fontFamily: FontFamily.semiBold,
    marginTop: 1,
  },

  /* Tab 4 & 6 Common Records */
  recordCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  recordCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  recordTitle: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  durationPill: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  durationPillText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  recordDateRange: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  recordReason: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
    lineHeight: 16,
  },
  recordFooter: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recordFooterText: {
    fontSize: 10.5,
    color: '#94A3B8',
  },
  categorySubPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  categorySubPillText: {
    fontSize: 10.5,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  priorityText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  complaintDesc: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
    marginTop: 4,
  },

  /* Tab 5: Attendance */
  attendanceStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  attendanceStatBox: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  attendanceStatLabel: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#94A3B8',
    marginBottom: 4,
  },
  attendanceStatVal: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  attendanceLogCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  attendanceLogRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  attendanceLogDate: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  attendanceLogNotes: {
    fontSize: 11,
    color: '#64748B',
    maxWidth: '50%',
  },
  attendanceStatusRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  attendanceSessionTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    gap: 4,
  },
  attendanceSessionPresent: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  attendanceSessionAbsent: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  attendanceSessionStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  attendanceChipLabel: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  presentText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#15803D',
  },
  absentText: {
    fontSize: 11.5,
    fontFamily: FontFamily.semiBold,
    color: '#94A3B8',
  },

  /* Tab 7: History */
  hostelCodeText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  historyMetaGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  historyMetaItem: {
    flex: 1,
  },
  historyMetaLabel: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#94A3B8',
  },
  historyMetaVal: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
    marginTop: 2,
  },

  /* Empty inside tabs */
  tabEmptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabEmptyTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 10,
  },
  tabEmptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
  innerEmptyBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  innerEmptyTitle: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 8,
  },
  innerEmptySub: {
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 3,
  },

  /* Leave Flow Buttons */
  applyLeaveTopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#0F766E',
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  applyLeaveTopBtnText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  applyLeaveEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    marginTop: 14,
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  applyLeaveEmptyBtnText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },

  /* Leave Application Modal Styles (HMS New Request Dialog) */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    maxHeight: '88%',
    paddingBottom: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalBodyScroll: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#1D4ED8',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  dropdownTriggerActive: {
    borderColor: '#1D4ED8',
  },
  dropdownTriggerText: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0F172A',
  },
  dropdownMenu: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    marginTop: -10,
    marginBottom: 14,
    overflow: 'hidden',
  },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dropdownModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 8,
  },
  dropdownModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  dropdownModalTitle: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownOptionActive: {
    backgroundColor: '#F0FDFA',
  },
  dropdownOptionText: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
  dropdownOptionTextActive: {
    color: '#1D4ED8',
    fontFamily: FontFamily.bold,
  },
  formRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  formFieldLabel: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
    marginBottom: 6,
  },
  fieldHelperNote: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: -3,
    marginBottom: 6,
  },
  inputWithIconBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 14,
  },
  inputInsideBox: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
    fontFamily: FontFamily.medium,
    paddingVertical: 0,
  },
  formInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
    fontFamily: FontFamily.medium,
  },
  formTextArea: {
    minHeight: 84,
    paddingTop: 10,
    marginBottom: 6,
  },
  reasonFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  reasonHelperText: {
    fontSize: 11.5,
    color: '#64748B',
  },
  reasonCounterText: {
    fontSize: 11.5,
    color: '#64748B',
    fontFamily: FontFamily.semiBold,
  },
  modalActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  modalCancelBtnText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#334155',
  },
  modalSubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#0F766E',
  },
  modalSubmitBtnText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },

  /* Interactive Calendar Picker Styles */
  calendarOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  calendarDialog: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  calendarArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthText: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  calendarWeekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  calendarWeekText: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#64748B',
  },
  calendarDaysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calendarDayCell: {
    width: '14.28%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  calendarDayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayToday: {
    borderWidth: 1.5,
    borderColor: '#0F766E',
  },
  calendarDaySelected: {
    backgroundColor: '#0F766E',
  },
  calendarDayText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#0F172A',
  },
  calendarDayTodayText: {
    color: '#0F766E',
    fontFamily: FontFamily.bold,
  },
  calendarDaySelectedText: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  calendarTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  calendarTimeLabel: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#475569',
  },
  calendarTimeChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  calendarTimeChipActive: {
    backgroundColor: '#0F766E',
  },
  calendarTimeChipText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#334155',
  },
  calendarTimeChipTextActive: {
    color: '#FFFFFF',
  },
  calendarFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  calendarQuickBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F0FDFA',
  },
  calendarQuickBtnText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  calendarCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  calendarCancelBtnText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#475569',
  },
  leaveActionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 8,
  },
  leaveActionHint: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
    flex: 1,
  },
  resendOtpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  resendOtpBtnText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  qrActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#15803D',
  },
  qrActionBtnText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  incomingQrBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  incomingQrBtnText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  qrModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  qrModalBody: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
    gap: 8,
  },
  qrPassTypeText: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  qrImage: {
    width: 210,
    height: 210,
    marginVertical: 6,
  },
  qrMetaText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#15803D',
  },
  qrMetaSubText: {
    fontSize: 11.5,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },

  // Hostel Redesigned Cards
  hRoomCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 20,
    padding: 16,
    gap: 14,
    marginBottom: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 4,
  },
  hHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  hHeroTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: FontFamily.bold,
  },
  hRoomSub: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  hCategoryPill: {
    borderWidth: 1,
    borderColor: '#14B8A6',
    backgroundColor: 'rgba(20,184,166,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    flexShrink: 0,
  },
  hCategoryPillText: {
    color: '#2DD4BF',
    fontSize: 11.5,
    fontFamily: FontFamily.semiBold,
  },
  hHeroTilesRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  hRoomTile: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  hRoomLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  hRoomNumber: {
    color: '#FFFFFF',
    fontSize: 24,
    fontFamily: FontFamily.bold,
    letterSpacing: -0.4,
  },
  hBedBox: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: 'rgba(20,184,166,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(45,212,191,0.35)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  hBedLabel: {
    color: '#5EEAD4',
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  hBedNum: {
    color: '#FFFFFF',
    fontSize: 24,
    fontFamily: FontFamily.bold,
    letterSpacing: -0.4,
  },
  hCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  hCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  hCardTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  hHeaderActionPill: {
    backgroundColor: '#E6FBF6',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    flexShrink: 0,
  },
  hHeaderBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    flexShrink: 0,
  },
  hTealBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  hCardTitle: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    flexShrink: 1,
  },
  hCardRightTeal: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#0F766E',
  },
  hSessionRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  hSessionTile: {
    flex: 1,
    minHeight: 84,
    borderRadius: 14,
    padding: 11,
    justifyContent: 'space-between',
    gap: 3,
  },
  hSessionTileMint: {
    backgroundColor: '#E6FBF6',
  },
  hSessionTileNeutral: {
    backgroundColor: '#F1F5F9',
  },
  hSessionTitle: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  hSessionCount: {
    fontSize: 11.5,
    color: '#64748B',
  },
  hSessionStatus: {
    fontSize: 11.5,
    fontFamily: FontFamily.semiBold,
    marginTop: 2,
  },
  hLinkTeal: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#0F766E',
  },
  hostelComplaintRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  hostelComplaintRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  hostelComplaintCopy: {
    flex: 1,
  },
  hostelComplaintTitle: {
    color: '#0B1E36',
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
  },
  hostelComplaintDescription: {
    color: '#475569',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  hostelComplaintDate: {
    color: '#94A3B8',
    fontSize: 10.5,
    marginTop: 4,
  },
  hostelComplaintStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  hostelComplaintStatus: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    textTransform: 'uppercase',
  },
  hRecentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  hRecentDate: {
    fontSize: 13,
    color: '#0B1E36',
    fontFamily: FontFamily.medium,
  },
  hMiniDotPill: {
    width: 26,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hMiniDotText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
  },
  hEmptyNote: {
    fontSize: 13,
    color: '#64748B',
  },
  hRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  hMealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  hMealBadge: {
    width: 88,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  hMealBadgeNeutral: {
    backgroundColor: '#F1F5F9',
  },
  hMealBadgeWarm: {
    backgroundColor: '#FFF7ED',
  },
  hMealBadgeTitle: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  hMealItemsText: {
    flex: 1,
    fontSize: 13,
    color: '#334155',
    lineHeight: 18,
  },
  hRequestCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  hRequestIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#0B1E36',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  hRequestTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  hRequestSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
  },
  hRequestNewPill: {
    backgroundColor: '#E6FBF6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    flexShrink: 0,
  },
  hRequestNewText: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0F766E',
  },
  hMyReqRow: {
    paddingVertical: 13,
  },
  hMyReqTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  hMyReqType: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    color: '#4F46E5',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  hMyReqDate: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  hMyReqReason: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  hMyReqPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    alignSelf: 'flex-start',
    flexShrink: 0,
  },
  hMyReqPillText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
  },
  otpConfirmOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  otpConfirmCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    gap: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 10,
  },
  otpConfirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  otpConfirmIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#E6FBF6',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  otpConfirmTitle: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  otpConfirmSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  otpPhoneBanner: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
  },
  otpPhoneLabel: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#0F766E',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  otpPhoneValue: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginTop: 3,
  },
  otpSummaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  otpSummaryLine: {
    fontSize: 12.5,
    color: '#334155',
  },
  otpSummaryKey: {
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  otpConfirmActions: {
    gap: 8,
  },
  otpConfirmPrimaryBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  otpConfirmPrimaryText: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  otpCancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpCancelBtnText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
});
