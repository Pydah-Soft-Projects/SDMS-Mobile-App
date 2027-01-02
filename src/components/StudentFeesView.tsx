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
    .split('|')[0]
    .replace(/\s*-\s*Cancelled by student(?:\s*\(\d+\))?$/i, '')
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

/**
 * Computes the exact per-year due balance shown on the Fee Page hero card
 * (`sum(Math.max(0, inv.amount - calculateInvoicePaid(inv)))` for non-cancelled
 * invoices of `targetYear`). Shared with the mobile dashboard so both match exactly.
 */
export const computeYearFeeDue = (
  fees: any[] = [],
  transactions: any[] = [],
  targetYear: number,
  fallbackYear?: number
): number => {
  const safeFees = Array.isArray(fees) ? fees : [];
  const normalizedTx = (Array.isArray(transactions) ? transactions : []).map(
    (tx: any) => ({
      ...tx,
      status: tx?.rawStatus !== undefined ? tx.rawStatus : tx?.status,
    })
  );

  const resolvedFallback = fallbackYear ?? targetYear;
  return safeFees
    .filter(
      (f: any) =>
        Number(f?.studentYear) === Number(targetYear) &&
        f?.status !== 'cancelled' &&
        f?.isActive !== false
    )
    .reduce((sum: number, inv: any) => {
      if (Array.isArray(inv?.termBalances) && inv.termBalances.length > 0) {
        const activeTermSum = inv.termBalances.reduce(
          (tSum: number, tb: any) => tSum + (tb?.isActiveTerm ? (Number(tb?.balance) || 0) : 0),
          0
        );
        return sum + activeTermSum;
      }
      const paid = calculateInvoicePaid(
        inv,
        normalizedTx,
        safeFees,
        resolvedFallback
      );
      const totalFee = Number(inv?.amount) || 0;
      const balance = Math.max(0, totalFee - paid);
      return sum + balance;
    }, 0);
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

const formatDdMonthYear = (dateStr?: string | null) => {
  if (!dateStr) return null;
  const parts = String(dateStr).split('-');
  let d: Date;
  if (parts.length === 3 && parts[0].length === 4) {
    d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  } else {
    d = new Date(dateStr);
  }
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = d.toLocaleString('en-US', { month: 'short' });
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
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
  const [headPayAmounts, setHeadPayAmounts] = useState<Record<string, string>>({});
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

  // Show academic years only up to the student's current year (e.g. 2nd year -> Years 1 & 2 only)
  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (let y = 1; y <= activeStudentYear; y += 1) {
      set.add(y);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [activeStudentYear]);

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
    const apiSummary = feeData?.summary;
    if (apiSummary && apiSummary.activeDue !== undefined) {
      return {
        total: Number(apiSummary.totalFee) || 0,
        paid: Number(apiSummary.totalPaid) || 0,
        concession: Number(apiSummary.totalConcession) || 0,
        balance: Number(apiSummary.dueAmount) || 0,
        activeDue: Number(apiSummary.activeDue) || 0,
        previousDue: Number(apiSummary.previousDue) || 0,
        asOnDate: apiSummary.asOnDate || null,
      };
    }

    let total = 0;
    let paid = 0;
    let concession = 0;
    let balance = 0;
    availableYears.forEach((yr) => {
      const stats = yearStatsMap[yr];
      if (stats) {
        total += stats.total;
        paid += stats.paid;
        concession += stats.concession || 0;
        balance += stats.balance;
      }
    });
    return { total, paid, concession, balance, activeDue: balance, previousDue: 0, asOnDate: null };
  }, [availableYears, yearStatsMap, feeData?.summary]);

  // Filter invoices for a given year
  const getInvoicesForYear = (yr: number) => {
    let list = (fees || []).filter((f: any) => Number(f.studentYear) === Number(yr));

    if (feeStatusFilter === 'Active Fees') {
      list = list.filter((f: any) => f.status !== 'cancelled' && f.isActive !== false);
    } else if (feeStatusFilter === 'Cancelled Fees') {
      list = list.filter((f: any) => f.status === 'cancelled' || f.isActive === false);
    }

    return list.map((inv: any, index: number) => {
      const hasBackendTermBalances = Array.isArray(inv.termBalances) && inv.termBalances.length > 0;
      const totalFee = Number(inv.totalAmount ?? inv.amount) || 0;
      const paid = hasBackendTermBalances
        ? (Number(inv.paidAmount) || 0)
        : calculateInvoicePaid(inv, transactions, fees || [], activeStudentYear);
      const concession = hasBackendTermBalances ? (Number(inv.concessionAmount) || 0) : 0;
      const isScholarExempt = Boolean(inv.isScholarshipExempted);
      const scholarshipExemptedAmount = isScholarExempt ? (Number(inv.scholarshipExemptedAmount ?? inv.rawDueAmount) || 0) : 0;
      const balance = isScholarExempt
        ? 0
        : hasBackendTermBalances
        ? (inv.dueAmount !== undefined ? Number(inv.dueAmount) : Math.max(0, totalFee - paid - concession))
        : Math.max(0, totalFee - paid - concession);

      let status = 'Unpaid';
      if (isScholarExempt) {
        status = 'Scholar Exempt';
      } else if (balance <= 0) {
        status = 'Paid';
      } else if (paid > 0 || concession > 0) {
        status = 'Partial';
      }

      let termBalances: any[] = [];
      let rowActiveDue = 0;

      if (isScholarExempt) {
        termBalances = Array.isArray(inv.termBalances) ? inv.termBalances : [];
        rowActiveDue = 0;
      } else if (hasBackendTermBalances) {
        termBalances = inv.termBalances;
        if (Number(yr) < activeStudentYear) {
          rowActiveDue = balance;
        } else {
          rowActiveDue = termBalances.reduce(
            (sum: number, tb: any) => sum + (tb.isActiveTerm ? (Number(tb.balance) || 0) : 0),
            0
          );
        }
      } else {
        const isInstallmentBased =
          (inv.feeHead?.name || '').toLowerCase().includes('transport') ||
          (inv.feeHead?.name || '').toLowerCase().includes('bus') ||
          totalFee >= 10000;

        if (isInstallmentBased && totalFee > 0) {
          const term1Target = Math.round(totalFee / 2);
          const term2Target = totalFee - term1Target;
          const t1Bal = Math.max(0, term1Target - paid);
          const paidForT2 = Math.max(0, paid - term1Target);
          const t2Bal = Math.max(0, term2Target - paidForT2);
          termBalances = [
            { termNumber: 1, percentage: 50, termTarget: term1Target, balance: t1Bal, isActiveTerm: true },
            { termNumber: 2, percentage: 50, termTarget: term2Target, balance: t2Bal, isActiveTerm: false },
          ];
          rowActiveDue = t1Bal;
        } else {
          termBalances = [
            { termNumber: 1, percentage: 100, termTarget: totalFee, balance, isActiveTerm: true },
          ];
          rowActiveDue = balance;
        }
      }

      const tb1 = termBalances.find((tb: any) => Number(tb.termNumber) === 1);
      const tb2 = termBalances.find((tb: any) => Number(tb.termNumber) === 2);
      const t1BalNum = tb1 ? (Number(tb1.balance) || 0) : 0;
      const t2BalNum = tb2 ? (Number(tb2.balance) || 0) : 0;

      const t1Due = tb1 ? (t1BalNum > 0 ? formatNumber(t1BalNum) : '—') : '- - -';
      const t2Due = tb2 ? (t2BalNum > 0 ? formatNumber(t2BalNum) : '—') : '- - -';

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
        termBalances,
        activeDue: rowActiveDue,
        t1Due,
        t2Due,
        t1DueNum: t1BalNum,
        t2DueNum: t2BalNum,
        isInstallmentBased: termBalances.length > 1,
        paid,
        concession,
        balance,
        isScholarshipExempted: isScholarExempt,
        scholarshipExemptedAmount,
        status,
      };
    }).sort((a: any, b: any) => {
      const rank = (r: any) => (r.activeDue > 0 ? 0 : r.balance > 0 ? 1 : 2);
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return (b.activeDue || b.balance || 0) - (a.activeDue || a.balance || 0);
    });
  };

  // Calculate totals for a given array of invoices
  const getYearTotals = (invoices: any[]) => {
    let totalFee = 0;
    let paid = 0;
    let concession = 0;
    let balance = 0;
    let activeDue = 0;
    let maxTerms = 1;

    invoices.forEach((row) => {
      totalFee += row.totalFee || 0;
      paid += row.paid || 0;
      concession += row.concession || 0;
      balance += row.balance || 0;
      activeDue += row.activeDue !== undefined ? row.activeDue : (row.balance || 0);
      if (Array.isArray(row.termBalances)) {
        row.termBalances.forEach((tb: any) => {
          if (Number(tb.termNumber) > maxTerms) maxTerms = Number(tb.termNumber);
        });
      }
    });

    const t1Bal = invoices.reduce((acc, r) => acc + (r.t1DueNum || 0), 0);
    const t2Bal = invoices.reduce((acc, r) => acc + (r.t2DueNum || 0), 0);

    return {
      totalFee,
      paid,
      concession,
      balance,
      activeDue,
      maxTerms,
      currentDue: activeDue,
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
    setHeadPayAmounts({});
    setPayAmountInput(String(row.balance));
    setPaymentModalOpen(true);
  };

  // Open Payment Modal for whole Year with editable per-head breakdown (ACTIVE bills only)
  const openYearPaymentModal = (yr: number, yrTotals: any, yrInvoices: any[]) => {
    const activeInvoices = yrInvoices.filter((i: any) => Number(i.activeDue) > 0);
    if (activeInvoices.length === 0) return;
    const firstActive = activeInvoices[0];

    const headBreakdown = activeInvoices.map((inv: any, idx: number) => ({
      key: String(inv.id || inv._id || `${inv.feeHead?._id || inv.feeHead || inv.headTitle}-${idx}`),
      feeHeadId: inv.feeHead?._id || inv.feeHead,
      title: inv.headTitle || 'Fee Head',
      semester: inv.semester || 1,
      totalFee: Number(inv.totalFee) || 0,
      paid: Number(inv.paid) || 0,
      balance: Number(inv.activeDue) || 0,
    }));

    const initialAmounts: Record<string, string> = {};
    let totalDue = 0;
    headBreakdown.forEach((h) => {
      initialAmounts[h.key] = String(h.balance);
      totalDue += h.balance;
    });

    const headNames = activeInvoices.map((i: any) => i.headTitle).filter(Boolean);
    const feeDescriptionHeads =
      headNames.length > 3
        ? 'multiple feeheads'
        : headNames.join(', ') || 'Active Fees';

    setHeadPayAmounts(initialAmounts);
    setPaymentTarget({
      title: `Year ${yr} Active Dues (${feeDescriptionHeads})`,
      feeHeadId: firstActive?.feeHead?._id || firstActive?.feeHead,
      studentYear: yr,
      semester: firstActive?.semester || 1,
      totalFee: yrTotals.totalFee,
      paid: yrTotals.paid,
      balance: totalDue,
      t1DueNum: 0,
      t2DueNum: 0,
      remarks: `Year ${yr} Active Fee Payment`,
      serviceRequestId: null,
      headBreakdown,
    });
    setPayAmountInput(String(totalDue));
    setPaymentModalOpen(true);
  };

  const handleChangeHeadAmount = (headKey: string, rawText: string) => {
    const cleaned = rawText.replace(/[^0-9.]/g, '');
    const parts = cleaned.split('.');
    const sanitized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;

    setHeadPayAmounts((prev) => {
      const next = { ...prev, [headKey]: sanitized };
      const sum = Object.values(next).reduce((acc, v) => {
        const parsed = parseFloat(v);
        return acc + (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
      }, 0);
      const rounded = Math.round(sum * 100) / 100;
      setPayAmountInput(rounded > 0 ? String(rounded) : '0');
      return next;
    });
  };

  const handleResetHeadsToFull = () => {
    const breakdown: any[] = paymentTarget?.headBreakdown || [];
    const next: Record<string, string> = {};
    let total = 0;
    breakdown.forEach((h) => {
      next[h.key] = String(h.balance);
      total += h.balance;
    });
    setHeadPayAmounts(next);
    setPayAmountInput(String(Math.round(total * 100) / 100));
  };

  // Payment checkout trigger
  const handleConfirmPayment = async () => {
    const breakdown: any[] = Array.isArray(paymentTarget?.headBreakdown)
      ? paymentTarget.headBreakdown
      : [];
    const hasHeadBreakdown = breakdown.length > 0;

    if (hasHeadBreakdown) {
      const exceededHead = breakdown.find((h) => {
        const val = parseFloat(headPayAmounts[h.key] || '0');
        return Number.isFinite(val) && val > h.balance;
      });
      if (exceededHead) {
        SweetAlert.warning(
          pt('Amount Exceeded'),
          `${exceededHead.title} amount cannot exceed its balance due of ₹${formatNumber(
            exceededHead.balance
          )}.`
        );
        return;
      }
    }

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

    const activeHeadAllocations = hasHeadBreakdown
      ? breakdown
          .map((h) => ({
            feeHeadId: h.feeHeadId,
            headTitle: h.title,
            semester: h.semester,
            amount: Number(headPayAmounts[h.key] || 0),
          }))
          .filter((item) => item.amount > 0)
      : [];

    const resolvedRemarks = hasHeadBreakdown && activeHeadAllocations.length > 0
      ? activeHeadAllocations.length > 3
        ? `Year ${paymentTarget.studentYear} Fee Payment: multiple feeheads`
        : `Year ${paymentTarget.studentYear} Fee Payment: ${activeHeadAllocations
            .map((a) => `${a.headTitle} ₹${formatNumber(a.amount)}`)
            .join(', ')}`
      : paymentTarget.remarks;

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
        feeHeadId:
          activeHeadAllocations.length === 1
            ? activeHeadAllocations[0].feeHeadId
            : paymentTarget.feeHeadId,
        studentYear: paymentTarget.studentYear,
        semester:
          activeHeadAllocations.length === 1
            ? activeHeadAllocations[0].semester
            : paymentTarget.semester,
        remarks: resolvedRemarks,
        description: `${paymentTarget.title} - Year ${paymentTarget.studentYear}`,
        serviceRequestId: paymentTarget.serviceRequestId,
        ...(activeHeadAllocations.length > 0
          ? { feeHeadBreakdown: activeHeadAllocations }
          : {}),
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
        pt('Failed to initialize payment gateway.')
      );
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Filter transactions (exclude Credit / CREDIT rows from display while keeping summary totals intact)
  const isHiddenCreditTx = (tx: any) =>
    String(tx.paymentMode || '').trim().toLowerCase() === 'credit' ||
    String(tx.transactionType || '').trim().toUpperCase() === 'CREDIT';

  const filteredTransactions = useMemo(() => {
    let list = (transactions || []).filter((tx: any) => {
      if (isHiddenCreditTx(tx)) return false;
      const txYr = Number(tx.studentYear) || activeStudentYear;
      if (txYr > activeStudentYear) return false;
      if (selectedYear !== 'All') {
        if (!tx.studentYear) return Number(selectedYear) === activeStudentYear;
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

  const [showAllReceipts, setShowAllReceipts] = useState(false);

  const activeYearTransactions = useMemo(() => {
    const allTx = Array.isArray(feeData?.transactions) ? feeData.transactions : [];
    return allTx
      .filter((tx: any) => {
        if (!tx.studentYear) return true;
        return Number(tx.studentYear) === Number(activeBreakdownYear);
      })
      .sort((a: any, b: any) => {
        const da = new Date(a.paymentDate || a.date || 0).getTime();
        const db = new Date(b.paymentDate || b.date || 0).getTime();
        return db - da;
      });
  }, [feeData, activeBreakdownYear]);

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

  const activeYearInvoices = getInvoicesForYear(activeBreakdownYear);
  const activeYearTotals = getYearTotals(activeYearInvoices);
  const activeYearPaidRatio =
    activeYearTotals.totalFee > 0
      ? Math.min(100, Math.max(0, Math.round((activeYearTotals.paid / activeYearTotals.totalFee) * 100)))
      : activeYearTotals.balance <= 0
      ? 100
      : 0;

  const renderContent = () => (
    <View style={styles.innerContainer}>
      {/* Top Dark Navy Hero Summary Card with Year Switcher */}
      <View style={styles.heroFeeCard}>
        <View style={styles.heroFeeArc} pointerEvents="none" />

        <View style={styles.heroTopRow}>
          <AppText style={styles.heroFeeLabel}>
            {pt('Active due')} {overallStats.asOnDate ? `(${formatDdMonthYear(overallStats.asOnDate)})` : `(${pt('As on Date')})`} • Year {activeBreakdownYear}
          </AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.heroYearPillsRow}
          >
            {availableYears.map((yr) => {
              const isSelected = activeBreakdownYear === yr;
              return (
                <TouchableOpacity
                  key={yr}
                  style={[styles.heroYearPill, isSelected && styles.heroYearPillActive]}
                  onPress={() => {
                    setSelectedBreakdownYear(yr);
                    setExpandedYears((prev) => ({ ...prev, [yr]: true }));
                  }}
                  activeOpacity={0.8}
                >
                  <AppText
                    style={[
                      styles.heroYearPillText,
                      isSelected && styles.heroYearPillTextActive,
                    ]}
                  >
                    Y{yr}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        <AppText style={styles.heroFeeAmount} numberOfLines={1} adjustsFontSizeToFit>
          ₹{formatNumber(activeYearTotals.activeDue)}
        </AppText>

        <View style={styles.heroProgressTrack}>
          <View style={[styles.heroProgressFill, { width: `${activeYearPaidRatio}%` }]} />
        </View>

        <AppText style={styles.heroFeeSub}>
          ₹{formatNumber(activeYearTotals.paid)} of ₹{formatNumber(activeYearTotals.totalFee)} paid • {pt('Total due')}: ₹{formatNumber(activeYearTotals.balance)}
        </AppText>

        {activeYearTotals.activeDue > 0 ? (
          <>
            <TouchableOpacity
              style={styles.heroPayNowBtn}
              onPress={() =>
                openYearPaymentModal(activeBreakdownYear, activeYearTotals, activeYearInvoices)
              }
              activeOpacity={0.88}
            >
              <AppText style={styles.heroPayNowText}>{pt('Pay now')}</AppText>
            </TouchableOpacity>
            <AppText style={styles.heroPayMethods}>UPI • Cards • Net banking</AppText>
          </>
        ) : (
          <View style={styles.heroClearedPill}>
            <CheckCircle2 size={14} color="#0B1E36" />
            <AppText style={styles.heroClearedText}>
              {activeYearTotals.balance > 0 ? pt('No active dues') : pt('All dues cleared')}
            </AppText>
          </View>
        )}
      </View>

      {/* SECTION 1: BREAKDOWN CARD */}
      <View style={styles.breakdownCard}>
        <View style={styles.breakdownHeader}>
          <View style={styles.sectionTitleWithIcon}>
            <View style={styles.tealAccentBar} />
            <AppText style={styles.breakdownTitle}>{pt('Breakdown')}</AppText>
          </View>
          <AppText style={styles.breakdownYearLabel}>Year {activeBreakdownYear}</AppText>
        </View>

        {activeYearInvoices.length > 0 ? (() => {
          const activeRows = activeYearInvoices.filter((r: any) => !r.isScholarshipExempted && Number(r.activeDue) > 0);
          const upcomingRows = activeYearInvoices.filter(
            (r: any) => !r.isScholarshipExempted && Number(r.activeDue) <= 0 && Number(r.balance) > 0
          );
          const scholarExemptRows = activeYearInvoices.filter((r: any) => Boolean(r.isScholarshipExempted));
          const paidRows = activeYearInvoices.filter((r: any) => !r.isScholarshipExempted && Number(r.balance) <= 0);
          const activeSubtotal = activeRows.reduce(
            (sum: number, r: any) => sum + (Number(r.activeDue) || 0),
            0
          );
          const upcomingSubtotal = upcomingRows.reduce(
            (sum: number, r: any) => sum + (Number(r.balance) || 0),
            0
          );
          const scholarExemptSubtotal = scholarExemptRows.reduce(
            (sum: number, r: any) => sum + (Number(r.scholarshipExemptedAmount) || 0),
            0
          );

          const renderBreakdownGroup = (
            title: string,
            dotColor: string,
            subtotal: number | null,
            rows: any[],
            mode: 'active' | 'upcoming' | 'paid' | 'scholar'
          ) => {
            if (rows.length === 0) return null;
            return (
              <View style={styles.breakdownGroup}>
                <View style={styles.breakdownGroupHeader}>
                  <View style={styles.breakdownGroupTitleWrap}>
                    <View style={[styles.breakdownGroupDot, { backgroundColor: dotColor }]} />
                    <AppText style={styles.breakdownGroupTitle}>{title}</AppText>
                  </View>
                  {subtotal !== null && (
                    <AppText style={[styles.breakdownGroupSubtotal, { color: dotColor }]}>
                      ₹{formatNumber(subtotal)}
                    </AppText>
                  )}
                </View>
                {rows.map((row: any, idx: number) => {
                  const displayAmt =
                    mode === 'active'
                      ? row.activeDue
                      : mode === 'upcoming'
                      ? row.balance
                      : mode === 'scholar'
                      ? row.scholarshipExemptedAmount
                      : row.totalFee;
                  return (
                    <TouchableOpacity
                      key={row.rowKey}
                      style={[
                        styles.breakdownRow,
                        idx < rows.length - 1 && styles.breakdownRowDivider,
                      ]}
                      onPress={() => setSelectedFeeHead(row)}
                      activeOpacity={0.78}
                    >
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <AppText style={styles.breakdownHeadName} numberOfLines={1}>
                          {row.headTitle}
                        </AppText>
                        <AppText style={styles.breakdownHeadSub} numberOfLines={1}>
                          Semester {row.semester || 1}
                          {row.paid > 0 ? ` • Paid ₹${formatNumber(row.paid)}` : ''}
                        </AppText>
                        {Boolean(row.remarks && row.remarks !== 'Fee Structure') && (
                          <AppText
                            style={[styles.breakdownHeadSub, { color: '#475569', marginTop: 2 }]}
                            numberOfLines={2}
                          >
                            {row.remarks}
                          </AppText>
                        )}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <AppText style={styles.breakdownAmount}>
                          ₹{formatNumber(displayAmt)}
                        </AppText>
                        <AppText
                          style={[
                            styles.breakdownStatus,
                            { color: dotColor },
                          ]}
                        >
                          {mode === 'active'
                            ? pt('ACTIVE')
                            : mode === 'upcoming'
                            ? pt('UPCOMING')
                            : mode === 'scholar'
                            ? pt('SCHOLAR EXEMPT')
                            : pt('PAID')}
                        </AppText>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            );
          };

          return (
            <View style={styles.breakdownList}>
              {renderBreakdownGroup(
                pt('Active fees'),
                '#C2410C',
                activeSubtotal,
                activeRows,
                'active'
              )}
              {renderBreakdownGroup(
                pt('Upcoming fees'),
                '#D97706',
                upcomingSubtotal,
                upcomingRows,
                'upcoming'
              )}
              {renderBreakdownGroup(
                pt('Scholarship exempt'),
                '#2563EB',
                scholarExemptSubtotal,
                scholarExemptRows,
                'scholar'
              )}
              {renderBreakdownGroup(
                pt('Paid'),
                '#0D9488',
                null,
                paidRows,
                'paid'
              )}
            </View>
          );
        })() : (
          <AppText style={styles.emptyAccordionText}>
            {isParentTelugu
              ? `${activeBreakdownYear}వ సంవత్సరానికి ఫీజు వివరాలు లేవు.`
              : `No fee records found for Year ${activeBreakdownYear}.`}
          </AppText>
        )}
      </View>

      {/* SECTION 2: RECEIPTS & HISTORY */}
      <TouchableOpacity
        style={styles.receiptsBannerCard}
        onPress={() => setShowAllReceipts((v) => !v)}
        activeOpacity={0.85}
      >
        <View style={styles.receiptsIconBox}>
          <FileText size={20} color="#0D9488" />
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={styles.receiptsBannerTitle}>{pt('Receipts & history')}</AppText>
          <AppText style={styles.receiptsBannerSub}>
            {activeYearTransactions.length}{' '}
            {activeYearTransactions.length === 1 ? 'payment' : 'payments'}
          </AppText>
        </View>
        {showAllReceipts ? (
          <ChevronDown size={18} color="#64748B" />
        ) : (
          <ChevronRight size={18} color="#64748B" />
        )}
      </TouchableOpacity>

      {showAllReceipts && (
        activeYearTransactions.length > 0 ? (
          activeYearTransactions.map((tx: any, idx: number) => {
            const txDate = tx.paymentDate || tx.date ? new Date(tx.paymentDate || tx.date) : null;
            const dateStr = txDate
              ? txDate.toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : '—';
            const isCon = tx.transactionType === 'CREDIT' || isCredit(tx);

            return (
              <View key={tx._id || tx.id || idx} style={styles.receiptTxCard}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <AppText style={styles.receiptTxTitle} numberOfLines={1}>
                    {tx.feeHead?.name ||
                      (isCon ? 'Scholarship / Concession' : 'Fee Payment')}
                    {tx.semester ? ` • Sem ${tx.semester}` : ''}
                  </AppText>
                  <AppText style={styles.receiptTxDate}>{dateStr}</AppText>
                </View>
                <AppText style={styles.receiptTxAmount}>
                  ₹{formatNumber(tx.amount)}
                </AppText>
              </View>
            );
          })
        ) : (
          <View style={styles.receiptTxCard}>
            <AppText style={styles.receiptTxDate}>
              {pt('No payment history found for this year.')}
            </AppText>
          </View>
        )
      )}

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
        const hasTermBalances = Array.isArray(selectedFeeHead.termBalances) && selectedFeeHead.termBalances.length > 0;
        const terms = hasTermBalances
          ? selectedFeeHead.termBalances.map((tb: any, idx: number) => {
            const termNum = Number(tb.termNumber) || idx + 1;
            const amount = Number(tb.termTarget) || 0;
            const termPaid = (Number(tb.paidShare) || 0) + (Number(tb.declarationShare) || 0) + (Number(tb.applicationShare) || 0);
            const due = Math.max(0, Number(tb.balance) || 0);
            const statusSuffix = due <= 0 ? 'Paid' : tb.isActiveTerm ? 'Active' : 'Upcoming';
            return {
              label: `Term ${termNum}`,
              date: `${tb.dueDate ? formatShortDate(tb.dueDate) : 'Not set'}\n(${statusSuffix})`,
              amount,
              paid: termPaid,
              due,
            };
          })
          : Array.isArray(selectedFeeHead.terms) && selectedFeeHead.terms.length > 0
          ? selectedFeeHead.terms.map((t: any, idx: number) => ({
            label: t.label || t.termName || `Term ${t.termNumber || idx + 1}`,
            date: t.dueDate ? formatShortDate(t.dueDate) : 'Not set',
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
                  date: selectedFeeHead.term1DueDate || selectedFeeHead.dueDate
                    ? formatShortDate(selectedFeeHead.term1DueDate || selectedFeeHead.dueDate)
                    : 'Not set',
                  amount: term1Target,
                  paid: t1Paid,
                  due: t1Due,
                },
                {
                  label: 'Term 2 (T2)',
                  date: selectedFeeHead.term2DueDate || selectedFeeHead.dueDate
                    ? formatShortDate(selectedFeeHead.term2DueDate || selectedFeeHead.dueDate)
                    : 'Not set',
                  amount: term2Target,
                  paid: t2Paid,
                  due: t2Due,
                },
              ];
            })()
            : [
              {
                label: 'Term 1 (Full)',
                date: selectedFeeHead.dueDate ? formatShortDate(selectedFeeHead.dueDate) : 'Not set',
                amount: totalFee,
                paid,
                due: Math.max(0, Number(selectedFeeHead.balance) || 0),
              },
            ];

        const headId = selectedFeeHead.feeHead?._id || selectedFeeHead.feeHead;
        const headName = (selectedFeeHead.feeHead?.name || '').toLowerCase();
        const headCode = (selectedFeeHead.feeHead?.code || '').toUpperCase();
        const headTxs = (transactions || []).filter((tx: any) => {
          if (isHiddenCreditTx(tx)) return false;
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
                  {Boolean(selectedFeeHead.remarks && selectedFeeHead.remarks !== 'Fee Structure') && (
                    <View
                      style={{
                        backgroundColor: '#EFF6FF',
                        borderWidth: 1,
                        borderColor: '#DBEAFE',
                        borderRadius: 10,
                        padding: 12,
                      }}
                    >
                      <AppText
                        style={{
                          fontSize: 10,
                          fontFamily: FontFamily.bold,
                          color: '#1E40AF',
                          textTransform: 'uppercase',
                          letterSpacing: 0.6,
                          marginBottom: 4,
                        }}
                      >
                        {pt('Details / Remarks')}
                      </AppText>
                      <AppText style={{ fontSize: 12, color: '#334155', lineHeight: 18 }}>
                        {selectedFeeHead.remarks}
                      </AppText>
                    </View>
                  )}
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
                    {pt('Pydah Payment Gateway • Secure Pay')}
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

                {/* Editable Fee Head Breakdown for Overall Year Pay */}
                {Array.isArray(paymentTarget.headBreakdown) &&
                paymentTarget.headBreakdown.length > 0 ? (
                  <View style={styles.inputGroup}>
                    <View style={styles.headBreakdownHeader}>
                      <AppText style={styles.inputLabel}>
                        {pt('Fee Head Breakdown (Editable)')}
                      </AppText>
                      <TouchableOpacity
                        style={styles.quickPill}
                        onPress={handleResetHeadsToFull}
                        disabled={isProcessingPayment}
                      >
                        <AppText style={styles.quickPillText}>
                          {pt('Full')} (₹{formatNumber(paymentTarget.balance)})
                        </AppText>
                      </TouchableOpacity>
                    </View>

                    <ScrollView
                      style={styles.headBreakdownScroll}
                      contentContainerStyle={{ gap: 8 }}
                      showsVerticalScrollIndicator={true}
                      nestedScrollEnabled={true}
                    >
                      {paymentTarget.headBreakdown.map((head: any) => {
                        const rawVal = headPayAmounts[head.key] ?? '';
                        const parsed = parseFloat(rawVal || '0');
                        const isOver = Number.isFinite(parsed) && parsed > head.balance;
                        return (
                          <View
                            key={head.key}
                            style={[
                              styles.headBreakdownRow,
                              isOver && styles.headBreakdownRowError,
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <AppText style={styles.headBreakdownTitle} numberOfLines={1}>
                                {head.title}
                              </AppText>
                              <AppText
                                style={[
                                  styles.headBreakdownDue,
                                  isOver && { color: '#DC2626' },
                                ]}
                              >
                                {isOver
                                  ? `Max due: ₹${formatNumber(head.balance)}`
                                  : `Due: ₹${formatNumber(head.balance)}`}
                              </AppText>
                            </View>
                            <View
                              style={[
                                styles.headAmountInputWrap,
                                isOver && styles.headAmountInputWrapError,
                              ]}
                            >
                              <AppText style={styles.headRupeePrefix}>₹</AppText>
                              <TextInput
                                style={styles.headAmountInput}
                                keyboardType="numeric"
                                value={rawVal}
                                onChangeText={(txt) => handleChangeHeadAmount(head.key, txt)}
                                placeholder="0"
                                placeholderTextColor="#94A3B8"
                                editable={!isProcessingPayment}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </ScrollView>

                    <View style={styles.headBreakdownTotalRow}>
                      <AppText style={styles.headBreakdownTotalLabel}>
                        {pt('Total to Pay')}
                      </AppText>
                      <AppText style={styles.headBreakdownTotalValue}>
                        ₹{formatNumber(payAmountInput || 0)}
                      </AppText>
                    </View>
                  </View>
                ) : (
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
                )}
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
                        {pt('Pay')} (₹{formatNumber(payAmountInput || 0)})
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
  headBreakdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headBreakdownScroll: {
    maxHeight: 220,
  },
  headBreakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  headBreakdownRowError: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2',
  },
  headBreakdownTitle: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
  },
  headBreakdownDue: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  headAmountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 9,
    height: 38,
    minWidth: 108,
  },
  headAmountInputWrapError: {
    borderColor: '#DC2626',
  },
  headRupeePrefix: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginRight: 3,
  },
  headAmountInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    paddingVertical: 0,
    textAlign: 'right',
    minWidth: 66,
  },
  headBreakdownTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#0B1E36',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 2,
  },
  headBreakdownTotalLabel: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#CBD5E1',
  },
  headBreakdownTotalValue: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#2DD4BF',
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
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 4,
  },
  heroYearPillsRow: {
    gap: 6,
    alignItems: 'center',
  },
  heroYearPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  heroYearPillActive: {
    backgroundColor: '#5EEAD4',
  },
  heroYearPillText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#CBD5E1',
  },
  heroYearPillTextActive: {
    color: '#0B1E36',
  },
  heroFeeLabel: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#CBD5E1',
  },
  breakdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  breakdownHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  breakdownTitle: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  breakdownYearLabel: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#0D9488',
  },
  breakdownList: {
    gap: 14,
  },
  breakdownGroup: {
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 2,
    borderWidth: 1,
    borderColor: '#EEF2F7',
  },
  breakdownGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  breakdownGroupTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  breakdownGroupDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  breakdownGroupTitle: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: 0.2,
  },
  breakdownGroupSubtotal: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  breakdownRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  breakdownHeadName: {
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  breakdownHeadSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  breakdownAmount: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  breakdownStatus: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.4,
  },
  receiptsBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    marginBottom: 10,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  receiptsIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#E6FBF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiptsBannerTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  receiptsBannerSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  receiptTxCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 10,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 5,
    elevation: 1,
  },
  receiptTxTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  receiptTxDate: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  receiptTxAmount: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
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
