import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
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
} from 'lucide-react-native';
import api, { getStaticFileUrl } from '../config/api';
import SweetAlert from './SweetAlert';
import notificationService from '../services/notificationService';
import { useParentTranslation } from '../utils/parentTranslations';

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
        <Text style={styles.mealItemWithImgText} numberOfLines={2}>
          {itemName}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.mealItemRow}>
      <View style={styles.mealItemBullet} />
      <Text style={styles.mealItemText}>{itemName}</Text>
    </View>
  );
}

export default function StudentHostelView({
  hostelData,
  onRefresh,
  user,
}: StudentHostelViewProps) {
  const { pt } = useParentTranslation();
  const [activeTab, setActiveTab] = useState<'menu' | 'attendance' | 'leaves'>('menu');
  const [selectedMenuIndex, setSelectedMenuIndex] = useState<number>(0);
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

    try {
      setSubmittingLeave(true);
      const payload: any = {
        applicationType: applyType,
        reason: reason.trim().slice(0, 100),
        parentPhone: String(student.parentPhone || student.motherPhone || '').trim(),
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

      const res = await api.post('/hostel/apply-leave', payload);
      if (res.data && res.data.success) {
        SweetAlert.success(
          pt('Request Submitted'),
          `${pt('Your')} ${pt(applyType)} ${pt('request has been submitted successfully and is pending approval.')}`
        );
        setShowApplyModal(false);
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
          <Text style={styles.notUpdatedText}>{pt('Not Updated')}</Text>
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
            <Hotel size={36} color="#0047BA" />
          </View>
          <Text style={styles.emptyTitle}>{pt('No Hostel Account Found')}</Text>
          <Text style={styles.emptyDescription}>
            {pt('There is no active hostel registration or room allocation linked to student ID')}{' '}
            <Text style={styles.boldText}>
              {student.admissionNumber || user?.admission_number || user?.roll_number || 'N/A'}
            </Text>
            {pt('. If you recently enrolled or applied for accommodation, your registration may still be under processing by the hostel administration.')}
          </Text>

          <View style={styles.supportDeskBox}>
            <View style={styles.supportDeskHeader}>
              <Info size={16} color="#0047BA" />
              <Text style={styles.supportDeskTitle}>{pt('Hostel Warden & Support Desk')}</Text>
            </View>
            <Text style={styles.supportDeskText}>
              {pt('For hostel admissions, room vacancy inquiries, or allocation status, please visit the Campus Hostel Office or contact your department coordinator.')}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.checkAgainButton}
            onPress={handleManualRefresh}
            disabled={refreshing}
            activeOpacity={0.8}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color="#0047BA" />
            ) : (
              <RotateCw size={16} color="#0047BA" />
            )}
            <Text style={styles.checkAgainText}>
              {refreshing ? pt('Checking...') : pt('Check Again')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isActiveStatus = Boolean(allocation.isActive);
  const hostelName = allocation.hostelName || data.hostel_name || pt('Campus Hostel');
  const hostelId = allocation.hostelId || student.hostelId || 'N/A';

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

  return (
    <View style={styles.container}>
      {/* Top Hero Card with Hostel Image & Heading */}
      <View style={styles.heroCard}>
        <Image
          source={require('../../assets/hostel-banner.webp')}
          style={styles.heroBgImage}
          resizeMode="cover"
        />
        <View style={styles.heroContentOverlay}>
          <View style={styles.heroEyebrowPill}>
            <Hotel size={12} color="#93C5FD" />
            <Text style={styles.heroEyebrowText}>HOSTEL RESIDENCE</Text>
          </View>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {hostelName}
          </Text>
          <Text style={styles.heroSubtitle} numberOfLines={2}>
            Room Allocation, Mess Menu{'\n'}& Daily Attendance
          </Text>
        </View>
      </View>

      {/* Hostel & Room Details Card */}
      <View style={styles.headerCard}>
        <View style={styles.headerRow}>
          <View style={styles.headerTitleContainer}>
            <View style={styles.headerIconCircle}>
              <Hotel size={22} color="#0047BA" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.headerNameRow}>
                <Text style={styles.hostelNameText} numberOfLines={1}>
                  {hostelName}
                </Text>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: isActiveStatus ? '#DCFCE7' : '#FEF3C7',
                      borderColor: isActiveStatus ? '#BBF7D0' : '#FDE68A',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: isActiveStatus ? '#16A34A' : '#D97706' },
                    ]}
                  />
                  <Text
                    style={[
                      styles.statusBadgeText,
                      { color: isActiveStatus ? '#15803D' : '#B45309' },
                    ]}
                  >
                    {allocation.hostelStatus ? pt(allocation.hostelStatus) : (isActiveStatus ? pt('Active') : pt('Inactive'))}
                  </Text>
                </View>
              </View>
              <Text style={styles.hostelSubtext}>
                {pt('Hostel ID')}: <Text style={styles.boldText}>{hostelId}</Text>
                {allocation.academicYear ? (
                  <> • {pt('AY')}: <Text style={styles.boldText}>{allocation.academicYear}</Text></>
                ) : null}
              </Text>
            </View>
          </View>

          {onRefresh && (
            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={handleManualRefresh}
              disabled={refreshing}
              activeOpacity={0.7}
            >
              {refreshing ? (
                <ActivityIndicator size="small" color="#0047BA" />
              ) : (
                <RotateCw size={15} color="#0047BA" />
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* Room Details Grid inside Top Card */}
        <View style={styles.roomDetailsGrid}>
          <View style={styles.roomDetailItemHighlight}>
            <View style={styles.roomDetailHeaderRow}>
              <Bed size={13} color="#0047BA" />
              <Text style={styles.roomDetailLabel}>{pt('ROOM NO.')}</Text>
            </View>
            <Text style={styles.roomDetailPrimaryVal}>
              {allocation.roomNumber || data.room_no || 'N/A'}
            </Text>
          </View>

          <View style={styles.roomDetailItem}>
            <Text style={styles.roomDetailLabel}>{pt('BED NO.')}</Text>
            <Text style={styles.roomDetailVal} numberOfLines={1}>
              {allocation.bedNumber || '—'}
            </Text>
          </View>

          <View style={styles.roomDetailItem}>
            <Text style={styles.roomDetailLabel}>{pt('LOCKER NO.')}</Text>
            <Text style={styles.roomDetailVal} numberOfLines={1}>
              {allocation.lockerNumber || '—'}
            </Text>
          </View>

          <View style={styles.roomDetailItem}>
            <Text style={styles.roomDetailLabel}>{pt('CATEGORY')}</Text>
            <Text style={styles.roomDetailVal} numberOfLines={1}>
              {allocation.categoryName || pt('Standard')}
            </Text>
          </View>

          <View style={styles.roomDetailItem}>
            <Text style={styles.roomDetailLabel}>{pt('HOSTEL CODE')}</Text>
            <Text style={styles.roomDetailVal} numberOfLines={1}>
              {allocation.hostelCode || 'GH'}
            </Text>
          </View>

          <View style={styles.roomDetailItem}>
            <Text style={styles.roomDetailLabel}>{pt('MEAL DIET')}</Text>
            <Text style={styles.roomDetailVal} numberOfLines={1}>
              {allocation.mealType === 'non-veg' ? `${pt('Non-Veg')} 🍗` : `${pt('Veg')} 🥦`}
            </Text>
          </View>
        </View>
      </View>

      {/* 3 Tabs Bar: Menu, Attendance, Leaves */}
      <View style={styles.segmentedTabsContainer}>
        {tabList.map((tab) => {
          const isCurrent = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <TouchableOpacity
              key={tab.id}
              style={[styles.segmentedTabButton, isCurrent && styles.segmentedTabButtonActive]}
              onPress={() => setActiveTab(tab.id)}
              activeOpacity={0.75}
            >
              <Icon size={15} color={isCurrent ? '#0047BA' : '#64748B'} />
              <Text
                style={[
                  styles.segmentedTabText,
                  isCurrent && styles.segmentedTabTextActive,
                ]}
              >
                {tab.label}
              </Text>
              {tab.badge && (
                <View
                  style={[
                    styles.tabBadge,
                    {
                      backgroundColor: isCurrent ? '#DBEAFE' : '#F1F5F9',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBadgeText,
                      { color: isCurrent ? '#0047BA' : '#64748B' },
                    ]}
                  >
                    {tab.badge}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* TAB 1: Mess Menu */}
      {activeTab === 'menu' && (
        <View style={styles.tabContentSection}>
          {activeMenus.length === 0 ? (
            <View style={styles.tabEmptyCard}>
              <Utensils size={36} color="#94A3B8" />
              <View style={[styles.menuStatusPill, { backgroundColor: '#FEF3C7', marginTop: 12 }]}>
                <Text style={[styles.menuStatusPillText, { color: '#B45309' }]}>{pt('Not Updated')}</Text>
              </View>
              <Text style={styles.tabEmptyTitle}>{pt('Mess Menu Not Updated')}</Text>
              <Text style={styles.tabEmptySub}>
                {pt('Today and upcoming mess schedules have not been updated yet by hostel administration.')}
              </Text>
            </View>
          ) : (
            <>
              {/* Selected Day Meals Card */}
              {(() => {
                const currentMenu =
                  activeMenus[selectedMenuIndex] || activeMenus[0] || todayMenu;
                const meals = currentMenu?.meals || {};
                const isCurrentUpdated = hasMealsUpdated(currentMenu);
                const hasMultipleMenus = activeMenus.length > 1;

                return (
                  <View style={styles.dayMenuDetailContainer}>
                    <View style={styles.dayMenuHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={styles.dayMenuDateHeader}>
                            {pt('Menu for')} {formatDate(currentMenu?.date)}
                          </Text>
                          <View
                            style={[
                              styles.menuStatusPill,
                              {
                                backgroundColor: isCurrentUpdated ? '#DCFCE7' : '#FEF3C7',
                                borderColor: isCurrentUpdated ? '#BBF7D0' : '#FDE68A',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.menuStatusPillText,
                                { color: isCurrentUpdated ? '#15803D' : '#B45309' },
                              ]}
                            >
                              {isCurrentUpdated ? pt('Updated') : pt('Not Updated')}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.dietSubtext}>
                          {pt('Diet')}: <Text style={styles.boldDarkText}>{allocation.mealType === 'non-veg' ? `${pt('Non-Veg')} 🍗` : `${pt('Veg')} 🥦`}</Text>
                        </Text>
                      </View>

                      {hasMultipleMenus && (
                        <View style={styles.dayNavArrows}>
                          <TouchableOpacity
                            style={[
                              styles.dayNavBtn,
                              selectedMenuIndex <= 0 && styles.dayNavBtnDisabled,
                            ]}
                            disabled={selectedMenuIndex <= 0}
                            onPress={() => setSelectedMenuIndex((prev) => Math.max(0, prev - 1))}
                            activeOpacity={0.7}
                          >
                            <ChevronLeft
                              size={16}
                              color={selectedMenuIndex <= 0 ? '#CBD5E1' : '#0047BA'}
                            />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[
                              styles.dayNavBtn,
                              selectedMenuIndex >= activeMenus.length - 1 && styles.dayNavBtnDisabled,
                            ]}
                            disabled={selectedMenuIndex >= activeMenus.length - 1}
                            onPress={() =>
                              setSelectedMenuIndex((prev) =>
                                Math.min(activeMenus.length - 1, prev + 1)
                              )
                            }
                            activeOpacity={0.7}
                          >
                            <ChevronRight
                              size={16}
                              color={
                                selectedMenuIndex >= activeMenus.length - 1 ? '#CBD5E1' : '#0047BA'
                              }
                            />
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>

                    {/* 4 Sessions */}
                    <View style={styles.fullDaySessionsContainer}>
                      {/* Breakfast */}
                      <View style={styles.fullDaySessionCard}>
                        <View style={styles.mealSessionBoxHeader}>
                          <View style={styles.sessionTitleRow}>
                            <Sun size={15} color="#D97706" />
                            <Text style={[styles.sessionTitle, { color: '#D97706' }]}>{pt('Breakfast')}</Text>
                          </View>
                        </View>
                        {renderMealList(meals.breakfast)}
                      </View>

                      {/* Lunch */}
                      <View style={styles.fullDaySessionCard}>
                        <View style={styles.mealSessionBoxHeader}>
                          <View style={styles.sessionTitleRow}>
                            <Coffee size={15} color="#0047BA" />
                            <Text style={[styles.sessionTitle, { color: '#0047BA' }]}>{pt('Lunch')}</Text>
                          </View>
                        </View>
                        {renderMealList(meals.lunch)}
                      </View>

                      {/* Snacks & Tea */}
                      <View style={styles.fullDaySessionCard}>
                        <View style={styles.mealSessionBoxHeader}>
                          <View style={styles.sessionTitleRow}>
                            <Cookie size={15} color="#7C3AED" />
                            <Text style={[styles.sessionTitle, { color: '#7C3AED' }]}>{pt('Snacks & Tea')}</Text>
                          </View>
                        </View>
                        {renderMealList(meals.snacks)}
                      </View>

                      {/* Dinner */}
                      <View style={styles.fullDaySessionCard}>
                        <View style={styles.mealSessionBoxHeader}>
                          <View style={styles.sessionTitleRow}>
                            <Moon size={15} color="#0284C7" />
                            <Text style={[styles.sessionTitle, { color: '#0284C7' }]}>{pt('Dinner')}</Text>
                          </View>
                        </View>
                        {renderMealList(meals.dinner)}
                      </View>
                    </View>
                  </View>
                );
              })()}
            </>
          )}
        </View>
      )}

      {/* TAB 3: Leaves & Gate Pass */}
      {SHOW_LEAVES_SECTION && activeTab === 'leaves' && (
        <View style={styles.tabContentSection}>
          <View style={styles.sectionCard}>
            <View style={styles.sectionCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <ShieldCheck size={18} color="#0047BA" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionCardTitle}>{pt('Leave & Gate Pass')}</Text>
                  <Text style={styles.sectionCardSubtitle}>
                    {pt('Outings and home visits permissions')}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.applyLeaveTopBtn}
                onPress={() => handleOpenApplyModal('Leave')}
                activeOpacity={0.8}
              >
                <Plus size={14} color="#FFFFFF" />
                <Text style={styles.applyLeaveTopBtnText}>{pt('New Request')}</Text>
              </TouchableOpacity>
            </View>

            {leaves.length === 0 ? (
              <View style={styles.innerEmptyBox}>
                <ShieldCheck size={36} color="#94A3B8" />
                <Text style={styles.innerEmptyTitle}>{pt('No Leave History')}</Text>
                <Text style={styles.innerEmptySub}>
                  {pt('No leave, permission, or hostel stay applications submitted so far.')}
                </Text>
                <TouchableOpacity
                  style={styles.applyLeaveEmptyBtn}
                  onPress={() => handleOpenApplyModal('Leave')}
                  activeOpacity={0.8}
                >
                  <Plus size={15} color="#FFFFFF" />
                  <Text style={styles.applyLeaveEmptyBtnText}>{pt('New Request')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.itemListContainer}>
                {leaves.map((l: any) => {
                  const statusStr = (l.status || '').toLowerCase();
                  const isApproved = statusStr === 'approved' || statusStr === 'principal approved';
                  const isVerifiedOrRec = statusStr === 'warden verified' || statusStr === 'warden recommended';
                  const isRejected = statusStr.includes('rejected') || statusStr === 'expired';
                  const isPendingOtp = statusStr === 'pending otp verification';
                  const typeStr = l.applicationType || 'Leave';
                  const isPermission = typeStr === 'Permission' || typeStr === 'Outing';
                  const displayType = typeStr === 'Permission' ? 'Outing' : typeStr;
                  const isStay = typeStr === 'Stay in Hostel';
                  const leaveKey = String(l.id || l._id);

                  const qrAvailableFromMs = l.qrAvailableFrom ? new Date(l.qrAvailableFrom).getTime() : 0;
                  const isQrWindowOpen = !qrAvailableFromMs || Date.now() >= qrAvailableFromMs;

                  const dateRangeText = isPermission
                    ? `${formatDate(l.permissionDate || l.startDate)}${
                        l.outTime || l.inTime ? ` • ${l.outTime || '--'} to ${l.inTime || '--'}` : ''
                      }`
                    : isStay
                    ? `Stay Date: ${formatDate(l.stayDate || l.startDate)}`
                    : `${formatDate(l.startDate)} - ${formatDate(l.endDate)}`;

                  return (
                    <View key={leaveKey} style={styles.recordCard}>
                      <View style={styles.recordCardHeader}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.recordTitle}>{pt(displayType)}</Text>
                            {!isPermission && (
                              <View style={styles.durationPill}>
                                <Text style={styles.durationPillText}>{l.numberOfDays || 1}d</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.recordDateRange}>
                            {dateRangeText}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusBadge,
                            {
                              backgroundColor: isApproved
                                ? '#DCFCE7'
                                : isVerifiedOrRec
                                ? '#DBEAFE'
                                : isRejected
                                ? '#FEE2E2'
                                : '#FEF3C7',
                              borderColor: isApproved
                                ? '#BBF7D0'
                                : isVerifiedOrRec
                                ? '#BFDBFE'
                                : isRejected
                                ? '#FECACA'
                                : '#FDE68A',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              {
                                color: isApproved
                                  ? '#15803D'
                                  : isVerifiedOrRec
                                  ? '#1D4ED8'
                                  : isRejected
                                  ? '#DC2626'
                                  : '#B45309',
                              },
                            ]}
                          >
                            {l.status ? pt(l.status) : pt('Pending')}
                          </Text>
                        </View>
                      </View>

                      {l.reason ? (
                        <Text style={styles.recordReason}>
                          {pt('Reason')}: <Text style={{ color: '#0F172A', fontWeight: '500' }}>{l.reason}</Text>
                        </Text>
                      ) : null}

                      <View style={styles.recordFooter}>
                        <Text style={styles.recordFooterText}>
                          {isPermission
                            ? `${pt('Out')}: ${l.outTime || '—'} • ${pt('In')}: ${l.inTime || '—'}`
                            : isStay
                            ? `${pt('Verification')}: ${l.verificationStatus ? pt(l.verificationStatus) : pt('Not Verified')}`
                            : l.gatePassDateTime
                            ? `${pt('Gate Pass')}: ${formatDateTime(l.gatePassDateTime)}`
                            : `${pt('Verification')}: ${l.verificationStatus ? pt(l.verificationStatus) : pt('Not Verified')}`}
                        </Text>
                        <Text style={styles.recordFooterText}>
                          {pt('Submitted')}: {formatDate(l.createdAt)}
                        </Text>
                      </View>

                      {/* Action Bar: Resend OTP or Gate Pass QR */}
                      {isPendingOtp && (
                        <View style={styles.leaveActionBar}>
                          <Text style={styles.leaveActionHint}>
                            Parent OTP verification pending
                          </Text>
                          <TouchableOpacity
                            style={styles.resendOtpBtn}
                            onPress={() => handleResendOtp(leaveKey)}
                            disabled={resendingLeaveId === leaveKey}
                            activeOpacity={0.8}
                          >
                            <RotateCw size={12} color="#1E40AF" />
                            <Text style={styles.resendOtpBtnText}>
                              {resendingLeaveId === leaveKey ? 'Sending...' : 'Resend OTP'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      {isApproved && !isStay && l.qrCodeDataUrl && (
                        <View style={styles.leaveActionBar}>
                          <Text style={styles.leaveActionHint}>
                            {isQrWindowOpen
                              ? `Scans: ${l.visitCount || 0}/${l.maxVisits || 2}`
                              : `QR opens ${formatDateTime(l.qrAvailableFrom)}`}
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 8 }}>
                            {isQrWindowOpen && (
                              <TouchableOpacity
                                style={styles.qrActionBtn}
                                onPress={() => setQrModalState({ leave: l, mode: 'outgoing' })}
                                activeOpacity={0.8}
                              >
                                <ShieldCheck size={13} color="#FFFFFF" />
                                <Text style={styles.qrActionBtnText}>Gate Pass QR</Text>
                              </TouchableOpacity>
                            )}
                            {l.incomingQrGenerated && l.incomingQrDataUrl && (
                              <TouchableOpacity
                                style={styles.incomingQrBtn}
                                onPress={() => setQrModalState({ leave: l, mode: 'incoming' })}
                                activeOpacity={0.8}
                              >
                                <Text style={styles.incomingQrBtnText}>Return QR</Text>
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
        </View>
      )}

      {/* TAB 2: Attendance */}
      {activeTab === 'attendance' && (
        <View style={styles.tabContentSection}>
          {/* 4 Stat Boxes */}
          <View style={styles.attendanceStatsGrid}>
            <View style={styles.attendanceStatBox}>
              <Text style={styles.attendanceStatLabel}>{pt('TOTAL DAYS')}</Text>
              <Text style={styles.attendanceStatVal}>{attendance.stats?.totalDays || 0}</Text>
            </View>
            <View style={styles.attendanceStatBox}>
              <Text style={styles.attendanceStatLabel}>{pt('MORNING CALLS')}</Text>
              <Text style={[styles.attendanceStatVal, { color: '#16A34A' }]}>
                {attendance.stats?.morningPresent || 0}
              </Text>
            </View>
            <View style={styles.attendanceStatBox}>
              <Text style={styles.attendanceStatLabel}>{pt('EVENING CALLS')}</Text>
              <Text style={[styles.attendanceStatVal, { color: '#0047BA' }]}>
                {attendance.stats?.eveningPresent || 0}
              </Text>
            </View>
            <View style={styles.attendanceStatBox}>
              <Text style={styles.attendanceStatLabel}>{pt('NIGHT CURFEW')}</Text>
              <Text style={[styles.attendanceStatVal, { color: '#0284C7' }]}>
                {attendance.stats?.nightPresent || 0}
              </Text>
            </View>
          </View>

          {/* Daily Roll Call Log */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Calendar size={18} color="#0047BA" />
                <View>
                  <Text style={styles.sectionCardTitle}>{pt('Daily Roll Call Log')}</Text>
                  <Text style={styles.sectionCardSubtitle}>
                    {pt('Most recent check records')}
                  </Text>
                </View>
              </View>
            </View>

            {(!attendance.recentRecords || attendance.recentRecords.length === 0) ? (
              <View style={styles.innerEmptyBox}>
                <Calendar size={32} color="#94A3B8" />
                <Text style={styles.innerEmptyTitle}>{pt('No Attendance Records')}</Text>
                <Text style={styles.innerEmptySub}>
                  {pt('No hostel attendance records have been registered yet.')}
                </Text>
              </View>
            ) : (
              <View style={styles.itemListContainer}>
                {attendance.recentRecords.map((att: any) => (
                  <View key={att.id || att._id} style={styles.attendanceLogCard}>
                    <View style={styles.attendanceLogRowTop}>
                      <Text style={styles.attendanceLogDate}>{formatDate(att.date)}</Text>
                      {att.notes ? (
                        <Text style={styles.attendanceLogNotes} numberOfLines={1}>
                          {att.notes}
                        </Text>
                      ) : null}
                    </View>

                    <View style={styles.attendanceStatusRow}>
                      {[
                        { key: 'morning', label: 'Morning', present: Boolean(att.morning) },
                        { key: 'evening', label: 'Evening', present: Boolean(att.evening) },
                        { key: 'night', label: 'Night', present: Boolean(att.night) },
                      ].map((session) => (
                        <View
                          key={session.key}
                          style={[
                            styles.attendanceSessionTile,
                            session.present ? styles.attendanceSessionPresent : styles.attendanceSessionAbsent,
                          ]}
                        >
                          <Text style={styles.attendanceChipLabel}>{pt(session.label)}</Text>
                          <View style={styles.attendanceSessionStatusRow}>
                            {session.present ? (
                              <>
                                <CheckCircle2 size={13} color="#16A34A" />
                                <Text style={styles.presentText}>{pt('Present')}</Text>
                              </>
                            ) : (
                              <>
                                <XCircle size={13} color="#94A3B8" />
                                <Text style={styles.absentText}>{pt('Absent')}</Text>
                              </>
                            )}
                          </View>
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      )}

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
              <Text style={styles.modalTitle}>{pt('New Request')}</Text>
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
              <Text style={styles.formFieldLabel}>{pt('Application Type')}</Text>
              <TouchableOpacity
                style={[styles.dropdownTrigger, showTypeDropdown && styles.dropdownTriggerActive]}
                onPress={() => setShowTypeDropdown((prev) => !prev)}
                activeOpacity={0.8}
              >
                <Text style={styles.dropdownTriggerText}>{pt(applyType)}</Text>
                <ChevronDown size={18} color="#475569" />
              </TouchableOpacity>

              {showTypeDropdown && (
                <View style={styles.dropdownMenu}>
                  {leaveApplicationTypes.map((typeOption) => {
                    const active = applyType === typeOption;
                    return (
                      <TouchableOpacity
                        key={typeOption}
                        style={[styles.dropdownOption, active && styles.dropdownOptionActive]}
                        onPress={() => {
                          setApplyType(typeOption);
                          setShowTypeDropdown(false);
                        }}
                        activeOpacity={0.75}
                      >
                        <Text style={[styles.dropdownOptionText, active && styles.dropdownOptionTextActive]}>
                          {pt(typeOption)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* 2. Date & Time Inputs */}
              {applyType === 'Leave' ? (
                <>
                  <Text style={styles.formFieldLabel}>{pt('Start Date')}</Text>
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
                      <Calendar size={18} color="#1E40AF" />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.formFieldLabel}>{pt('End Date')}</Text>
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
                      <Calendar size={18} color="#1E40AF" />
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.formFieldLabel}>{pt('Gate Pass Date and Time (Optional)')}</Text>
                  <Text style={styles.fieldHelperNote}>
                    {pt('Optional • Time must be after 4:30 PM for future dates.')}
                  </Text>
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
                      <Calendar size={18} color="#1E40AF" />
                    </TouchableOpacity>
                  </View>
                </>
              ) : applyType === 'Permission' || applyType === 'Outing' ? (
                <>
                  <Text style={styles.formFieldLabel}>{pt('Outing Date')}</Text>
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
                      <Calendar size={18} color="#1E40AF" />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.formRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formFieldLabel}>{pt('Out Time')}</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="09:30"
                        placeholderTextColor="#94A3B8"
                        value={outTime}
                        onChangeText={setOutTime}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formFieldLabel}>{pt('In Time')}</Text>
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
                  <Text style={styles.formFieldLabel}>{pt('Stay Date')}</Text>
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
                      <Calendar size={18} color="#1E40AF" />
                    </TouchableOpacity>
                  </View>
                </>
              )}

              {/* 3. Reason */}
              <Text style={styles.formFieldLabel}>{pt('Reason')}</Text>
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
                <Text style={styles.reasonHelperText}>{pt('Keep it brief and specific')}</Text>
                <Text style={styles.reasonCounterText}>{reason.length}/100</Text>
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
                <Text style={styles.modalSubmitBtnText}>
                  {submittingLeave ? pt('Submitting...') : pt('Submit Request')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowApplyModal(false)}
                disabled={submittingLeave}
              >
                <Text style={styles.modalCancelBtnText}>{pt('Cancel')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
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
              <Text style={styles.calendarMonthText}>
                {calendarMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </Text>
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
                <Text key={w} style={styles.calendarWeekText}>
                  {w}
                </Text>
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
                      <Text
                        style={[
                          styles.calendarDayText,
                          isToday && !isSelected && styles.calendarDayTodayText,
                          isSelected && styles.calendarDaySelectedText,
                        ]}
                      >
                        {cell.day}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {calendarTarget === 'gatepass' && (
              <View style={styles.calendarTimeRow}>
                <Text style={styles.calendarTimeLabel}>Time:</Text>
                {['16:30', '17:00', '17:30', '18:00'].map((t) => (
                  <TouchableOpacity
                    key={t}
                    style={[
                      styles.calendarTimeChip,
                      gatePassTimePart === t && styles.calendarTimeChipActive,
                    ]}
                    onPress={() => setGatePassTimePart(t)}
                  >
                    <Text
                      style={[
                        styles.calendarTimeChipText,
                        gatePassTimePart === t && styles.calendarTimeChipTextActive,
                      ]}
                    >
                      {t}
                    </Text>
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
                <Text style={styles.calendarQuickBtnText}>Today</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.calendarCancelBtn}
                onPress={() => setCalendarTarget(null)}
              >
                <Text style={styles.calendarCancelBtnText}>Close</Text>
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
              <Text style={styles.modalTitle}>
                {qrModalState?.mode === 'incoming' ? 'Return Gate Pass QR' : 'Gate Pass QR'}
              </Text>
              <TouchableOpacity onPress={() => setQrModalState(null)} hitSlop={10}>
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <View style={styles.qrModalBody}>
              <Text style={styles.qrPassTypeText}>
                {qrModalState?.leave?.applicationType === 'Permission'
                  ? 'Outing'
                  : qrModalState?.leave?.applicationType || 'Leave'}
              </Text>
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
              <Text style={styles.qrMetaText}>
                Status: {qrModalState?.leave?.status} • Verification: {qrModalState?.leave?.verificationStatus || 'Not Verified'}
              </Text>
              <Text style={styles.qrMetaSubText}>
                Visits: {qrModalState?.leave?.visitCount || 0} / {qrModalState?.leave?.maxVisits || 2}
              </Text>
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
    fontWeight: '700',
    color: '#0F172A',
  },
  boldDarkText: {
    fontWeight: '700',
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
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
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
    fontWeight: '700',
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
    backgroundColor: '#EFF6FF',
  },
  checkAgainText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0047BA',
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
    shadowColor: '#0047BA',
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
    fontWeight: '800',
    color: '#DBEAFE',
    letterSpacing: 0.7,
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '900',
    color: '#FFFFFF',
    lineHeight: 25,
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  heroSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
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
    backgroundColor: '#EFF6FF',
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
    fontWeight: '800',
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
    backgroundColor: '#EFF6FF',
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
    fontWeight: '700',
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
    backgroundColor: '#EFF6FF',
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
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  roomDetailPrimaryVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0047BA',
    marginTop: 3,
  },
  roomDetailVal: {
    fontSize: 13,
    fontWeight: '700',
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
    fontWeight: '600',
    color: '#64748B',
  },
  segmentedTabTextActive: {
    color: '#0047BA',
    fontWeight: '800',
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
    fontWeight: '800',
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
    fontWeight: '800',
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
    fontWeight: '700',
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
    backgroundColor: '#EFF6FF',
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
    fontWeight: '800',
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
    fontWeight: '700',
  },
  weeklyMenuLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  weeklyMenuLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0047BA',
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
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  sessionTime: {
    fontSize: 9.5,
    color: '#64748B',
    fontWeight: '500',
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
    fontWeight: '600',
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
    fontWeight: '700',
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
    backgroundColor: '#0047BA',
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
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  tabButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  tabButtonTextActive: {
    color: '#0047BA',
    fontWeight: '800',
  },
  tabBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabBadgeText: {
    fontSize: 10,
    fontWeight: '700',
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
    borderColor: '#0047BA',
  },
  profileAvatarPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  profileAvatarText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0047BA',
  },
  profileName: {
    fontSize: 16,
    fontWeight: '800',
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
    fontWeight: '600',
    color: '#0047BA',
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
    fontWeight: '700',
    color: '#94A3B8',
  },
  profileDetailValue: {
    fontSize: 12,
    fontWeight: '700',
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
    fontWeight: '700',
    color: '#0047BA',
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
    fontWeight: '800',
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
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  noticeTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0047BA',
  },
  announcementDate: {
    fontSize: 10.5,
    color: '#64748B',
  },
  announcementTitle: {
    fontSize: 13,
    fontWeight: '700',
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
    backgroundColor: '#0047BA',
    borderColor: '#0047BA',
  },
  dayTabButtonText: {
    fontSize: 12,
    fontWeight: '700',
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
    fontWeight: '700',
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
    fontWeight: '800',
    color: '#0F172A',
  },
  todayPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  todayPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0047BA',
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
    backgroundColor: '#EFF6FF',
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
    fontWeight: '800',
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
    fontWeight: '700',
    color: '#DC2626',
  },
  termAmount: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  lateFineText: {
    fontSize: 10,
    color: '#DC2626',
    marginTop: 3,
    fontWeight: '600',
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
    fontWeight: '800',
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
    fontWeight: '700',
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
    fontWeight: '800',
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
    fontWeight: '800',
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
    fontWeight: '700',
    color: '#94A3B8',
  },
  receiptMetaVal: {
    fontSize: 11.5,
    color: '#1E293B',
    fontWeight: '600',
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
    fontWeight: '800',
    color: '#0F172A',
  },
  durationPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
  },
  durationPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0047BA',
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
    fontWeight: '600',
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
    fontWeight: '700',
    color: '#94A3B8',
    marginBottom: 4,
  },
  attendanceStatVal: {
    fontSize: 18,
    fontWeight: '800',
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
    fontWeight: '700',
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
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  presentText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#15803D',
  },
  absentText: {
    fontSize: 11.5,
    fontWeight: '600',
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
    fontWeight: '700',
    color: '#94A3B8',
  },
  historyMetaVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0047BA',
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
    fontWeight: '800',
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
    fontWeight: '700',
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
    backgroundColor: '#0047BA',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  applyLeaveTopBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  applyLeaveEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#0047BA',
    marginTop: 14,
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  applyLeaveEmptyBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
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
    fontWeight: '800',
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
    fontWeight: '600',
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
  dropdownOption: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownOptionActive: {
    backgroundColor: '#EFF6FF',
  },
  dropdownOptionText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
  },
  dropdownOptionTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  formRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  formFieldLabel: {
    fontSize: 13,
    fontWeight: '600',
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
    fontWeight: '500',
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
    fontWeight: '500',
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
    fontWeight: '600',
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
    fontWeight: '700',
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
    backgroundColor: '#1E40AF',
  },
  modalSubmitBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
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
    fontWeight: '800',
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
    fontWeight: '700',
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
    borderColor: '#1E40AF',
  },
  calendarDaySelected: {
    backgroundColor: '#1E40AF',
  },
  calendarDayText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  calendarDayTodayText: {
    color: '#1E40AF',
    fontWeight: '800',
  },
  calendarDaySelectedText: {
    color: '#FFFFFF',
    fontWeight: '800',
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
    fontWeight: '700',
    color: '#475569',
  },
  calendarTimeChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  calendarTimeChipActive: {
    backgroundColor: '#1E40AF',
  },
  calendarTimeChipText: {
    fontSize: 11.5,
    fontWeight: '700',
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
    backgroundColor: '#EFF6FF',
  },
  calendarQuickBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E40AF',
  },
  calendarCancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  calendarCancelBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#475569',
  },
  leaveActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 8,
  },
  leaveActionHint: {
    fontSize: 11,
    fontWeight: '600',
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
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  resendOtpBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1E40AF',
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
    fontWeight: '700',
    color: '#FFFFFF',
  },
  incomingQrBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  incomingQrBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1E40AF',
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
    fontWeight: '800',
    color: '#0F172A',
  },
  qrImage: {
    width: 210,
    height: 210,
    marginVertical: 6,
  },
  qrMetaText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#15803D',
  },
  qrMetaSubText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
});
