// User and Auth Types
export type UserRole = 'student' | 'staff' | 'admin' | 'parent';

export interface StudentUser {
  id?: number;
  admission_number: string;
  pin_no?: string;
  rollNumber?: string;
  name: string;
  username: string;
  email?: string;
  phone?: string;
  batch?: string;
  college?: string;
  college_name?: string;
  college_id?: number;
  course?: string;
  course_name?: string;
  course_id?: number;
  course_level?: string;
  branch?: string;
  branch_name?: string;
  branch_id?: number;
  current_year?: number | string;
  current_semester?: number | string;
  section?: string;
  student_photo?: string;
  avatarUrl?: string;
  registration_status?: string;
  quota?: string;
  caste?: string;
  gender?: string;
  dob?: string;
  parent_phone?: string;
  role: 'student';
}

export interface StaffUser {
  id: number;
  username: string;
  email: string;
  name?: string;
  role: string;
  modules?: string[];
  permissions?: Record<string, any>;
  collegeId?: number;
  courseId?: number;
  branchId?: number;
}

export interface ParentUser {
  id: number | string;
  studentId: number | string;
  role: 'parent';
  admission_number: string;
  student_name: string;
  name?: string;
  parent_mobile: string;
  student_photo?: string;
  avatarUrl?: string;
  college?: string;
  college_name?: string;
  course?: string;
  course_name?: string;
  branch?: string;
  branch_name?: string;
  current_year?: number | string;
  current_semester?: number | string;
  [key: string]: any;
}

export type AnyUser = StudentUser | StaffUser | ParentUser;

export interface AuthSession {
  token: string;
  userType: UserRole;
  user: StudentUser | StaffUser | ParentUser;
}

// Attendance Types from SDMS /api/attendance/student
export interface AttendanceTotals {
  percentage?: number;
  present: number;
  absent: number;
  workingDays: number;
  holidays?: number;
  pending?: number;
  unmarked?: number;
}

export interface AttendanceSeriesItem {
  date: string;
  status: 'Present' | 'Absent' | 'Holiday' | 'Weekend' | 'Pending' | 'present' | 'absent' | 'holiday' | 'pending' | 'unmarked';
  isHoliday?: boolean;
  holidayReason?: string;
  holiday?: { title?: string; localName?: string; name?: string } | null;
}

export interface PeriodHourItem {
  id: string | number;
  periodNumber: number;
  slotLabel?: string;
  subjectCode?: string;
  subjectName?: string;
  facultyName?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  roomLabel?: string | null;
  status: 'present' | 'absent' | 'pending';
  remarks?: string | null;
}

export interface PeriodDayRecord {
  date: string;
  dayStatus: 'present' | 'absent' | 'pending' | 'holiday';
  totalHours: number;
  presentCount: number;
  absentCount: number;
  pendingCount: number;
  isHoliday?: boolean;
  holidayReason?: string | null;
  hours: PeriodHourItem[];
}

export interface StudentAttendanceData {
  student: {
    id: number;
    name: string;
    pin: string;
    batch?: string;
  };
  weekly?: {
    totals: AttendanceTotals;
    series: AttendanceSeriesItem[];
  };
  monthly?: {
    totals: AttendanceTotals;
    series: AttendanceSeriesItem[];
  };
  semester?: {
    startDate?: string;
    endDate?: string;
    totals: AttendanceTotals;
    series?: AttendanceSeriesItem[];
  };
  daily?: {
    records?: Array<{
      date: string;
      total?: number;
      present: number;
      absent: number;
      notPosted?: number;
      percentage?: number;
      dayStatus?: string;
      sessions?: any[];
    }>;
    totals?: any;
  };
  periodWise?: {
    requiredHoursForPresent?: number;
    records?: PeriodDayRecord[];
    weekly?: { startDate?: string; endDate?: string; totals: AttendanceTotals };
    monthly?: { startDate?: string; endDate?: string; totals: AttendanceTotals };
    semester?: { startDate?: string; endDate?: string; totals: AttendanceTotals };
  };
}

// Fee Types from SDMS /api/fees/students/:admissionNumber/details
export interface TermBalanceItem {
  termNumber: number;
  percentage: number;
  termTarget: number;
  declarationShare?: number;
  paidShare?: number;
  applicationShare?: number;
  balance: number;
  dueDate?: string | null;
  isActiveTerm?: boolean;
}

export interface FeeSummary {
  totalFee: number;
  paidFee: number;
  dueFee: number;
  activeDue?: number;
  previousDue?: number;
  termDues?: number[];
  termDueDates?: (string | null)[];
  asOnDate?: string;
  dueDate?: string;
  scholarship?: number;
  scholarshipStatus?: string;
  scholarshipExemptedAmount?: number;
  concession?: number;
}

export interface FeeHeaderItem {
  id: number;
  name: string;
  amount: number;
  paidAmount?: number;
  dueAmount?: number;
  year?: number;
}

export interface FeeTransaction {
  id: string | number;
  receiptNumber: string;
  amount: number;
  date: string;
  paymentMode: string;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  semester?: number;
}

export interface StudentFeeDetails {
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  dueDate?: string;
  feeHeaders: FeeHeaderItem[];
  transactions: FeeTransaction[];
}

// Announcement Type from SDMS /api/announcements/student
export interface AnnouncementAchievementStudent {
  id?: number | string;
  student_name: string;
  branch?: string;
  year_sem?: string;
  roll_no?: string;
  student_photo?: string;
}

export interface AnnouncementAchievementData {
  id?: number | string;
  hackathon_name?: string;
  rank_title?: string;
  topper_prize?: string;
  student_name?: string;
  branch?: string;
  year_sem?: string;
  roll_no?: string;
  student_photo?: string;
  students?: AnnouncementAchievementStudent[];
}

export interface Announcement {
  id: number;
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  createdAt: string;
  category?: string;
  announcement_type?: string;
  achievement_data?: AnnouncementAchievementData;
  imageUrl?: string;
  attachmentUrl?: string;
}
