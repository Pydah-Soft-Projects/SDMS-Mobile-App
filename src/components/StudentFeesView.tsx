import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Linking,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import {
  CreditCard,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  AlertCircle,
  X,
  FileText,
  ShieldCheck,
  Receipt,
  RotateCw,
} from 'lucide-react-native';
import api from '../config/api';
import feeService from '../services/feeService';
import { FeesSkeleton } from './SkeletonLoader';
import logger from '../utils/logger';
import SweetAlert from './SweetAlert';
import { useParentTranslation } from '../utils/parentTranslations';
import AppText from './AppText';
import { FontFamily } from '../theme/typography';

interface StudentFeesViewProps {
  admissionNo?: string;
  user?: any;
  nested?: boolean; // if true, does not wrap in its own ScrollView
}

const SHOW_TRANSACTION_HISTORY: boolean = false;
const SHOW_FEE_STATUS_FILTER: boolean = false;

const isClubFeeInvoice = (invoice: any) => {
  const feeHeadName = String(
    typeof invoice?.feeHead === 'object' ? invoice.feeHead?.name || '' : ''
  )
    .trim()
    .toLowerCase();
  const remarks = String(invoice?.remarks || '').trim().toLowerCase();
  return (
    String(invoice?.feeHead?.code || '').toUpperCase() === 'CF' ||
    feeHeadName.startsWith('club fee') ||
    /^club\s*fee\s*[:\-–]/i.test(remarks)
  );
};

const getClubNameFromRemarks = (remarks: any) =>
  String(remarks || '')
    .replace(/^\s*(?:club\s*fee\s*[:\-–]\s*)+/i, '')
    .trim();

const getClubNameFromInvoice = (invoice: any) =>
  getClubNameFromRemarks(invoice?.remarks) ||
  String(invoice?.feeHead?.name || '')
    .replace(/^\s*club\s*fee\s*[:\-–]\s*/i, '')
    .trim() ||
  'Club';

const calculateInvoicePaid = (
  invoice: any,
  transactions: any[] = [],
  allInvoices: any[] = [],
  fallbackYear?: number
) => {
  if (isClubFeeInvoice(invoice) && invoice.status === 'cancelled') return 0;

  let paid = 0;
  const isServiceFee =
    invoice.feeHead?.code === 'SSF' ||
    invoice.feeHead?.name === 'Student Services FEE';
  const isClubFee = isClubFeeInvoice(invoice);
  const clubName = isClubFee ? getClubNameFromRemarks(invoice.remarks) : '';

  const invoiceHeadId = invoice.feeHead?._id || invoice.feeHead;
  const invoiceHeadName = invoice.feeHead?.name?.toLowerCase() || '';

  const sameHeadInvoicesInYear = allInvoices.filter((inv) => {
    const invHeadId = inv.feeHead?._id || inv.feeHead;
    const invHeadName = inv.feeHead?.name?.toLowerCase() || '';
    const sameHead =
      (invoiceHeadId &&
        invHeadId &&
        String(invoiceHeadId) === String(invHeadId)) ||
      (invoiceHeadName && invHeadName && invoiceHeadName === invHeadName);
    return (
      sameHead &&
      inv.studentYear?.toString() === invoice.studentYear?.toString()
    );
  });
  const hasMultipleSemInvoices = sameHeadInvoicesInYear.length > 1;

  transactions.forEach((transaction) => {
    if (transaction.status && transaction.status !== 'active') return;
    let isServiceMatch = false;
    if (isServiceFee && invoice.remarks) {
      const refMatch = invoice.remarks.match(/\(Ref: (\d+)\)/);
      if (refMatch && transaction.remarks) {
        isServiceMatch =
          transaction.remarks.includes(`Ref: ${refMatch[1]}`) ||
          transaction.remarks.includes(`SR-${refMatch[1]}`);
      }
    }

    const transactionHeadId = transaction.feeHead?._id || transaction.feeHead;
    const transactionHeadName = transaction.feeHead?.name?.toLowerCase() || '';

    const sameFeeHead =
      (invoiceHeadId &&
        transactionHeadId &&
        String(invoiceHeadId) === String(transactionHeadId)) ||
      (invoiceHeadName &&
        transactionHeadName &&
        invoiceHeadName === transactionHeadName) ||
      (invoice.feeHead?.code &&
        transaction.feeHead?.code &&
        invoice.feeHead.code.toUpperCase() ===
        transaction.feeHead.code.toUpperCase());

    const txYearResolved =
      transaction.studentYear != null && String(transaction.studentYear).trim() !== ''
        ? String(transaction.studentYear)
        : fallbackYear != null
          ? String(fallbackYear)
          : '';
    const sameYear =
      !invoice.studentYear ||
      !txYearResolved ||
      txYearResolved === invoice.studentYear?.toString();

    let sameSemester = true;
    if (hasMultipleSemInvoices && transaction.semester && invoice.semester) {
      sameSemester = transaction.semester.toString() === invoice.semester.toString();
    }

    if (!(sameFeeHead && sameYear && sameSemester) && !isServiceMatch) return;

    if (
      isClubFee &&
      clubName &&
      (!transaction.remarks ||
        !transaction.remarks.toLowerCase().includes(clubName.toLowerCase()))
    )
      return;

    if (isServiceFee && !isServiceMatch && invoice.remarks) {
      const refMatch = invoice.remarks.match(/\(Ref: (\d+)\)/);
      if (
        refMatch &&
        !transaction.remarks?.includes(`Ref: ${refMatch[1]}`) &&
        !transaction.remarks?.includes(`SR-${refMatch[1]}`)
      )
        return;
    }

    paid += Number(transaction.amount) || 0;
  });

  return paid;
};

const isCredit = (tx: any) => {
  const mode = tx.paymentMode?.toLowerCase() || '';
  const remark = tx.remarks?.toLowerCase() || '';
  return (
    mode.includes('waiver') ||
    mode.includes('adjustment') ||
    mode.includes('concession') ||
    mode.includes('credit') ||
    remark.includes('concession') ||
    remark.includes('scholarship') ||
    remark.includes('credit')
  );
};

const formatNumber = (amount: any) => {
  const val = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN').format(val);
};

export default function StudentFeesView({
  admissionNo,
  user,
  nested = false,
}: StudentFeesViewProps) {
  const router = useRouter();
  const { isParentTelugu, pt } = useParentTranslation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feeData, setFeeData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters matching web
  const [selectedYear, setSelectedYear] = useState<number | 'All'>('All');
  const [selectedBreakdownYear, setSelectedBreakdownYear] = useState<number | null>(null);
  const [feeStatusFilter, setFeeStatusFilter] = useState<'Active Fees' | 'All Fees' | 'Cancelled Fees'>('Active Fees');
  const [txModeFilter, setTxModeFilter] = useState('All');
  const [txHeadFilter, setTxHeadFilter] = useState('All');

  // Accordion state (all open by default)
  const [expandedYears, setExpandedYears] = useState<{ [yr: number]: boolean }>({});

  // Payment modal state
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentTarget, setPaymentTarget] = useState<any>(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [selectedFeeHead, setSelectedFeeHead] = useState<any>(null);

  const targetAdmissionNo =
    admissionNo ||
    (user as any)?.admission_number ||
    (user as any)?.pin_no ||
    (user as any)?.admissionNumber ||
    (user as any)?.studentId ||
    (user as any)?.id;

  useEffect(() => {
    setSelectedBreakdownYear(null);
  }, [targetAdmissionNo]);

  const fetchFeeDetails = useCallback(async () => {
    if (!targetAdmissionNo) {
      setLoading(false);
      return;
    }
    try {
      setError(null);
      logger.info('STUDENT_FEES_VIEW', `Fetching fee records for: ${targetAdmissionNo}`);
      const response = await api.get(`/fees/students/${targetAdmissionNo}/details`);

      if (response?.data?.success) {
        setFeeData(response.data);
        const currYear = Number(response.data.studentDetails?.currentYear || 0);
        const totalYrs = Number(
          response.data.studentDetails?.totalYears ||
            response.data.studentDetails?.courseDuration ||
            0
        );
        if (currYear > 0) {
          const clampedCurr = totalYrs > 0 ? Math.min(Math.max(1, currYear), totalYrs) : currYear;
          setSelectedBreakdownYear((prev) => (prev === null ? clampedCurr : prev));
          if (selectedYear === 'All') {
            setSelectedYear(clampedCurr);
          }
        }
      } else {
        setError(response?.data?.message || 'Failed to load fee details');
      }
    } catch (err: any) {
      logger.warn('STUDENT_FEES_VIEW', 'Error fetching fee details', err.message);
      setError('Unable to fetch fee information. Please pull to refresh or retry.');
    } finally {
      setLoading(false);
    }
  }, [targetAdmissionNo]);

  useFocusEffect(
    useCallback(() => {
      fetchFeeDetails();
    }, [fetchFeeDetails])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchFeeDetails();
    setRefreshing(false);
  };

  const toggleExpandYear = (yr: number) => {
    setExpandedYears((prev) => ({
      ...prev,
      [yr]: prev[yr] === undefined ? false : !prev[yr],
    }));
  };

  const { fees = [], transactions = [], studentDetails } = feeData || {};

  // Dynamically resolve course duration (total years) and active academic year (no hardcoded course names)
  const totalCourseYears = useMemo(() => {
    const rawDuration =
      Number(studentDetails?.totalYears) ||
      Number(studentDetails?.courseDuration) ||
      Number((user as any)?.total_years) ||
      Number((user as any)?.totalYears) ||
      0;
    const maxObservedYear = Math.max(
      0,
      Number(studentDetails?.currentYear || 0),
      Number((user as any)?.current_year || (user as any)?.currentYear || 0),
      ...(fees || []).map((f: any) => Number(f.studentYear) || 0),
      ...(transactions || []).map((t: any) => Number(t.studentYear) || 0)
    );
    return Math.max(1, rawDuration || maxObservedYear || 4);
  }, [studentDetails, user, fees, transactions]);

  const activeStudentYear = useMemo(() => {
    const curr =
      Number(studentDetails?.currentYear) ||
      Number((user as any)?.current_year) ||
      Number((user as any)?.currentYear) ||
      1;
    return Math.min(Math.max(1, curr), totalCourseYears);
  }, [studentDetails, user, totalCourseYears]);

  // Determine available academic years dynamically from 1..totalCourseYears (plus any data years)
  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (let y = 1; y <= totalCourseYears; y += 1) {
      set.add(y);
    }
    (fees || []).forEach((f: any) => {
      const yr = Number(f.studentYear);
      if (yr > 0) set.add(yr);
    });
    (transactions || []).forEach((t: any) => {
      const yr = Number(t.studentYear);
      if (yr > 0) set.add(yr);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [totalCourseYears, fees, transactions]);

  const activeBreakdownYear = useMemo(() => {
    if (selectedBreakdownYear !== null && availableYears.includes(selectedBreakdownYear)) {
      return selectedBreakdownYear;
    }
    if (availableYears.includes(activeStudentYear)) {
      return activeStudentYear;
    }
    return availableYears[availableYears.length - 1] || 1;
  }, [selectedBreakdownYear, availableYears, activeStudentYear]);

  // Year Stats Map
  const yearStatsMap = useMemo(() => {
    const map: { [yr: number]: any } = {};
    availableYears.forEach((yr) => {
      let total = 0;
      let paid = 0;
      let concession = 0;

      (fees || []).forEach((f: any) => {
        if (Number(f.studentYear) === Number(yr)) {
          if (f.status !== 'cancelled') {
            total += Number(f.amount) || 0;
          }
        }
      });

      (transactions || []).forEach((tx: any) => {
        if (tx.status && tx.status !== 'active') return;
        const txYr = Number(tx.studentYear);
        const resolvedTxYr = txYr > 0 ? txYr : activeStudentYear;
        if (resolvedTxYr !== Number(yr)) return;

        const amt = Number(tx.amount) || 0;
        if (tx.transactionType === 'CREDIT' || isCredit(tx)) {
          concession += amt;
        } else {
          paid += amt;
        }
      });

      const balance = Math.max(0, total - paid - concession);
      map[yr] = {
        total,
        paid,
        concession,
        balance,
        isPaid: balance <= 0,
      };
    });
    return map;
  }, [availableYears, fees, transactions, activeStudentYear]);

  // Overall totals across all active fees
  const overallStats = useMemo(() => {
    let total = 0;
    let paid = 0;
    let balance = 0;
    availableYears.forEach((yr) => {
      const stats = yearStatsMap[yr];
      if (stats) {
        total += stats.total;
        paid += stats.paid;
        balance += stats.balance;
      }
    });
    return { total, paid, balance };
  }, [availableYears, yearStatsMap]);

  // Filter invoices for a given year
  const getInvoicesForYear = (yr: number) => {
    let list = (fees || []).filter((f: any) => Number(f.studentYear) === Number(yr));

    if (feeStatusFilter === 'Active Fees') {
      list = list.filter((f: any) => f.status !== 'cancelled');
    } else if (feeStatusFilter === 'Cancelled Fees') {
      list = list.filter((f: any) => f.status === 'cancelled');
    }

    return list.map((inv: any, index: number) => {
      const paid = calculateInvoicePaid(inv, transactions, fees || [], activeStudentYear);
      const concession = 0;
      const totalFee = Number(inv.amount) || 0;
      const balance = Math.max(0, totalFee - paid - concession);

      let status = 'Unpaid';
      if (balance <= 0) {
        status = 'Paid';
      } else if (paid > 0) {
        status = 'Partial';
      }

      const isInstallmentBased =
        (inv.feeHead?.name || '').toLowerCase().includes('transport') ||
        (inv.feeHead?.name || '').toLowerCase().includes('bus') ||
        totalFee >= 10000;

      let t1Due = '—';
      let t2Due = '- - -';

      if (isInstallmentBased && totalFee > 0) {
        const term1Target = Math.round(totalFee / 2);
        const term2Target = totalFee - term1Target;

        const t1Bal = Math.max(0, term1Target - paid);
        const paidForT2 = Math.max(0, paid - term1Target);
        const t2Bal = Math.max(0, term2Target - paidForT2);

        t1Due = t1Bal > 0 ? formatNumber(t1Bal) : '—';
        t2Due = t2Bal > 0 ? formatNumber(t2Bal) : '—';
      } else {
        if (totalFee === 0) {
          t1Due = '—';
          t2Due = '- - -';
        } else {
          t1Due = balance > 0 ? formatNumber(balance) : '—';
          t2Due = '- - -';
        }
      }

      let headTitle = inv.feeHead?.name || 'Academic Fee';
      if (isClubFeeInvoice(inv)) {
        const clubName = getClubNameFromInvoice(inv);
        headTitle = `Club Fee - ${clubName}`;
      } else if (
        inv.feeHead?.code === 'SSF' ||
        inv.feeHead?.name === 'Student Services FEE'
      ) {
        if (inv.remarks) {
          headTitle = `Student Services FEE - ${inv.remarks.replace(/^Service Request:\s*/i, '')}`;
        } else {
          headTitle = 'Student Services FEE';
        }
      }

      const rowKey = inv._id || `inv-${yr}-${index}`;

      return {
        ...inv,
        rowKey,
        headTitle,
        yearSemLabel: `Year ${inv.studentYear} • Sem ${inv.semester || 1}`,
        totalFee,
        t1Due,
        t2Due,
        t1DueNum:
          t1Due !== '—' && t1Due !== '- - -'
            ? Number(String(t1Due).replace(/,/g, ''))
            : 0,
        t2DueNum:
          t2Due !== '—' && t2Due !== '- - -'
            ? Number(String(t2Due).replace(/,/g, ''))
            : 0,
        isInstallmentBased,
        paid,
        concession,
        balance,
        status,
      };
    });
  };

  // Calculate totals for a given array of invoices
  const getYearTotals = (invoices: any[]) => {
    let totalFee = 0;
    let paid = 0;
    let concession = 0;
    let balance = 0;

    invoices.forEach((row) => {
      totalFee += row.totalFee || 0;
      paid += row.paid || 0;
      concession += row.concession || 0;
      balance += row.balance || 0;
    });

    const term1Target = Math.round(totalFee / 2);
    const term2Target = totalFee - term1Target;
    const t1Bal = Math.max(0, term1Target - paid);
    const paidForT2 = Math.max(0, paid - term1Target);
    const t2Bal = Math.max(0, term2Target - paidForT2);

    return {
      totalFee,
      paid,
      concession,
      balance,
      currentDue: t1Bal > 0 ? t1Bal : balance,
      t1Due: t1Bal > 0 ? formatNumber(t1Bal) : '—',
      t2Due: t2Bal > 0 ? formatNumber(t2Bal) : '—',
    };
  };

  // Open Payment Modal for single invoice
  const openPaymentModal = (row: any) => {
    const parsedServiceId =
      row.feeHead?.code === 'SSF' && row.remarks
        ? row.remarks.match(/\(Ref:\s*(\d+)\)/)?.[1] ||
        row.remarks.match(/SR-(\d+)/)?.[1] ||
        null
        : null;

    setPaymentTarget({
      title: row.headTitle,
      feeHeadId: row.feeHead?._id || row.feeHead,
      studentYear: row.studentYear,
      semester: row.semester || 1,
      totalFee: row.totalFee,
      paid: row.paid,
      balance: row.balance,
      t1DueNum: row.t1DueNum || 0,
      t2DueNum: row.t2DueNum || 0,
      remarks: row.remarks || row.headTitle,
      serviceRequestId: parsedServiceId,
    });
    setPayAmountInput(String(row.balance));
    setPaymentModalOpen(true);
  };

  // Open Payment Modal for whole Year
  const openYearPaymentModal = (yr: number, yrTotals: any, yrInvoices: any[]) => {
    const pendingInvoices = yrInvoices.filter((i: any) => i.balance > 0);
    const firstPending = pendingInvoices[0];

    setPaymentTarget({
      title: `Year ${yr} Dues (${pendingInvoices.map((i: any) => i.headTitle).join(', ') || 'Academic Fees'
        })`,
      feeHeadId: firstPending?.feeHead?._id || firstPending?.feeHead,
      studentYear: yr,
      semester: firstPending?.semester || 1,
      totalFee: yrTotals.totalFee,
      paid: yrTotals.paid,
      balance: yrTotals.balance,
      t1DueNum: 0,
      t2DueNum: 0,
      remarks: `Year ${yr} Fee Payment`,
      serviceRequestId: null,
    });
    setPayAmountInput(String(yrTotals.balance));
    setPaymentModalOpen(true);
  };

  // Payment checkout trigger
  const handleConfirmPayment = async () => {
    const num = Number(payAmountInput);
    if (!num || isNaN(num) || num <= 0) {
      SweetAlert.warning(pt('Invalid Amount'), pt('Please enter a valid payment amount.'));
      return;
    }

    if (paymentTarget?.balance && num > paymentTarget.balance) {
      SweetAlert.warning(
        pt('Amount Exceeded'),
        isParentTelugu
          ? `చెల్లించాల్సిన బకాయి ₹${formatNumber(paymentTarget.balance)} కంటే ఎక్కువ మొత్తం చెల్లించడం కుదరదు.`
          : `Payment amount cannot exceed the balance due of ₹${formatNumber(
            paymentTarget.balance
          )}.`
      );
      return;
    }

    try {
      setIsProcessingPayment(true);
      const studentAdmissionNo =
        targetAdmissionNo ||
        (user as any)?.admission_number ||
        (user as any)?.pin_no ||
        (user as any)?.admissionNumber ||
        String((user as any)?.id || '');

      const order = await feeService.createPaymentOrder({
        amountInRupees: num,
        amount: num,
        studentId: String(studentAdmissionNo),
        feeHeadId: paymentTarget.feeHeadId,
        studentYear: paymentTarget.studentYear,
        semester: paymentTarget.semester,
        remarks: paymentTarget.remarks,
        description: `${paymentTarget.title} - Year ${paymentTarget.studentYear}`,
        serviceRequestId: paymentTarget.serviceRequestId,
        collegeCode: (user as any)?.college_code || studentDetails?.collegeCode || (user as any)?.college,
        courseCode: (user as any)?.course_code || studentDetails?.courseCode || (user as any)?.course,
        customerName: (user as any)?.student_name || (user as any)?.name || studentDetails?.name || studentDetails?.studentName,
        customerEmail: (user as any)?.student_email || (user as any)?.email,
        customerPhone: (user as any)?.student_mobile || (user as any)?.mobile,
        returnUrl: 'https://campobuddy.pydahsoft.com/payment/return',
      });

      if (order?.success && order?.checkoutUrl) {
        setPaymentModalOpen(false);
        router.push({
          pathname: '/payment/webview' as any,
          params: {
            checkoutUrl: order.checkoutUrl,
            paymentId: order.paymentId,
            amount: String(num),
            title: paymentTarget.title,
            studentYear: String(paymentTarget.studentYear || ''),
            studentId: String(studentAdmissionNo),
          },
        });
      } else {
        SweetAlert.error(
          pt('Payment Initialization Failed'),
          order?.error || order?.message || pt('Failed to initialize payment gateway order.')
        );
      }
    } catch (err: any) {
      logger.error('PAYMENT_CHECKOUT', 'Payment initiation error', err?.message);
      SweetAlert.error(
        pt('Payment Gateway Notice'),
        err.response?.data?.error ||
        err.response?.data?.message ||
        err.message ||
        pt('Failed to initialize checkout gateway.')
      );
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Filter transactions
  const filteredTransactions = useMemo(() => {
    let list = (transactions || []).filter((tx: any) => {
      if (selectedYear !== 'All') {
        if (!tx.studentYear) return Number(selectedYear) === 4;
        return Number(tx.studentYear) === Number(selectedYear);
      }
      return true;
    });

    if (txModeFilter !== 'All') {
      list = list.filter(
        (tx: any) =>
          (tx.paymentMode || '').toLowerCase() === txModeFilter.toLowerCase()
      );
    }

    if (txHeadFilter !== 'All') {
      list = list.filter(
        (tx: any) =>
          (tx.feeHead?.name || '').toLowerCase() === txHeadFilter.toLowerCase()
      );
    }

    return list;
  }, [transactions, selectedYear, txModeFilter, txHeadFilter]);

  const transactionFeeHeads = useMemo(() => {
    const heads = new Set<string>();
    (transactions || []).forEach((tx: any) => {
      if (tx.feeHead?.name) heads.add(tx.feeHead.name);
    });
    return Array.from(heads);
  }, [transactions]);

  // Loading indicator
  if (loading && !feeData) {
    return <FeesSkeleton />;
  }

  // Error state (pull down to refresh)
  if (error && !feeData) {
    return (
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#0047BA']} tintColor="#0047BA" />
        }
      >
        <View style={styles.errorBox}>
          <AlertCircle size={28} color="#DC2626" />
          <AppText style={styles.errorTitle}>{pt('Fee Data Notice')}</AppText>
          <AppText style={styles.errorSub}>{error}</AppText>
        </View>
      </ScrollView>
    );
  }

  const paidRatio =
    overallStats.total > 0
      ? Math.min(100, Math.max(0, Math.round((overallStats.paid / overallStats.total) * 100)))
      : overallStats.balance <= 0
      ? 100
      : 0;

  const activeYearInvoices = getInvoicesForYear(activeBreakdownYear);
  const activeYearTotals = getYearTotals(activeYearInvoices);

  const renderContent = () => (
    <View style={styles.innerContainer}>
      {/* Top Dark Navy Hero Summary Card */}
      <View style={styles.heroFeeCard}>
        <View style={styles.heroFeeArc} pointerEvents="none" />
        <AppText style={styles.heroFeeLabel}>{pt('Total due')}</AppText>
        <AppText style={styles.heroFeeAmount} numberOfLines={1} adjustsFontSizeToFit>
          ₹{formatNumber(overallStats.balance)}
        </AppText>

        <View style={styles.heroProgressTrack}>
          <View style={[styles.heroProgressFill, { width: `${paidRatio}%` }]} />
        </View>

        <AppText style={styles.heroFeeSub}>
          ₹{formatNumber(overallStats.paid)} of ₹{formatNumber(overallStats.total)} paid
        </AppText>

        {overallStats.balance > 0 ? (
          <>
            <TouchableOpacity
              style={styles.heroPayNowBtn}
              onPress={() => {
                const targetYr =
                  activeYearTotals.balance > 0
                    ? activeBreakdownYear
                    : availableYears.find((y) => (yearStatsMap[y]?.balance || 0) > 0) || activeBreakdownYear;
                const invs = getInvoicesForYear(targetYr);
                const tots = getYearTotals(invs);
                openYearPaymentModal(targetYr, tots, invs);
              }}
              activeOpacity={0.88}
            >
              <AppText style={styles.heroPayNowText}>{pt('Pay now')}</AppText>
            </TouchableOpacity>
            <AppText style={styles.heroPayMethods}>UPI • Cards • Net banking</AppText>
          </>
        ) : (
          <View style={styles.heroClearedPill}>
            <CheckCircle2 size={14} color="#0B1E36" />
            <AppText style={styles.heroClearedText}>{pt('All dues cleared')}</AppText>
          </View>
        )}
      </View>

      {/* SECTION 1: FEE DUES BREAKDOWN */}
      <View style={styles.sectionHeaderRow}>
        <View style={[styles.sectionTitleWithIcon, { flexShrink: 0 }]}>
          <View style={styles.tealAccentBar} />
          <AppText style={styles.sectionTitle}>{pt('Breakdown')}</AppText>
        </View>

        {/* Status Filter Segmented Control (Hidden — underlying state/logic preserved) */}
        {SHOW_FEE_STATUS_FILTER && (
          <View style={styles.filterPillGroup}>
            {(['Active Fees', 'All Fees', 'Cancelled Fees'] as const).map((filter) => (
              <TouchableOpacity
                key={filter}
                style={[
                  styles.filterPill,
                  feeStatusFilter === filter && styles.filterPillActive,
                ]}
                onPress={() => setFeeStatusFilter(filter)}
              >
                <AppText
                  style={[
                    styles.filterPillText,
                    feeStatusFilter === filter && styles.filterPillTextActive,
                  ]}
                >
                  {filter === 'Active Fees' ? pt('Active') : filter === 'All Fees' ? pt('All') : pt('Cancelled')}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Dynamic Year Tabs (Y1..Yn) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.yearTabsScroll}
          contentContainerStyle={styles.filterPillGroup}
        >
          {availableYears.map((yr) => {
            const isSelectedTab = activeBreakdownYear === yr;
            return (
              <TouchableOpacity
                key={yr}
                style={[
                  styles.filterPill,
                  isSelectedTab && styles.filterPillActive,
                ]}
                onPress={() => {
                  setSelectedBreakdownYear(yr);
                  setExpandedYears((prev) => ({ ...prev, [yr]: true }));
                }}
                activeOpacity={0.75}
              >
                <AppText
                  style={[
                    styles.filterPillText,
                    isSelectedTab && styles.filterPillTextActive,
                  ]}
                >
                  Y{yr}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Accordions Container (Selected Year Breakdown) */}
      <View style={styles.accordionsCard}>
        {[activeBreakdownYear].map((yr, idx) => {
            const yrInvoices = getInvoicesForYear(yr);
            const yrTotals = getYearTotals(yrInvoices);
            const yrStats = yearStatsMap[yr] || {
              total: 0,
              paid: 0,
              balance: 0,
              isPaid: true,
            };
            const isExpanded =
              expandedYears[yr] === undefined ? true : expandedYears[yr];
            const isPaid = yrStats.balance <= 0;

            return (
              <View
                key={yr}
                style={[
                  styles.accordionItem,
                  idx > 0 && styles.accordionItemBorder,
                ]}
              >
                {/* Accordion Header */}
                <TouchableOpacity
                  style={styles.accordionHeader}
                  onPress={() => toggleExpandYear(yr)}
                  activeOpacity={0.7}
                >
                  <View style={styles.accordionHeaderLeft}>
                    <View style={styles.yearBadge}>
                      <AppText style={styles.yearBadgeText}>Y{yr}</AppText>
                    </View>

                    {isPaid ? (
                      <View style={styles.paidTag}>
                        <AppText style={styles.paidTagText}>{pt('PAID')}</AppText>
                      </View>
                    ) : (
                      <View style={styles.dueTag}>
                        <AppText style={styles.dueTagText}>{pt('DUE')}</AppText>
                      </View>
                    )}

                    <AppText style={styles.accordionSummaryText}>
                      {pt('Total')}: ₹{formatNumber(yrStats.total)} • {pt('Paid')}: ₹{formatNumber(yrStats.paid)}
                    </AppText>
                  </View>

                  <View style={styles.accordionHeaderRight}>
                    {isExpanded ? (
                      <ChevronUp size={18} color="#64748B" />
                    ) : (
                      <ChevronDown size={18} color="#64748B" />
                    )}
                  </View>
                </TouchableOpacity>

                {/* Accordion Body: Unified Fee Heads List + Total Outstanding + Current Due + Pay Now */}
                {isExpanded && (
                  <View style={styles.accordionBody}>
                    {yrInvoices.length > 0 ? (
                      <>
                        <View style={styles.yearHeadsCard}>
                          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                            <View style={{ minWidth: '100%' }}>
                              {/* Table Header */}
                              <View style={styles.feeTableHeaderRow}>
                                <AppText style={[styles.feeTableHeaderCell, { width: 130 }]}>
                                  {pt('FEE HEAD')}
                                </AppText>
                                <AppText style={[styles.feeTableHeaderCell, { width: 66, textAlign: 'right' }]}>
                                  {pt('TOTAL')}
                                </AppText>
                                <AppText style={[styles.feeTableHeaderCell, { width: 62, textAlign: 'right' }]}>
                                  {pt('T1 DUE')}
                                </AppText>
                                <AppText style={[styles.feeTableHeaderCell, { width: 62, textAlign: 'right' }]}>
                                  {pt('T2 DUE')}
                                </AppText>
                                <AppText style={[styles.feeTableHeaderCell, { width: 66, textAlign: 'right' }]}>
                                  {pt('PAID')}
                                </AppText>
                                <AppText style={[styles.feeTableHeaderCell, { width: 66, textAlign: 'right' }]}>
                                  {pt('DUE')}
                                </AppText>
                              </View>

                              {/* Table Body Rows */}
                              {yrInvoices.map((row: any, rowIdx: number) => (
                                <TouchableOpacity
                                  key={row.rowKey}
                                  activeOpacity={0.75}
                                  onPress={() => setSelectedFeeHead(row)}
                                  style={[
                                    styles.feeTableRow,
                                    rowIdx % 2 === 1 && styles.feeTableRowAlt,
                                  ]}
                                >
                                  <View style={{ width: 130, paddingRight: 6 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                                      <AppText style={[styles.feeTableHeadName, { flexShrink: 1 }]} numberOfLines={2}>
                                        {row.headTitle}
                                      </AppText>
                                      <ChevronRight size={12} color="#64748B" />
                                    </View>
                                    <AppText style={styles.feeTableHeadSub} numberOfLines={1}>
                                      S{row.semester || 1} • {pt(row.status)}
                                    </AppText>
                                  </View>
                                  <AppText style={[styles.feeTableCellVal, { width: 66, textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit>
                                    ₹{formatNumber(row.totalFee)}
                                  </AppText>
                                  <AppText
                                    style={[
                                      styles.feeTableCellVal,
                                      {
                                        width: 62,
                                        textAlign: 'right',
                                        color: row.t1Due !== '—' && row.t1Due !== '- - -' ? '#DC2626' : '#64748B',
                                      },
                                    ]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                  >
                                    {row.t1Due !== '—' && row.t1Due !== '- - -' ? `₹${row.t1Due}` : row.t1Due}
                                  </AppText>
                                  <AppText
                                    style={[
                                      styles.feeTableCellVal,
                                      {
                                        width: 62,
                                        textAlign: 'right',
                                        color: row.t2Due !== '—' && row.t2Due !== '- - -' ? '#DC2626' : '#64748B',
                                      },
                                    ]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                  >
                                    {row.t2Due !== '—' && row.t2Due !== '- - -' ? `₹${row.t2Due}` : row.t2Due}
                                  </AppText>
                                  <AppText style={[styles.feeTableCellVal, { width: 66, textAlign: 'right', color: '#059669' }]} numberOfLines={1} adjustsFontSizeToFit>
                                    ₹{formatNumber(row.paid)}
                                  </AppText>
                                  <AppText
                                    style={[
                                      styles.feeTableCellVal,
                                      {
                                        width: 66,
                                        textAlign: 'right',
                                        fontFamily: FontFamily.bold,
                                        color: row.balance > 0 ? '#DC2626' : '#059669',
                                      },
                                    ]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                  >
                                    ₹{formatNumber(row.balance)}
                                  </AppText>
                                </TouchableOpacity>
                              ))}
                            </View>
                          </ScrollView>
                        </View>

                        {/* Year Summary: Total Outstanding, Current Due & Pay Now */}
                        <View style={styles.yearDueSummaryBox}>
                          <View style={styles.yearDueStatsRow}>
                            <View style={styles.yearDueStatCol}>
                              <AppText style={styles.yearDueStatLabel}>
                                {pt('Total Outstanding')}
                              </AppText>
                              <AppText
                                style={[
                                  styles.yearDueStatVal,
                                  { color: yrTotals.balance > 0 ? '#DC2626' : '#059669' },
                                ]}
                              >
                                ₹{formatNumber(yrTotals.balance)}
                              </AppText>
                            </View>
                            <View style={styles.summarySplitDivider} />
                            <View style={styles.yearDueStatCol}>
                              <AppText style={styles.yearDueStatLabel}>
                                {pt('Current Due')}
                              </AppText>
                              <AppText
                                style={[
                                  styles.yearDueStatVal,
                                  { color: yrTotals.currentDue > 0 ? '#0F172A' : '#059669' },
                                ]}
                              >
                                ₹{formatNumber(yrTotals.currentDue)}
                              </AppText>
                            </View>
                          </View>

                          <AppText style={styles.yearTotalsSub}>
                            {pt('Total Fee')}: ₹{formatNumber(yrTotals.totalFee)} • {pt('Paid')}: ₹{formatNumber(yrTotals.paid)}
                            {yrTotals.concession > 0 ? ` • ${pt('Concession')}: ₹${formatNumber(yrTotals.concession)}` : ''}
                          </AppText>

                          {yrTotals.balance > 0 ? (
                            <TouchableOpacity
                              style={styles.payNowBtn}
                              onPress={() => openYearPaymentModal(yr, yrTotals, yrInvoices)}
                              activeOpacity={0.85}
                            >
                              <CreditCard size={14} color="#FFFFFF" />
                              <AppText style={styles.payNowBtnText}>
                                {pt('Pay Now')} (₹{formatNumber(yrTotals.balance)})
                              </AppText>
                            </TouchableOpacity>
                          ) : (
                            <View style={styles.clearedRow}>
                              <CheckCircle2 size={13} color="#059669" />
                              <AppText style={styles.clearedText}>{pt('Cleared in Full')}</AppText>
                            </View>
                          )}
                        </View>
                      </>
                    ) : (
                      <View style={styles.emptyAccordion}>
                        <AppText style={styles.emptyAccordionText}>
                          {isParentTelugu
                            ? `${yr}వ సంవత్సరానికి ఫీజు వివరాలు లేవు.`
                            : `No fee records found for Year ${yr}.`}
                        </AppText>
                      </View>
                    )}
                  </View>
                )}
              </View>
            );
          })}
      </View>

      {/* SECTION 2: TRANSACTION HISTORY */}
      {SHOW_TRANSACTION_HISTORY && (
        <>
          <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
            <View style={styles.sectionTitleWithIcon}>
              <Clock size={17} color="#059669" />
              <AppText style={styles.sectionTitle}>{pt('Transaction History')}</AppText>
            </View>

            <View style={styles.txYearBadge}>
              <AppText style={styles.txYearBadgeText}>
                {selectedYear === 'All' ? pt('All Years') : pt(`Year ${selectedYear}`)}
              </AppText>
            </View>
          </View>

          {/* Transactions Container */}
          <View style={styles.txCardContainer}>
            {/* Year Filter Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterScroll}
            >
              <TouchableOpacity
                style={[
                  styles.txTab,
                  selectedYear === 'All' && styles.txTabActive,
                ]}
                onPress={() => setSelectedYear('All')}
              >
                <AppText
                  style={[
                    styles.txTabText,
                    selectedYear === 'All' && styles.txTabTextActive,
                  ]}
                >
                  {pt('All Years')}
                </AppText>
              </TouchableOpacity>
              {[...availableYears]
                .sort((a, b) => b - a)
                .map((yr) => (
                  <TouchableOpacity
                    key={yr}
                    style={[
                      styles.txTab,
                      selectedYear === yr && styles.txTabActive,
                    ]}
                    onPress={() => setSelectedYear(yr)}
                  >
                    <AppText
                      style={[
                        styles.txTabText,
                        selectedYear === yr && styles.txTabTextActive,
                      ]}
                    >
                      {pt(`Year ${yr}`)}
                    </AppText>
                  </TouchableOpacity>
                ))}
            </ScrollView>

            {/* Mode Filter Horizontal Scroll */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.filterScroll, { paddingTop: 4 }]}
            >
              {['All', 'Cash', 'UPI', 'Net Banking', 'Online', 'Cheque'].map(
                (mode) => (
                  <TouchableOpacity
                    key={mode}
                    style={[
                      styles.modeFilterPill,
                      txModeFilter === mode && styles.modeFilterPillActive,
                    ]}
                    onPress={() => setTxModeFilter(mode)}
                  >
                    <AppText
                      style={[
                        styles.modeFilterPillText,
                        txModeFilter === mode && styles.modeFilterPillTextActive,
                      ]}
                    >
                      {mode === 'All' ? pt('All Modes') : mode}
                    </AppText>
                  </TouchableOpacity>
                )
              )}
            </ScrollView>

            {/* Transactions List */}
            <View style={styles.txList}>
              {filteredTransactions.length > 0 ? (
                filteredTransactions.map((tx: any, idx: number) => {
                  const txDate = tx.paymentDate || tx.date ? new Date(tx.paymentDate || tx.date) : null;
                  const dateStr = txDate
                    ? txDate.toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                    : '—';
                  const timeStr = txDate
                    ? txDate.toLocaleTimeString('en-US', {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    })
                    : '';
                  const isCon = tx.transactionType === 'CREDIT' || isCredit(tx);

                  return (
                    <View
                      key={tx._id || tx.id || idx}
                      style={[
                        styles.txItem,
                        idx > 0 && styles.txItemBorder,
                      ]}
                    >
                      {/* Top line: Fee Head title & Amount */}
                      <View style={styles.txItemTop}>
                        <View style={{ flex: 1, paddingRight: 8 }}>
                          <AppText style={styles.txHeadName}>
                            {tx.feeHead?.name ||
                              (isCon
                                ? 'Scholarship / Concession'
                                : 'Fee Payment')}
                          </AppText>
                          <AppText style={styles.txDateTime}>
                            {dateStr} {timeStr ? `• ${timeStr}` : ''}
                          </AppText>
                        </View>

                        <AppText
                          style={[
                            styles.txAmountText,
                            { color: isCon ? '#7C3AED' : '#059669' },
                          ]}
                        >
                          ₹{formatNumber(tx.amount)}
                        </AppText>
                      </View>

                      {/* Pills row */}
                      <View style={styles.txBadgeRow}>
                        <View style={styles.txModePill}>
                          <AppText style={styles.txModePillText}>
                            {tx.paymentMode || 'Cash'}
                          </AppText>
                        </View>

                        {tx.receiptNumber && (
                          <View style={styles.txReceiptPill}>
                            <Receipt size={11} color="#1E3A8A" style={{ marginRight: 3 }} />
                            <AppText style={styles.txReceiptPillText}>
                              {tx.receiptNumber}
                            </AppText>
                          </View>
                        )}

                        <View style={styles.txYearSemPill}>
                          <AppText style={styles.txYearSemPillText}>
                            Y{tx.studentYear || selectedYear} • S{tx.semester || '1'}
                          </AppText>
                        </View>
                      </View>

                      {/* Reference number if present */}
                      {(tx.referenceNo || tx.gatewayPaymentId) && (
                        <AppText style={styles.txRefText}>
                          Ref: {tx.referenceNo || tx.gatewayPaymentId}
                        </AppText>
                      )}

                      {/* Remarks note if present */}
                      {tx.remarks && (
                        <View style={styles.txRemarksBox}>
                          <AppText style={styles.txRemarksText}>"{tx.remarks}"</AppText>
                        </View>
                      )}
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyTxBox}>
                  <AppText style={styles.emptyTxText}>
                    {pt('No transaction records found for the selected filter.')}
                  </AppText>
                </View>
              )}
            </View>
          </View>
        </>
      )}
    </View>
  );

  return (
    <>
      {nested ? (
        renderContent()
      ) : (
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          scrollEventThrottle={16}
        >
          {renderContent()}
        </ScrollView>
      )}

      {/* Term-wise Separation Modal on Fee Head Tap */}
      {selectedFeeHead && (() => {
        const formatShortDate = (dateVal: any) => {
          if (!dateVal) return '—';
          const d = new Date(dateVal);
          if (isNaN(d.getTime())) return '—';
          return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
        };

        const totalFee = Number(selectedFeeHead.totalFee) || 0;
        const paid = Number(selectedFeeHead.paid) || 0;
        const isInstallment = Boolean(selectedFeeHead.isInstallmentBased) && totalFee > 0;
        const terms = Array.isArray(selectedFeeHead.terms) && selectedFeeHead.terms.length > 0
          ? selectedFeeHead.terms.map((t: any, idx: number) => ({
            label: t.label || t.termName || `Term ${idx + 1}`,
            date: formatShortDate(t.dueDate || t.date || selectedFeeHead.dueDate || selectedFeeHead.createdAt),
            amount: Number(t.amount) || 0,
            paid: Number(t.paid) || 0,
            due: Math.max(0, (Number(t.amount) || 0) - (Number(t.paid) || 0)),
          }))
          : isInstallment
            ? (() => {
              const term1Target = Math.round(totalFee / 2);
              const term2Target = totalFee - term1Target;
              const t1Paid = Math.min(term1Target, paid);
              const t1Due = Math.max(0, term1Target - paid);
              const t2Paid = Math.max(0, Math.min(term2Target, paid - term1Target));
              const t2Due = Math.max(0, term2Target - t2Paid);
              return [
                {
                  label: 'Term 1 (T1)',
                  date: formatShortDate(selectedFeeHead.term1DueDate || selectedFeeHead.dueDate || selectedFeeHead.createdAt),
                  amount: term1Target,
                  paid: t1Paid,
                  due: t1Due,
                },
                {
                  label: 'Term 2 (T2)',
                  date: formatShortDate(selectedFeeHead.term2DueDate || selectedFeeHead.dueDate || selectedFeeHead.updatedAt || selectedFeeHead.createdAt),
                  amount: term2Target,
                  paid: t2Paid,
                  due: t2Due,
                },
              ];
            })()
            : [
              {
                label: 'Term 1 (Full)',
                date: formatShortDate(selectedFeeHead.dueDate || selectedFeeHead.createdAt),
                amount: totalFee,
                paid,
                due: Math.max(0, Number(selectedFeeHead.balance) || 0),
              },
            ];

        const headId = selectedFeeHead.feeHead?._id || selectedFeeHead.feeHead;
        const headName = (selectedFeeHead.feeHead?.name || '').toLowerCase();
        const headCode = (selectedFeeHead.feeHead?.code || '').toUpperCase();
        const headTxs = (transactions || []).filter((tx: any) => {
          if (tx.status && tx.status !== 'active') return false;
          const txHeadId = tx.feeHead?._id || tx.feeHead;
          const txHeadName = (tx.feeHead?.name || '').toLowerCase();
          const txHeadCode = (tx.feeHead?.code || '').toUpperCase();
          const sameHead =
            (headId && txHeadId && String(headId) === String(txHeadId)) ||
            (headName && txHeadName && headName === txHeadName) ||
            (headCode && txHeadCode && headCode === txHeadCode);
          const sameYear =
            !tx.studentYear ||
            !selectedFeeHead.studentYear ||
            String(tx.studentYear) === String(selectedFeeHead.studentYear);
          return sameHead && sameYear;
        });

        return (
          <Modal
            visible={Boolean(selectedFeeHead)}
            transparent
            animationType="fade"
            onRequestClose={() => setSelectedFeeHead(null)}
          >
            <View style={styles.modalOverlay}>
              <View style={[styles.modalCard, { maxHeight: '82%' }]}>
                <View style={styles.modalHeader}>
                  <View style={styles.modalHeaderIcon}>
                    <FileText size={18} color="#FFFFFF" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.modalTitle} numberOfLines={1}>
                      {selectedFeeHead.headTitle}
                    </AppText>
                    <AppText style={styles.modalSub}>
                      {pt('Term-wise Breakdown')} • {selectedFeeHead.yearSemLabel}
                    </AppText>
                  </View>
                  <TouchableOpacity
                    onPress={() => setSelectedFeeHead(null)}
                    style={styles.modalCloseBtn}
                  >
                    <X size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ padding: 16 }} contentContainerStyle={{ gap: 14 }}>
                  <View style={styles.yearHeadsCard}>
                    <View style={styles.feeTableHeaderRow}>
                      <AppText style={[styles.feeTableHeaderCell, { flex: 1 }]}>{pt('DETAILS')}</AppText>
                      {terms.map((t: any, idx: number) => (
                        <AppText
                          key={idx}
                          style={[styles.feeTableHeaderCell, { flex: 1.1, textAlign: 'right' }]}
                          numberOfLines={1}
                        >
                          {t.label}
                        </AppText>
                      ))}
                    </View>
                    <View style={styles.feeTableRow}>
                      <AppText style={[styles.feeTableHeadName, { flex: 1 }]}>{pt('Date')}</AppText>
                      {terms.map((t: any, idx: number) => (
                        <AppText key={idx} style={[styles.feeTableCellVal, { flex: 1.1, textAlign: 'right', fontSize: 10, color: '#64748B' }]}>
                          {t.date}
                        </AppText>
                      ))}
                    </View>
                    <View style={[styles.feeTableRow, styles.feeTableRowAlt]}>
                      <AppText style={[styles.feeTableHeadName, { flex: 1 }]}>{pt('Amount')}</AppText>
                      {terms.map((t: any, idx: number) => (
                        <AppText key={idx} style={[styles.feeTableCellVal, { flex: 1.1, textAlign: 'right' }]} numberOfLines={1} adjustsFontSizeToFit>
                          ₹{formatNumber(t.amount)}
                        </AppText>
                      ))}
                    </View>
                    <View style={styles.feeTableRow}>
                      <AppText style={[styles.feeTableHeadName, { flex: 1 }]}>{pt('Paid')}</AppText>
                      {terms.map((t: any, idx: number) => (
                        <AppText key={idx} style={[styles.feeTableCellVal, { flex: 1.1, textAlign: 'right', color: '#059669' }]} numberOfLines={1} adjustsFontSizeToFit>
                          ₹{formatNumber(t.paid)}
                        </AppText>
                      ))}
                    </View>
                    <View style={[styles.feeTableRow, styles.feeTableRowAlt]}>
                      <AppText style={[styles.feeTableHeadName, { flex: 1, fontFamily: FontFamily.bold }]}>{pt('Due')}</AppText>
                      {terms.map((t: any, idx: number) => (
                        <AppText
                          key={idx}
                          style={[
                            styles.feeTableCellVal,
                            {
                              flex: 1.1,
                              textAlign: 'right',
                              fontFamily: FontFamily.bold,
                              color: t.due > 0 ? '#DC2626' : '#059669',
                            },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                        >
                          ₹{formatNumber(t.due)}
                        </AppText>
                      ))}
                    </View>
                  </View>

                  {headTxs.length > 0 && (
                    <View style={{ gap: 6 }}>
                      <AppText style={[styles.feeTableHeaderCell, { marginLeft: 2 }]}>
                        {pt('Payment Dates')} ({headTxs.length})
                      </AppText>
                      <View style={styles.yearHeadsCard}>
                        {headTxs.map((tx: any, idx: number) => (
                          <View
                            key={tx._id || idx}
                            style={[
                              styles.feeTableRow,
                              { justifyContent: 'space-between' },
                              idx % 2 === 1 && styles.feeTableRowAlt,
                            ]}
                          >
                            <View>
                              <AppText style={styles.feeTableHeadName}>
                                {formatShortDate(tx.paymentDate || tx.createdAt)}
                              </AppText>
                              <AppText style={styles.feeTableHeadSub}>
                                {tx.paymentMode || 'Cash'}{tx.receiptNumber ? ` • ${tx.receiptNumber}` : ''}
                              </AppText>
                            </View>
                            <AppText style={[styles.feeTableCellVal, { color: '#059669', fontFamily: FontFamily.bold }]}>
                              ₹{formatNumber(tx.amount)}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}

                  <View style={{ flexDirection: 'row', gap: 10, paddingTop: 4 }}>
                    <TouchableOpacity
                      style={{
                        flex: 1,
                        borderWidth: 1,
                        borderColor: '#CBD5E1',
                        borderRadius: 10,
                        paddingVertical: 11,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: '#FFFFFF',
                      }}
                      onPress={() => setSelectedFeeHead(null)}
                    >
                      <AppText style={{ fontSize: 13, fontFamily: FontFamily.bold, color: '#334155' }}>
                        {pt('Close')}
                      </AppText>
                    </TouchableOpacity>
                    {selectedFeeHead.balance > 0 && (
                      <TouchableOpacity
                        style={[styles.confirmPayBtn, { flex: 1.5 }]}
                        onPress={() => {
                          const target = selectedFeeHead;
                          setSelectedFeeHead(null);
                          openPaymentModal(target);
                        }}
                      >
                        <CreditCard size={14} color="#FFFFFF" />
                        <AppText style={styles.confirmPayBtnText}>
                          {pt('Pay Now')} (₹{formatNumber(selectedFeeHead.balance)})
                        </AppText>
                      </TouchableOpacity>
                    )}
                  </View>
                </ScrollView>
              </View>
            </View>
          </Modal>
        );
      })()}

      {/* Online Payment Modal */}
      {paymentModalOpen && paymentTarget && (
        <Modal
          visible={paymentModalOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setPaymentModalOpen(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              {/* Modal Header */}
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderIcon}>
                  <CreditCard size={18} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.modalTitle}>{pt('Pay Fees Online')}</AppText>
                  <AppText style={styles.modalSub}>
                    {pt('Pydah Payment Gateway • Hosted Checkout')}
                  </AppText>
                </View>
                <TouchableOpacity
                  onPress={() => setPaymentModalOpen(false)}
                  disabled={isProcessingPayment}
                  style={styles.modalCloseBtn}
                >
                  <X size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              {/* Modal Body */}
              <View style={styles.modalBody}>
                {/* Details Summary Box */}
                <View style={styles.targetSummaryBox}>
                  <View style={styles.targetSummaryTop}>
                    <View style={{ flex: 1 }}>
                      <AppText style={styles.targetSummaryLabel}>{pt('Fee Description')}</AppText>
                      <AppText style={styles.targetSummaryTitle}>
                        {paymentTarget.title}
                      </AppText>
                    </View>
                    <View style={styles.targetYearBadge}>
                      <AppText style={styles.targetYearBadgeText}>
                        {pt(`Year ${paymentTarget.studentYear}`)}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.targetSummarySplit}>
                    <View style={styles.targetSplitCol}>
                      <AppText style={styles.targetSplitLabel}>{pt('Total')}</AppText>
                      <AppText style={styles.targetSplitVal}>
                        ₹{formatNumber(paymentTarget.totalFee)}
                      </AppText>
                    </View>
                    <View style={styles.targetSplitCol}>
                      <AppText style={styles.targetSplitLabel}>{pt('Paid')}</AppText>
                      <AppText style={[styles.targetSplitVal, { color: '#059669' }]}>
                        ₹{formatNumber(paymentTarget.paid)}
                      </AppText>
                    </View>
                    <View style={styles.targetSplitCol}>
                      <AppText style={styles.targetSplitLabel}>{pt('Balance Due')}</AppText>
                      <AppText
                        style={[
                          styles.targetSplitVal,
                          { color: '#DC2626', fontFamily: FontFamily.bold },
                        ]}
                      >
                        ₹{formatNumber(paymentTarget.balance)}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* Amount Input */}
                <View style={styles.inputGroup}>
                  <AppText style={styles.inputLabel}>{pt('Amount to Pay (INR ₹)')}</AppText>
                  <View style={styles.inputWrapper}>
                    <AppText style={styles.rupeePrefix}>₹</AppText>
                    <TextInput
                      style={styles.amountInput}
                      keyboardType="numeric"
                      value={payAmountInput}
                      onChangeText={setPayAmountInput}
                      placeholder={pt('Enter amount')}
                      placeholderTextColor="#94A3B8"
                      editable={!isProcessingPayment}
                    />
                  </View>

                  {/* Quick Pills */}
                  <View style={styles.quickPillsRow}>
                    <TouchableOpacity
                      style={styles.quickPill}
                      onPress={() =>
                        setPayAmountInput(String(paymentTarget.balance))
                      }
                    >
                      <AppText style={styles.quickPillText}>
                        {pt('Full')} (₹{formatNumber(paymentTarget.balance)})
                      </AppText>
                    </TouchableOpacity>

                    {paymentTarget.t1DueNum > 0 &&
                      paymentTarget.t1DueNum < paymentTarget.balance && (
                        <TouchableOpacity
                          style={styles.quickPillSecondary}
                          onPress={() =>
                            setPayAmountInput(String(paymentTarget.t1DueNum))
                          }
                        >
                          <AppText style={styles.quickPillSecondaryText}>
                            {pt('Term 1')} (₹{formatNumber(paymentTarget.t1DueNum)})
                          </AppText>
                        </TouchableOpacity>
                      )}

                    {paymentTarget.t2DueNum > 0 &&
                      paymentTarget.t2DueNum < paymentTarget.balance && (
                        <TouchableOpacity
                          style={styles.quickPillSecondary}
                          onPress={() =>
                            setPayAmountInput(String(paymentTarget.t2DueNum))
                          }
                        >
                          <AppText style={styles.quickPillSecondaryText}>
                            {pt('Term 2')} (₹{formatNumber(paymentTarget.t2DueNum)})
                          </AppText>
                        </TouchableOpacity>
                      )}
                  </View>
                </View>
              </View>

              {/* Modal Footer */}
              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.cancelModalBtn}
                  onPress={() => setPaymentModalOpen(false)}
                  disabled={isProcessingPayment}
                >
                  <AppText style={styles.cancelModalBtnText}>{pt('Cancel')}</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.confirmPayBtn,
                    (!payAmountInput ||
                      Number(payAmountInput) <= 0 ||
                      isProcessingPayment) &&
                    styles.confirmPayBtnDisabled,
                  ]}
                  onPress={handleConfirmPayment}
                  disabled={
                    !payAmountInput ||
                    Number(payAmountInput) <= 0 ||
                    isProcessingPayment
                  }
                >
                  {isProcessingPayment ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <CreditCard size={15} color="#FFFFFF" />
                      <AppText style={styles.confirmPayBtnText}>
                        {pt('Checkout')} (₹{formatNumber(payAmountInput || 0)})
                      </AppText>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 104,
  },
  innerContainer: {
    width: '100%',
  },
  heroFeeCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 24,
    padding: 20,
    marginBottom: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  heroFeeArc: {
    position: 'absolute',
    right: -32,
    top: -32,
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 22,
    borderColor: 'rgba(45, 212, 191, 0.14)',
  },
  heroFeeLabel: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#CBD5E1',
    marginBottom: 4,
  },
  heroFeeAmount: {
    fontSize: 34,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
    letterSpacing: -0.6,
    marginBottom: 12,
  },
  heroProgressTrack: {
    height: 7,
    borderRadius: 3.5,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
    marginBottom: 8,
  },
  heroProgressFill: {
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#5EEAD4',
  },
  heroFeeSub: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#CBD5E1',
    marginBottom: 16,
  },
  heroPayNowBtn: {
    backgroundColor: '#5EEAD4',
    borderRadius: 14,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPayNowText: {
    color: '#0B1E36',
    fontSize: 15.5,
    fontFamily: FontFamily.bold,
  },
  heroPayMethods: {
    marginTop: 10,
    textAlign: 'center',
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#94A3B8',
  },
  heroClearedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#5EEAD4',
    borderRadius: 12,
    paddingVertical: 10,
  },
  heroClearedText: {
    color: '#0B1E36',
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
  },
  tealAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  loaderContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: FontFamily.medium,
  },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    marginVertical: 16,
  },
  errorTitle: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#991B1B',
    marginTop: 6,
  },
  errorSub: {
    fontSize: 12,
    color: '#B91C1C',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },

  // Top Total Summary Card
  topSummaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  topSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  topSummaryLabel: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  topSummaryAmount: {
    fontSize: 26,
    fontFamily: FontFamily.bold,
    marginTop: 2,
  },
  overallBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  overallBadgeText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.5,
  },
  summarySplit: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summarySplitCol: {
    flex: 1,
    alignItems: 'center',
  },
  summarySplitDivider: {
    width: 1,
    height: 26,
    backgroundColor: '#CBD5E1',
  },
  summarySplitLabel: {
    fontSize: 10,
    color: '#64748B',
    fontFamily: FontFamily.semiBold,
  },
  summarySplitVal: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 2,
  },
  cpgTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cpgTagText: {
    fontSize: 10,
    color: '#059669',
    fontFamily: FontFamily.semiBold,
  },

  // Section Header
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#1E3A8A',
    letterSpacing: -0.2,
  },
  filterPillGroup: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 10,
    padding: 2,
  },
  yearTabsScroll: {
    flexGrow: 0,
    flexShrink: 1,
    marginLeft: 8,
  },
  filterPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  filterPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  filterPillText: {
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  filterPillTextActive: {
    color: '#1E3A8A',
    fontFamily: FontFamily.bold,
  },

  // Accordion Card
  accordionsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  accordionItem: {
    overflow: 'hidden',
  },
  accordionItemBorder: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  accordionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
    flexWrap: 'wrap',
  },
  yearBadge: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  yearBadgeText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  paidTag: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  paidTagText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#15803D',
  },
  dueTag: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  dueTagText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
  },
  accordionSummaryText: {
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  accordionHeaderRight: {
    marginLeft: 6,
  },

  // Accordion Body
  accordionBody: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  emptyAccordion: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  emptyAccordionText: {
    fontSize: 11,
    color: '#94A3B8',
    fontStyle: 'italic',
  },

  // Invoice Card
  invoiceCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  invoiceTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  invoiceHeadTitle: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  invoiceYearSem: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  statusPaidBadge: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPaidText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#15803D',
    textTransform: 'uppercase',
  },
  statusUnpaidBadge: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusUnpaidText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
    textTransform: 'uppercase',
  },
  statusPartialBadge: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusPartialText: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#D97706',
    textTransform: 'uppercase',
  },

  // 6-Metric Grid
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 8,
  },
  gridCell: {
    width: '33.33%',
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  gridCellSecondRow: {
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    marginTop: 4,
    paddingTop: 6,
  },
  gridCellLabel: {
    fontSize: 8.5,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  gridCellVal: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 1,
  },

  // Pay Now Button
  payNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E3A8A',
    borderRadius: 9,
    paddingVertical: 8,
    marginTop: 10,
  },
  payNowBtnText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  clearedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 6,
  },
  clearedText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#059669',
  },

  // Year Totals Bar & Unified Fee Heads Table
  yearHeadsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  feeTableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  feeTableHeaderCell: {
    fontSize: 9.5,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  feeTableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  feeTableRowAlt: {
    backgroundColor: '#FAFCFF',
  },
  feeTableHeadName: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    lineHeight: 15,
  },
  feeTableHeadSub: {
    fontSize: 9.5,
    color: '#64748B',
    marginTop: 1,
  },
  feeTableCellVal: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#0F172A',
  },
  yearHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  yearHeadRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  yearHeadTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  yearHeadDueCol: {
    alignItems: 'flex-end',
  },
  yearHeadDueVal: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    marginTop: 1,
  },
  yearDueSummaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  yearDueStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  yearDueStatCol: {
    flex: 1,
  },
  yearDueStatLabel: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  yearDueStatVal: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    marginTop: 2,
  },
  yearTotalsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 4,
  },
  yearTotalsInfo: {
    flex: 1,
  },
  yearTotalsTitle: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  yearTotalsSub: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 1,
  },
  yearTotalsBal: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
    marginTop: 1,
  },
  payAllDueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#059669',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  payAllDueBtnText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },

  // Transaction History Card
  txYearBadge: {
    backgroundColor: '#DBEAFE',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  txYearBadgeText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#1E3A8A',
  },
  txCardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  filterScroll: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  txTab: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  txTabActive: {
    backgroundColor: '#1E3A8A',
    borderColor: '#1E3A8A',
  },
  txTabText: {
    fontSize: 11,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  txTabTextActive: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  modeFilterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modeFilterPillActive: {
    backgroundColor: '#0F172A',
    borderColor: '#0F172A',
  },
  modeFilterPillText: {
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  modeFilterPillTextActive: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  txList: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  txItem: {
    paddingVertical: 10,
  },
  txItemBorder: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  txItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  txHeadName: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  txDateTime: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  txAmountText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
  },
  txBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  txModePill: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  txModePillText: {
    fontSize: 9.5,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  txReceiptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DBEAFE',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  txReceiptPillText: {
    fontSize: 9.5,
    color: '#1E3A8A',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  txYearSemPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  txYearSemPillText: {
    fontSize: 9.5,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  txRefText: {
    fontSize: 9.5,
    color: '#64748B',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginTop: 4,
  },
  txRemarksBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 6,
    padding: 6,
    marginTop: 6,
  },
  txRemarksText: {
    fontSize: 10,
    color: '#64748B',
    fontStyle: 'italic',
  },
  emptyTxBox: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyTxText: {
    fontSize: 11,
    color: '#94A3B8',
    fontStyle: 'italic',
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    width: '100%',
    maxWidth: 400,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  modalHeaderIcon: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    padding: 6,
    borderRadius: 8,
  },
  modalTitle: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  modalSub: {
    fontSize: 10,
    color: '#BFDBFE',
    marginTop: 1,
  },
  modalCloseBtn: {
    padding: 4,
  },
  modalBody: {
    padding: 16,
  },
  targetSummaryBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 16,
  },
  targetSummaryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  targetSummaryLabel: {
    fontSize: 9,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  targetSummaryTitle: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 2,
  },
  targetYearBadge: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  targetYearBadgeText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#1E3A8A',
  },
  targetSummarySplit: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 8,
  },
  targetSplitCol: {
    flex: 1,
  },
  targetSplitLabel: {
    fontSize: 9,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
    textTransform: 'uppercase',
  },
  targetSplitVal: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginTop: 2,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#475569',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
  },
  rupeePrefix: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#64748B',
    marginRight: 6,
  },
  amountInput: {
    flex: 1,
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    paddingVertical: 10,
  },
  quickPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  quickPill: {
    backgroundColor: '#DBEAFE',
    borderColor: '#BFDBFE',
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  quickPillText: {
    fontSize: 10,
    fontFamily: FontFamily.bold,
    color: '#1E3A8A',
  },
  quickPillSecondary: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  quickPillSecondaryText: {
    fontSize: 10,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  cancelModalBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  cancelModalBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#64748B',
  },
  confirmPayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  confirmPayBtnDisabled: {
    opacity: 0.5,
  },
  confirmPayBtnText: {
    fontSize: 12,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
});
