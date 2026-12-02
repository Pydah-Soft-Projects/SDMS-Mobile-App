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
  Receipt,
  Calendar,
  CreditCard,
  Wrench,
  Clock,
  User,
  Building,
  Phone,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  XCircle,
  RotateCw,
  ChevronRight,
  Info,
  Coffee,
  Sun,
  Moon,
  Cookie,
  FileText,
  Tag,
  Plus,
  X,
  Send,
  Check,
} from 'lucide-react-native';
import api from '../config/api';
import SweetAlert from './SweetAlert';
import { useParentTranslation } from '../utils/parentTranslations';

export interface StudentHostelViewProps {
  hostelData: any;
  onRefresh?: () => Promise<void> | void;
  user?: any;
}

export default function StudentHostelView({
  hostelData,
  onRefresh,
  user,
}: StudentHostelViewProps) {
  const { pt } = useParentTranslation();
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [selectedMenuIndex, setSelectedMenuIndex] = useState<number>(0);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Leave Application Form State
  const [showApplyModal, setShowApplyModal] = useState<boolean>(false);
  const [applyType, setApplyType] = useState<string>('Outing');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [gatePassTime, setGatePassTime] = useState<string>('05:00 PM');
  const [parentContact, setParentContact] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [submittingLeave, setSubmittingLeave] = useState<boolean>(false);

  const hasAccount = Boolean(
    (hostelData?.hasHostelAccount && hostelData?.data) ||
      (hostelData?.data?.allocation?.roomNumber && hostelData?.data?.allocation?.roomNumber !== 'Not Assigned') ||
      hostelData?.allocation ||
      hostelData?.room_no
  );

  const data = hostelData?.data || hostelData || {};
  const student = data.student || {};
  const allocation = data.allocation || {};
  const fees = data.fees || {};
  const payments = Array.isArray(data.payments) ? data.payments : [];
  const leaves = Array.isArray(data.leaves) ? data.leaves : [];
  const complaints = Array.isArray(data.complaints) ? data.complaints : [];
  const attendance = data.attendance || { stats: {}, recentRecords: [] };
  const requestsHistory = Array.isArray(data.requestsHistory) ? data.requestsHistory : [];
  const menus = Array.isArray(data.menus) ? data.menus : [];
  const announcements = Array.isArray(data.announcements) ? data.announcements : [];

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

  // Filter out any past/old dates - keep today and upcoming menus
  const activeMenus = useMemo(() => {
    if (!menus || menus.length === 0) return [];
    const todayLocalYMD = getLocalDateYMD(new Date());

    return menus
      .filter((m: any) => {
        if (!m.date) return false;
        const d = new Date(m.date);
        if (isNaN(d.getTime())) return false;
        const dLocalYMD = getLocalDateYMD(d);
        const dUtcYMD = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
        return dLocalYMD >= todayLocalYMD || dUtcYMD >= todayLocalYMD;
      })
      .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [menus]);

  // Resolve today's menu
  const todayMenu = useMemo(() => {
    if (data.todayMenu && isSameCalendarDay(data.todayMenu.date)) {
      return data.todayMenu;
    }
    if (!menus || menus.length === 0) return null;
    const matchToday = menus.find((m: any) => isSameCalendarDay(m.date));
    return matchToday || null;
  }, [data.todayMenu, menus]);

  const todayMeals = todayMenu?.meals || {};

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

  const isTodayMenuUpdated = hasMealsUpdated(todayMenu);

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

  useEffect(() => {
    if (student.parentPhone || student.motherPhone) {
      setParentContact(student.parentPhone || student.motherPhone || '');
    }
  }, [student.parentPhone, student.motherPhone]);

  const calculatedDays = useMemo(() => {
    if (!startDate || !endDate) return 1;
    const s = new Date(startDate);
    const e = new Date(endDate);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
    const diff = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  }, [startDate, endDate]);

  const handleOpenApplyModal = (defaultType = 'Outing') => {
    const todayStr = getLocalDateYMD(new Date());
    setApplyType(defaultType);
    setStartDate(todayStr);
    setEndDate(defaultType === 'Outing' ? todayStr : '');
    setGatePassTime(defaultType === 'Outing' ? '05:00 PM' : '08:00 AM');
    setParentContact(student.parentPhone || student.motherPhone || '');
    setReason('');
    setShowApplyModal(true);
  };

  const handleApplyPresetDates = (daysOffset: number, isSameDay = false) => {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    const startStr = getLocalDateYMD(d);
    setStartDate(startStr);
    if (isSameDay) {
      setEndDate(startStr);
    }
  };

  const handleSubmitLeave = async () => {
    if (!startDate.trim() || !endDate.trim()) {
      SweetAlert.warning(pt('Dates Required'), pt('Please provide both the start date and return date (YYYY-MM-DD).'));
      return;
    }
    if (!reason.trim()) {
      SweetAlert.warning(pt('Reason Required'), pt('Please enter the purpose or reason for your leave application.'));
      return;
    }

    try {
      setSubmittingLeave(true);
      const payload = {
        applicationType: applyType,
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        gatePassDateTime: `${startDate.trim()} ${gatePassTime.trim()}`,
        numberOfDays: calculatedDays,
        reason: reason.trim(),
        parentPhone: parentContact.trim(),
      };

      const res = await api.post('/hostel/apply-leave', payload);
      if (res.data && res.data.success) {
        SweetAlert.success(
          pt('Application Submitted'),
          pt('Your leave request has been submitted successfully and is pending warden approval.')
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

  const formatCurrency = (amount: any) => {
    const num = Number(amount) || 0;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(num);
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
        {mealItems.map((item, idx) => {
          const itemName = typeof item === 'string' ? item : item?.name || '';
          return (
            <View key={idx} style={styles.mealItemRow}>
              <View style={styles.mealItemBullet} />
              <Text style={styles.mealItemText}>{itemName}</Text>
            </View>
          );
        })}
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

  const tabList = [
    { id: 'overview', label: pt('Resident Profile'), icon: User },
    {
      id: 'menu',
      label: pt('Mess Menu'),
      icon: Utensils,
      badge: isTodayMenuUpdated ? pt('Updated') : pt('Not Updated'),
      badgeType: isTodayMenuUpdated ? 'success' : 'warning',
    },
    { id: 'fees', label: pt('Fees & Receipts'), icon: Receipt, badge: payments.length ? String(payments.length) : undefined },
    { id: 'leaves', label: pt('Leaves & Pass'), icon: ShieldCheck, badge: leaves.length ? String(leaves.length) : undefined },
    { id: 'attendance', label: pt('Attendance'), icon: Calendar },
    { id: 'complaints', label: pt('Complaints'), icon: Wrench, badge: complaints.length ? String(complaints.length) : undefined },
    { id: 'history', label: pt('Allocation History'), icon: Clock, badge: requestsHistory.length ? String(requestsHistory.length) : undefined },
  ];

  return (
    <View style={styles.container}>
      {/* Top Header Card */}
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
      </View>

      {/* Quick KPI Overview Cards (2x2 Grid) */}
      <View style={styles.kpiGrid}>
        {/* Card 1: Room Allocation */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiCardHeader}>
            <Text style={styles.kpiCardTag}>{pt('ROOM ALLOCATION')}</Text>
            <View style={[styles.kpiIconBox, { backgroundColor: '#EFF6FF' }]}>
              <Bed size={16} color="#0047BA" />
            </View>
          </View>
          <Text style={styles.kpiCardMainVal}>
            {pt('Room')} {allocation.roomNumber || data.room_no || 'N/A'}
          </Text>
          <Text style={styles.kpiCardSub} numberOfLines={1}>
            {pt('Bed')} {allocation.bedNumber || '—'} • {allocation.categoryName || pt('Standard')}
          </Text>
          <View style={styles.kpiCardFooter}>
            <Text style={styles.kpiCardFooterText}>
              {pt('Locker')}: <Text style={styles.boldDarkText}>{allocation.lockerNumber || '—'}</Text>
            </Text>
            <Text style={styles.kpiCardFooterText}>
              {pt('Code')}: <Text style={styles.boldDarkText}>{allocation.hostelCode || 'GH'}</Text>
            </Text>
          </View>
        </View>

        {/* Card 2: Food & Diet */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiCardHeader}>
            <Text style={styles.kpiCardTag}>{pt('MESS & MEALS')}</Text>
            <View style={[styles.kpiIconBox, { backgroundColor: '#ECFDF5' }]}>
              <Utensils size={16} color="#059669" />
            </View>
          </View>
          <Text style={styles.kpiCardMainVal}>
            {allocation.mealType === 'non-veg' ? `${pt('Non-Veg')} 🍗` : `${pt('Vegetarian')} 🥦`}
          </Text>
          <Text style={styles.kpiCardSub} numberOfLines={1}>
            {pt('Full Board')} • {allocation.hostelCode || pt('Hostel')}
          </Text>
          <View style={styles.kpiCardFooter}>
            <Text style={styles.kpiCardFooterText}>
              {pt('Admit')}: <Text style={styles.boldDarkText}>{formatDate(allocation.admitDate)}</Text>
            </Text>
          </View>
        </View>

        {/* Card 3: Fee Summary */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiCardHeader}>
            <Text style={styles.kpiCardTag}>{pt('FEE SUMMARY')}</Text>
            <View style={[styles.kpiIconBox, { backgroundColor: '#FEF3C7' }]}>
              <CreditCard size={16} color="#D97706" />
            </View>
          </View>
          <Text style={styles.kpiCardMainVal}>
            {formatCurrency(fees.totalCalculatedFee)}
          </Text>
          <View style={styles.feeSubRow}>
            <Text style={styles.kpiCardSub}>
              {pt('Paid')}: <Text style={{ color: '#16A34A', fontWeight: '700' }}>{formatCurrency(fees.totalPaid)}</Text>
            </Text>
            <Text style={styles.kpiCardSub}>
              {pt('Due')}: <Text style={{ color: fees.balanceDue > 0 ? '#DC2626' : '#16A34A', fontWeight: '700' }}>{formatCurrency(fees.balanceDue)}</Text>
            </Text>
          </View>
          <View style={styles.kpiCardFooter}>
            <View
              style={[
                styles.miniStatusBadge,
                {
                  backgroundColor:
                    fees.balanceDue === 0 && fees.totalCalculatedFee > 0
                      ? '#DCFCE7'
                      : fees.totalPaid > 0
                      ? '#FEF3C7'
                      : '#FEE2E2',
                },
              ]}
            >
              <Text
                style={[
                  styles.miniStatusText,
                  {
                    color:
                      fees.balanceDue === 0 && fees.totalCalculatedFee > 0
                        ? '#15803D'
                        : fees.totalPaid > 0
                        ? '#B45309'
                        : '#DC2626',
                  },
                ]}
              >
                {fees.balanceDue === 0 && fees.totalCalculatedFee > 0
                  ? pt('Fully Paid')
                  : fees.totalPaid > 0
                  ? pt('Partially Paid')
                  : pt('Payment Due')}
              </Text>
            </View>
          </View>
        </View>

        {/* Card 4: Attendance Stats */}
        <View style={styles.kpiCard}>
          <View style={styles.kpiCardHeader}>
            <Text style={styles.kpiCardTag}>{pt('ATTENDANCE')}</Text>
            <View style={[styles.kpiIconBox, { backgroundColor: '#EFF6FF' }]}>
              <Calendar size={16} color="#0047BA" />
            </View>
          </View>
          <Text style={styles.kpiCardMainVal}>
            {attendance.stats?.totalDays || 0} {pt('Days')}
          </Text>
          <Text style={styles.kpiCardSub} numberOfLines={1}>
            M: {attendance.stats?.morningPresent || 0} • E: {attendance.stats?.eveningPresent || 0}
          </Text>
          <View style={styles.kpiCardFooter}>
            <Text style={styles.kpiCardFooterText}>
              {pt('Leaves')}: <Text style={styles.boldDarkText}>{leaves.length}</Text>
            </Text>
            <Text style={styles.kpiCardFooterText}>
              {pt('Tickets')}: <Text style={styles.boldDarkText}>{complaints.length}</Text>
            </Text>
          </View>
        </View>
      </View>

      {/* Today's Mess Menu Card (Banner positioned directly below KPI cards, matching web) */}
      <View style={styles.todayMenuCard}>
        <View style={styles.todayMenuHeader}>
          <View style={styles.todayMenuHeaderLeft}>
            <View style={styles.todayMenuIconBox}>
              <Utensils size={18} color="#0047BA" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.todayMenuTitleRow}>
                <Text style={styles.todayMenuTitle}>{pt("Today's Mess Menu")}</Text>
                <View
                  style={[
                    styles.menuStatusPill,
                    {
                      backgroundColor: isTodayMenuUpdated ? '#DCFCE7' : '#FEF3C7',
                      borderColor: isTodayMenuUpdated ? '#BBF7D0' : '#FDE68A',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: isTodayMenuUpdated ? '#16A34A' : '#D97706' },
                    ]}
                  />
                  <Text
                    style={[
                      styles.menuStatusPillText,
                      { color: isTodayMenuUpdated ? '#15803D' : '#B45309' },
                    ]}
                  >
                    {isTodayMenuUpdated ? pt('Updated') : pt('Not Updated')}
                  </Text>
                </View>
              </View>
              <Text style={styles.todayMenuDateText}>
                {formatDate(todayMenu?.date || new Date())} • {pt('Daily 4-session schedule')}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.weeklyMenuLink}
            onPress={() => setActiveTab('menu')}
            activeOpacity={0.7}
          >
            <Text style={styles.weeklyMenuLinkText}>{pt('Full Menu')}</Text>
            <ChevronRight size={14} color="#0047BA" />
          </TouchableOpacity>
        </View>

        {/* {!isTodayMenuUpdated && (
          <View style={styles.notUpdatedNoticeBanner}>
            <Info size={14} color="#D97706" style={{ marginTop: 1 }} />
            <Text style={styles.notUpdatedNoticeText}>
              Today's mess menu schedule has not been updated yet by hostel mess management.
            </Text>
          </View>
        )} */}

        {/* 4 Sessions Grid in 2x2 for clean mobile layout */}
        <View style={styles.mealSessionsGrid}>
          {/* Breakfast */}
          <View style={styles.mealSessionBox}>
            <View style={styles.mealSessionBoxHeader}>
              <View style={styles.sessionTitleRow}>
                <Sun size={14} color="#D97706" />
                <Text style={[styles.sessionTitle, { color: '#D97706' }]}>{pt('Breakfast')}</Text>
              </View>
            </View>
            {renderMealList(todayMeals.breakfast)}
          </View>

          {/* Lunch */}
          <View style={styles.mealSessionBox}>
            <View style={styles.mealSessionBoxHeader}>
              <View style={styles.sessionTitleRow}>
                <Coffee size={14} color="#0047BA" />
                <Text style={[styles.sessionTitle, { color: '#0047BA' }]}>{pt('Lunch')}</Text>
              </View>
            </View>
            {renderMealList(todayMeals.lunch)}
          </View>

          {/* Snacks & Tea */}
          <View style={styles.mealSessionBox}>
            <View style={styles.mealSessionBoxHeader}>
              <View style={styles.sessionTitleRow}>
                <Cookie size={14} color="#7C3AED" />
                <Text style={[styles.sessionTitle, { color: '#7C3AED' }]}>{pt('Snacks & Tea')}</Text>
              </View>
            </View>
            {renderMealList(todayMeals.snacks)}
          </View>

          {/* Dinner */}
          <View style={styles.mealSessionBox}>
            <View style={styles.mealSessionBoxHeader}>
              <View style={styles.sessionTitleRow}>
                <Moon size={14} color="#0284C7" />
                <Text style={[styles.sessionTitle, { color: '#0284C7' }]}>{pt('Dinner')}</Text>
              </View>
            </View>
            {renderMealList(todayMeals.dinner)}
          </View>
        </View>
      </View>

      {/* Tabs Navigation Bar (Horizontal Scroll) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsScrollContent}
        style={styles.tabsContainer}
      >
        {tabList.map((tab) => {
          const isCurrent = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <TouchableOpacity
              key={tab.id}
              style={[styles.tabButton, isCurrent && styles.tabButtonActive]}
              onPress={() => setActiveTab(tab.id)}
              activeOpacity={0.7}
            >
              <Icon size={14} color={isCurrent ? '#0047BA' : '#64748B'} />
              <Text style={[styles.tabButtonText, isCurrent && styles.tabButtonTextActive]}>
                {tab.label}
              </Text>
              {tab.badge && (
                <View
                  style={[
                    styles.tabBadge,
                    {
                      backgroundColor:
                        tab.badgeType === 'success'
                          ? '#DCFCE7'
                          : tab.badgeType === 'warning'
                          ? '#FEF3C7'
                          : isCurrent
                          ? '#EFF6FF'
                          : '#F1F5F9',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabBadgeText,
                      {
                        color:
                          tab.badgeType === 'success'
                            ? '#15803D'
                            : tab.badgeType === 'warning'
                            ? '#B45309'
                            : isCurrent
                            ? '#0047BA'
                            : '#64748B',
                      },
                    ]}
                  >
                    {tab.badge}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* TAB 1: Resident Profile Overview */}
      {activeTab === 'overview' && (
        <View style={styles.tabContentSection}>
          {/* Student Profile Card */}
          <View style={styles.profileCard}>
            <View style={styles.profileHeader}>
              {student.studentPhoto ? (
                <Image
                  source={{ uri: student.studentPhoto }}
                  style={styles.profilePhoto}
                />
              ) : (
                <View style={styles.profileAvatarPlaceholder}>
                  <Text style={styles.profileAvatarText}>
                    {student.name ? student.name.charAt(0) : 'S'}
                  </Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.profileName}>{student.name || pt('Student Resident')}</Text>
                <Text style={styles.profileAdmission}>{student.admissionNumber || 'N/A'}</Text>
                <Text style={styles.profileCourse}>
                  {student.course || pt('Degree')} {student.branch ? `• ${student.branch}` : ''}
                </Text>
              </View>
            </View>

            {/* Quick 6 Grid Items */}
            <View style={styles.profileDetailsGrid}>
              <View style={styles.profileDetailBox}>
                <Text style={styles.profileDetailLabel}>{pt('ROLL NUMBER')}</Text>
                <Text style={styles.profileDetailValue}>{student.rollNumber || 'N/A'}</Text>
              </View>
              <View style={styles.profileDetailBox}>
                <Text style={styles.profileDetailLabel}>{pt('ACADEMIC YEAR')}</Text>
                <Text style={styles.profileDetailValue}>{allocation.academicYear || 'N/A'}</Text>
              </View>
              <View style={styles.profileDetailBox}>
                <Text style={styles.profileDetailLabel}>{pt('YEAR & BATCH')}</Text>
                <Text style={styles.profileDetailValue}>
                  {student.year ? `${pt('Year')} ${student.year}` : `${pt('Year')} —`} ({student.batch || `${pt('Batch')} —`})
                </Text>
              </View>
              <View style={styles.profileDetailBox}>
                <Text style={styles.profileDetailLabel}>{pt('STUDENT PHONE')}</Text>
                <Text style={styles.profileDetailValue}>{student.studentPhone || 'N/A'}</Text>
              </View>
              <View style={styles.profileDetailBox}>
                <Text style={styles.profileDetailLabel}>{pt('PARENT PHONE')}</Text>
                <Text style={styles.profileDetailValue}>
                  {student.parentPhone || student.motherPhone || 'N/A'}
                </Text>
              </View>
              <View style={styles.profileDetailBox}>
                <Text style={styles.profileDetailLabel}>{pt('INSTITUTION')}</Text>
                <Text style={styles.profileDetailValue} numberOfLines={1}>
                  {student.college?.name || 'Pydah Educational Institutions'}
                </Text>
              </View>
            </View>

            {/* Quick Action Button */}
            <TouchableOpacity
              style={styles.reportIssueBtn}
              onPress={() => setActiveTab('complaints')}
              activeOpacity={0.8}
            >
              <Wrench size={14} color="#0047BA" />
              <Text style={styles.reportIssueBtnText}>{pt('Report Hostel Maintenance Issue')}</Text>
            </TouchableOpacity>
          </View>

          {/* Notices & Announcements Card if any */}
          {announcements.length > 0 && (
            <View style={styles.announcementsSection}>
              <View style={styles.announcementsHeader}>
                <Sparkles size={16} color="#D97706" />
                <Text style={styles.announcementsTitle}>{pt('Hostel Notices & Announcements')}</Text>
              </View>
              {announcements.map((ann: any) => (
                <View key={ann.id || ann._id} style={styles.announcementCard}>
                  <View style={styles.announcementCardTop}>
                    <View style={styles.noticeTag}>
                      <Text style={styles.noticeTagText}>{pt('Notice')}</Text>
                    </View>
                    <Text style={styles.announcementDate}>{formatDate(ann.createdAt)}</Text>
                  </View>
                  <Text style={styles.announcementTitle}>{ann.title}</Text>
                  <Text style={styles.announcementDesc}>{ann.description}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {/* TAB 2: Mess Menu */}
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
              {/* Day selection horizontal tabs */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.daySelectorScroll}
              >
                {activeMenus.map((m: any, idx: number) => {
                  const isSelected = selectedMenuIndex === idx;
                  const menuDate = formatDate(m.date);
                  const isToday = isSameCalendarDay(m.date);
                  const tomorrowDate = new Date();
                  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
                  const isTomorrow = isSameCalendarDay(m.date, tomorrowDate);
                  const isUpdated = hasMealsUpdated(m);

                  const tabLabel = isToday
                    ? `${pt('Today')} (${menuDate})`
                    : isTomorrow
                    ? `${pt('Tomorrow')} (${menuDate})`
                    : menuDate;

                  return (
                    <TouchableOpacity
                      key={m.id || idx}
                      style={[
                        styles.dayTabButton,
                        isSelected && styles.dayTabButtonActive,
                      ]}
                      onPress={() => setSelectedMenuIndex(idx)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.dayTabButtonText,
                          isSelected && styles.dayTabButtonTextActive,
                        ]}
                      >
                        {tabLabel}
                      </Text>
                      {!isUpdated && (
                        <View
                          style={[
                            styles.miniNotUpdatedBadge,
                            isSelected && { backgroundColor: 'rgba(255,255,255,0.25)' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniNotUpdatedBadgeText,
                              isSelected && { color: '#FFFFFF' },
                            ]}
                          >
                            {pt('Pending')}
                          </Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Selected Day Meals Grid */}
              {(() => {
                const currentMenu =
                  activeMenus[selectedMenuIndex] || activeMenus[0] || todayMenu;
                const meals = currentMenu?.meals || {};
                const isSelectedToday = isSameCalendarDay(currentMenu?.date);
                const isCurrentUpdated = hasMealsUpdated(currentMenu);

                return (
                  <View style={styles.dayMenuDetailContainer}>
                    <View style={styles.dayMenuHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={styles.dayMenuDateHeader}>
                            {pt('Menu for')} {formatDate(currentMenu?.date)}
                          </Text>
                          {isSelectedToday && (
                            <View style={styles.todayPill}>
                              <Text style={styles.todayPillText}>{pt('Today')}</Text>
                            </View>
                          )}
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

      {/* TAB 3: Fees & Receipts */}
      {activeTab === 'fees' && (
        <View style={styles.tabContentSection}>
          {/* Term Breakdown Cards */}
          <View style={styles.termsRow}>
            {['term1', 'term2', 'term3'].map((termKey, idx) => {
              const termData = fees[termKey] || { amount: 0, lateFee: 0 };
              return (
                <View key={termKey} style={styles.termCard}>
                  <View style={styles.termHeaderRow}>
                    <Text style={styles.termTitle}>{pt('TERM')} {idx + 1}</Text>
                    {termData.lateFeeApplied && (
                      <View style={styles.lateFeeBadge}>
                        <Text style={styles.lateFeeBadgeText}>{pt('Late Fee')}</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.termAmount}>{formatCurrency(termData.amount)}</Text>
                  {termData.lateFee > 0 ? (
                    <Text style={styles.lateFineText}>
                      {pt('Fine')}: +{formatCurrency(termData.lateFee)}
                    </Text>
                  ) : (
                    <Text style={styles.noLateFineText}>{pt('No Late Fine')}</Text>
                  )}
                </View>
              );
            })}
          </View>

          {/* Payment Receipts Section */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Receipt size={18} color="#0047BA" />
                <View>
                  <Text style={styles.sectionCardTitle}>{pt('Payment Receipts')}</Text>
                  <Text style={styles.sectionCardSubtitle}>
                    {pt('Official payment and transaction logs')}
                  </Text>
                </View>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{payments.length}</Text>
              </View>
            </View>

            {payments.length === 0 ? (
              <View style={styles.innerEmptyBox}>
                <Receipt size={32} color="#94A3B8" />
                <Text style={styles.innerEmptyTitle}>{pt('No Payment Records')}</Text>
                <Text style={styles.innerEmptySub}>
                  {pt('No fee payments have been logged for this hostel account yet.')}
                </Text>
              </View>
            ) : (
              <View style={styles.itemListContainer}>
                {payments.map((p: any) => {
                  const isSuccess = (p.status || '').toLowerCase() === 'success';
                  return (
                    <View key={p.id || p.receiptNumber} style={styles.receiptCard}>
                      <View style={styles.receiptCardHeader}>
                        <View>
                          <Text style={styles.receiptNumber}>{pt('Receipt')} #{p.receiptNumber}</Text>
                          <Text style={styles.receiptDate}>{formatDate(p.paymentDate)}</Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={styles.receiptAmount}>{formatCurrency(p.amount)}</Text>
                          <View
                            style={[
                              styles.miniStatusBadge,
                              { backgroundColor: isSuccess ? '#DCFCE7' : '#FEF3C7' },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniStatusText,
                                { color: isSuccess ? '#15803D' : '#B45309' },
                              ]}
                            >
                              {p.status ? pt(p.status) : pt('Success')}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View style={styles.receiptMetaGrid}>
                        <View style={styles.receiptMetaItem}>
                          <Text style={styles.receiptMetaLabel}>{pt('TERM')}</Text>
                          <Text style={styles.receiptMetaVal}>{p.term || pt('General')}</Text>
                        </View>
                        <View style={styles.receiptMetaItem}>
                          <Text style={styles.receiptMetaLabel}>{pt('METHOD')}</Text>
                          <Text style={styles.receiptMetaVal}>{p.paymentMethod ? pt(p.paymentMethod) : pt('Online')}</Text>
                        </View>
                        <View style={styles.receiptMetaItemFull}>
                          <Text style={styles.receiptMetaLabel}>{pt('TRANSACTION / UTR')}</Text>
                          <Text style={styles.receiptMetaVal} numberOfLines={1}>
                            {p.transactionId !== 'N/A' ? p.transactionId : p.notes || '—'}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      )}

      {/* TAB 4: Leaves & Gate Pass */}
      {activeTab === 'leaves' && (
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
                onPress={() => handleOpenApplyModal('Outing')}
                activeOpacity={0.8}
              >
                <Plus size={14} color="#FFFFFF" />
                <Text style={styles.applyLeaveTopBtnText}>{pt('Apply Leave')}</Text>
              </TouchableOpacity>
            </View>

            {leaves.length === 0 ? (
              <View style={styles.innerEmptyBox}>
                <ShieldCheck size={36} color="#94A3B8" />
                <Text style={styles.innerEmptyTitle}>{pt('No Leave History')}</Text>
                <Text style={styles.innerEmptySub}>
                  {pt('No outing or gate pass applications submitted so far.')}
                </Text>
                <TouchableOpacity
                  style={styles.applyLeaveEmptyBtn}
                  onPress={() => handleOpenApplyModal('Leave')}
                  activeOpacity={0.8}
                >
                  <Plus size={15} color="#FFFFFF" />
                  <Text style={styles.applyLeaveEmptyBtnText}>{pt('Apply for Leave / Gate Pass')}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.itemListContainer}>
                {leaves.map((l: any) => {
                  const statusStr = (l.status || '').toLowerCase();
                  const isApproved = statusStr === 'approved';
                  const isRejected = statusStr === 'rejected';

                  return (
                    <View key={l.id || l._id} style={styles.recordCard}>
                      <View style={styles.recordCardHeader}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.recordTitle}>{l.applicationType ? pt(l.applicationType) : pt('Leave')}</Text>
                            <View style={styles.durationPill}>
                              <Text style={styles.durationPillText}>{l.numberOfDays || 1}d</Text>
                            </View>
                          </View>
                          <Text style={styles.recordDateRange}>
                            {formatDate(l.startDate)} - {formatDate(l.endDate)}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusBadge,
                            {
                              backgroundColor: isApproved
                                ? '#DCFCE7'
                                : isRejected
                                ? '#FEE2E2'
                                : '#FEF3C7',
                              borderColor: isApproved
                                ? '#BBF7D0'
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
                          {pt('Gate Pass')}: {formatDateTime(l.gatePassDateTime)}
                        </Text>
                        <Text style={styles.recordFooterText}>
                          {pt('Submitted')}: {formatDate(l.createdAt)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      )}

      {/* TAB 5: Attendance */}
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
                      <View style={styles.attendanceStatusChip}>
                        <Text style={styles.attendanceChipLabel}>{pt('Morning')}:</Text>
                        {att.morning ? (
                          <View style={styles.presentPill}>
                            <CheckCircle2 size={12} color="#16A34A" />
                            <Text style={styles.presentText}>{pt('Present')}</Text>
                          </View>
                        ) : (
                          <View style={styles.absentPill}>
                            <XCircle size={12} color="#94A3B8" />
                            <Text style={styles.absentText}>{pt('Absent')}</Text>
                          </View>
                        )}
                      </View>

                      <View style={styles.attendanceStatusChip}>
                        <Text style={styles.attendanceChipLabel}>{pt('Evening')}:</Text>
                        {att.evening ? (
                          <View style={styles.presentPill}>
                            <CheckCircle2 size={12} color="#16A34A" />
                            <Text style={styles.presentText}>{pt('Present')}</Text>
                          </View>
                        ) : (
                          <View style={styles.absentPill}>
                            <XCircle size={12} color="#94A3B8" />
                            <Text style={styles.absentText}>{pt('Absent')}</Text>
                          </View>
                        )}
                      </View>

                      <View style={styles.attendanceStatusChip}>
                        <Text style={styles.attendanceChipLabel}>{pt('Night')}:</Text>
                        {att.night ? (
                          <View style={styles.presentPill}>
                            <CheckCircle2 size={12} color="#16A34A" />
                            <Text style={styles.presentText}>{pt('Present')}</Text>
                          </View>
                        ) : (
                          <View style={styles.absentPill}>
                            <XCircle size={12} color="#94A3B8" />
                            <Text style={styles.absentText}>{pt('Absent')}</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>
      )}

      {/* TAB 6: Complaints */}
      {activeTab === 'complaints' && (
        <View style={styles.tabContentSection}>
          <View style={styles.sectionCard}>
            <View style={styles.sectionCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Wrench size={18} color="#0047BA" />
                <View>
                  <Text style={styles.sectionCardTitle}>{pt('Complaints & Maintenance')}</Text>
                  <Text style={styles.sectionCardSubtitle}>
                    {pt('Issues reported regarding room facilities')}
                  </Text>
                </View>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{complaints.length}</Text>
              </View>
            </View>

            {complaints.length === 0 ? (
              <View style={styles.innerEmptyBox}>
                <Wrench size={32} color="#94A3B8" />
                <Text style={styles.innerEmptyTitle}>{pt('No Maintenance Complaints')}</Text>
                <Text style={styles.innerEmptySub}>
                  {pt('No issues or grievances have been lodged for your room.')}
                </Text>
              </View>
            ) : (
              <View style={styles.itemListContainer}>
                {complaints.map((c: any) => {
                  const statusStr = (c.currentStatus || '').toLowerCase();
                  const isResolved = statusStr === 'closed' || statusStr === 'resolved';

                  return (
                    <View key={c.id || c._id} style={styles.recordCard}>
                      <View style={styles.recordCardHeader}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <Text style={styles.recordTitle}>{c.category}</Text>
                            <View style={styles.categorySubPill}>
                              <Text style={styles.categorySubPillText}>
                                {c.subCategory || pt('General')}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.priorityText}>
                            {pt('Priority')}: <Text style={styles.boldDarkText}>{c.priority ? pt(c.priority) : pt('medium')}</Text>
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusBadge,
                            {
                              backgroundColor: isResolved ? '#DCFCE7' : '#FEF3C7',
                              borderColor: isResolved ? '#BBF7D0' : '#FDE68A',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: isResolved ? '#15803D' : '#B45309' },
                            ]}
                          >
                            {c.currentStatus ? pt(c.currentStatus) : pt('Open')}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.complaintDesc}>{c.description}</Text>

                      <View style={styles.recordFooter}>
                        <Text style={styles.recordFooterText}>
                          {pt('Reported')}: {formatDate(c.createdAt)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      )}

      {/* TAB 7: Allocation History */}
      {activeTab === 'history' && (
        <View style={styles.tabContentSection}>
          <View style={styles.sectionCard}>
            <View style={styles.sectionCardHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Clock size={18} color="#0047BA" />
                <View>
                  <Text style={styles.sectionCardTitle}>{pt('Allocation & Tenure History')}</Text>
                  <Text style={styles.sectionCardSubtitle}>
                    {pt('Past and current academic year registrations')}
                  </Text>
                </View>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{requestsHistory.length}</Text>
              </View>
            </View>

            {requestsHistory.length === 0 ? (
              <View style={styles.innerEmptyBox}>
                <Clock size={32} color="#94A3B8" />
                <Text style={styles.innerEmptyTitle}>{pt('No Past Allocation History')}</Text>
                <Text style={styles.innerEmptySub}>
                  {pt('No previous academic year allocations recorded.')}
                </Text>
              </View>
            ) : (
              <View style={styles.itemListContainer}>
                {requestsHistory.map((req: any) => {
                  const isActive = (req.status || '').toLowerCase() === 'active';
                  return (
                    <View key={req.id || req._id} style={styles.recordCard}>
                      <View style={styles.recordCardHeader}>
                        <View>
                          <Text style={styles.recordTitle}>
                            {pt('AY')} {req.academicYear || pt('Previous')}
                          </Text>
                          <Text style={styles.hostelCodeText}>
                            {pt('Hostel')}: {req.hostelCode || 'GH'} • {pt('Meal')}: {req.mealType === 'non-veg' ? pt('non-veg') : pt('veg')}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.statusBadge,
                            {
                              backgroundColor: isActive ? '#DCFCE7' : '#F1F5F9',
                              borderColor: isActive ? '#BBF7D0' : '#E2E8F0',
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              { color: isActive ? '#15803D' : '#64748B' },
                            ]}
                          >
                            {req.status ? pt(req.status) : pt('Past')}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.historyMetaGrid}>
                        <View style={styles.historyMetaItem}>
                          <Text style={styles.historyMetaLabel}>{pt('ROOM')}</Text>
                          <Text style={styles.historyMetaVal}>{req.roomNumber || '—'}</Text>
                        </View>
                        <View style={styles.historyMetaItem}>
                          <Text style={styles.historyMetaLabel}>{pt('BED')}</Text>
                          <Text style={styles.historyMetaVal}>{req.bedNumber || '—'}</Text>
                        </View>
                        <View style={styles.historyMetaItem}>
                          <Text style={styles.historyMetaLabel}>{pt('LOCKER')}</Text>
                          <Text style={styles.historyMetaVal}>{req.lockerNumber || '—'}</Text>
                        </View>
                      </View>

                      <View style={styles.recordFooter}>
                        <Text style={styles.recordFooterText}>
                          {pt('Allocated')}: {formatDate(req.allocatedAt || req.joiningDate || req.admitDate)}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      )}
      {/* Leave Application Modal */}
      <Modal
        visible={showApplyModal}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (!submittingLeave) setShowApplyModal(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContainer}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={styles.modalHeaderIconBox}>
                  <ShieldCheck size={18} color="#0047BA" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{pt('Hostel Leave Application')}</Text>
                  <Text style={styles.modalSubtitle}>{pt('Apply for gate pass or home visit permission')}</Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setShowApplyModal(false)}
                disabled={submittingLeave}
              >
                <X size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalBodyScroll}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 16 }}
            >
              {/* 1. Application Type Selector */}
              <Text style={styles.formSectionLabel}>{pt('APPLICATION TYPE')}</Text>
              <View style={styles.typeSelectorRow}>
                {[
                  { id: 'Outing', label: 'Local Outing', icon: '🏙️' },
                  { id: 'Leave', label: 'Home Visit', icon: '🏡' },
                  { id: 'Vacation', label: 'Vacation', icon: '🏖️' },
                  { id: 'Emergency', label: 'Emergency', icon: '🚨' },
                ].map((type) => {
                  const isSelected = applyType === type.id;
                  return (
                    <TouchableOpacity
                      key={type.id}
                      style={[
                        styles.typePill,
                        isSelected && styles.typePillActive,
                      ]}
                      onPress={() => {
                        setApplyType(type.id);
                        if (type.id === 'Outing') {
                          const today = getLocalDateYMD(new Date());
                          setStartDate(today);
                          setEndDate(today);
                          setGatePassTime('05:00 PM');
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={{ fontSize: 13 }}>{type.icon}</Text>
                      <Text
                        style={[
                          styles.typePillText,
                          isSelected && styles.typePillTextActive,
                        ]}
                      >
                        {pt(type.label)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* 2. Date Selection */}
              <View style={styles.formRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formFieldLabel}>{pt('START DATE *')}</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94A3B8"
                    value={startDate}
                    onChangeText={setStartDate}
                  />
                  <View style={styles.dateHelperRow}>
                    <TouchableOpacity
                      onPress={() => handleApplyPresetDates(0, applyType === 'Outing')}
                      style={styles.dateHelperChip}
                    >
                      <Text style={styles.dateHelperChipText}>{pt('Today')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleApplyPresetDates(1, applyType === 'Outing')}
                      style={styles.dateHelperChip}
                    >
                      <Text style={styles.dateHelperChipText}>{pt('Tomorrow')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.formFieldLabel}>{pt('RETURN DATE *')}</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94A3B8"
                    value={endDate}
                    onChangeText={setEndDate}
                  />
                  <View style={styles.durationBadge}>
                    <Text style={styles.durationBadgeText}>
                      {pt('Duration')}: {calculatedDays} {calculatedDays === 1 ? pt('day') : pt('days')}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 3. Gate Pass Time & Parent Contact */}
              <View style={styles.formRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.formFieldLabel}>{pt('GATE EXIT TIME')}</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder={pt('e.g. 05:00 PM')}
                    placeholderTextColor="#94A3B8"
                    value={gatePassTime}
                    onChangeText={setGatePassTime}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.formFieldLabel}>{pt('PARENT PHONE')}</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder={pt('Parent Phone')}
                    placeholderTextColor="#94A3B8"
                    value={parentContact}
                    onChangeText={setParentContact}
                    keyboardType="phone-pad"
                  />
                </View>
              </View>

              {/* 4. Reason / Purpose */}
              <Text style={styles.formFieldLabel}>{pt('PURPOSE / REASON FOR LEAVE *')}</Text>
              <TextInput
                style={[styles.formInput, styles.formTextArea]}
                placeholder={pt('Enter detailed reason (e.g. Family function, weekend home visit, medical appointment)...')}
                placeholderTextColor="#94A3B8"
                value={reason}
                onChangeText={setReason}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />

              {/* Notice Banner */}
              <View style={styles.modalNoticeBanner}>
                <Info size={15} color="#0047BA" style={{ marginTop: 1 }} />
                <Text style={styles.modalNoticeText}>
                  {pt('Your gate pass request will be sent to the Hostel Warden for digital approval. In accordance with hostel regulations, parents may receive verification.')}
                </Text>
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalActionRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowApplyModal(false)}
                disabled={submittingLeave}
              >
                <Text style={styles.modalCancelBtnText}>{pt('Cancel')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalSubmitBtn, submittingLeave && { opacity: 0.7 }]}
                onPress={handleSubmitLeave}
                disabled={submittingLeave}
                activeOpacity={0.85}
              >
                {submittingLeave ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Send size={15} color="#FFFFFF" />
                )}
                <Text style={styles.modalSubmitBtnText}>
                  {submittingLeave ? pt('Submitting...') : pt('Submit Application')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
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
    gap: 4,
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  attendanceStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  attendanceChipLabel: {
    fontSize: 10.5,
    color: '#64748B',
  },
  presentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  presentText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#15803D',
  },
  absentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  absentText: {
    fontSize: 10,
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

  /* Leave Application Modal Styles */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    paddingBottom: Platform.OS === 'ios' ? 30 : 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalHeaderIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  modalSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBodyScroll: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  formSectionLabel: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  typeSelectorRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  typePill: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 3,
  },
  typePillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0047BA',
    borderWidth: 1.5,
  },
  typePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
  },
  typePillTextActive: {
    color: '#0047BA',
    fontWeight: '800',
  },
  formRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  formFieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 5,
    letterSpacing: 0.3,
  },
  formInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '500',
  },
  formTextArea: {
    minHeight: 76,
    paddingTop: 10,
    marginBottom: 14,
  },
  dateHelperRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 5,
  },
  dateHelperChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  dateHelperChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0047BA',
  },
  durationBadge: {
    marginTop: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  durationBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0047BA',
  },
  modalNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 6,
  },
  modalNoticeText: {
    fontSize: 11.5,
    color: '#1E3A8A',
    flex: 1,
    lineHeight: 16,
  },
  modalActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  modalSubmitBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#0047BA',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  modalSubmitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
