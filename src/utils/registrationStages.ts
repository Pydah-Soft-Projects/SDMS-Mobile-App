/**
 * Mobile port of web's registrationCycle, registrationBranchYear, certificateConfig,
 * scholarshipConfig, and registrationStages logic so mobile Semester Registration
 * computes the exact same 5 stages, badges, and certificates list as web.
 */

export const REGISTRATION_EMPTY_DISPLAY = '—';
export const FEE_COMPLETE_STATUSES = ['no due', 'no_due', 'permitted', 'completed', 'nodue'];
export const SCHOLARSHIP_ELIGIBLE_OPTIONS = [
  'eligible',
  'not_eligible',
  'rejected',
  'pending',
  'not_applied',
];
export const SCHOLARSHIP_INELIGIBLE_QUOTA_CODES = ['MANG', 'MQ', 'SPOT', 'LSPOT'];
export const SCHOLARSHIP_SEMESTER_WISE_CUTOFF_START_YEAR = 2026;
export const LATERAL_ENTRY_QUOTA_CODES = ['LATER', 'LSPOT'];

export const PARTIAL_COURSE_BRANCHES: Record<
  string,
  { branchTotalYears: number; courseTotalYears: number }
> = {
  'Pharm D PB': { branchTotalYears: 3, courseTotalYears: 6 },
};

const toStageNumber = (value: any, fallback = 1): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const hasCycleStamp = (yearField: any, semField: any): boolean =>
  yearField !== undefined &&
  yearField !== null &&
  String(yearField).trim() !== '' &&
  semField !== undefined &&
  semField !== null &&
  String(semField).trim() !== '';

export const isStudentMobileVerifiedForCycle = (
  studentData: any,
  currentYear: any,
  currentSemester: any
): boolean => {
  const year = toStageNumber(currentYear);
  const sem = toStageNumber(currentSemester);
  return (
    studentData?.is_student_mobile_verified === true &&
    hasCycleStamp(studentData.mobile_verified_year, studentData.mobile_verified_semester) &&
    toStageNumber(studentData.mobile_verified_year) === year &&
    toStageNumber(studentData.mobile_verified_semester) === sem
  );
};

export const isParentMobileVerifiedForCycle = (
  studentData: any,
  currentYear: any,
  currentSemester: any
): boolean => {
  const year = toStageNumber(currentYear);
  const sem = toStageNumber(currentSemester);
  return (
    studentData?.is_parent_mobile_verified === true &&
    hasCycleStamp(studentData.parent_verified_year, studentData.parent_verified_semester) &&
    toStageNumber(studentData.parent_verified_year) === year &&
    toStageNumber(studentData.parent_verified_semester) === sem
  );
};

export const isVerificationCompleteForCycle = (
  studentData: any,
  currentYear: any,
  currentSemester: any
): boolean =>
  isStudentMobileVerifiedForCycle(studentData, currentYear, currentSemester) &&
  isParentMobileVerifiedForCycle(studentData, currentYear, currentSemester);

export const isCertificatesStatusComplete = (status: any): boolean => {
  const normalized = String(status || '').trim().toLowerCase();
  if (!normalized) return false;
  if (normalized === 'completed') return true;
  if (
    normalized.includes('not verified') ||
    normalized === 'unverified' ||
    normalized.includes('unverified')
  ) {
    return false;
  }
  return normalized.includes('verified');
};

export const isCertificatesStatusTemporary = (status: any): boolean =>
  String(status || '').trim().toLowerCase().includes('temporary');

export const parseStudentDataField = (student: any): Record<string, any> => {
  if (!student) return {};
  const raw = student.student_data;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
};

export const normalizeStudTypeCode = (value: any): string => {
  const code = String(value || '').trim().toUpperCase();
  return code === 'MQ' ? 'MANG' : code;
};

export const isLateralEntryQuota = (studType: any): boolean =>
  LATERAL_ENTRY_QUOTA_CODES.includes(normalizeStudTypeCode(studType));

export const resolveScholarshipStartYear = (studType: any): number =>
  isLateralEntryQuota(studType) ? 2 : 1;

export const isScholarshipIneligibleQuota = (studType: any): boolean =>
  SCHOLARSHIP_INELIGIBLE_QUOTA_CODES.includes(normalizeStudTypeCode(studType));

export const resolveRegistrationBranchYear = (branchName: any, currentYear: any): number => {
  const meta = PARTIAL_COURSE_BRANCHES[String(branchName || '')];
  const year = Math.max(1, Number(currentYear) || 1);
  if (!meta) return year;

  if (year > meta.branchTotalYears) {
    const offset = meta.courseTotalYears - meta.branchTotalYears;
    return Math.max(1, Math.min(meta.branchTotalYears, year - offset));
  }
  return Math.min(year, meta.branchTotalYears);
};

export const resolveOptionalStagesFromConfig = (
  stageConfig: Record<string, any> | null,
  branchCode: any,
  currentYear: any
): string[] => {
  if (!stageConfig || !branchCode) return [];
  const configYear = resolveRegistrationBranchYear(branchCode, currentYear);
  const key = `${String(branchCode).trim()}::${String(configYear)}`;
  return stageConfig[key]?.optionalStages || [];
};

export const extractBatchStartYear = (batch: any): number | null => {
  if (!batch) return null;
  const batchText = String(batch).trim();
  if (!batchText) return null;

  const fullYearMatch = batchText.match(/^(\d{4})/);
  if (fullYearMatch) return Number(fullYearMatch[1]);

  const shortYearMatch = batchText.match(/^(\d{2})/);
  if (shortYearMatch) {
    const shortYear = Number(shortYearMatch[1]);
    return shortYear <= 50 ? 2000 + shortYear : 1900 + shortYear;
  }
  return null;
};

export const getAcademicYearStartYear = (batch: any, studentYear: any): number | null => {
  const batchStart = extractBatchStartYear(batch);
  const yearIndex = Math.max(1, Number(studentYear) || 1);
  if (!batchStart) return null;
  return batchStart + yearIndex - 1;
};

export const usesSemesterWiseScholarshipStatus = (batch: any, studentYear: any): boolean => {
  const startYear = getAcademicYearStartYear(batch, studentYear);
  return startYear != null && startYear >= SCHOLARSHIP_SEMESTER_WISE_CUTOFF_START_YEAR;
};

export const normalizeScholarshipStatusValue = (status: any): string => {
  const raw = String(status ?? '').trim().toLowerCase();
  if (!raw || raw === 'null' || raw === 'undefined') return '';
  if (raw === 'not eligible' || raw === 'not-eligible') return 'not_eligible';
  if (raw === 'not applied' || raw === 'not-applied') return 'not_applied';
  if (SCHOLARSHIP_ELIGIBLE_OPTIONS.includes(raw)) return raw;
  if (raw.includes('eligible') && !raw.includes('not')) return 'eligible';
  return '';
};

export const formatScholarshipStatusDisplay = (status: any): string => {
  const normalized = normalizeScholarshipStatusValue(status);
  if (!normalized) return '—';
  if (normalized === 'not_eligible') return 'Not eligible';
  if (normalized === 'rejected') return 'Rejected';
  if (normalized === 'not_applied') return 'Not applied';
  if (normalized === 'eligible') return 'Eligible';
  if (normalized === 'pending') return 'Pending';
  return normalized;
};

export const isScholarshipStatusFinal = (status: any): boolean => {
  const normalized = String(status || '').trim().toLowerCase();
  return (
    normalized === 'eligible' ||
    normalized === 'not_eligible' ||
    normalized === 'rejected' ||
    normalized === 'not_applied'
  );
};

export const isConvScholarshipQuota = (student: any): boolean => {
  const code = normalizeStudTypeCode(student?.stud_type || student?.StudType);
  return code === 'CONV' || code === 'CQ';
};

const isScholarshipSemesterRegistrationComplete = (
  eligible: any,
  feePaid: any,
  studType: any
): boolean => {
  if (!isScholarshipStatusFinal(eligible)) return false;
  const isConv = isConvScholarshipQuota({ stud_type: studType });
  const normalized = String(eligible || '').trim().toLowerCase();
  if (isConv && normalized !== 'eligible') {
    return feePaid === true || feePaid === 1;
  }
  return true;
};

const getScholarshipSemestersForYear = (scholarshipMeta: any, studentYear: any): number => {
  const year = Math.max(1, Number(studentYear) || 1);
  const structure = scholarshipMeta?.academicStructure;
  if (structure?.years && Array.isArray(structure.years)) {
    const yearConfig = structure.years.find((entry: any) => Number(entry.yearNumber) === year);
    if (yearConfig?.semesters?.length) return yearConfig.semesters.length;
  }
  const config = scholarshipMeta?.yearSemesterConfig;
  if (Array.isArray(config)) {
    const entry = config.find((item: any) => Number(item.year) === year);
    if (entry && Number(entry.semesters) > 0) return Number(entry.semesters);
  }
  return Math.max(1, Number(scholarshipMeta?.semestersPerYear) || 2);
};

const isPriorYearScholarshipYearComplete = (
  yearData: any,
  studType: any,
  semestersPerYear = 2
): boolean => {
  if (!yearData) return false;
  const semesters = Array.isArray(yearData.semesters) ? yearData.semesters : [];
  const semCount = Math.max(1, Number(semestersPerYear) || 2);

  if (!semesters.length) {
    return isScholarshipSemesterRegistrationComplete(yearData.eligible, null, studType);
  }

  for (let sem = 1; sem <= semCount; sem += 1) {
    const semesterRow = semesters.find((entry: any) => Number(entry.student_semester) === sem);
    if (!semesterRow) return false;
    const feePaid = semesterRow.fee_paid === true || semesterRow.fee_paid === 1;
    if (!isScholarshipSemesterRegistrationComplete(semesterRow.eligible, feePaid, studType)) {
      return false;
    }
  }
  return true;
};

const isPriorScholarshipYearCompleteForRegistration = (
  yearData: any,
  student: any,
  studentYear: any,
  semestersPerYear = 2
): boolean => {
  const year = Math.max(1, Number(studentYear) || 1);
  const batch = student?.batch || student?.Batch;
  const studType = student?.stud_type || student?.StudType;
  const currentProgramYear = resolveRegistrationBranchYear(student?.branch, student?.current_year);
  const tableOnlyRegistration = usesSemesterWiseScholarshipStatus(batch, currentProgramYear);

  if (usesSemesterWiseScholarshipStatus(batch, year) || tableOnlyRegistration) {
    return isPriorYearScholarshipYearComplete(yearData, studType, semestersPerYear);
  }

  const eligible =
    normalizeScholarshipStatusValue(yearData?.eligible) ||
    (year === 1 ? normalizeScholarshipStatusValue(student?.scholar_status) : '');
  const feePaid = yearData?.fee_paid === true || yearData?.fee_paid === 1 ? true : null;
  return isScholarshipSemesterRegistrationComplete(eligible, feePaid, studType);
};

const findFirstIncompletePriorScholarshipYear = (
  scholarshipData: any,
  student: any,
  stageConfig: Record<string, any> | null = null
): number | null => {
  const branchProgramYear = resolveRegistrationBranchYear(
    student?.branch || scholarshipData?.student?.branch,
    student?.current_year
  );
  const batch = student?.batch || scholarshipData?.student?.batch;
  if (!usesSemesterWiseScholarshipStatus(batch, branchProgramYear)) return null;
  if (branchProgramYear <= 1) return null;

  const startYear = resolveScholarshipStartYear(
    student?.stud_type || student?.StudType || scholarshipData?.student?.stud_type
  );

  const years = scholarshipData?.years || [];
  for (let year = startYear; year < branchProgramYear; year += 1) {
    const optionalStages = resolveOptionalStagesFromConfig(
      stageConfig,
      student?.branch || scholarshipData?.student?.branch,
      year
    );
    if (Array.isArray(optionalStages) && optionalStages.includes('scholarship')) continue;

    const yearData = years.find((entry: any) => Number(entry.student_year) === year);
    const semestersForYear = getScholarshipSemestersForYear(scholarshipData, year);
    if (!isPriorScholarshipYearCompleteForRegistration(yearData, student, year, semestersForYear)) {
      return year;
    }
  }
  return null;
};

const getScholarshipStatusForSemester = (
  scholarshipData: any,
  studentYear: any,
  studentSemester: any
): string => {
  const year = Number(studentYear) || 1;
  const semester = Number(studentSemester) || 1;
  const yearData = scholarshipData?.years?.find((entry: any) => Number(entry.student_year) === year);
  const semesterData = yearData?.semesters?.find(
    (entry: any) => Number(entry.student_semester) === semester
  );
  return normalizeScholarshipStatusValue(semesterData?.eligible ?? yearData?.eligible);
};

const getScholarshipStatusForYear = (
  scholarshipData: any,
  studentYear: any,
  studentSemester: any = null
): string => {
  if (studentSemester != null) {
    return getScholarshipStatusForSemester(scholarshipData, studentYear, studentSemester);
  }
  const year = Number(studentYear) || 1;
  const yearData = scholarshipData?.years?.find((entry: any) => Number(entry.student_year) === year);
  return normalizeScholarshipStatusValue(yearData?.eligible);
};

const getCurrentScholarshipStatus = (scholarshipData: any, student: any): string => {
  const fromCurrentYearEligible = normalizeScholarshipStatusValue(
    scholarshipData?.currentYearEligible
  );
  if (fromCurrentYearEligible) return fromCurrentYearEligible;

  const currentYear = Number(student?.current_year) || 1;
  const currentSemester =
    Number(
      student?.current_semester ||
        scholarshipData?.currentSemester ||
        scholarshipData?.student?.current_semester
    ) || 1;

  const isSemesterWise = usesSemesterWiseScholarshipStatus(
    student?.batch || scholarshipData?.student?.batch,
    currentYear
  );

  const fromTable =
    getScholarshipStatusForSemester(scholarshipData, currentYear, currentSemester) ||
    getScholarshipStatusForYear(scholarshipData, currentYear);
  if (fromTable) return fromTable;

  if (isSemesterWise) return '';

  return normalizeScholarshipStatusValue(
    student?.scholar_status || scholarshipData?.student?.scholar_status
  );
};

export const resolveRegistrationScholarshipDisplay = (
  scholarshipData: any,
  student: any,
  optionalStages: string[] = [],
  stageConfig: Record<string, any> | null = null
) => {
  const branchProgramYear = resolveRegistrationBranchYear(
    student?.branch || scholarshipData?.student?.branch,
    student?.current_year
  );
  const fullyOptional = Array.isArray(optionalStages) && optionalStages.includes('scholarship');
  const checkYear = fullyOptional ? null : Math.max(1, Number(branchProgramYear) || 1);
  const studType = student?.stud_type || student?.StudType || scholarshipData?.student?.stud_type;
  const semestersPerYear = scholarshipData?.semestersPerYear || 2;
  const batch = student?.batch || scholarshipData?.student?.batch;

  if (fullyOptional) {
    return {
      eligible: '',
      feePaid: null as boolean | null,
      checkYear: null as number | null,
      fullyOptional: true,
      satisfied: true,
      displayLabel: null as string | null,
      pendingPriorYear: false,
    };
  }

  if (isScholarshipIneligibleQuota(studType) || scholarshipData?.scholarshipQuotaLocked) {
    return {
      eligible: 'not_eligible',
      feePaid: null,
      checkYear,
      fullyOptional: false,
      satisfied: true,
      displayLabel: null,
      pendingPriorYear: false,
    };
  }

  const incompletePriorYear = findFirstIncompletePriorScholarshipYear(
    scholarshipData,
    student,
    stageConfig
  );
  if (incompletePriorYear != null) {
    return {
      eligible: 'pending',
      feePaid: null,
      checkYear: incompletePriorYear,
      fullyOptional: false,
      satisfied: false,
      displayLabel: `Year ${incompletePriorYear}`,
      pendingPriorYear: true,
    };
  }

  const yearData = scholarshipData?.years?.find(
    (entry: any) => Number(entry.student_year) === Number(checkYear)
  );

  if (!usesSemesterWiseScholarshipStatus(batch, checkYear)) {
    const eligible = getCurrentScholarshipStatus(scholarshipData, student);
    const satisfied = isScholarshipStatusFinal(eligible);
    return {
      eligible,
      feePaid: null,
      checkYear,
      fullyOptional: false,
      satisfied,
      displayLabel: null,
      pendingPriorYear: false,
    };
  }

  const checkSemester = Math.max(
    1,
    Number(
      student?.current_semester ||
        scholarshipData?.currentSemester ||
        scholarshipData?.student?.current_semester
    ) || 1
  );
  const semesterRow = yearData?.semesters?.find(
    (entry: any) => Number(entry.student_semester) === checkSemester
  );
  const eligible =
    normalizeScholarshipStatusValue(semesterRow?.eligible) ||
    normalizeScholarshipStatusValue(yearData?.eligible) ||
    '';
  const feePaid = semesterRow?.fee_paid === true || semesterRow?.fee_paid === 1 ? true : null;
  const satisfied = isScholarshipSemesterRegistrationComplete(
    eligible,
    feePaid || scholarshipData?.currentSemesterFeePaid === true,
    studType
  );

  return {
    eligible,
    feePaid,
    checkYear,
    fullyOptional: false,
    satisfied,
    displayLabel: null,
    pendingPriorYear: false,
    semestersPerYear,
  };
};

const getStageBadgeDisplay = (completed: boolean, rawText?: string): string =>
  completed ? 'Completed' : formatScholarshipStatusDisplay(rawText);

export const formatRegistrationOverallLabel = (overallStatus: string): string => {
  if (overallStatus === 'completed') return 'Completed';
  if (overallStatus === 'Temporary') return 'Temporary';
  return 'Pending';
};

export interface StageDisplayInfo {
  completed: boolean;
  optional: boolean;
  display: string;
  rawStatus?: string;
  checkYear?: number | null;
  displayLabel?: string | null;
}

export interface RegistrationStagesResult {
  verification: StageDisplayInfo;
  certificates: StageDisplayInfo;
  fee: StageDisplayInfo;
  promotion: StageDisplayInfo;
  scholarship: StageDisplayInfo;
  certStatus: string;
  feeStatus: string;
  scholarStatus: string;
  overallStatus: 'completed' | 'Temporary' | 'pending';
  overallLabel: string;
  studentData: Record<string, any>;
}

export const computeRegistrationStageDisplays = (
  student: any,
  scholarshipData: any,
  optionalStages: string[] = [],
  stageConfig: Record<string, any> | null = null
): RegistrationStagesResult => {
  const optSet = new Set(Array.isArray(optionalStages) ? optionalStages : []);

  if (!student) {
    return {
      verification: { completed: false, optional: false, display: REGISTRATION_EMPTY_DISPLAY },
      certificates: { completed: false, optional: false, display: REGISTRATION_EMPTY_DISPLAY, rawStatus: '' },
      fee: { completed: false, optional: false, display: REGISTRATION_EMPTY_DISPLAY, rawStatus: '' },
      promotion: { completed: false, optional: false, display: REGISTRATION_EMPTY_DISPLAY },
      scholarship: { completed: false, optional: false, display: REGISTRATION_EMPTY_DISPLAY, rawStatus: '' },
      certStatus: '',
      feeStatus: '',
      scholarStatus: '',
      overallStatus: 'pending',
      overallLabel: 'Pending',
      studentData: {},
    };
  }

  const studentData = parseStudentDataField(student);
  const currentYear = student?.current_year || studentData.current_year;
  const currentSemester = student?.current_semester || studentData.current_semester;

  const isVerificationComplete = isVerificationCompleteForCycle(
    studentData,
    currentYear,
    currentSemester
  );

  const certStatus = String(
    student?.certificates_status || studentData.certificates_status || ''
  ).toLowerCase();
  const isCertComplete = isCertificatesStatusComplete(certStatus);
  const isCertTemporary = isCertificatesStatusTemporary(certStatus);

  const feeStatus = String(student?.fee_status || studentData.fee_status || '').toLowerCase();
  const isFeeComplete = FEE_COMPLETE_STATUSES.some((s) => feeStatus.includes(s));

  const isPromotionComplete = true;

  const mergedStudent = { ...student, ...studentData };
  const scholarshipCtx = resolveRegistrationScholarshipDisplay(
    scholarshipData,
    mergedStudent,
    optionalStages,
    stageConfig
  );
  const scholarStatus = scholarshipCtx.eligible;
  const isScholarshipComplete = scholarshipCtx.satisfied;
  const isScholarshipOptional = optSet.has('scholarship');
  const scholarSatisfiedForCompleted = isScholarshipOptional || isScholarshipComplete;

  const branchProgramYearForTemp = resolveRegistrationBranchYear(student?.branch, currentYear);
  const is2026Plus = usesSemesterWiseScholarshipStatus(
    student?.batch || studentData.batch || studentData.Batch,
    branchProgramYearForTemp
  );
  const pendingPriorYear = scholarshipCtx?.pendingPriorYear === true;
  const scholarshipIncompleteForTemp =
    is2026Plus && !isScholarshipOptional && !isScholarshipComplete && !pendingPriorYear;

  const verifSatisfied = isVerificationComplete || optSet.has('verification');
  const certSatisfied = isCertComplete || optSet.has('certificates');
  const feeSatisfied = isFeeComplete || optSet.has('fee');
  const promotionSatisfied = isPromotionComplete || optSet.has('promotion');
  const certTemporarySatisfied = isCertTemporary || isCertComplete || optSet.has('certificates');
  const scholarTempEligible = scholarSatisfiedForCompleted || scholarshipIncompleteForTemp;

  let overallStatus: 'completed' | 'Temporary' | 'pending' = 'pending';
  const baseStagesReady = verifSatisfied && feeSatisfied && promotionSatisfied;
  if (baseStagesReady && certSatisfied && scholarSatisfiedForCompleted) {
    overallStatus = 'completed';
  } else if (
    baseStagesReady &&
    certTemporarySatisfied &&
    scholarTempEligible &&
    !(certSatisfied && scholarSatisfiedForCompleted)
  ) {
    overallStatus = 'Temporary';
  }

  return {
    verification: {
      completed: isVerificationComplete,
      optional: optSet.has('verification'),
      display: getStageBadgeDisplay(isVerificationComplete || optSet.has('verification')),
    },
    certificates: {
      completed: isCertComplete,
      optional: optSet.has('certificates'),
      display: getStageBadgeDisplay(isCertComplete || optSet.has('certificates'), certStatus),
      rawStatus: certStatus,
    },
    fee: {
      completed: isFeeComplete,
      optional: optSet.has('fee'),
      display: getStageBadgeDisplay(isFeeComplete || optSet.has('fee'), feeStatus),
      rawStatus: feeStatus,
    },
    promotion: {
      completed: isPromotionComplete,
      optional: optSet.has('promotion'),
      display: getStageBadgeDisplay(
        isPromotionComplete || optSet.has('promotion'),
        isPromotionComplete ? 'Completed' : REGISTRATION_EMPTY_DISPLAY
      ),
    },
    scholarship: {
      completed: isScholarshipComplete,
      optional: isScholarshipOptional,
      display:
        isScholarshipOptional && !isScholarshipComplete
          ? REGISTRATION_EMPTY_DISPLAY
          : getStageBadgeDisplay(
              isScholarshipComplete,
              isScholarshipComplete ? scholarStatus : scholarStatus || 'pending'
            ),
      rawStatus: scholarStatus,
      checkYear: scholarshipCtx.checkYear,
      displayLabel: scholarshipCtx.displayLabel,
    },
    certStatus,
    feeStatus,
    scholarStatus,
    overallStatus,
    overallLabel: formatRegistrationOverallLabel(overallStatus),
    studentData,
  };
};

// Certificate Config (aligned with web certificateConfig.js)
export const certificateConfig = {
  diploma: [
    { id: '10th_tc', name: '10th TC (Transfer Certificate)', required: true },
    { id: '10th_study', name: '10th Study Certificate', required: true },
    { id: '10th_cert', name: '10th Certificate', required: true },
  ],
  ug: [
    { id: 'inter_diploma_study', name: '10th/Inter/ Diploma Study Certificate', required: true },
    { id: 'inter_diploma_tc', name: 'Inter/Diploma TC (Transfer Certificate)', required: true },
    { id: 'inter_diploma_cert', name: 'Inter/Diploma certificate', required: true },
    { id: '10th_original', name: '10 Original Certificate', required: true },
  ],
  pg: [
    { id: 'ug_study', name: 'UG Study Certificate', required: false },
    { id: 'ug_tc', name: 'UG TC (Transfer Certificate)', required: true },
    { id: 'ug_cert', name: 'UG (Certificate)', required: true },
    { id: 'ug_cmm', name: 'UG CMM (Consolidated Marks Memo)', required: true },
    { id: '10th_original', name: '10 original Certificate', required: true },
    { id: 'inter_diploma_original', name: 'Inter/Diploma Original Certificate', required: true },
  ],
};

export const getCourseType = (course: any): 'Diploma' | 'PG' | 'UG' | null => {
  if (typeof course === 'object' && course !== null && course.level) {
    const levelStr = String(course.level).toLowerCase();
    if (levelStr === 'diploma') return 'Diploma';
    if (levelStr === 'pg') return 'PG';
    return 'UG';
  }
  if (typeof course === 'string') {
    const s = course.toLowerCase();
    if (s === 'diploma') return 'Diploma';
    if (s === 'pg') return 'PG';
    if (s === 'ug') return 'UG';
  }
  const courseStr = typeof course === 'string' ? course : course?.name || '';
  if (!courseStr) return null;
  const courseName = courseStr.toLowerCase();
  if (courseName.includes('diploma')) return 'Diploma';
  if (
    courseName.includes('pg') ||
    courseName.includes('post graduate') ||
    courseName.includes('m.tech') ||
    courseName.includes('mtech') ||
    courseName.includes('mba') ||
    courseName.includes('mca') ||
    courseName.includes('msc') ||
    courseName.includes('m sc') ||
    courseName.includes('aqua') ||
    courseName.includes('m.pharma') ||
    courseName.includes('m pharma') ||
    (courseName.includes('pharma') && (courseName.includes('m') || courseName.startsWith('pharma')))
  ) {
    return 'PG';
  }
  return 'UG';
};

export const getCertificatesForCourse = (courseType: string | null) => {
  const type = courseType?.toLowerCase();
  if (type === 'diploma') {
    return certificateConfig.diploma.map((c) => ({ key: c.id, label: c.name, name: c.name }));
  }
  if (type === 'ug') {
    return certificateConfig.ug.map((c) => ({ key: c.id, label: c.name, name: c.name }));
  }
  if (type === 'pg') {
    return certificateConfig.pg.map((c) => ({ key: c.id, label: c.name, name: c.name }));
  }
  return [];
};

export const normalizeCertificateValue = (rawVal: any): string | null => {
  if (rawVal === null || rawVal === undefined) return null;
  if (typeof rawVal === 'boolean') return rawVal ? 'Yes' : 'No';
  if (typeof rawVal === 'number') return rawVal > 0 ? 'Yes' : 'No';

  let str = '';
  if (typeof rawVal === 'object') {
    const status = String(rawVal.status || '').trim().toLowerCase();
    if (status === 'pending') return 'No';
    if (rawVal.option) str = String(rawVal.option);
    else if (rawVal.value) str = String(rawVal.value);
    else if (rawVal.status) str = String(rawVal.status);
    else str = JSON.stringify(rawVal);
  } else {
    str = String(rawVal);
  }

  const cleaned = str.split(/[\u0001\x01]/)[0].trim();
  const lower = cleaned.toLowerCase();

  if (
    !lower ||
    lower === 'no' ||
    lower === 'pending' ||
    lower === 'unverified' ||
    lower === 'false' ||
    lower === '0' ||
    lower === 'none' ||
    lower === 'n/a'
  ) {
    return 'No';
  }
  if (lower === 'memo' || lower.includes('memo')) return 'Memo';
  if (lower === 'original' || lower.includes('original')) return 'Original';
  if (lower === 'temporary' || lower.includes('temporary')) return 'Temporary';
  if (lower === 'pc') return 'PC';
  if (lower === 'od') return 'OD';
  if (lower === 'originals returned' || lower === 'original returned' || lower === 'returned') {
    return 'Original Returned';
  }
  if (lower === 'not required') return 'Not Required';
  if (
    lower === 'yes' ||
    lower === 'submitted' ||
    lower === 'received' ||
    lower === 'verified' ||
    lower === 'true'
  ) {
    return 'Yes';
  }

  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
};
