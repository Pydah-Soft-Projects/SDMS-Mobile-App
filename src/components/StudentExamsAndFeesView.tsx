import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  ChevronRight,
  Clock,
  CreditCard,
  IndianRupee,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import api from '../config/api';
import { useAuth } from '../context/AuthContext';
import feeService from '../services/feeService';
import AppText from './AppText';
import { FeesSkeleton } from './SkeletonLoader';

interface StudentExamsAndFeesViewProps {
  admissionNo?: string;
  nested?: boolean;
  showTitle?: boolean;
}

type ExamTabKey = 'exams' | 'results';

const formatMoney = (val: any) => {
  const num = Number(val ?? 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

const formatDate = (val: any) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
};

const isSupplyLikeExam = (exam: any, examType?: string) => {
  const t = String(
    examType || exam?.openTypes?.[0] || exam?.allowedTypes?.[0] || exam?.type || '',
  ).toUpperCase();
  return t === 'SUPPLY' || t === 'IMPROVEMENT' || t === 'SPECIAL_SUPPLY';
};

const SINGLE_NOTIFICATION_TYPES = new Set([
  'REGULAR',
  'SUPPLY',
  'IMPROVEMENT',
  'SPECIAL_SUPPLY',
]);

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

  // If the notification itself is explicitly for a single type (e.g. REGULAR or SUPPLY),
  // strictly show only that type instead of showing both Regular & Supply.
  if (rawType && SINGLE_NOTIFICATION_TYPES.has(rawType)) {
    return [rawType];
  }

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

const hasReleasedTimetable = (exam: any): boolean => {
  if (!exam) return false;
  const explicitFalse =
    exam.timetablePublished === false ||
    exam.timetableReleased === false ||
    exam.isTimetablePublished === false ||
    exam.isTimetableReleased === false ||
    String(exam.timetableStatus || '').toLowerCase() === 'draft' ||
    String(exam.timetableStatus || '').toLowerCase() === 'unpublished';
  if (explicitFalse) return false;

  const subjects = Array.isArray(exam.subjects) ? exam.subjects : [];
  return subjects.some((sub: any) => hasValidExamDate(sub?.examDate));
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
  const [marksData, setMarksData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [selectedTimetableExamId, setSelectedTimetableExamId] = useState<number | null>(null);
  const [selectedSem, setSelectedSem] = useState<string | null>(null);
  const [expandedSubjectIdx, setExpandedSubjectIdx] = useState<number | null>(null);
  const [selectedTypes, setSelectedTypes] = useState<Record<number, string>>({});
  const [supplySelections, setSupplySelections] = useState<Record<number, number[]>>({});
  const [supplyPreviews, setSupplyPreviews] = useState<Record<number, any>>({});
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [applyingId, setApplyingId] = useState<number | null>(null);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [editingAppliedExamId, setEditingAppliedExamId] = useState<number | null>(null);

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

        const [examsRes, marksRes] = await Promise.all([
          api.get(examsEndpoint),
          api.get(marksEndpoint).catch(() => ({ data: { data: [] } })),
        ]);
        setData(examsRes.data);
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
      } catch (err: any) {
        setError(
          err?.response?.data?.message ||
            err?.message ||
            'Failed to load exams from EMS.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [admissionNo],
  );

  React.useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const exams: any[] = data?.exams || [];
  const feeRecords: any[] = data?.feeRecords || [];
  const eligibilityOverride: any = data?.eligibilityOverride || null;

  const timetableExams = useMemo(
    () => exams.filter((e) => hasReleasedTimetable(e)),
    [exams],
  );

  const activeTimetableExam = useMemo(() => {
    if (timetableExams.length === 0) return null;
    return (
      timetableExams.find((e) => e.id === selectedTimetableExamId) ||
      timetableExams[0]
    );
  }, [timetableExams, selectedTimetableExamId]);

  const countdownExam = useMemo(() => {
    const now = new Date();
    const withDate = exams
      .map((e) => {
        const targetStr = e.examinationStartDate || e.applicationEndDate;
        if (!targetStr) return null;
        const d = new Date(targetStr);
        if (Number.isNaN(d.getTime())) return null;
        const diffDays = Math.max(
          0,
          Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)),
        );
        return { exam: e, days: diffDays, dateStr: targetStr };
      })
      .filter(Boolean) as Array<{ exam: any; days: number; dateStr: string }>;
    withDate.sort((a, b) => a.days - b.days);
    return withDate[0] || null;
  }, [exams]);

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

  const openExamModal = (exam: any) => {
    const allowed = getAllowedExamTypes(exam);
    const appType = String(exam.application?.examType || '').trim().toUpperCase();
    const defaultType =
      appType && allowed.includes(appType) ? appType : allowed[0] || exam.type;
    setSelectedTypes((prev) => ({
      ...prev,
      [exam.id]: defaultType,
    }));
    setEditingAppliedExamId(null);
    if (
      !supplySelections[exam.id] &&
      Array.isArray(exam.application?.selectedSubjectIds) &&
      exam.application.selectedSubjectIds.length > 0
    ) {
      setSupplySelections((prev) => ({
        ...prev,
        [exam.id]: exam.application.selectedSubjectIds,
      }));
    }
    setSelectedExamId(exam.id);
  };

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
    const allowed = getAllowedExamTypes(exam);
    const activeType = selectedTypes[exam.id] || allowed[0] || exam.type;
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
    const allowed = getAllowedExamTypes(exam);
    const activeType = selectedTypes[exam.id] || allowed[0] || exam.type;
    const isSupply = isSupplyLikeExam(exam, activeType);
    const selectedIds = supplySelections[exam.id] || [];

    if (isSupply && selectedIds.length === 0) {
      Alert.alert('Select Subjects', 'Please select at least one subject to apply.');
      return;
    }

    setApplyingId(exam.id);
    try {
      const endpoint = admissionNo
        ? `/examinations/student/${encodeURIComponent(admissionNo)}/exams/${exam.id}/apply`
        : `/examinations/my-exams/${exam.id}/apply`;
      await api.post(endpoint, {
        examType: activeType,
        ...(isSupply ? { selectedSubjectIds: selectedIds } : {}),
        declarationAccepted: true,
        consentAccepted: true,
      });
      await loadData(true);
      setEditingAppliedExamId(null);
      Alert.alert(
        'Application Submitted',
        'Your exam application has been submitted. Please proceed to payment to complete registration.',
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
    const { totalPayable } = getExamFeeDisplay(exam);
    const amountNum = Number(totalPayable ?? 0);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      Alert.alert(
        'Payment Unavailable',
        'Unable to determine the payable exam fee right now. Please refresh and try again.',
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
      const activeType =
        selectedTypes[exam.id] || getAllowedExamTypes(exam)[0] || exam.type;
      const order = await feeService.createPaymentOrder({
        amountInRupees: amountNum,
        amount: amountNum,
        studentId: String(studentAdmissionNo),
        studentYear: exam.yearOfStudy,
        semester: exam.semester,
        remarks: `Exam Fee Payment - ${exam.name} (${activeType})`,
        description: `${exam.name} (${activeType}) Exam Fee`,
        collegeCode: (user as any)?.college_code || (user as any)?.college,
        courseCode: (user as any)?.course_code || exam.course,
        customerName: (user as any)?.student_name || (user as any)?.name,
        customerEmail: (user as any)?.student_email || (user as any)?.email,
        customerPhone: (user as any)?.student_mobile || (user as any)?.mobile,
        returnUrl: 'https://campobuddy.pydahsoft.com/payment/return',
      });

      if (order?.success && order?.checkoutUrl) {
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
    const allowed = getAllowedExamTypes(exam);
    const activeType = selectedTypes[exam.id] || allowed[0] || exam.type;
    const isSupply = isSupplyLikeExam(exam, activeType);
    const hasSelected = (supplySelections[exam.id] || []).length > 0;

    if (supplyPreview) {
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

  const selectedExam = exams.find((e) => e.id === selectedExamId) || null;
  const openRegistrationExam = exams.find((e) => !e.alreadyApplied && e.canApply) || exams[0];
  const paidRecords = feeRecords.filter((fr) => fr.status === 'PAID');

  const tabs: Array<{ key: ExamTabKey; label: string }> = [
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

      {/* TAB 1: MERGED UPCOMING + APPLY + HALL TICKETS */}
      {activeTab === 'exams' ? (
        <View style={{ gap: 14 }}>
          {/* EMS Eligibility Status Banner */}
          {eligibilityOverride?.found ? (
            <View
              style={[
                styles.bannerCard,
                {
                  backgroundColor: eligibilityOverride.isEligible
                    ? '#E6FBF6'
                    : '#FEF2F2',
                  borderWidth: 1,
                  borderColor: eligibilityOverride.isEligible
                    ? '#99F6E4'
                    : '#FECACA',
                },
              ]}
            >
              {eligibilityOverride.isEligible ? (
                <CheckCircle2 size={18} color="#0F766E" />
              ) : (
                <AlertCircle size={18} color="#B91C1C" />
              )}
              <View style={{ flex: 1 }}>
                <AppText
                  style={[
                    styles.bannerTitle,
                    {
                      color: eligibilityOverride.isEligible
                        ? '#0F766E'
                        : '#991B1B',
                    },
                  ]}
                >
                  Exam eligibility: {eligibilityOverride.eligibilityStatus || (eligibilityOverride.isEligible ? 'Eligible' : 'Not Eligible')}
                </AppText>
                <AppText
                  style={[
                    styles.bannerSub,
                    {
                      color: eligibilityOverride.isEligible
                        ? '#115E59'
                        : '#B91C1C',
                    },
                  ]}
                >
                  {eligibilityOverride.isEligible
                    ? eligibilityOverride.permitEndingDate
                      ? `Permitted until ${formatDate(eligibilityOverride.permitEndingDate)}`
                      : 'You are eligible to apply and pay for open examinations.'
                    : eligibilityOverride.blockedReason ||
                      'Apply and payment options are locked until cleared by EMS.'}
                </AppText>
              </View>
            </View>
          ) : null}

          {/* Pastel Status Banners */}
          {openRegistrationExam ? (
            <TouchableOpacity
              style={[styles.bannerCard, { backgroundColor: '#FFF3E6' }]}
              onPress={() => openExamModal(openRegistrationExam)}
              activeOpacity={0.8}
            >
              <View style={{ flex: 1 }}>
                <AppText style={[styles.bannerTitle, { color: '#9A3412' }]}>
                  {openRegistrationExam.name} registration is open
                </AppText>
                <AppText style={[styles.bannerSub, { color: '#B45309' }]}>
                  Register by {formatDate(openRegistrationExam.applicationEndDate)}
                  {openRegistrationExam.lateFeeStartDate
                    ? ` · late fee from ${formatDate(openRegistrationExam.lateFeeStartDate)}`
                    : ''}
                </AppText>
              </View>
              <ChevronRight size={18} color="#9A3412" />
            </TouchableOpacity>
          ) : null}

          {activeTimetableExam ? (
            <TouchableOpacity
              style={[styles.bannerCard, { backgroundColor: '#EEF0FF' }]}
              onPress={() => openExamModal(activeTimetableExam)}
              activeOpacity={0.8}
            >
              <View style={{ flex: 1 }}>
                <AppText style={[styles.bannerTitle, { color: '#3730A3' }]}>
                  {activeTimetableExam.name} timetable released
                </AppText>
                <AppText style={[styles.bannerSub, { color: '#4F46E5' }]}>
                  {hasValidExamDate(activeTimetableExam.examinationStartDate)
                    ? `Starts ${formatDate(activeTimetableExam.examinationStartDate)} · `
                    : ''}
                  {(activeTimetableExam.subjects || []).filter((s: any) =>
                    hasValidExamDate(s?.examDate),
                  ).length}{' '}
                  subjects scheduled
                </AppText>
              </View>
              <ChevronRight size={18} color="#3730A3" />
            </TouchableOpacity>
          ) : null}

          {marksData.length > 0 ? (
            <TouchableOpacity
              style={[styles.bannerCard, { backgroundColor: '#E6FBF3' }]}
              onPress={() => setActiveTab('results')}
              activeOpacity={0.8}
            >
              <View style={{ flex: 1 }}>
                <AppText style={[styles.bannerTitle, { color: '#065F46' }]}>
                  Exam results published
                </AppText>
                <AppText style={[styles.bannerSub, { color: '#047857' }]}>
                  Tap to view your marks and grades
                </AppText>
              </View>
              <ChevronRight size={18} color="#065F46" />
            </TouchableOpacity>
          ) : null}

          {/* Dark Navy Countdown Card */}
          {countdownExam ? (
            <View style={styles.countdownCard}>
              <AppText style={styles.countdownNumber}>
                {countdownExam.days}
              </AppText>
              <View style={{ flex: 1 }}>
                <AppText style={styles.countdownTitle}>
                  days to {countdownExam.exam.name}
                </AppText>
                <AppText style={styles.countdownSub}>
                  {countdownExam.exam.examinationStartDate
                    ? `Starts ${formatDate(countdownExam.exam.examinationStartDate)}`
                    : `Closes ${formatDate(countdownExam.exam.applicationEndDate)}`}
                </AppText>
              </View>
            </View>
          ) : null}

          {/* Active Examination Notifications & Apply */}
          <View style={styles.sectionHeader}>
            <View style={styles.tealAccentBar} />
            <AppText style={styles.sectionHeaderTitle}>
              Exam notifications &amp; apply
            </AppText>
          </View>

          {exams.length === 0 ? (
            <View style={styles.emptyCard}>
              <BookOpen size={26} color="#94A3B8" />
              <AppText style={styles.emptyText}>
                No active examination notifications available right now.
              </AppText>
            </View>
          ) : (
            <View style={styles.listCard}>
              {exams.map((exam, idx) => {
                const { lateFee, totalPayable, isSupply, startingFromFee } =
                  getExamFeeDisplay(exam);
                const isLast = idx === exams.length - 1;
                const rowAmountText =
                  isSupply && !exam.alreadyApplied && !exam.hasPendingApplication
                    ? startingFromFee != null
                      ? `From ${formatMoney(startingFromFee)}`
                      : totalPayable != null
                        ? formatMoney(totalPayable)
                        : '—'
                    : totalPayable != null
                      ? formatMoney(totalPayable)
                      : '—';

                return (
                  <TouchableOpacity
                    key={exam.id}
                    style={[
                      styles.listRow,
                      isLast ? { borderBottomWidth: 0 } : undefined,
                    ]}
                    onPress={() => openExamModal(exam)}
                    activeOpacity={0.75}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={styles.examTitleRow}>
                        <AppText style={styles.examTitle} numberOfLines={1}>
                          {exam.name}
                        </AppText>
                        <View style={styles.typePill}>
                          <AppText style={styles.typePillText}>
                            {getAllowedExamTypes(exam).join(' / ')}
                          </AppText>
                        </View>
                        {exam.alreadyApplied ? (
                          <View style={styles.paidPill}>
                            <CheckCircle2 size={11} color="#047857" />
                            <AppText style={styles.paidPillText}>Paid</AppText>
                          </View>
                        ) : exam.hasPendingApplication ? (
                          <View style={styles.pendingPill}>
                            <AppText style={styles.pendingPillText}>
                              Applied · Pay
                            </AppText>
                          </View>
                        ) : null}
                      </View>
                      <AppText style={styles.examMeta}>
                        Y{exam.yearOfStudy}/S{exam.semester} ·{' '}
                        {exam.subjects?.length || 0} Subject(s) · By{' '}
                        {formatDate(exam.applicationEndDate)}
                      </AppText>
                    </View>

                    <View style={styles.rowRight}>
                      <View style={{ alignItems: 'flex-end' }}>
                        <AppText style={styles.rowAmount}>{rowAmountText}</AppText>
                        {lateFee > 0 ? (
                          <AppText style={styles.rowLateSub}>
                            +{formatMoney(lateFee)} late
                          </AppText>
                        ) : null}
                      </View>
                      <ChevronRight size={18} color="#94A3B8" />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Exam Timetable Section (only shown after timetable is released) */}
          {activeTimetableExam ? (
            <View style={{ gap: 10, marginTop: 2 }}>
              <View style={styles.sectionHeader}>
                <View style={styles.tealAccentBar} />
                <AppText style={styles.sectionHeaderTitle}>Exam timetable</AppText>
              </View>

              {timetableExams.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.pillBar}
                >
                  {timetableExams.map((ex) => {
                    const active = ex.id === activeTimetableExam.id;
                    return (
                      <TouchableOpacity
                        key={ex.id}
                        style={[
                          styles.pillBtn,
                          active ? styles.pillBtnActive : undefined,
                        ]}
                        onPress={() => setSelectedTimetableExamId(ex.id)}
                      >
                        <AppText
                          style={[
                            styles.pillText,
                            active ? styles.pillTextActive : undefined,
                          ]}
                        >
                          {ex.name}
                        </AppText>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.listCard}>
                {(activeTimetableExam.subjects || [])
                  .filter((sub: any) => hasValidExamDate(sub?.examDate))
                  .map((sub: any, idx: number, arr: any[]) => {
                    const isLast = idx === arr.length - 1;
                    return (
                      <View
                        key={sub.subjectId}
                        style={[
                          styles.timetableRow,
                          isLast ? { borderBottomWidth: 0 } : undefined,
                        ]}
                      >
                        <View style={styles.dateBadge}>
                          <AppText style={styles.dateBadgeText}>
                            {formatDate(sub.examDate)}
                          </AppText>
                        </View>
                        <View style={{ flex: 1 }}>
                          <AppText style={styles.subjectName} numberOfLines={1}>
                            {sub.name}
                          </AppText>
                          <AppText style={styles.subjectDate}>
                            {sub.code}
                            {sub.session ? ` · ${sub.session}` : ''}
                          </AppText>
                        </View>
                      </View>
                    );
                  })}
              </View>
            </View>
          ) : null}

          {/* Hall Tickets & Paid Exams */}
          {paidRecords.length > 0 ? (
            <View style={{ gap: 10, marginTop: 2 }}>
              <View style={styles.sectionHeader}>
                <View style={styles.tealAccentBar} />
                <AppText style={styles.sectionHeaderTitle}>
                  Paid exams &amp; hall tickets
                </AppText>
              </View>
              {paidRecords.map((fr: any) => (
                <View key={fr.id} style={styles.recordCard}>
                  <View style={styles.recordTop}>
                    <AppText style={styles.recordTitle}>
                      {fr.examName || `Exam #${fr.examId}`}
                    </AppText>
                    <View
                      style={[
                        styles.statusBadge,
                        { backgroundColor: '#DCFCE7' },
                      ]}
                    >
                      <AppText
                        style={[styles.statusBadgeText, { color: '#166534' }]}
                      >
                        PAID
                      </AppText>
                    </View>
                  </View>
                  <AppText style={styles.recordMeta}>
                    {fr.feeType} · Paid {formatMoney(fr.totalAmount)}
                  </AppText>
                  {fr.payments?.[0]?.receiptNumber ? (
                    <AppText style={styles.receiptMono}>
                      Receipt: {fr.payments[0].receiptNumber}
                    </AppText>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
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
              const activeType =
                selectedTypes[selectedExam.id] ||
                allowedTypes[0] ||
                selectedExam.type;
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
              const currentStep = isPaid ? 3 : isAppliedPendingPayment ? 2 : 1;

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
                    {!isPaid && !isAppliedPendingPayment && allowedTypes.length > 1 ? (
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
                            Registration Confirmed &amp; Paid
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
                              checked ? styles.subjectRowChecked : undefined,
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

                    {/* Primary Action Buttons following EMS flow: Apply first -> then Pay */}
                    {!isPaid && (!isAppliedPendingPayment || isEditingSelection) && selectedExam.canApply ? (
                      <TouchableOpacity
                        style={[
                          styles.applyBtn,
                          applyingId === selectedExam.id ||
                          (isSupply && selectedIds.length === 0)
                            ? { opacity: 0.5 }
                            : undefined,
                        ]}
                        disabled={
                          applyingId === selectedExam.id ||
                          (isSupply && selectedIds.length === 0)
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
                              payingId === selectedExam.id ? { opacity: 0.6 } : undefined,
                            ]}
                            disabled={payingId === selectedExam.id}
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
      style={{ flex: 1, backgroundColor: '#F4F7FB' }}
      contentContainerStyle={{ padding: 16, paddingBottom: 110 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadData(true)}
          colors={['#0F766E']}
          tintColor="#0F766E"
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
    color: '#0B1E36',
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
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  bannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    gap: 10,
  },
  bannerTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  bannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  countdownCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0B1E36',
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 18,
    gap: 16,
  },
  countdownNumber: {
    fontSize: 40,
    fontWeight: '800',
    color: '#2DD4BF',
    letterSpacing: -1,
  },
  countdownTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  countdownSub: {
    fontSize: 12.5,
    color: '#94A3B8',
    marginTop: 2,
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
  tealAccentBar: {
    width: 3,
    height: 16,
    borderRadius: 2,
    backgroundColor: '#2DD4BF',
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
    backgroundColor: '#F8FAFC',
    gap: 10,
  },
  subjectRowChecked: {
    backgroundColor: '#CCFBF1',
    borderWidth: 1,
    borderColor: '#14B8A6',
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
    color: '#B91C1C',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  selectedTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F766E',
    backgroundColor: '#E6FBF6',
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
