import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  IndianRupee,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import api from '../config/api';
import { useAuth } from '../context/AuthContext';
import feeService from '../services/feeService';
import AppText from './AppText';
import ExaminationCard from './ExaminationCard';
import { FeesSkeleton } from './SkeletonLoader';

interface StudentExamsAndFeesViewProps {
  admissionNo?: string;
  nested?: boolean;
  showTitle?: boolean;
}

type ExamTabKey = 'exams' | 'results';

const EMPTY_LIST: any[] = [];

const formatMoney = (val: any) => {
  const num = Number(val ?? 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

const formatDate = (val: any) => {
  if (!val) return '—';
  const raw = String(val);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00`)
    : new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
};

const parseExamDate = (value: any, endOfDay = false): Date | null => {
  if (!value) return null;
  const raw = String(value);
  const dateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = dateOnly
    ? new Date(
      Number(dateOnly[1]),
      Number(dateOnly[2]) - 1,
      Number(dateOnly[3]),
      endOfDay ? 23 : 0,
      endOfDay ? 59 : 0,
      endOfDay ? 59 : 0,
    )
    : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const getRegistrationCountdown = (exam: any): string | null => {
  const now = new Date();
  const startsAt = parseExamDate(exam.applicationStartDate);
  const closesAt = parseExamDate(exam.applicationEndDate, true);
  if (!closesAt || (startsAt && now < startsAt) || now > closesAt) return null;
  const days = Math.max(
    0,
    Math.ceil((closesAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
  );
  return days === 0 ? 'Closes today' : `${days} days to close`;
};

const getRegistrationWindowStatus = (
  exam: any,
): 'OPEN' | 'UPCOMING' | 'CLOSED' | undefined => {
  const now = new Date();
  const startsAt = parseExamDate(exam.applicationStartDate);
  const closesAt = parseExamDate(exam.applicationEndDate, true);
  if (startsAt && now < startsAt) return 'UPCOMING';
  if (closesAt && now > closesAt) return 'CLOSED';
  if (closesAt) return 'OPEN';
  return undefined;
};

const isSupplyLikeExam = (exam: any, examType?: string) => {
  const t = String(
    examType || exam?.openTypes?.[0] || exam?.allowedTypes?.[0] || exam?.type || '',
  ).toUpperCase();
  return t === 'SUPPLY' || t === 'IMPROVEMENT' || t === 'SPECIAL_SUPPLY';
};

const getEligibleSupplySubjectIds = (exam: any): number[] =>
  (Array.isArray(exam?.subjects) ? exam.subjects : [])
    .filter((subject: any) => subject?.supplyStatus?.eligible !== false)
    .map((subject: any) => Number(subject.subjectId))
    .filter((subjectId: number) => Number.isInteger(subjectId) && subjectId > 0);

const getAllowedExamTypes = (exam: any): string[] => {
  const rawType = String(exam?.type || '').trim().toUpperCase();
  const openTypes = Array.isArray(exam?.openTypes)
    ? Array.from(
      new Set(
        exam.openTypes
          .map((t: any) => String(t || '').trim().toUpperCase())
          .filter(Boolean),
      ),
    )
    : [];
  const allowedTypes = Array.isArray(exam?.allowedTypes)
    ? Array.from(
      new Set(
        exam.allowedTypes
          .map((t: any) => String(t || '').trim().toUpperCase())
          .filter(Boolean),
      ),
    )
    : [];

  // EMS returns these as the types this student may enroll in. `type` is only
  // the exam's default and can differ from the student's eligible enrollment.
  if (openTypes.length > 0) return openTypes as string[];
  if (allowedTypes.length > 0) return allowedTypes as string[];
  return rawType ? [rawType] : ['REGULAR'];
};

const hasValidExamDate = (val: any): boolean => {
  if (!val) return false;
  const s = String(val).trim().toUpperCase();
  if (!s || s === 'TBD' || s === 'TBA' || s === 'NULL' || s === 'UNDEFINED' || s === '—') {
    return false;
  }
  const d = new Date(val);
  return !Number.isNaN(d.getTime());
};

const gradeToPoints = (gradeRaw: any, totalMarksRaw: any): number | null => {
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
};

const computeGpa = (rows: any[]): string | null => {
  let weighted = 0;
  let totalCredits = 0;
  for (const r of rows) {
    const pts = gradeToPoints(r.grade || r.result, r.totalMarks ?? r.marksObtained);
    const cr = Number(r.subCredits ?? r.credits ?? 0);
    if (pts != null && cr > 0) {
      weighted += pts * cr;
      totalCredits += cr;
    }
  }
  if (totalCredits === 0) return null;
  return (weighted / totalCredits).toFixed(2);
};

export default function StudentExamsAndFeesView({
  admissionNo,
  nested = false,
  showTitle = false,
}: StudentExamsAndFeesViewProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<ExamTabKey>('exams');
  const [data, setData] = useState<any>(null);
  const [feeSummary, setFeeSummary] = useState<any>(null);
  const [marksData, setMarksData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [selectedApplicationId, setSelectedApplicationId] = useState<number | string | null>(null);
  const [selectedSem, setSelectedSem] = useState<string | null>(null);
  const [expandedSubjectIdx, setExpandedSubjectIdx] = useState<number | null>(null);
  const [previousHistoryExpanded, setPreviousHistoryExpanded] = useState(false);
  const [selectedTypes, setSelectedTypes] = useState<Record<number, string>>({});
  const [supplySelections, setSupplySelections] = useState<Record<number, number[]>>({});
  const [supplyPreviews, setSupplyPreviews] = useState<Record<number, any>>({});
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [applyingId, setApplyingId] = useState<number | null>(null);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [editingAppliedExamId, setEditingAppliedExamId] = useState<number | null>(null);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const paymentReturnExamIdRef = React.useRef<number | null>(null);
  const hasLoadedOnceRef = React.useRef(false);
  const hasShownFeeDueAlertRef = React.useRef(false);

  const targetFeeStudentId =
    admissionNo ||
    (user as any)?.admission_number ||
    (user as any)?.pin_no ||
    (user as any)?.admissionNumber ||
    (user as any)?.studentId ||
    (user as any)?.id;

  const getActiveExamType = (exam: any): string => {
    const allowed = getAllowedExamTypes(exam);
    const selected = String(
      selectedTypes[exam.id] || exam.application?.examType || '',
    )
      .trim()
      .toUpperCase();
    return allowed.includes(selected) ? selected : allowed[0] || exam.type;
  };

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const examsEndpoint = admissionNo
          ? `/examinations/student/${encodeURIComponent(admissionNo)}/exams-and-fees`
          : '/examinations/my-exams-and-fees';
        const marksEndpoint = admissionNo
          ? `/examinations/student/${encodeURIComponent(admissionNo)}/marks`
          : '/examinations/my-marks';
        const feeEndpoint = targetFeeStudentId
          ? `/fees/students/${encodeURIComponent(String(targetFeeStudentId))}/details`
          : null;

        const [examsRes, marksRes, feeRes] = await Promise.all([
          api.get(examsEndpoint),
          api.get(marksEndpoint).catch(() => ({ data: { data: [] } })),
          feeEndpoint ? api.get(feeEndpoint).catch(() => null) : Promise.resolve(null),
        ]);
        setData(examsRes.data);
        setFeeSummary(feeRes?.data?.summary ?? null);
        const rawMarks: any[] = marksRes.data?.data || [];
        const seenMarks = new Set<string>();
        const dedupedMarks = rawMarks.filter((m) => {
          const code = String(m.subjectCode || m.subName || m.subjectName || '')
            .trim()
            .toUpperCase();
          const yr = m.subYear ?? m.yearOfStudy ?? '';
          const sem = m.subSem ?? m.semester ?? '';
          const key = `${yr}::${sem}::${code}`;
          if (!code) return true;
          if (seenMarks.has(key)) return false;
          seenMarks.add(key);
          return true;
        });
        setMarksData(dedupedMarks);
        return examsRes.data;
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
          err?.message ||
          'Failed to load exams from EMS.',
        );
        return null;
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [admissionNo, targetFeeStudentId],
  );

  const exams: any[] = data?.exams ?? EMPTY_LIST;
  const feeRecords: any[] = data?.feeRecords ?? EMPTY_LIST;
  const eligibilityOverride: any = data?.eligibilityOverride || null;

  const displayExams = useMemo(() => {
    const seen = new Set<string>();
    return exams.filter((exam, index) => {
      const registrationId = exam.application?.id;
      const key =
        registrationId != null
          ? `registration:${registrationId}`
          : exam.id != null
            ? `exam:${exam.id}`
            : `unidentified:${index}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [exams]);

  const previousFeeRecords = useMemo(() => {
    const currentRegistrationFeeIds = new Set(
      displayExams
        .map((exam) => exam.application?.feeRecordId)
        .filter((id: any) => id != null)
        .map((id: any) => String(id)),
    );
    return feeRecords
      .filter(
        (record) =>
          record.examId != null &&
          !currentRegistrationFeeIds.has(String(record.id)),
      )
      .sort(
        (a, b) =>
          new Date(b.paidAt || b.createdAt || 0).getTime() -
          new Date(a.paidAt || a.createdAt || 0).getTime(),
      );
  }, [displayExams, feeRecords]);

  // Group marks by semester for the Results tab
  const semesterKeys = useMemo(() => {
    const set = new Set<string>();
    for (const m of marksData) {
      const yr = m.subYear ?? m.yearOfStudy;
      const sem = m.subSem ?? m.semester;
      if (yr && sem) {
        set.add(`Y${yr} S${sem}`);
      } else if (sem) {
        set.add(`Sem ${sem}`);
      } else {
        set.add('All');
      }
    }
    return Array.from(set).sort().reverse();
  }, [marksData]);

  const currentSemKey =
    selectedSem && semesterKeys.includes(selectedSem)
      ? selectedSem
      : semesterKeys[0] || 'All';

  const currentSemMarks = useMemo(() => {
    const filtered =
      currentSemKey === 'All'
        ? marksData
        : marksData.filter((m) => {
          const yr = m.subYear ?? m.yearOfStudy;
          const sem = m.subSem ?? m.semester;
          const key = yr && sem ? `Y${yr} S${sem}` : sem ? `Sem ${sem}` : 'All';
          return key === currentSemKey;
        });
    const seen = new Set<string>();
    return filtered.filter((m) => {
      const code = String(m.subjectCode || m.subName || m.subjectName || '').trim().toUpperCase();
      if (!code) return true;
      if (seen.has(code)) return false;
      seen.add(code);
      return true;
    });
  }, [marksData, currentSemKey]);

  const semStats = useMemo(() => {
    const sgpa = computeGpa(currentSemMarks);
    const cgpa = computeGpa(marksData);
    const semCreditsTotal = currentSemMarks.reduce(
      (s, m) => s + Number(m.subCredits ?? m.credits ?? 0),
      0,
    );
    const totalCreditsAll = marksData.reduce(
      (s, m) => s + Number(m.subCredits ?? m.credits ?? 0),
      0,
    );
    const passedSem = currentSemMarks.filter((m) => {
      const res = String(m.result || m.status || '').toUpperCase();
      return res === 'PASS' || res === 'P' || (gradeToPoints(m.grade, m.totalMarks) ?? 0) > 0;
    }).length;
    return {
      sgpa,
      cgpa,
      semCreditsTotal,
      totalCreditsAll,
      passedSem,
      totalSem: currentSemMarks.length,
    };
  }, [currentSemMarks, marksData]);

  const openExamModal = useCallback((exam: any) => {
    const allowed = getAllowedExamTypes(exam);
    const appType = String(exam.application?.examType || '').trim().toUpperCase();
    const defaultType =
      appType && allowed.includes(appType) ? appType : allowed[0] || exam.type;
    setSelectedTypes((prev) => ({
      ...prev,
      [exam.id]: defaultType,
    }));
    setDeclarationAccepted(false);
    setConsentAccepted(false);
    setEditingAppliedExamId(
      exam.hasPendingApplication && !exam.alreadyApplied ? exam.id : null,
    );
    const savedSubjects = exam.application?.selectedSubjectIds;
    const initialSubjects =
      Array.isArray(savedSubjects) && savedSubjects.length > 0
        ? savedSubjects
        : getEligibleSupplySubjectIds(exam);
    setSupplySelections((prev) => ({
      ...prev,
      [exam.id]:
        Array.isArray(savedSubjects) && savedSubjects.length > 0
          ? savedSubjects
          : prev[exam.id] ?? initialSubjects,
    }));
    setSelectedExamId(exam.id);
    setSelectedApplicationId(exam.application?.id ?? null);
  }, []);

  const openPaymentModal = (exam: any) => {
    openExamModal(exam);
    setEditingAppliedExamId(null);
  };

  const handleDownloadHallTicket = async (exam: any) => {
    const ticketUrl =
      exam.hallTicketUrl ||
      exam.hallTicket?.url ||
      exam.application?.hallTicketUrl;
    if (!ticketUrl) {
      Alert.alert(
        'Hall ticket unavailable',
        'The examination is marked as released, but no hall-ticket download link was included in the exam response.',
      );
      return;
    }

    try {
      await Linking.openURL(String(ticketUrl));
    } catch {
      Alert.alert(
        'Unable to open hall ticket',
        'Please try again later or contact the examination office.',
      );
    }
  };

  useFocusEffect(
    useCallback(() => {
      hasShownFeeDueAlertRef.current = false;
      const returnedExamId = paymentReturnExamIdRef.current;
      paymentReturnExamIdRef.current = null;
      const showInitialLoading = !hasLoadedOnceRef.current;
      hasLoadedOnceRef.current = true;

      let isActive = true;
      void (async () => {
        const refreshedData = await loadData(!showInitialLoading);
        if (!isActive) return;

        if (returnedExamId === null) return;
        const returnedExam = (refreshedData?.exams || []).find(
          (item: any) => Number(item.id) === returnedExamId,
        );
        if (!returnedExam) return;

        setSupplyPreviews((prev) => {
          const copy = { ...prev };
          delete copy[returnedExamId];
          return copy;
        });
        openExamModal(returnedExam);
      })();
      const refreshTimer = setInterval(() => {
        void loadData(true);
      }, 60_000);

      return () => {
        isActive = false;
        hasShownFeeDueAlertRef.current = false;
        clearInterval(refreshTimer);
      };
    }, [loadData, openExamModal]),
  );

  const fetchPreview = async (
    examId: number,
    subjectIds: number[],
    examType?: string,
  ) => {
    if (subjectIds.length === 0) {
      setSupplyPreviews((prev) => {
        const copy = { ...prev };
        delete copy[examId];
        return copy;
      });
      return;
    }

    setPreviewLoadingId(examId);
    try {
      const endpoint = admissionNo
        ? `/examinations/student/${encodeURIComponent(admissionNo)}/exams/${examId}/fee-preview`
        : `/examinations/my-exams/${examId}/fee-preview`;
      const res = await api.get(endpoint, {
        params: {
          subjectIds: subjectIds.join(','),
          examType,
        },
      });
      setSupplyPreviews((prev) => ({ ...prev, [examId]: res.data }));
    } catch {
      // ignore preview error
    } finally {
      setPreviewLoadingId(null);
    }
  };

  const handleToggleSupplySubject = async (exam: any, subjectId: number) => {
    const activeType = getActiveExamType(exam);
    const current = supplySelections[exam.id] || [];
    const next = current.includes(subjectId)
      ? current.filter((id) => id !== subjectId)
      : [...current, subjectId];
    setSupplySelections((prev) => ({ ...prev, [exam.id]: next }));
    await fetchPreview(exam.id, next, activeType);
  };

  const handleChangeExamType = async (exam: any, nextType: string) => {
    setSelectedTypes((prev) => ({ ...prev, [exam.id]: nextType }));
    const ids = supplySelections[exam.id] || [];
    if (isSupplyLikeExam(exam, nextType) && ids.length > 0) {
      await fetchPreview(exam.id, ids, nextType);
    } else {
      setSupplyPreviews((prev) => {
        const copy = { ...prev };
        delete copy[exam.id];
        return copy;
      });
    }
  };

  const handleApply = async (exam: any) => {
    const activeType = getActiveExamType(exam);
    const isSupply = isSupplyLikeExam(exam, activeType);
    const selectedIds = supplySelections[exam.id] || [];

    if (isSupply && selectedIds.length === 0) {
      Alert.alert('Select Subjects', 'Please select at least one subject to apply.');
      return;
    }
    if (!declarationAccepted || !consentAccepted) {
      Alert.alert(
        'Consent Required',
        'Accept the declaration and consent before submitting your exam application.',
      );
      return;
    }

    setApplyingId(exam.id);
    try {
      const refreshedData = await loadData(true);
      const refreshedExam = (refreshedData?.exams || []).find(
        (item: any) => Number(item.id) === Number(exam.id),
      );
      const refreshedEligibility = refreshedData?.eligibilityOverride;
      if (
        !refreshedExam ||
        refreshedExam.canApply === false ||
        (refreshedEligibility?.found && !refreshedEligibility.isEligible)
      ) {
        Alert.alert(
          'Application Unavailable',
          refreshedExam?.applyBlockedReason ||
          refreshedEligibility?.blockedReason ||
          (refreshedExam
            ? 'Your current EMS eligibility does not allow this application.'
            : 'Unable to refresh your exam eligibility. Please try again.'),
        );
        return;
      }

      const endpoint = admissionNo
        ? `/examinations/student/${encodeURIComponent(admissionNo)}/exams/${exam.id}/apply`
        : `/examinations/my-exams/${exam.id}/apply`;
      const applyRes = await api.post(endpoint, {
        examType: activeType,
        ...(isSupply ? { selectedSubjectIds: selectedIds } : {}),
        declarationAccepted,
        consentAccepted,
      });
      setSupplyPreviews((prev) => {
        const copy = { ...prev };
        delete copy[exam.id];
        return copy;
      });
      const refreshedAfterApply = await loadData(true);
      const returnedAppId =
        applyRes?.data?.application?.id ??
        applyRes?.data?.data?.id ??
        applyRes?.data?.id ??
        null;
      const updatedExam =
        (returnedAppId != null
          ? (refreshedAfterApply?.exams || []).find(
              (item: any) =>
                Number(item.id) === Number(exam.id) &&
                String(item.application?.id) === String(returnedAppId),
            )
          : null) ||
        (refreshedAfterApply?.exams || []).find(
          (item: any) =>
            Number(item.id) === Number(exam.id) && item.application?.id != null,
        ) ||
        (refreshedAfterApply?.exams || []).find(
          (item: any) => Number(item.id) === Number(exam.id),
        );
      setEditingAppliedExamId(null);
      setSelectedExamId(exam.id);
      setSelectedApplicationId(
        updatedExam?.application?.id ?? returnedAppId ?? null,
      );
    } catch (err: any) {
      Alert.alert(
        'Application Failed',
        err?.response?.data?.message ||
        err?.message ||
        'Failed to submit exam application.',
      );
    } finally {
      setApplyingId(null);
    }
  };

  const handlePayForExam = async (exam: any) => {
    if (!declarationAccepted || !consentAccepted) {
      Alert.alert(
        'Consent Required',
        'Accept the declaration and consent before proceeding to payment.',
      );
      return;
    }

    const studentAdmissionNo =
      admissionNo ||
      (user as any)?.admission_number ||
      (user as any)?.pin_no ||
      (user as any)?.admissionNumber ||
      String((user as any)?.id || '');

    setPayingId(exam.id);
    try {
      const refreshedData = await loadData(true);
      const refreshedExam = (refreshedData?.exams || []).find(
        (item: any) => Number(item.id) === Number(exam.id),
      );
      if (!refreshedExam) {
        Alert.alert(
          'Payment Unavailable',
          'Unable to refresh the exam fee. Please try again before paying.',
        );
        return;
      }
      const refreshedEligibility = refreshedData?.eligibilityOverride;
      if (
        refreshedExam.canPay === false ||
        (refreshedEligibility?.found && !refreshedEligibility.isEligible)
      ) {
        Alert.alert(
          'Payment Unavailable',
          refreshedExam.applyBlockedReason ||
          refreshedEligibility?.blockedReason ||
          'Your current EMS eligibility does not allow exam payment.',
        );
        return;
      }

      const { totalPayable } = getExamFeeDisplay(refreshedExam);
      const amountNum = Number(totalPayable ?? 0);
      if (!Number.isFinite(amountNum) || amountNum <= 0) {
        Alert.alert(
          'Payment Unavailable',
          'Unable to determine the payable exam fee right now. Please refresh and try again.',
        );
        return;
      }

      const activeType = getActiveExamType(refreshedExam);
      const order = await feeService.createPaymentOrder({
        amountInRupees: amountNum,
        amount: amountNum,
        studentId: String(studentAdmissionNo),
        studentYear: exam.yearOfStudy,
        semester: exam.semester,
        remarks: `Exam Fee Payment - ${exam.name} (${activeType})`,
        description: `${exam.name} (${activeType}) Exam Fee`,
        paymentPurpose: 'EXAM',
        examId: exam.id,
        examType: activeType,
        collegeCode: (user as any)?.college_code || undefined,
        courseCode: (user as any)?.course_code || undefined,
        customerName: (user as any)?.student_name || (user as any)?.name,
        customerEmail: (user as any)?.student_email || (user as any)?.email,
        customerPhone: (user as any)?.student_mobile || (user as any)?.mobile,
        returnUrl: 'https://campobuddy.pydahsoft.com/payment/return',
      });

      if (order?.success && order?.checkoutUrl) {
        paymentReturnExamIdRef.current = exam.id;
        setSelectedExamId(null);
        router.push({
          pathname: '/payment/webview' as any,
          params: {
            checkoutUrl: order.checkoutUrl,
            paymentId: order.paymentId,
            amount: String(amountNum),
            title: `${exam.name} (${activeType})`,
            studentYear: String(exam.yearOfStudy || ''),
            studentId: String(studentAdmissionNo),
            paymentPurpose: 'EXAM',
          },
        });
      } else {
        Alert.alert(
          'Payment Initialization Failed',
          order?.error ||
          order?.message ||
          'Failed to initialize exam fee payment.',
        );
      }
    } catch (err: any) {
      Alert.alert(
        'Payment Error',
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'Failed to start exam fee payment.',
      );
    } finally {
      setPayingId(null);
    }
  };

  const getExamFeeDisplay = (exam: any) => {
    const fee = exam.feeSummary || {};
    const supplyPreview = supplyPreviews[exam.id];
    const activeType = getActiveExamType(exam);
    const isSupply = isSupplyLikeExam(exam, activeType);
    const hasSelected = (supplySelections[exam.id] || []).length > 0;
    const isEditingApplication = editingAppliedExamId === exam.id;

    if (
      supplyPreview &&
      (!exam.hasPendingApplication || isEditingApplication) &&
      !exam.alreadyApplied
    ) {
      return {
        baseFee: supplyPreview.baseFee,
        lateFee: supplyPreview.lateFee,
        totalPayable: supplyPreview.totalPayable,
        late: fee.lateFeeDetails || {},
        isSupply,
        hasSelected,
        startingFromFee: fee.startingFromFee,
      };
    }

    return {
      baseFee: fee.baseFee,
      lateFee: fee.lateFee,
      totalPayable: fee.totalPayable,
      late: fee.lateFeeDetails || {},
      isSupply,
      hasSelected,
      startingFromFee: fee.startingFromFee,
    };
  };

  const feeDueAmount = useMemo(() => {
    if (!feeSummary) return 0;
    const due =
      feeSummary.activeDue !== undefined
        ? Number(feeSummary.activeDue)
        : Number(feeSummary.dueAmount ?? feeSummary.dueFee ?? 0);
    return Number.isFinite(due) && due > 0 ? due : 0;
  }, [feeSummary]);

  const feeStatusStr = String(
    eligibilityOverride?.feeStatus || (user as any)?.fee_status || '',
  )
    .trim()
    .toLowerCase();

  const isBlockedByFeeStatus = Boolean(
    (eligibilityOverride?.found && !eligibilityOverride?.isEligible) ||
      (feeStatusStr && feeStatusStr !== 'no due' && feeStatusStr !== 'permitted'),
  );

  const hasFeeDue = feeDueAmount > 0 || isBlockedByFeeStatus;
  const showFeeDueAlert = displayExams.length > 0 && hasFeeDue;

  React.useEffect(() => {
    if (loading || error || !showFeeDueAlert || hasShownFeeDueAlertRef.current) {
      return;
    }
    hasShownFeeDueAlertRef.current = true;
    const dueAmountLabel = feeDueAmount > 0 ? ` of ${formatMoney(feeDueAmount)}` : '';
    const buttons: any[] = [];
    if (!nested && !admissionNo) {
      buttons.push({
        text: 'Clear Due',
        onPress: () => router.push('/(tabs)/fees' as any),
      });
    }
    buttons.push({ text: 'OK', style: 'cancel' });

    Alert.alert(
      'Clear Fee Due',
      `You have an exam notification, but you have a pending fee due${dueAmountLabel}. Please clear your due.`,
      buttons,
    );
  }, [loading, error, showFeeDueAlert, feeDueAmount, nested, admissionNo, router]);

  if (loading) {
    return <FeesSkeleton />;
  }

  if (error) {
    return (
      <View style={styles.errorCard}>
        <View style={styles.errorRow}>
          <AlertCircle size={20} color="#DC2626" />
          <AppText style={styles.errorText}>{error}</AppText>
        </View>
        <TouchableOpacity
          style={styles.retryBtn}
          onPress={() => void loadData(false)}
          activeOpacity={0.8}
        >
          <RefreshCw size={14} color="#FFFFFF" />
          <AppText style={styles.retryBtnText}>Retry</AppText>
        </TouchableOpacity>
      </View>
    );
  }

  const selectedExam =
    exams.find(
      (exam) =>
        exam.id === selectedExamId &&
        (selectedApplicationId == null
          ? exam.application?.id == null
          : String(exam.application?.id) === String(selectedApplicationId)),
    ) || null;

  const tabs: { key: ExamTabKey; label: string }[] = [
    { key: 'exams', label: 'Upcoming & Apply' },
    { key: 'results', label: 'Results' },
  ];

  const mainContent = (
    <View style={styles.container}>
      {showTitle ? <AppText style={styles.pageTitle}>Exams</AppText> : null}

      {/* Two Main Pill Tabs: Upcoming & Apply | Results */}
      <View style={styles.pillBar}>
        {tabs.map((t) => {
          const active = activeTab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              style={[styles.pillBtn, active ? styles.pillBtnActive : undefined]}
              onPress={() => setActiveTab(t.key)}
              activeOpacity={0.8}
            >
              <AppText
                style={[styles.pillText, active ? styles.pillTextActive : undefined]}
              >
                {t.label}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* TAB 1: UPCOMING EXAMINATIONS */}
      {activeTab === 'exams' ? (
        <View style={{ gap: 14 }}>
          <View style={styles.sectionHeader}>
            <View style={styles.tealAccentBar} />
            <AppText style={styles.sectionHeaderTitle}>Examinations</AppText>
          </View>

          {showFeeDueAlert ? (
            <View style={styles.feeDueAlertBanner}>
              <AlertCircle size={18} color="#B91C1C" />
              <View style={{ flex: 1 }}>
                <AppText style={styles.feeDueAlertTitle}>
                  Clear Fee Due
                </AppText>
                <AppText style={styles.feeDueAlertSub}>
                  {feeDueAmount > 0
                    ? `You have an exam notification and a pending fee due of ${formatMoney(feeDueAmount)}. Please clear your due.`
                    : `You have an exam notification, but your fee status is "${eligibilityOverride?.feeStatus || (user as any)?.fee_status || 'Due'}". Please clear your due.`}
                </AppText>
              </View>
              {!nested && !admissionNo ? (
                <TouchableOpacity
                  style={styles.feeDueAlertBtn}
                  onPress={() => router.push('/(tabs)/fees' as any)}
                  activeOpacity={0.8}
                >
                  <AppText style={styles.feeDueAlertBtnText}>Clear Due</AppText>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {displayExams.length === 0 && eligibilityOverride?.found ? (
            <View style={styles.eligibilityIndicator}>
              {eligibilityOverride.isEligible ? (
                <CheckCircle2 size={16} color="#168F83" />
              ) : (
                <AlertCircle size={16} color="#B45309" />
              )}
              <AppText style={styles.eligibilityText}>
                {eligibilityOverride.eligibilityStatus ||
                  (eligibilityOverride.isEligible ? 'Eligible to apply' : 'Application restricted')}
              </AppText>
              {eligibilityOverride.permitEndingDate ? (
                <AppText style={styles.eligibilityMeta}>
                  Until {formatDate(eligibilityOverride.permitEndingDate)}
                </AppText>
              ) : null}
            </View>
          ) : null}

          {displayExams.length === 0 ? (
            <View style={styles.emptyCard}>
              <BookOpen size={26} color="#94A3B8" />
              <AppText style={styles.emptyText}>
                No exam registrations are currently open.
              </AppText>
            </View>
          ) : (
            <View style={styles.examCardList}>
              {displayExams.map((exam, index) => {
                const { totalPayable, isSupply, startingFromFee } =
                  getExamFeeDisplay(exam);
                const hasPublishedResults = marksData.some(
                  (mark: any) => String(mark.examId) === String(exam.id),
                );
                const hasReleasedHallTicket = Boolean(
                  exam.hallTicketsReleasedAt ||
                  exam.hallTicketReleasedAt ||
                  exam.hallTicket?.releasedAt ||
                  exam.application?.hallTicketsReleasedAt,
                );
                const ticketAvailable =
                  Boolean(exam.alreadyApplied) && hasReleasedHallTicket;
                const status = hasPublishedResults
                  ? {
                    label: 'Results Published',
                    tone: 'published' as const,
                    action: 'View Results',
                    actionType: 'results' as const,
                  }
                  : ticketAvailable
                    ? {
                      label: 'Hall Ticket Available',
                      tone: 'published' as const,
                      action: 'Download Hall Ticket',
                      actionType: 'ticket' as const,
                    }
                    : exam.alreadyApplied
                      ? {
                        label: 'Payment Completed',
                        tone: 'complete' as const,
                        action: 'View Application',
                        actionType: 'application' as const,
                      }
                      : exam.hasPendingApplication
                        ? {
                          label: 'Applied · Payment Pending',
                          tone: 'pending' as const,
                          action: 'Complete Payment',
                          actionType: 'payment' as const,
                        }
                        : {
                          label: 'Not Applied',
                          tone: 'open' as const,
                          action: 'Apply Now',
                          actionType: 'apply' as const,
                        };
                const amount =
                  isSupply &&
                    !exam.alreadyApplied &&
                    !exam.hasPendingApplication &&
                    startingFromFee != null
                    ? `From ${formatMoney(startingFromFee)}`
                    : totalPayable != null
                      ? formatMoney(totalPayable)
                      : 'Not available';
                const resultForExam = marksData.find(
                  (mark: any) => String(mark.examId) === String(exam.id),
                );

                const handleAction = () => {
                  if (status.actionType === 'results') {
                    const year =
                      resultForExam?.subYear ?? resultForExam?.yearOfStudy;
                    const semester =
                      resultForExam?.subSem ?? resultForExam?.semester;
                    if (year && semester) {
                      const resultSemester = `Y${year} S${semester}`;
                      if (semesterKeys.includes(resultSemester)) {
                        setSelectedSem(resultSemester);
                      }
                    }
                    setExpandedSubjectIdx(null);
                    setActiveTab('results');
                  } else if (status.actionType === 'ticket') {
                    void handleDownloadHallTicket(exam);
                  } else if (status.actionType === 'payment') {
                    openPaymentModal(exam);
                  } else {
                    openExamModal(exam);
                  }
                };

                return (
                  <ExaminationCard
                    key={
                      exam.application?.id != null
                        ? `registration-${exam.application.id}`
                        : exam.id != null
                          ? `exam-${exam.id}`
                          : `exam-row-${index}`
                    }
                    title={exam.code || exam.examCode || exam.name || 'Examination'}
                    subtitle={
                      exam.code || exam.examCode
                        ? exam.name || undefined
                        : undefined
                    }
                    examType={getActiveExamType(exam)}
                    status={status.label}
                    statusTone={status.tone}
                    registrationWindowStatus={getRegistrationWindowStatus(exam)}
                    eligibilityLabel={
                      index === 0 && eligibilityOverride?.found
                        ? eligibilityOverride.eligibilityStatus ||
                        (eligibilityOverride.isEligible
                          ? 'Student eligible'
                          : 'Student not eligible')
                        : undefined
                    }
                    isEligible={eligibilityOverride?.isEligible}
                    registrationDeadline={
                      exam.applicationEndDate
                        ? formatDate(exam.applicationEndDate)
                        : null
                    }
                    lateFeeDeadline={
                      exam.lateFeeStartDate
                        ? formatDate(exam.lateFeeStartDate)
                        : null
                    }
                    semester={`Year ${exam.yearOfStudy || '—'} · Semester ${exam.semester || '—'}`}
                    subjectCount={exam.subjects?.length || 0}
                    fee={amount}
                    countdown={getRegistrationCountdown(exam)}
                    actionLabel={status.action}
                    actionDisabled={
                      status.actionType === 'apply' && !exam.canApply
                    }
                    onAction={handleAction}
                  />
                );
              })}
            </View>
          )}

          <View style={styles.historySection}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded: previousHistoryExpanded }}
              onPress={() =>
                setPreviousHistoryExpanded((expanded) => !expanded)
              }
              style={styles.historyHeader}
              activeOpacity={0.8}
            >
              <View>
                <AppText style={styles.historyTitle}>
                  Previous Examinations
                </AppText>
              </View>
              <ChevronDown
                size={12}
                color="#60758A"
                style={
                  previousHistoryExpanded
                    ? { transform: [{ rotate: '180deg' }] }
                    : undefined
                }
              />
            </TouchableOpacity>
            {previousHistoryExpanded ? (
              previousFeeRecords.length > 0 ? (
                <View style={styles.historyList}>
                  {previousFeeRecords.map((record: any) => (
                    <View key={`history-${record.id}`} style={styles.historyCard}>
                      <View style={styles.historyRecordTop}>
                        <View style={{ flex: 1 }}>
                          <AppText style={styles.historyExamName}>
                            {record.examName || `Examination #${record.examId}`}
                          </AppText>
                          <AppText style={styles.historyMeta}>
                            {record.feeType || 'Exam fee'} · Registration #{record.id}
                          </AppText>
                        </View>
                        <AppText style={styles.historyStatus}>
                          {String(record.status || 'UNKNOWN').toUpperCase() === 'PAID'
                            ? 'Payment Completed'
                            : String(record.status || 'UNKNOWN').replace(/_/g, ' ')}
                        </AppText>
                      </View>
                      <View style={styles.historyRecordBottom}>
                        <AppText style={styles.historyMeta}>
                          {record.paidAt
                            ? `Payment Completed ${formatDate(record.paidAt)}`
                            : 'Payment not completed'}
                        </AppText>
                        <AppText style={styles.historyAmount}>
                          {formatMoney(record.totalAmount)}
                        </AppText>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.historyEmpty}>
                  <AppText style={styles.emptyText}>
                    No previous examination records are available.
                  </AppText>
                </View>
              )
            ) : null}
          </View>
        </View>
      ) : null}

      {/* TAB 2: RESULTS (MATCHING REFERENCE SCREENSHOT) */}
      {activeTab === 'results' ? (
        <View style={{ gap: 14 }}>
          {marksData.length === 0 ? (
            <View style={styles.emptyCard}>
              <BookOpen size={26} color="#94A3B8" />
              <AppText style={styles.emptyText}>
                No examination results published yet.
              </AppText>
            </View>
          ) : (
            <>
              {/* Semester Selector Pills */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pillBar}
              >
                {semesterKeys.map((semKey) => {
                  const active = semKey === currentSemKey;
                  return (
                    <TouchableOpacity
                      key={semKey}
                      style={[
                        styles.pillBtn,
                        active ? styles.pillBtnActive : undefined,
                      ]}
                      onPress={() => {
                        setSelectedSem(semKey);
                        setExpandedSubjectIdx(null);
                      }}
                    >
                      <AppText
                        style={[
                          styles.pillText,
                          active ? styles.pillTextActive : undefined,
                        ]}
                      >
                        {semKey}
                      </AppText>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* Side-by-Side SGPA (Teal) + CGPA (Navy) Cards */}
              <View style={styles.gpaRow}>
                <View style={styles.sgpaCard}>
                  <AppText style={styles.sgpaLabel}>
                    {currentSemKey} {semStats.sgpa ? 'SGPA' : 'Passed'}
                  </AppText>
                  <AppText style={styles.sgpaValue}>
                    {semStats.sgpa ?? `${semStats.passedSem}/${semStats.totalSem}`}
                  </AppText>
                  <AppText style={styles.sgpaSub}>
                    {semStats.semCreditsTotal > 0
                      ? `Credits ${semStats.semCreditsTotal}`
                      : `${semStats.totalSem} subjects`}
                  </AppText>
                </View>

                <View style={styles.cgpaCard}>
                  <AppText style={styles.cgpaLabel}>
                    {semStats.cgpa ? 'CGPA' : 'Overall'}
                  </AppText>
                  <AppText style={styles.cgpaValue}>
                    {semStats.cgpa ?? `${marksData.length}`}
                  </AppText>
                  <AppText style={styles.cgpaSub}>
                    {semStats.totalCreditsAll > 0
                      ? `Credits ${semStats.totalCreditsAll}/${semStats.totalCreditsAll}`
                      : 'Total subjects'}
                  </AppText>
                </View>
              </View>

              {/* Subject Results Card */}
              <View style={styles.listCard}>
                {currentSemMarks.map((m: any, idx: number) => {
                  const isLast = idx === currentSemMarks.length - 1;
                  const gradeText = String(
                    m.grade ||
                    (String(m.result || '').toUpperCase() === 'PASS'
                      ? 'P'
                      : m.result) ||
                    '—',
                  ).toUpperCase();
                  const isFail =
                    gradeText === 'F' ||
                    gradeText === 'FAIL' ||
                    gradeText === 'AB';
                  const isTop = gradeText === 'O' || gradeText === 'S';
                  const badgeBg = isFail
                    ? '#FEE2E2'
                    : isTop
                      ? '#E6FBF3'
                      : '#EEF0FF';
                  const badgeColor = isFail
                    ? '#DC2626'
                    : isTop
                      ? '#0F766E'
                      : '#4338CA';
                  const isExpanded = expandedSubjectIdx === idx;
                  const credits = m.subCredits ?? m.credits;

                  return (
                    <TouchableOpacity
                      key={`${m.examId || idx}-${m.subjectCode || idx}`}
                      style={[
                        styles.resultRowWrap,
                        isLast ? { borderBottomWidth: 0 } : undefined,
                      ]}
                      onPress={() =>
                        setExpandedSubjectIdx(isExpanded ? null : idx)
                      }
                      activeOpacity={0.75}
                    >
                      <View style={styles.resultRow}>
                        <View
                          style={[
                            styles.gradeBadge,
                            { backgroundColor: badgeBg },
                          ]}
                        >
                          <AppText
                            style={[
                              styles.gradeBadgeText,
                              { color: badgeColor },
                            ]}
                          >
                            {gradeText}
                          </AppText>
                        </View>
                        <View style={{ flex: 1 }}>
                          <AppText style={styles.examTitle} numberOfLines={1}>
                            {m.subName || m.subjectName || m.subjectCode}
                          </AppText>
                          <AppText style={styles.examMeta}>
                            {m.subjectCode}
                            {credits ? ` · ${credits} credits` : ''}
                          </AppText>
                        </View>
                        <View style={styles.resultScoreWrap}>
                          <AppText style={styles.resultScore}>
                            {m.totalMarks ?? m.marksObtained ?? '—'}
                          </AppText>
                          <ChevronDown
                            size={14}
                            color="#94A3B8"
                            style={
                              isExpanded
                                ? { transform: [{ rotate: '180deg' }] }
                                : undefined
                            }
                          />
                        </View>
                      </View>

                      {isExpanded ? (
                        <View style={styles.resultDetailStrip}>
                          <AppText style={styles.resultDetailText}>
                            Internal: {m.internalMarks ?? '—'} · External:{' '}
                            {m.externalMarks ?? '—'} · Result:{' '}
                            {m.result || m.status || '—'}
                          </AppText>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}
        </View>
      ) : null}

      {/* Exam Detail & Apply Modal */}
      <Modal
        visible={Boolean(selectedExam)}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedExamId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            {selectedExam ? (() => {
              const allowedTypes = getAllowedExamTypes(selectedExam);
              const activeType = getActiveExamType(selectedExam);
              const {
                baseFee,
                lateFee,
                totalPayable,
                late,
                isSupply,
                hasSelected,
              } = getExamFeeDisplay(selectedExam);
              const selectedIds = supplySelections[selectedExam.id] || [];
              const isPaid = Boolean(selectedExam.alreadyApplied);
              const isAppliedPendingPayment =
                Boolean(selectedExam.hasPendingApplication) && !isPaid;
              const isEditingSelection =
                editingAppliedExamId === selectedExam.id;
              const showLiveCalc =
                !isSupply ||
                hasSelected ||
                isPaid ||
                isAppliedPendingPayment;
              const canSelectSubjects =
                isSupply &&
                !isPaid &&
                (!isAppliedPendingPayment || isEditingSelection);
              const currentStep = isPaid
                ? 3
                : isAppliedPendingPayment && !isEditingSelection
                  ? 2
                  : 1;

              return (
                <>
                  <View style={styles.modalHeader}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.examTitleRow}>
                        <AppText style={styles.modalTitle}>
                          {selectedExam.name}
                        </AppText>
                        <View style={styles.typePill}>
                          <AppText style={styles.typePillText}>
                            {activeType}
                          </AppText>
                        </View>
                      </View>
                      <AppText style={styles.modalSub}>
                        {selectedExam.course} · {selectedExam.branch} · Y
                        {selectedExam.yearOfStudy}/S{selectedExam.semester}
                      </AppText>
                    </View>
                    <TouchableOpacity
                      style={styles.closeBtn}
                      onPress={() => setSelectedExamId(null)}
                    >
                      <X size={20} color="#475569" />
                    </TouchableOpacity>
                  </View>

                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.modalBody}
                  >
                    {/* EMS 2-step flow indicator: 1. Apply -> 2. Payment -> 3. Paid */}
                    <View style={styles.stepStrip}>
                      <View style={styles.stepItem}>
                        <View
                          style={[
                            styles.stepDot,
                            currentStep >= 1 ? styles.stepDotDone : undefined,
                          ]}
                        >
                          {currentStep > 1 ? (
                            <Check size={11} color="#FFFFFF" />
                          ) : (
                            <AppText style={styles.stepDotText}>1</AppText>
                          )}
                        </View>
                        <AppText style={styles.stepLabel}>
                          {isSupply ? 'Select & Apply' : 'Apply'}
                        </AppText>
                      </View>
                      <View
                        style={[
                          styles.stepLine,
                          currentStep >= 2 ? styles.stepLineActive : undefined,
                        ]}
                      />
                      <View style={styles.stepItem}>
                        <View
                          style={[
                            styles.stepDot,
                            currentStep >= 2 ? styles.stepDotDone : undefined,
                          ]}
                        >
                          {currentStep > 2 ? (
                            <Check size={11} color="#FFFFFF" />
                          ) : (
                            <AppText style={styles.stepDotText}>2</AppText>
                          )}
                        </View>
                        <AppText style={styles.stepLabel}>Pay Fee</AppText>
                      </View>
                      <View
                        style={[
                          styles.stepLine,
                          currentStep >= 3 ? styles.stepLineActive : undefined,
                        ]}
                      />
                      <View style={styles.stepItem}>
                        <View
                          style={[
                            styles.stepDot,
                            currentStep >= 3 ? styles.stepDotDone : undefined,
                          ]}
                        >
                          <Check
                            size={11}
                            color={currentStep >= 3 ? '#FFFFFF' : '#94A3B8'}
                          />
                        </View>
                        <AppText style={styles.stepLabel}>Confirmed</AppText>
                      </View>
                    </View>

                    {/* Show notification type selector ONLY when this notification allows multiple types */}
                    {!isPaid &&
                      (!isAppliedPendingPayment || isEditingSelection) &&
                      allowedTypes.length > 1 ? (
                      <View style={styles.typeSwitchRow}>
                        {allowedTypes.map((t: string) => (
                          <TouchableOpacity
                            key={t}
                            style={[
                              styles.typeSwitchBtn,
                              activeType === t ? styles.typeSwitchBtnActive : undefined,
                            ]}
                            onPress={() => void handleChangeExamType(selectedExam, t)}
                          >
                            <AppText
                              style={[
                                styles.typeSwitchText,
                                activeType === t ? { color: '#FFFFFF' } : undefined,
                              ]}
                            >
                              {t}
                            </AppText>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}

                    {/* Status Banner when Applied & Pending Payment */}
                    {isAppliedPendingPayment && !isEditingSelection ? (
                      <View style={styles.appliedBanner}>
                        <CheckCircle2 size={18} color="#B45309" />
                        <View style={{ flex: 1 }}>
                          <AppText style={styles.appliedBannerTitle}>
                            Application submitted — Payment pending
                          </AppText>
                          <AppText style={styles.appliedBannerSub}>
                            {isSupply
                              ? `${selectedIds.length} subject(s) selected for ${activeType}.`
                              : `${activeType} exam application recorded.`}{' '}
                            Complete payment below to confirm registration.
                          </AppText>
                        </View>
                      </View>
                    ) : null}

                    {isPaid ? (
                      <View style={styles.paidBanner}>
                        <CheckCircle2 size={18} color="#0F766E" />
                        <View style={{ flex: 1 }}>
                          <AppText style={styles.paidBannerTitle}>
                            Registration Confirmed &amp; Payment Completed
                          </AppText>
                          <AppText style={styles.paidBannerSub}>
                            Your {activeType} exam application and payment are complete.
                          </AppText>
                        </View>
                      </View>
                    ) : null}

                    <View style={styles.infoBox}>
                      <View style={styles.dateRow}>
                        <Calendar size={13} color="#64748B" />
                        <AppText style={styles.dateText}>
                          Apply: {formatDate(selectedExam.applicationStartDate)} –{' '}
                          {formatDate(selectedExam.applicationEndDate)}
                        </AppText>
                      </View>
                      {selectedExam.lateFeeStartDate ? (
                        <View style={styles.dateRow}>
                          <Clock size={13} color="#B45309" />
                          <AppText style={[styles.dateText, { color: '#B45309' }]}>
                            Late fee from:{' '}
                            {formatDate(selectedExam.lateFeeStartDate)}
                          </AppText>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.feeBox}>
                      {data?.examFeeHeadCode ? (
                        <View style={styles.feeRow}>
                          <AppText style={styles.feeLabel}>
                            Exam Fee Head Code
                          </AppText>
                          <AppText
                            style={[styles.feeValue, styles.feeHeadCodeValue]}
                          >
                            {data.examFeeHeadCode}
                          </AppText>
                        </View>
                      ) : null}
                      <View style={styles.feeRow}>
                        <AppText style={styles.feeLabel}>Base Fee</AppText>
                        <AppText style={styles.feeValue}>
                          {showLiveCalc && baseFee != null
                            ? formatMoney(baseFee)
                            : 'Select subjects below'}
                        </AppText>
                      </View>
                      <View style={styles.feeRow}>
                        <AppText style={styles.feeLabel}>
                          Late Fee{late.daysLate > 0 ? ` (${late.daysLate}d)` : ''}
                        </AppText>
                        <AppText
                          style={[
                            styles.feeValue,
                            lateFee > 0 ? { color: '#B45309' } : undefined,
                          ]}
                        >
                          {formatMoney(lateFee)}
                        </AppText>
                      </View>
                      <View style={styles.feeTotalRow}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <IndianRupee size={14} color="#0B1E36" />
                          <AppText style={styles.feeTotalLabel}>
                            Total Payable
                          </AppText>
                        </View>
                        {previewLoadingId === selectedExam.id ? (
                          <ActivityIndicator size="small" color="#0F766E" />
                        ) : (
                          <AppText style={styles.feeTotalValue}>
                            {showLiveCalc && totalPayable != null
                              ? formatMoney(totalPayable)
                              : '—'}
                          </AppText>
                        )}
                      </View>
                    </View>

                    {!isPaid ? (
                      <View style={styles.consentWrap}>
                        <TouchableOpacity
                          style={styles.consentRow}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: declarationAccepted }}
                          onPress={() =>
                            setDeclarationAccepted((accepted) => !accepted)
                          }
                        >
                          <View
                            style={[
                              styles.checkbox,
                              declarationAccepted
                                ? styles.checkboxChecked
                                : undefined,
                            ]}
                          >
                            {declarationAccepted ? (
                              <Check size={12} color="#FFFFFF" />
                            ) : null}
                          </View>
                          <AppText style={styles.consentText}>
                            I declare that the particulars furnished are true
                            and that I am eligible to appear for this
                            examination.
                          </AppText>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.consentRow}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: consentAccepted }}
                          onPress={() =>
                            setConsentAccepted((accepted) => !accepted)
                          }
                        >
                          <View
                            style={[
                              styles.checkbox,
                              consentAccepted
                                ? styles.checkboxChecked
                                : undefined,
                            ]}
                          >
                            {consentAccepted ? (
                              <Check size={12} color="#FFFFFF" />
                            ) : null}
                          </View>
                          <AppText style={styles.consentText}>
                            I consent to processing my application and selected
                            subjects for examination fee calculation and
                            payment.
                          </AppText>
                        </TouchableOpacity>
                      </View>
                    ) : null}

                    {/* Primary Action Buttons following EMS flow: Apply first -> then Pay */}
                    {!isPaid && (!isAppliedPendingPayment || isEditingSelection) && selectedExam.canApply ? (
                      <TouchableOpacity
                        style={[
                          styles.applyBtn,
                          applyingId === selectedExam.id ||
                            (isSupply && selectedIds.length === 0) ||
                            !declarationAccepted ||
                            !consentAccepted
                            ? { opacity: 0.5 }
                            : undefined,
                        ]}
                        disabled={
                          applyingId === selectedExam.id ||
                          (isSupply && selectedIds.length === 0) ||
                          !declarationAccepted ||
                          !consentAccepted
                        }
                        onPress={() => void handleApply(selectedExam)}
                        activeOpacity={0.85}
                      >
                        {applyingId === selectedExam.id ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <AppText style={styles.applyBtnText}>
                            {isEditingSelection
                              ? 'Update Exam Application'
                              : 'Apply for Exam'}
                          </AppText>
                        )}
                      </TouchableOpacity>
                    ) : !isPaid && !isAppliedPendingPayment && !selectedExam.canApply ? (
                      <View style={styles.cannotApplyBanner}>
                        <AlertCircle size={17} color="#9A3412" />
                        <View style={{ flex: 1 }}>
                          <AppText style={styles.cannotApplyTitle}>
                            Cannot apply right now
                          </AppText>
                          <AppText style={styles.cannotApplySub}>
                            {(() => {
                              const explicitReason =
                                selectedExam.applyBlockedReason ||
                                selectedExam.cannotApplyReason ||
                                selectedExam.eligibilityMessage ||
                                selectedExam.reason;
                              if (explicitReason) return String(explicitReason);

                              const now = Date.now();
                              const start = selectedExam.applicationStartDate
                                ? new Date(selectedExam.applicationStartDate).getTime()
                                : NaN;
                              const end = selectedExam.applicationEndDate
                                ? new Date(selectedExam.applicationEndDate).getTime()
                                : NaN;
                              if (!Number.isNaN(start) && now < start) {
                                return `Applications open on ${formatDate(selectedExam.applicationStartDate)}.`;
                              }
                              if (!Number.isNaN(end) && now > end) {
                                return `The application window closed on ${formatDate(selectedExam.applicationEndDate)}.`;
                              }
                              return 'Applications are currently not open or eligible for this exam. Please check with the examination cell.';
                            })()}
                          </AppText>
                        </View>
                      </View>
                    ) : null}

                    {isAppliedPendingPayment && !isEditingSelection ? (
                      selectedExam.canPay === false || (eligibilityOverride?.found && !eligibilityOverride.isEligible) ? (
                        <View style={styles.cannotApplyBanner}>
                          <AlertCircle size={17} color="#9A3412" />
                          <View style={{ flex: 1 }}>
                            <AppText style={styles.cannotApplyTitle}>
                              Payment locked — Not eligible
                            </AppText>
                            <AppText style={styles.cannotApplySub}>
                              {selectedExam.applyBlockedReason ||
                                eligibilityOverride?.blockedReason ||
                                'Your EMS eligibility status does not permit exam payment right now.'}
                            </AppText>
                          </View>
                        </View>
                      ) : (
                        <View style={{ gap: 8 }}>
                          <TouchableOpacity
                            style={[
                              styles.payBtn,
                              payingId === selectedExam.id ||
                                !declarationAccepted ||
                                !consentAccepted
                                ? { opacity: 0.5 }
                                : undefined,
                            ]}
                            disabled={
                              payingId === selectedExam.id ||
                              !declarationAccepted ||
                              !consentAccepted
                            }
                            onPress={() => void handlePayForExam(selectedExam)}
                            activeOpacity={0.85}
                          >
                            {payingId === selectedExam.id ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <CreditCard size={16} color="#2DD4BF" />
                                <AppText style={styles.payBtnText}>
                                  Proceed to Pay
                                  {totalPayable != null
                                    ? ` (${formatMoney(totalPayable)})`
                                    : ''}
                                </AppText>
                              </>
                            )}
                          </TouchableOpacity>

                          {isSupply && selectedExam.canApply ? (
                            <TouchableOpacity
                              style={styles.secondaryEditBtn}
                              onPress={() => setEditingAppliedExamId(selectedExam.id)}
                              activeOpacity={0.8}
                            >
                              <AppText style={styles.secondaryEditBtnText}>
                                Update selected subjects
                              </AppText>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      )
                    ) : null}

                    <View style={styles.subjectsWrap}>
                      <AppText style={styles.subjectsTitle}>
                        Subjects ({selectedExam.subjects?.length || 0})
                        {canSelectSubjects
                          ? ' · Tap to select required subjects'
                          : ''}
                      </AppText>
                      {(selectedExam.subjects || []).map((sub: any) => {
                        const checked = selectedIds.includes(sub.subjectId);
                        const ineligibleSupply =
                          activeType === 'SUPPLY' &&
                          sub.supplyStatus &&
                          sub.supplyStatus.eligible === false;
                        const canSelect = canSelectSubjects && !ineligibleSupply;
                        const RowWrapper: any = canSelect ? TouchableOpacity : View;
                        return (
                          <RowWrapper
                            key={sub.subjectId}
                            style={[
                              styles.subjectRow,
                              ineligibleSupply ? { opacity: 0.5 } : undefined,
                            ]}
                            onPress={
                              canSelect
                                ? () =>
                                  void handleToggleSupplySubject(
                                    selectedExam,
                                    sub.subjectId,
                                  )
                                : undefined
                            }
                            activeOpacity={0.75}
                          >
                            {canSelect ? (
                              <View
                                style={[
                                  styles.checkbox,
                                  checked ? styles.checkboxChecked : undefined,
                                ]}
                              >
                                {checked ? <Check size={12} color="#FFFFFF" /> : null}
                              </View>
                            ) : null}
                            <View style={{ flex: 1 }}>
                              <AppText style={styles.subjectName}>
                                {sub.code} — {sub.name}
                              </AppText>
                              <AppText style={styles.subjectDate}>
                                {hasValidExamDate(sub.examDate)
                                  ? `${formatDate(sub.examDate)}${sub.session ? ` (${sub.session})` : ''}`
                                  : 'Timetable not released yet'}
                              </AppText>
                            </View>
                            {ineligibleSupply ? (
                              <AppText style={styles.ineligibleTag}>
                                Not eligible
                              </AppText>
                            ) : isSupply && checked && !canSelectSubjects ? (
                              <AppText style={styles.selectedTag}>Selected</AppText>
                            ) : null}
                          </RowWrapper>
                        );
                      })}
                    </View>
                  </ScrollView>
                </>
              );
            })() : null}
          </View>
        </View>
      </Modal>
    </View>
  );

  if (nested) {
    return mainContent;
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: '#F5F8FA' }}
      contentContainerStyle={{ padding: 16, paddingBottom: 110 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadData(true)}
          colors={['#27C5B2']}
          tintColor="#27C5B2"
        />
      }
    >
      {mainContent}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#10243D',
    letterSpacing: -0.5,
  },
  pillBar: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
  },
  pillBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillBtnActive: {
    backgroundColor: '#10243D',
    borderColor: '#10243D',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  gpaRow: {
    flexDirection: 'row',
    gap: 12,
  },
  sgpaCard: {
    flex: 1,
    backgroundColor: '#14B8A6',
    borderRadius: 20,
    padding: 16,
    justifyContent: 'space-between',
    minHeight: 126,
  },
  sgpaLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0B1E36',
  },
  sgpaValue: {
    fontSize: 34,
    fontWeight: '800',
    color: '#0B1E36',
    letterSpacing: -1,
    marginVertical: 4,
  },
  sgpaSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#064E3B',
  },
  cgpaCard: {
    flex: 1,
    backgroundColor: '#0B1E36',
    borderRadius: 20,
    padding: 16,
    justifyContent: 'space-between',
    minHeight: 126,
  },
  cgpaLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#94A3B8',
  },
  cgpaValue: {
    fontSize: 34,
    fontWeight: '800',
    color: '#2DD4BF',
    letterSpacing: -1,
    marginVertical: 4,
  },
  cgpaSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#CBD5E1',
  },
  resultRowWrap: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  gradeBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeBadgeText: {
    fontSize: 14,
    fontWeight: '800',
  },
  resultScoreWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  resultScore: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0B1E36',
  },
  resultDetailStrip: {
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  resultDetailText: {
    fontSize: 11.5,
    color: '#475569',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  eligibilityIndicator: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5EBF0',
  },
  eligibilityText: {
    color: '#243B53',
    fontSize: 12,
    fontWeight: '700',
  },
  eligibilityMeta: {
    color: '#718196',
    fontSize: 10,
    marginLeft: 'auto',
  },
  examCardList: {
    gap: 12,
  },
  historySection: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5EBF0',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  historyHeader: {
    minHeight: 62,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyTitle: {
    color: '#10243D',
    fontSize: 14,
    fontWeight: '800',
  },
  historyList: {
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 8,
  },
  historyCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F7F9FB',
    borderWidth: 1,
    borderColor: '#E8EDF2',
    gap: 10,
  },
  historyRecordTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyExamName: {
    color: '#243B53',
    fontSize: 12,
    fontWeight: '700',
  },
  historyMeta: {
    color: '#718196',
    fontSize: 10,
    marginTop: 3,
  },
  historyStatus: {
    color: '#53677B',
    fontSize: 9,
    fontWeight: '800',
  },
  historyRecordBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#E8EDF2',
    paddingTop: 8,
  },
  historyAmount: {
    color: '#10243D',
    fontSize: 12,
    fontWeight: '800',
  },
  historyEmpty: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F5',
  },
  tealAccentBar: {
    width: 3,
    height: 16,
    borderRadius: 2,
    backgroundColor: '#27C5B2',
  },
  sectionHeaderTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0B1E36',
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 10,
  },
  timetableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  dateBadge: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 62,
    alignItems: 'center',
  },
  dateBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0B1E36',
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowAmount: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0B1E36',
  },
  rowLateSub: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#B45309',
    marginTop: 1,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  examTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  examTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0B1E36',
  },
  typePill: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
  },
  paidPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  paidPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#047857',
  },
  pendingPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pendingPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
  },
  examMeta: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '88%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0B1E36',
  },
  modalSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  modalBody: {
    padding: 16,
    gap: 14,
    paddingBottom: 28,
  },
  typeSwitchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typeSwitchBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  typeSwitchBtnActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  typeSwitchText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 12,
    color: '#475569',
  },
  feeBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  feeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feeLabel: {
    fontSize: 12,
    color: '#64748B',
  },
  feeValue: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0B1E36',
  },
  feeHeadCodeValue: {
    color: '#147F74',
    fontWeight: '800',
  },
  feeTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 6,
    marginTop: 2,
  },
  feeTotalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0B1E36',
  },
  feeTotalValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F766E',
  },
  subjectsWrap: {
    gap: 6,
  },
  subjectsTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  subjectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxChecked: {
    backgroundColor: '#0F766E',
    borderColor: '#0F766E',
  },
  consentWrap: {
    gap: 8,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  consentText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#334155',
  },
  subjectName: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0B1E36',
  },
  subjectDate: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  subjectFee: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0B1E36',
  },
  recordCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  recordTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  recordTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1E36',
  },
  recordMeta: {
    fontSize: 12,
    color: '#475569',
  },
  receiptMono: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#0F766E',
    marginTop: 2,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  applyBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  applyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stepStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  stepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: {
    backgroundColor: '#0D9488',
  },
  stepDotText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stepLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
  },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 6,
    borderRadius: 1,
  },
  stepLineActive: {
    backgroundColor: '#0D9488',
  },
  appliedBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
  },
  appliedBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  appliedBannerSub: {
    fontSize: 12,
    color: '#B45309',
    marginTop: 2,
    lineHeight: 17,
  },
  paidBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 12,
    padding: 12,
  },
  paidBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  paidBannerSub: {
    fontSize: 12,
    color: '#115E59',
    marginTop: 2,
    lineHeight: 17,
  },
  ineligibleTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  selectedTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  payBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  payBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryEditBtn: {
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  secondaryEditBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  cannotApplyBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
  },
  cannotApplyTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#9A3412',
  },
  cannotApplySub: {
    fontSize: 12,
    color: '#C2410C',
    marginTop: 2,
    lineHeight: 17,
  },
  feeDueAlertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
  },
  feeDueAlertTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  feeDueAlertSub: {
    fontSize: 12,
    color: '#B91C1C',
    marginTop: 2,
    lineHeight: 17,
  },
  feeDueAlertBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  feeDueAlertBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  errorCard: {
    backgroundColor: '#FEF2F2',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#FECACA',
    gap: 12,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#B91C1C',
  },
  retryBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
