import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ShieldCheck,
  FileText,
  BookOpen,
  Zap,
  Award,
  CheckCircle,
  AlertCircle,
  ArrowRight,
  History,
  ChevronDown,
  Smartphone,
  Phone,
  RefreshCw,
  X,
  Check,
} from 'lucide-react-native';
import api from '../config/api';
import { useAuth } from '../context/AuthContext';
import {
  computeRegistrationStageDisplays,
  isStudentMobileVerifiedForCycle,
  isParentMobileVerifiedForCycle,
  isCertificatesStatusComplete,
  getCourseType,
  getCertificatesForCourse,
  normalizeCertificateValue,
  resolveRegistrationBranchYear,
  usesSemesterWiseScholarshipStatus,
  REGISTRATION_EMPTY_DISPLAY,
} from '../utils/registrationStages';

interface StudentSemesterRegistrationViewProps {
  admissionNo: string;
  initialStudent?: any;
  initialScholarship?: any;
  onOpenScholarship?: () => void;
}

const StageBadge: React.FC<{ display: string; optional?: boolean }> = ({
  display,
  optional = false,
}) => {
  const isCompleted = display === 'Completed';
  const isEmpty = display === REGISTRATION_EMPTY_DISPLAY || display === '—';
  const isPending = display === 'Pending';

  let bg = '#F1F5F9';
  let textColor = '#334155';
  if (isCompleted) {
    bg = '#DCFCE7';
    textColor = '#15803D';
  } else if (optional && (isEmpty || isPending)) {
    bg = '#F0FDFA';
    textColor = '#0F766E';
  } else if (isEmpty || isPending) {
    bg = '#F1F5F9';
    textColor = '#64748B';
  } else if (display === 'Not eligible' || display === 'Rejected') {
    bg = '#FEE2E2';
    textColor = '#B91C1C';
  } else if (display === 'Eligible' || display === 'Not applied') {
    bg = '#DCFCE7';
    textColor = '#15803D';
  }

  return (
    <View style={[styles.stageBadge, { backgroundColor: bg }]}>
      <Text style={[styles.stageBadgeText, { color: textColor }]}>
        {display}
        {optional && !isCompleted ? ' (optional)' : ''}
      </Text>
    </View>
  );
};

export const StudentSemesterRegistrationView: React.FC<
  StudentSemesterRegistrationViewProps
> = ({ admissionNo, initialStudent, initialScholarship, onOpenScholarship }) => {
  const { user, updateUser, refreshSession } = useAuth();
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(!initialStudent);
  const [studentData, setStudentData] = useState<any>(initialStudent || null);
  const [scholarshipData, setScholarshipData] = useState<any>(initialScholarship || null);
  const [optionalStages, setOptionalStages] = useState<string[]>([]);
  const [registrationStageConfig, setRegistrationStageConfig] = useState<Record<string, any>>({});
  const [activeStepId, setActiveStepId] = useState<number | null>(null);
  const [showPreviousRegistration, setShowPreviousRegistration] = useState(false);

  const [verificationState, setVerificationState] = useState({
    studentMobile: '',
    parentMobile: '',
    studentOtpSent: false,
    parentOtpSent: false,
    studentOtp: '',
    parentOtp: '',
    studentVerified: false,
    parentVerified: false,
  });

  const autoFinalizedRef = useRef(false);
  const modalScrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();

  const applyStudentState = useCallback((student: any) => {
    if (!student) return;
    const sData = student.student_data || {};
    const parsedData =
      typeof sData === 'string'
        ? (() => {
            try {
              return JSON.parse(sData || '{}');
            } catch {
              return {};
            }
          })()
        : sData;

    const studentVerified = isStudentMobileVerifiedForCycle(
      parsedData,
      student.current_year,
      student.current_semester
    );
    const parentVerified = isParentMobileVerifiedForCycle(
      parsedData,
      student.current_year,
      student.current_semester
    );

    setStudentData(student);
    setVerificationState((prev) => ({
      ...prev,
      studentMobile: student.student_mobile || '',
      parentMobile: student.parent_mobile1 || student.parent_mobile2 || '',
      studentVerified,
      parentVerified,
    }));
  }, []);

  const fetchStudentDetails = useCallback(async () => {
    if (!admissionNo) return;
    try {
      const [response, scholarshipResponse] = await Promise.all([
        api.get(`/students/${encodeURIComponent(admissionNo)}`).catch(() => null),
        api.get(`/student-scholarship/${encodeURIComponent(admissionNo)}`).catch(() => null),
      ]);

      if (response?.data?.success) {
        const student = response.data.data;
        applyStudentState(student);

        // Fetch optional stages config for this branch+year
        try {
          const branchCode = student.branch;
          const currentYear = student.current_year;
          if (branchCode && currentYear != null) {
            const cfgRes = await api.get(
              `/settings/registration-stage-config/branch/${encodeURIComponent(branchCode)}`
            );
            if (cfgRes.data?.success) {
              const yearData = cfgRes.data.data || {};
              const configYear = resolveRegistrationBranchYear(branchCode, currentYear);
              setOptionalStages(yearData[String(configYear)]?.optionalStages || []);
              setRegistrationStageConfig(
                Object.fromEntries(
                  Object.entries(yearData).map(([year, config]) => [
                    `${String(branchCode).trim()}::${year}`,
                    config,
                  ])
                )
              );
            }
          }
        } catch {
          setOptionalStages([]);
          setRegistrationStageConfig({});
        }
      }

      if (scholarshipResponse?.data?.success) {
        setScholarshipData(scholarshipResponse.data.data);
      } else if (scholarshipResponse !== null) {
        setScholarshipData(null);
      }
    } catch {
      Alert.alert('Error', 'Failed to load student registration details.');
    } finally {
      setInitialLoading(false);
    }
  }, [admissionNo, applyStudentState]);

  useEffect(() => {
    if (initialStudent) {
      applyStudentState(initialStudent);
    }
    fetchStudentDetails();
  }, [admissionNo]); // eslint-disable-line react-hooks/exhaustive-deps

  const registrationStages = useMemo(
    () =>
      computeRegistrationStageDisplays(
        studentData,
        scholarshipData,
        optionalStages,
        registrationStageConfig
      ),
    [studentData, scholarshipData, optionalStages, registrationStageConfig]
  );

  const isStepCompleted = useCallback(
    (id: number) => {
      if (!studentData) return false;
      switch (id) {
        case 1:
          return registrationStages.verification.completed || registrationStages.verification.optional;
        case 2:
          return registrationStages.certificates.completed || registrationStages.certificates.optional;
        case 3:
          return registrationStages.fee.completed || registrationStages.fee.optional;
        case 4:
          return registrationStages.promotion.completed || registrationStages.promotion.optional;
        case 5:
          return registrationStages.scholarship.completed || registrationStages.scholarship.optional;
        default:
          return false;
      }
    },
    [studentData, registrationStages]
  );

  // Auto-sync session when registration reaches Completed or Temporary
  useEffect(() => {
    if (initialLoading || loading || !studentData) return;
    if (autoFinalizedRef.current) return;

    const overallStatus = registrationStages.overallStatus;
    if (overallStatus !== 'completed' && overallStatus !== 'Temporary') return;

    const currentAuthStatus = String((user as any)?.registration_status || '').toLowerCase();
    if (
      (overallStatus === 'completed' && currentAuthStatus === 'completed') ||
      (overallStatus === 'Temporary' && currentAuthStatus === 'temporary')
    ) {
      autoFinalizedRef.current = true;
      return;
    }

    autoFinalizedRef.current = true;
    (async () => {
      try {
        const statusLabel = overallStatus === 'completed' ? 'Completed' : 'Temporary';
        await updateUser({ registration_status: statusLabel });
        await refreshSession();
      } catch {
        autoFinalizedRef.current = false;
      }
    })();
  }, [initialLoading, loading, studentData, registrationStages.overallStatus, user, updateUser, refreshSession]);

  const handleSendOTP = async (type: 'student' | 'parent') => {
    const mobile =
      type === 'student' ? verificationState.studentMobile : verificationState.parentMobile;
    if (!mobile || mobile.length < 10) {
      Alert.alert('Invalid Number', `Invalid ${type} mobile number.`);
      return;
    }
    setLoading(true);
    try {
      const response = await api.post('/students/otp/send', {
        admissionNumber: admissionNo,
        mobileNumber: mobile,
        year: studentData?.current_year || 'N/A',
        semester: studentData?.current_semester || 'N/A',
        type: type.charAt(0).toUpperCase() + type.slice(1),
      });
      if (response.data?.success) {
        setVerificationState((prev) => ({
          ...prev,
          [type === 'student' ? 'studentOtpSent' : 'parentOtpSent']: true,
        }));
        Alert.alert('OTP Sent', `OTP sent to ******${mobile.slice(-4)}`);
      } else {
        Alert.alert('Failed', response.data?.message || 'Failed to send OTP');
      }
    } catch (error: any) {
      Alert.alert('Failed', error?.response?.data?.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (type: 'student' | 'parent') => {
    const otp = type === 'student' ? verificationState.studentOtp : verificationState.parentOtp;
    const mobile =
      type === 'student' ? verificationState.studentMobile : verificationState.parentMobile;

    if (!otp || otp.length !== 6) {
      Alert.alert('Invalid OTP', 'Enter a valid 6-digit OTP.');
      return;
    }
    setLoading(true);
    try {
      const response = await api.post('/students/otp/verify', {
        admissionNumber: admissionNo,
        mobileNumber: mobile,
        otp,
        type,
      });
      if (response.data?.success) {
        setVerificationState((prev) => ({
          ...prev,
          [type === 'student' ? 'studentVerified' : 'parentVerified']: true,
        }));
        Alert.alert('Verified', 'Mobile verified successfully!');
        fetchStudentDetails();
      } else {
        Alert.alert('Invalid OTP', response.data?.message || 'Invalid OTP');
      }
    } catch (error: any) {
      Alert.alert('Verification Failed', error?.response?.data?.message || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const previousRegistrations = useMemo(() => {
    const sData = studentData?.student_data || {};
    const parsed =
      typeof sData === 'string'
        ? (() => {
            try {
              return JSON.parse(sData || '{}');
            } catch {
              return {};
            }
          })()
        : sData;

    if (Array.isArray(studentData?.previous_registrations) && studentData.previous_registrations.length > 0) {
      return studentData.previous_registrations;
    }
    if (Array.isArray(studentData?.registration_history) && studentData.registration_history.length > 0) {
      return studentData.registration_history;
    }
    if (Array.isArray(parsed?.previous_registrations) && parsed.previous_registrations.length > 0) {
      return parsed.previous_registrations;
    }
    if (Array.isArray(parsed?.registration_history) && parsed.registration_history.length > 0) {
      return parsed.registration_history;
    }
    if (parsed?.student_data && typeof parsed.student_data === 'object' && parsed.student_data.current_year) {
      const prev = parsed.student_data;
      return [
        {
          year: prev.current_year || prev['Current Academic Year'] || '-',
          semester: prev.current_semester || prev['Current Semester'] || '-',
          batch: prev.batch || prev['Batch'] || '-',
          status: prev.registration_status || prev['Registration Status'] || '-',
          verification: prev.is_student_mobile_verified ? 'Verified' : '-',
          certificates: prev.certificates_status || '-',
          fee: prev.fee_status || prev['Fee Status'] || '-',
          promotion: prev.current_year ? `Year ${prev.current_year}` : '-',
        },
      ];
    }
    return [];
  }, [studentData]);

  const courseType = useMemo(
    () => getCourseType(studentData?.course || studentData?.program_name || 'UG'),
    [studentData?.course, studentData?.program_name]
  );

  const certificatesList = useMemo(() => {
    const certs = getCertificatesForCourse(courseType);
    const sData = studentData?.student_data || {};
    const parsed =
      typeof sData === 'string'
        ? (() => {
            try {
              return JSON.parse(sData || '{}');
            } catch {
              return {};
            }
          })()
        : sData;

    return certs.map((c) => {
      const rawVal = parsed?.[c.key] ?? studentData?.[c.key];
      const norm = normalizeCertificateValue(rawVal);
      const isVerified =
        norm === 'Original' ||
        norm === 'Yes' ||
        norm === 'Memo' ||
        norm === 'Original Returned' ||
        isCertificatesStatusComplete(studentData?.certificates_status);
      return {
        ...c,
        status: norm && norm !== 'No' ? norm : isVerified ? 'Verified' : 'Pending',
        isVerified,
      };
    });
  }, [courseType, studentData]);

  const steps = [
    { id: 1, title: 'Information Verification', icon: ShieldCheck },
    { id: 2, title: 'Certificates', icon: FileText },
    { id: 3, title: 'Fee Status', icon: BookOpen },
    { id: 4, title: 'Promotion', icon: Zap },
    { id: 5, title: 'Scholarship', icon: Award },
  ];

  const stageSummaryItems = [
    { id: 1, title: 'Information Verification', stage: registrationStages.verification },
    { id: 2, title: 'Certificate Status', stage: registrationStages.certificates },
    { id: 3, title: 'Fee Payment', stage: registrationStages.fee },
    { id: 4, title: 'Promotion Status', stage: registrationStages.promotion },
    { id: 5, title: 'Scholarship Status', stage: registrationStages.scholarship },
  ];

  if (initialLoading) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color="#0F766E" />
        <Text style={styles.loadingText}>Loading registration status...</Text>
      </View>
    );
  }

  const isActuallyComplete = registrationStages.overallStatus === 'completed';
  const isTemporaryRegistration = registrationStages.overallStatus === 'Temporary';
  const currentYear = studentData?.current_year ?? '1';
  const currentSemester = studentData?.current_semester ?? '1';

  const activeStepMeta = steps.find((s) => s.id === activeStepId);

  const handleCloseModalDone = async () => {
    if (activeStepId === 4 && admissionNo) {
      setLoading(true);
      try {
        await api.post(
          `/students/${encodeURIComponent(admissionNo)}/registration/acknowledge-promotion`
        );
        await fetchStudentDetails();
      } catch (error: any) {
        Alert.alert(
          'Error',
          error?.response?.data?.message || 'Failed to save promotion acknowledgement'
        );
        setLoading(false);
        return;
      } finally {
        setLoading(false);
      }
    }
    setActiveStepId(null);
  };

  // Scholarship Stage 5 helpers
  const numCurrentYear = Number(studentData?.current_year) || 1;
  const numCurrentSemester = Number(studentData?.current_semester) || 1;
  const schYearData = scholarshipData?.years?.find(
    (y: any) => Number(y.student_year) === numCurrentYear
  );
  const schSemRow = schYearData?.semesters?.find(
    (s: any) => Number(s.student_semester) === numCurrentSemester
  );
  const schStatus = String(schSemRow?.eligible || '').trim().toLowerCase();
  const isConvQuota =
    String(studentData?.stud_type || '').toUpperCase() === 'CONV' ||
    String(studentData?.stud_type || '').toUpperCase() === 'CQ';
  const isSchNotEligible = schStatus === 'not_eligible';
  const schFeePaid =
    schSemRow?.fee_paid === 1 ||
    schSemRow?.fee_paid === true ||
    scholarshipData?.currentSemesterFeePaid === true;

  const doneStepsCount = stageSummaryItems.filter(
    (item) => item.stage.completed || item.stage.optional
  ).length;
  const totalStepsCount = Math.max(stageSummaryItems.length, 1);
  const progressPct = Math.round((doneStepsCount / totalStepsCount) * 100);

  return (
    <View style={styles.container}>
      {/* 1. DARK NAVY HERO PROGRESS CARD */}
      <View style={styles.regHeroCard}>
        <View style={styles.regHeroTopRow}>
          <Text style={styles.regHeroFor}>Registration for</Text>
          <View style={styles.regHeroBadge}>
            <Text style={styles.regHeroBadgeText}>
              {isActuallyComplete
                ? 'COMPLETED'
                : isTemporaryRegistration
                ? 'TEMPORARY'
                : `YEAR ${currentYear}`}
            </Text>
          </View>
        </View>

        <Text style={styles.regHeroTitle}>Semester {currentSemester}</Text>

        <View style={styles.regProgressTrack}>
          <View style={[styles.regProgressFill, { width: `${progressPct}%` }]} />
        </View>

        <Text style={styles.regHeroStepsText}>
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
            {doneStepsCount} of {totalStepsCount}
          </Text>{' '}
          steps done
          {studentData?.branch ? ` • ${studentData.branch}` : ''}
        </Text>
      </View>

      {/* 2. "CHECKS" WHITE CARD */}
      <View style={styles.regChecksCard}>
        <View style={styles.regChecksHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.regTealBar} />
            <Text style={styles.regChecksTitle}>Checks</Text>
          </View>
          <Text style={styles.regChecksSub}>Checked by the college</Text>
        </View>

        <View>
          {stageSummaryItems.map((item, index) => {
            const isDone = item.stage.completed;
            const isOptionalDone = !isDone && item.stage.optional;
            const isClear = isDone || isOptionalDone;
            const isLast = index === stageSummaryItems.length - 1;
            const statusText = item.stage.display || (isClear ? 'Completed' : 'Pending');

            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.regCheckRow, !isLast && styles.regCheckDivider]}
                activeOpacity={0.75}
                onPress={() => setActiveStepId(item.id)}
              >
                <View
                  style={[
                    styles.regCheckIcon,
                    isClear ? styles.regCheckIconDone : styles.regCheckIconWarn,
                  ]}
                >
                  {isClear ? (
                    <Check size={14} color="#FFFFFF" strokeWidth={3} />
                  ) : (
                    <Text style={styles.regCheckExclaim}>!</Text>
                  )}
                </View>

                <View style={styles.regCheckBody}>
                  <View style={styles.regCheckTop}>
                    <Text style={styles.regCheckName} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <View
                      style={[
                        styles.regCheckPill,
                        isClear ? styles.regCheckPillClear : styles.regCheckPillNote,
                      ]}
                    >
                      <Text
                        style={[
                          styles.regCheckPillText,
                          { color: isClear ? '#0F766E' : '#C2410C' },
                        ]}
                      >
                        {isClear ? 'CLEAR' : 'NOTE'}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.regCheckStatus} numberOfLines={2}>
                    {statusText}
                  </Text>
                  <Text style={styles.regCheckAction}>
                    {isClear ? 'View details ›' : 'Complete step ›'}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Previous Registration Button & History */}
      <View style={styles.prevSection}>
        <TouchableOpacity
          style={styles.prevToggleBtn}
          activeOpacity={0.8}
          onPress={() => setShowPreviousRegistration((prev) => !prev)}
        >
          <View style={styles.prevLeft}>
            <View style={styles.prevIconBox}>
              <History size={16} color="#0F766E" />
            </View>
            <View>
              <Text style={styles.prevTitle}>Previous Registration</Text>
              <Text style={styles.prevSub}>View past academic year registrations</Text>
            </View>
          </View>
          <View style={styles.prevRight}>
            <Text style={styles.prevActionText}>
              {showPreviousRegistration ? 'Hide' : 'View'}
            </Text>
            <ChevronDown
              size={16}
              color="#0F766E"
              style={showPreviousRegistration ? { transform: [{ rotate: '180deg' }] } : undefined}
            />
          </View>
        </TouchableOpacity>

        {showPreviousRegistration && (
          <View style={styles.prevList}>
            {previousRegistrations.length > 0 ? (
              previousRegistrations.map((prev: any, idx: number) => {
                const isPrevComplete =
                  String(prev.status || '').toLowerCase() === 'completed';
                return (
                  <View key={idx} style={styles.prevHistoryCard}>
                    <View style={styles.prevHistoryHeader}>
                      <View style={styles.prevHistoryTitleRow}>
                        <View style={styles.prevHistoryIcon}>
                          <History size={14} color="#0F766E" />
                        </View>
                        <View>
                          <Text style={styles.prevHistoryTitle}>
                            {prev.year && prev.year !== '-' ? `Year ${prev.year}` : '-'}{' '}
                            {prev.semester && prev.semester !== '-'
                              ? `• Semester ${prev.semester}`
                              : ''}
                          </Text>
                          <Text style={styles.prevHistoryBatch}>
                            {prev.batch || prev.academic_year || '-'}
                          </Text>
                        </View>
                      </View>
                      <View
                        style={[
                          styles.prevStatusBadge,
                          { backgroundColor: isPrevComplete ? '#DCFCE7' : '#F1F5F9' },
                        ]}
                      >
                        <Text
                          style={[
                            styles.prevStatusBadgeText,
                            { color: isPrevComplete ? '#15803D' : '#475569' },
                          ]}
                        >
                          {prev.status || '-'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.prevGrid}>
                      <View style={styles.prevGridCell}>
                        <Text style={styles.prevGridLabel}>Verification</Text>
                        <Text style={styles.prevGridValue}>{prev.verification || '-'}</Text>
                      </View>
                      <View style={styles.prevGridCell}>
                        <Text style={styles.prevGridLabel}>Certificates</Text>
                        <Text style={styles.prevGridValue}>{prev.certificates || '-'}</Text>
                      </View>
                      <View style={styles.prevGridCell}>
                        <Text style={styles.prevGridLabel}>Fee Status</Text>
                        <Text style={styles.prevGridValue}>{prev.fee || '-'}</Text>
                      </View>
                      <View style={styles.prevGridCell}>
                        <Text style={styles.prevGridLabel}>Promotion</Text>
                        <Text style={styles.prevGridValue}>{prev.promotion || '-'}</Text>
                      </View>
                    </View>
                  </View>
                );
              })
            ) : (
              <View style={styles.prevEmptyCard}>
                <Text style={styles.prevEmptyText}>-</Text>
              </View>
            )}
          </View>
        )}
      </View>

      {/* Stage Detail Modal */}
      <Modal
        visible={activeStepId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveStepId(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[
            styles.modalBackdrop,
            {
              paddingTop: Math.max(insets.top + 12, 24),
              paddingBottom: Math.max(insets.bottom + 12, 24),
            },
          ]}
        >
          <View style={styles.modalSheet}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                {activeStepMeta && (
                  <activeStepMeta.icon size={22} color="#0F766E" />
                )}
                <Text style={styles.modalTitle}>{activeStepMeta?.title || 'Stage Details'}</Text>
              </View>
              <TouchableOpacity
                onPress={() => setActiveStepId(null)}
                style={styles.modalCloseBtn}
              >
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView
              ref={modalScrollRef}
              style={styles.modalBody}
              contentContainerStyle={styles.modalBodyContent}
              keyboardShouldPersistTaps="handled"
            >
              {/* STAGE 1: VERIFICATION */}
              {activeStepId === 1 && (
                <View style={styles.modalSection}>
                  <View style={styles.centerBadgeWrap}>
                    <StageBadge
                      display={registrationStages.verification.display}
                      optional={registrationStages.verification.optional}
                    />
                  </View>

                  {/* Student Mobile */}
                  <View style={styles.otpBox}>
                    <Text style={styles.otpLabel}>STUDENT MOBILE</Text>
                    <View style={styles.otpPhoneRow}>
                      <Smartphone size={16} color="#64748B" />
                      <Text style={styles.otpPhoneText}>
                        {verificationState.studentMobile || 'Not Found'}
                      </Text>
                    </View>
                    {!verificationState.studentVerified ? (
                      verificationState.studentOtpSent ? (
                        <View style={styles.otpInputRow}>
                          <TextInput
                            style={styles.otpInput}
                            placeholder="6-digit OTP"
                            placeholderTextColor="#94A3B8"
                            keyboardType="number-pad"
                            maxLength={6}
                            value={verificationState.studentOtp}
                            onFocus={() => {
                              setTimeout(() => {
                                modalScrollRef.current?.scrollTo({ y: 0, animated: true });
                              }, 120);
                            }}
                            onChangeText={(text) =>
                              setVerificationState((p) => ({ ...p, studentOtp: text }))
                            }
                          />
                          <TouchableOpacity
                            style={styles.verifyBtn}
                            onPress={() => handleVerifyOTP('student')}
                            disabled={loading}
                          >
                            <Text style={styles.verifyBtnText}>Verify</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={styles.sendOtpBtn}
                          onPress={() => handleSendOTP('student')}
                          disabled={loading}
                        >
                          <Text style={styles.sendOtpBtnText}>
                            {loading ? 'Sending...' : 'Send OTP'}
                          </Text>
                        </TouchableOpacity>
                      )
                    ) : (
                      <View style={styles.verifiedBanner}>
                        <CheckCircle size={16} color="#15803D" />
                        <Text style={styles.verifiedBannerText}>Verified</Text>
                      </View>
                    )}
                  </View>

                  {/* Parent Mobile */}
                  <View style={styles.otpBox}>
                    <Text style={styles.otpLabel}>PARENT MOBILE</Text>
                    <View style={styles.otpPhoneRow}>
                      <Phone size={16} color="#64748B" />
                      <Text style={styles.otpPhoneText}>
                        {verificationState.parentMobile || 'Not Found'}
                      </Text>
                    </View>
                    {!verificationState.parentVerified ? (
                      verificationState.parentOtpSent ? (
                        <View style={styles.otpInputRow}>
                          <TextInput
                            style={styles.otpInput}
                            placeholder="6-digit OTP"
                            placeholderTextColor="#94A3B8"
                            keyboardType="number-pad"
                            maxLength={6}
                            value={verificationState.parentOtp}
                            onFocus={() => {
                              setTimeout(() => {
                                modalScrollRef.current?.scrollToEnd({ animated: true });
                              }, 120);
                            }}
                            onChangeText={(text) =>
                              setVerificationState((p) => ({ ...p, parentOtp: text }))
                            }
                          />
                          <TouchableOpacity
                            style={styles.verifyBtn}
                            onPress={() => handleVerifyOTP('parent')}
                            disabled={loading}
                          >
                            <Text style={styles.verifyBtnText}>Verify</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={styles.sendOtpBtn}
                          onPress={() => handleSendOTP('parent')}
                          disabled={loading}
                        >
                          <Text style={styles.sendOtpBtnText}>
                            {loading ? 'Sending...' : 'Send OTP'}
                          </Text>
                        </TouchableOpacity>
                      )
                    ) : (
                      <View style={styles.verifiedBanner}>
                        <CheckCircle size={16} color="#15803D" />
                        <Text style={styles.verifiedBannerText}>Verified</Text>
                      </View>
                    )}
                  </View>

                  <Text style={styles.helperCenterText}>
                    Both verifications are required to proceed.
                  </Text>
                </View>
              )}

              {/* STAGE 2: CERTIFICATES */}
              {activeStepId === 2 && (
                <View style={styles.modalSection}>
                  <View style={styles.centerBadgeWrap}>
                    <StageBadge
                      display={registrationStages.certificates.display}
                      optional={registrationStages.certificates.optional}
                    />
                    <Text style={styles.currentStatusSub}>
                      Current Status:{' '}
                      <Text style={{ fontWeight: '700', color: '#0F172A' }}>
                        {studentData?.certificates_status || 'Pending'}
                      </Text>
                    </Text>
                  </View>

                  <Text style={styles.sectionSubHeader}>ACADEMIC CERTIFICATES & DOCUMENTS</Text>
                  <View style={styles.certList}>
                    {certificatesList.map((cert) => (
                      <View key={cert.key} style={styles.certCard}>
                        <View style={styles.certLeft}>
                          <View
                            style={[
                              styles.certIconBox,
                              {
                                backgroundColor: cert.isVerified ? '#DCFCE7' : '#FEF3C7',
                              },
                            ]}
                          >
                            <FileText
                              size={16}
                              color={cert.isVerified ? '#15803D' : '#B45309'}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.certName} numberOfLines={2}>
                              {cert.label}
                            </Text>
                            <Text style={styles.certSub}>Document Verification</Text>
                          </View>
                        </View>
                        <View
                          style={[
                            styles.certStatusPill,
                            { backgroundColor: cert.isVerified ? '#DCFCE7' : '#FEF3C7' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.certStatusText,
                              { color: cert.isVerified ? '#15803D' : '#B45309' },
                            ]}
                          >
                            {cert.status}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>

                  {!isStepCompleted(2) && (
                    <View style={styles.warningBox}>
                      <View style={styles.warningTitleRow}>
                        <AlertCircle size={16} color="#B45309" />
                        <Text style={styles.warningTitle}>Action Required</Text>
                      </View>
                      <Text style={styles.warningBody}>
                        Please submit any pending original documents to the administration office
                        for verification.
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {/* STAGE 3: FEE STATUS */}
              {activeStepId === 3 && (
                <View style={styles.modalSection}>
                  <View style={styles.feeHeaderRow}>
                    <Text style={styles.feeSectionTitle}>Current Fee Status</Text>
                    <TouchableOpacity
                      style={styles.refreshLink}
                      onPress={fetchStudentDetails}
                      disabled={loading}
                    >
                      <RefreshCw size={14} color="#0F766E" />
                      <Text style={styles.refreshLinkText}>Refresh</Text>
                    </TouchableOpacity>
                  </View>

                  <View
                    style={[
                      styles.feeResultCard,
                      {
                        backgroundColor: isStepCompleted(3) ? '#DCFCE7' : '#FEE2E2',
                        borderColor: isStepCompleted(3) ? '#BBF7D0' : '#FECACA',
                      },
                    ]}
                  >
                    <View style={styles.centerBadgeWrap}>
                      <StageBadge
                        display={registrationStages.fee.display}
                        optional={registrationStages.fee.optional}
                      />
                    </View>
                    <Text
                      style={[
                        styles.feeStatusHeadline,
                        { color: isStepCompleted(3) ? '#15803D' : '#B91C1C' },
                      ]}
                    >
                      {studentData?.fee_status
                        ? String(studentData.fee_status).replace(/_/g, ' ')
                        : 'Pending'}
                    </Text>
                    <Text style={styles.feeStatusSub}>
                      {isStepCompleted(3)
                        ? 'You are cleared for registration.'
                        : 'Please clear your dues to proceed.'}
                    </Text>
                  </View>
                </View>
              )}

              {/* STAGE 4: PROMOTION */}
              {activeStepId === 4 && (
                <View style={styles.modalSection}>
                  <View style={styles.promoStandCard}>
                    <Text style={styles.promoStandLabel}>CURRENT ACADEMIC STAND</Text>
                    <View style={styles.promoStandRow}>
                      <Text style={styles.promoStandYear}>Year {currentYear}</Text>
                      <Text style={styles.promoStandSem}>Semester {currentSemester}</Text>
                    </View>
                  </View>

                  <View style={styles.promoBadgeRow}>
                    <View style={styles.promoChip}>
                      <Text style={styles.promoChipText}>
                        Year {currentYear} • Sem {currentSemester}
                      </Text>
                    </View>
                    <StageBadge
                      display={registrationStages.promotion.display}
                      optional={registrationStages.promotion.optional}
                    />
                  </View>

                  <View style={styles.promoInfoBox}>
                    <Zap size={18} color="#0F766E" style={{ marginTop: 2 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.promoInfoTitle}>Current semester placement</Text>
                      <Text style={styles.promoInfoBody}>
                        You are registered for the year and semester shown above. Complete the
                        other registration steps to finish semester registration.
                      </Text>
                    </View>
                  </View>
                </View>
              )}

              {/* STAGE 5: SCHOLARSHIP */}
              {activeStepId === 5 && (
                <View style={[styles.modalSection, { alignItems: 'center' }]}>
                  <Award size={44} color="#0F766E" />
                  <Text style={styles.schTitle}>Scholarship Status</Text>
                  <Text style={styles.schSub}>
                    {usesSemesterWiseScholarshipStatus(
                      studentData?.batch,
                      studentData?.current_year || 1
                    )
                      ? `Year ${currentYear} • Semester ${currentSemester}`
                      : `Year ${currentYear}`}
                  </Text>

                  <View style={{ marginVertical: 10 }}>
                    <StageBadge
                      display={registrationStages.scholarship.display}
                      optional={registrationStages.scholarship.optional}
                    />
                  </View>

                  {isConvQuota && isSchNotEligible && (
                    <View
                      style={[
                        styles.feePaidCard,
                        {
                          backgroundColor: schFeePaid ? '#DCFCE7' : '#FEF3C7',
                          borderColor: schFeePaid ? '#BBF7D0' : '#FDE68A',
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.feePaidCheckbox,
                          {
                            backgroundColor: schFeePaid ? '#16A34A' : '#FFFFFF',
                            borderColor: schFeePaid ? '#16A34A' : '#D97706',
                          },
                        ]}
                      >
                        {schFeePaid && <Check size={12} color="#FFFFFF" strokeWidth={3} />}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={[
                            styles.feePaidTitle,
                            { color: schFeePaid ? '#15803D' : '#B45309' },
                          ]}
                        >
                          Fee Paid
                        </Text>
                        <Text
                          style={[
                            styles.feePaidSub,
                            { color: schFeePaid ? '#15803D' : '#B45309' },
                          ]}
                        >
                          {schFeePaid
                            ? 'Fee has been marked as paid.'
                            : 'Fee payment not yet confirmed by admin.'}
                        </Text>
                      </View>
                    </View>
                  )}

                  {!registrationStages.scholarship.completed ? (
                    <View style={[styles.warningBox, { width: '100%', marginTop: 8 }]}>
                      <View style={styles.warningTitleRow}>
                        <AlertCircle size={16} color="#B45309" />
                        <Text style={styles.warningTitle}>Pending Action</Text>
                      </View>
                      <Text style={styles.warningBody}>
                        {isConvQuota && isSchNotEligible && !schFeePaid
                          ? 'Your scholarship is marked not eligible but fee payment has not been confirmed yet. Please contact the admin office.'
                          : 'Your scholarship status for this semester has not been set yet. Please contact the admin office to get it assigned.'}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.schDoneText}>
                      Your scholarship status is recorded. No further action needed.
                    </Text>
                  )}

                  {onOpenScholarship && (
                    <TouchableOpacity
                      style={styles.openSchBtn}
                      onPress={() => {
                        setActiveStepId(null);
                        onOpenScholarship();
                      }}
                    >
                      <Text style={styles.openSchBtnText}>Open Scholarship Portal</Text>
                      <ArrowRight size={14} color="#0F766E" />
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </ScrollView>

            {/* Modal Footer */}
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.doneBtn}
                onPress={handleCloseModalDone}
                disabled={loading}
              >
                <Text style={styles.doneBtnText}>{loading ? 'Saving...' : 'Done'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  overviewCard: {
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    gap: 10,
  },
  overviewComplete: {
    backgroundColor: '#059669',
    borderColor: '#047857',
  },
  overviewTemporary: {
    backgroundColor: '#D97706',
    borderColor: '#B45309',
  },
  overviewPending: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  overviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cyclePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  cyclePillLight: {
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  cyclePillDark: {
    backgroundColor: '#F0FDFA',
  },
  cyclePillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  overviewTitle: {
    fontSize: 19,
    fontWeight: '900',
  },
  cycleMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  cycleBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  cycleBadgeText: {
    fontSize: 12,
    fontWeight: '800',
  },
  branchText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepperHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  stepperHeaderTitle: {
    fontSize: 11.5,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: 0.6,
  },
  progressPill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  progressPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#15803D',
  },
  stepperList: {},
  stepRow: {
    flexDirection: 'row',
    gap: 12,
  },
  stepIndicatorCol: {
    alignItems: 'center',
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleDone: {
    backgroundColor: '#16A34A',
  },
  stepCirclePending: {
    backgroundColor: '#0F172A',
  },
  stepNumber: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  stepLine: {
    width: 2,
    flex: 1,
    minHeight: 24,
    marginVertical: 4,
    borderRadius: 2,
  },
  stepContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  stepStageLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  stepTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 1,
  },
  stepRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  stepStatusText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  prevSection: {
    gap: 10,
  },
  prevToggleBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  prevLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  prevIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prevTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  prevSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  prevRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  prevActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  prevList: {
    gap: 10,
  },
  prevHistoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  prevHistoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  prevHistoryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  prevHistoryIcon: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  prevHistoryTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  prevHistoryBatch: {
    fontSize: 11,
    color: '#64748B',
  },
  prevStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  prevStatusBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  prevGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  prevGridCell: {
    width: '48%',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  prevGridLabel: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '600',
  },
  prevGridValue: {
    fontSize: 10.5,
    color: '#0F172A',
    fontWeight: '700',
  },
  prevEmptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  prevEmptyText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#94A3B8',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  modalSheet: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    maxHeight: '88%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  modalBody: {
    flexShrink: 1,
  },
  modalBodyContent: {
    padding: 18,
  },
  modalSection: {
    gap: 14,
  },
  centerBadgeWrap: {
    alignItems: 'center',
    gap: 6,
  },
  stageBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  stageBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  otpBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  otpLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  otpPhoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  otpPhoneText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  otpInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  otpInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  verifyBtn: {
    backgroundColor: '#16A34A',
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
  },
  verifyBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  sendOtpBtn: {
    backgroundColor: '#F0FDFA',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  sendOtpBtnText: {
    color: '#0F766E',
    fontWeight: '700',
    fontSize: 13.5,
  },
  verifiedBanner: {
    backgroundColor: '#DCFCE7',
    paddingVertical: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  verifiedBannerText: {
    color: '#15803D',
    fontWeight: '700',
    fontSize: 13.5,
  },
  helperCenterText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
  currentStatusSub: {
    fontSize: 12.5,
    color: '#64748B',
  },
  sectionSubHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  certList: {
    gap: 8,
  },
  certCard: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  certLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  certIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  certName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  certSub: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  certStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  certStatusText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  warningBox: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 4,
  },
  warningTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  warningTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#B45309',
  },
  warningBody: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 17,
  },
  feeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  feeSectionTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#334155',
  },
  refreshLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  refreshLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F766E',
  },
  feeResultCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  feeStatusHeadline: {
    fontSize: 18,
    fontWeight: '800',
    textTransform: 'capitalize',
  },
  feeStatusSub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
  },
  promoStandCard: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  promoStandLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.6,
  },
  promoStandRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    marginTop: 6,
  },
  promoStandYear: {
    fontSize: 24,
    fontWeight: '900',
    color: '#0F172A',
  },
  promoStandSem: {
    fontSize: 17,
    fontWeight: '700',
    color: '#475569',
  },
  promoBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  promoChip: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  promoChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  promoInfoBox: {
    backgroundColor: '#F0FDFA',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
  },
  promoInfoTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0B1E36',
  },
  promoInfoBody: {
    fontSize: 12.5,
    color: '#0F766E',
    marginTop: 3,
    lineHeight: 18,
  },
  schTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
  },
  schSub: {
    fontSize: 12.5,
    color: '#64748B',
  },
  feePaidCard: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  feePaidCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feePaidTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  feePaidSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  schDoneText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  openSchBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  openSchBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  modalFooter: {
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F1F5F9',
    alignItems: 'flex-end',
  },
  doneBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 10,
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },

  // Redesigned Semester Registration Cards
  regHeroCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 22,
    padding: 20,
    marginBottom: 14,
  },
  regHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  regHeroFor: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '500',
  },
  regHeroBadge: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  regHeroBadgeText: {
    color: '#CBD5E1',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  regHeroTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 16,
  },
  regProgressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
    marginBottom: 10,
  },
  regProgressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#2DD4BF',
  },
  regHeroStepsText: {
    color: '#94A3B8',
    fontSize: 13,
  },
  regChecksCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  regChecksHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  regTealBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  regChecksTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#0B1E36',
  },
  regChecksSub: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
  },
  regCheckRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
  },
  regCheckDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  regCheckIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  regCheckIconDone: {
    backgroundColor: '#14B8A6',
  },
  regCheckIconWarn: {
    backgroundColor: '#EA580C',
  },
  regCheckExclaim: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  regCheckBody: {
    flex: 1,
  },
  regCheckTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 4,
  },
  regCheckName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#0B1E36',
  },
  regCheckPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  regCheckPillClear: {
    backgroundColor: '#E6FBF6',
  },
  regCheckPillNote: {
    backgroundColor: '#FFF7ED',
  },
  regCheckPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  regCheckStatus: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1E293B',
    marginBottom: 4,
  },
  regCheckAction: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0F766E',
  },
});

export default StudentSemesterRegistrationView;
