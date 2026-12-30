import api from '../config/api';
import logger from '../utils/logger';
import { StudentUser, StaffUser, ParentUser, UserRole } from '../types';

export interface StudentLoginPayload {
  rollNumber?: string;
  username?: string;
  email?: string;
  password?: string;
  loginIdentifier?: string;
}

export interface StaffLoginPayload {
  username?: string;
  email?: string;
  password?: string;
}

export interface LoginResponse {
  success: boolean;
  token: string;
  userType: UserRole;
  user: StudentUser | StaffUser | ParentUser;
  message?: string;
}

export interface ParentOtpSendResponse {
  success: boolean;
  message?: string;
  studentCount?: number;
  debugOtp?: string;
  otp?: string;
}

export interface ParentVerifyResponse {
  success: boolean;
  message?: string;
  requiresSelection?: boolean;
  token?: string;
  user?: ParentUser;
  selectionToken?: string;
  students?: any[];
}

export interface CollegeLookupResult {
  college: string;
  collegeCode?: string;
}

export interface ForgotPasswordVerifyResult {
  studentName: string;
  pinNumber: string;
  maskedPhone: string;
}

export interface ForgotPasswordSendResult {
  success: boolean;
  message?: string;
  attemptsRemaining?: number;
  retryAfterMs?: number;
  data?: any;
}

export interface ForgotPasswordRateLimitState {
  attemptsRemaining: number | null;
  retryUntil: number | null;
}

let trackedForgotIdentity = '';
let trackedAttemptsRemaining: number | null = null;
let trackedRetryUntil: number | null = null;

export const getForgotPasswordIdentityKey = (pinNumber: string): string => {
  const clean = String(pinNumber || '').trim().toLowerCase();
  return clean ? `pin:${clean}` : '';
};

export const getForgotPasswordRateLimit = (pinNumber: string): ForgotPasswordRateLimitState => {
  const key = getForgotPasswordIdentityKey(pinNumber);
  if (!key || key !== trackedForgotIdentity) {
    return { attemptsRemaining: null, retryUntil: null };
  }
  return {
    attemptsRemaining: trackedAttemptsRemaining,
    retryUntil: trackedRetryUntil,
  };
};

export const recordForgotPasswordRateLimit = (
  pinNumber: string,
  payload?: { attemptsRemaining?: unknown; retryAfterMs?: unknown } | null
): ForgotPasswordRateLimitState => {
  const key = getForgotPasswordIdentityKey(pinNumber);
  if (!key || !payload) {
    return getForgotPasswordRateLimit(pinNumber);
  }

  const hasAttempts = Number.isInteger(payload.attemptsRemaining);
  const retryAfterMs = Number(payload.retryAfterMs);
  const hasRetry = Number.isFinite(retryAfterMs) && retryAfterMs > 0;

  if (hasAttempts) {
    trackedForgotIdentity = key;
    trackedAttemptsRemaining = Number(payload.attemptsRemaining);
  }

  if (hasRetry) {
    trackedForgotIdentity = key;
    trackedRetryUntil = Date.now() + retryAfterMs;
  } else if (hasAttempts) {
    trackedRetryUntil = null;
  }

  return getForgotPasswordRateLimit(pinNumber);
};

export const maskPhoneNumber = (rawPhone?: string | null): string => {
  const clean = String(rawPhone || '').trim();
  if (!clean) return 'Not available';
  // Normalize existing masked strings (e.g. ******9992 or XXXXXX9992) to lowercase x
  if (/[*xX]/.test(clean) && /\d{2,4}$/.test(clean)) {
    return clean.replace(/[*X]/g, 'x');
  }
  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 10) {
    const last10 = digits.slice(-10);
    return `${'x'.repeat(6)}${last10.slice(-4)}`;
  }
  if (digits.length > 4) {
    return `${'x'.repeat(digits.length - 4)}${digits.slice(-4)}`;
  }
  if (clean.length <= 4) return 'x'.repeat(clean.length);
  return `${'x'.repeat(clean.length - 4)}${clean.slice(-4)}`;
};

export const getReadableAuthErrorMessage = (err: any, fallback: string): string => {
  const serverMsg = err?.response?.data?.message || err?.response?.data?.error;
  if (serverMsg) return String(serverMsg);

  const isNetworkFailure =
    (Boolean(err?.isAxiosError) && !err?.response) ||
    err?.code === 'ERR_NETWORK' ||
    err?.code === 'ECONNABORTED' ||
    /^network error$/i.test(String(err?.message || '').trim());

  if (isNetworkFailure) {
    return 'Unable to connect to the server. Please check your internet connection and try again.';
  }

  return err?.message ? String(err.message) : fallback;
};

const isMissingRouteError = (err: any): boolean => {
  const status = err?.response?.status;
  if (status === 405) return true;
  if (status !== 404) return false;

  const data = err?.response?.data;
  if (typeof data === 'string') {
    return (
      /cannot\s+(get|post|put|patch|delete)|route\s+not\s+found|endpoint\s+not\s+found/i.test(data) ||
      /^not\s+found$/i.test(data.trim())
    );
  }

  const msg = String(data?.message || data?.error || '').trim();
  if (!msg) return true;
  if (/route\s+not\s+found|endpoint\s+not\s+found|cannot\s+(get|post)/i.test(msg)) {
    return true;
  }
  return /^not\s+found$/i.test(msg);
};

export const authService = {
  /**
   * Student Login - uses unified login matching web frontend
   * Endpoint: POST /api/auth/unified-login (fallback: /api/students/login)
   */
  async studentLogin(payload: StudentLoginPayload): Promise<LoginResponse> {
    const identifier = (
      payload.username ||
      payload.rollNumber ||
      payload.email ||
      payload.loginIdentifier ||
      ''
    ).trim();

    logger.info('AUTH', `Logging in student: "${identifier}"`);

    let response;
    try {
      // Primary: Unified Login endpoint matching web frontend
      response = await api.post('/auth/unified-login', {
        username: identifier,
        password: payload.password,
        expectedRole: 'student',
        isMobile: true,
      });
    } catch (err: any) {
      const status = err.response?.status;
      if (status && status >= 400 && status < 500 && status !== 404) {
        throw err;
      }
      logger.warn('AUTH', 'Unified login endpoint failed, falling back to /students/login', err.message);
      // Fallback: direct student login route
      response = await api.post('/students/login', {
        username: identifier,
        rollNumber: identifier,
        password: payload.password,
        isMobile: true,
      });
    }

    const data = response.data;
    if (!data.success && data.message) {
      throw new Error(data.message);
    }

    const rawUser = data.user || data.student || data;
    const token = data.token;

    if (!token) {
      throw new Error(data.message || 'Authentication token missing in server response');
    }

    const resolvedRole = String(rawUser.role || data.role || data.userType || 'student')
      .toLowerCase()
      .trim();
    if (resolvedRole !== 'student') {
      throw new Error(
        'Employee credentials cannot be used for Student login. Please use the Staff login tab.'
      );
    }

    const admissionNumber =
      rawUser.admission_number ||
      rawUser.admission_no ||
      rawUser.pin_no ||
      identifier;

    const studentUser: StudentUser = {
      id: rawUser.id,
      admission_number: admissionNumber,
      pin_no: rawUser.pin_no || rawUser.roll_number || admissionNumber,
      rollNumber: rawUser.pin_no || rawUser.roll_number || admissionNumber,
      username: rawUser.username || identifier,
      name: rawUser.name || rawUser.student_name || rawUser.fullName || 'Student',
      email: rawUser.email || '',
      phone: rawUser.student_mobile || rawUser.phone || rawUser.mobile || '',
      batch: rawUser.batch || '',
      college: rawUser.college || rawUser.college_name || '',
      college_name: rawUser.college || rawUser.college_name || '',
      college_id: rawUser.college_id,
      course: rawUser.course || rawUser.course_name || '',
      course_name: rawUser.course || rawUser.course_name || '',
      course_id: rawUser.course_id,
      course_level: rawUser.course_level || '',
      branch: rawUser.branch || rawUser.branch_name || '',
      branch_name: rawUser.branch || rawUser.branch_name || '',
      branch_id: rawUser.branch_id,
      current_year: rawUser.current_year || 1,
      current_semester: rawUser.current_semester || 1,
      section: rawUser.section || '',
      student_photo: rawUser.student_photo || rawUser.photo_url || '',
      avatarUrl: rawUser.student_photo || rawUser.photo_url || '',
      registration_status: rawUser.registration_status || 'Regular',
      quota: rawUser.quota,
      caste: rawUser.caste || rawUser.caste_category,
      gender: rawUser.gender,
      dob: rawUser.dob,
      role: 'student',
    };

    logger.info('AUTH', `Student session verified for ${studentUser.name} (${studentUser.admission_number})`);

    return {
      success: true,
      token,
      userType: 'student',
      user: studentUser,
    };
  },

  /**
   * Staff / Admin Login
   * Endpoint: POST /api/auth/unified-login
   */
  async staffLogin(payload: StaffLoginPayload): Promise<LoginResponse> {
    const identifier = (payload.username || payload.email || '').trim();
    logger.info('AUTH', `Logging in staff: "${identifier}"`);

    const response = await api.post('/auth/unified-login', {
      username: identifier,
      password: payload.password,
      expectedRole: 'staff',
      isMobile: true,
    });

    const data = response.data;
    if (!data.success && data.message) {
      throw new Error(data.message);
    }

    const rawUser = data.user || data;
    if (!data.token) {
      throw new Error(data.message || 'Authentication token missing in server response');
    }
    const role = String(rawUser.role || data.role || 'staff').toLowerCase().trim();
    if (role === 'student') {
      throw new Error(
        'Student credentials cannot be used for Employee login. Please use the Student login tab.'
      );
    }
    const isAdmin = ['admin', 'super_admin', 'superadmin'].includes(role);

    const staffUser: StaffUser = {
      id: rawUser.id,
      username: rawUser.username || identifier,
      email: rawUser.email || '',
      name: rawUser.name || rawUser.username || identifier,
      role: rawUser.role || 'staff',
      modules: rawUser.modules || data.modules || [],
      permissions: rawUser.permissions || {},
      collegeId: rawUser.collegeId || rawUser.college_id,
      courseId: rawUser.courseId || rawUser.course_id,
      branchId: rawUser.branchId || rawUser.branch_id,
    };

    logger.info('AUTH', `Staff login successful for ${staffUser.username} [Role: ${staffUser.role}]`);

    return {
      success: true,
      token: data.token,
      userType: isAdmin ? 'admin' : 'staff',
      user: staffUser,
    };
  },

  /**
   * Verify Active Session Token with Backend
   * Endpoint: GET /api/auth/verify
   */
  async verifyToken() {
    const response = await api.get('/auth/verify');
    return response.data;
  },

  /**
   * Change Student Password
   * Endpoint: POST /api/students/change-password
   */
  async changePassword(currentPassword: string, newPassword: string) {
    const response = await api.post('/students/change-password', {
      currentPassword,
      newPassword,
    });
    return response.data;
  },

  /**
   * Look up a student's college name by PIN / roll number for login screen branding.
   * Silently returns null if not found or if the endpoint is unavailable.
   */
  async lookupCollegeByPin(pinNumber: string): Promise<CollegeLookupResult | null> {
    const cleanPin = pinNumber.trim();
    if (cleanPin.length < 4) return null;

    const endpoints: Array<{ method: 'post' | 'get'; path: string }> = [
      { method: 'post', path: '/students/college-lookup' },
      { method: 'post', path: '/students/forgot-password/lookup' },
    ];

    for (const ep of endpoints) {
      try {
        const response =
          ep.method === 'post'
            ? await api.post(ep.path, { pinNumber: cleanPin })
            : await api.get(ep.path, { params: { pinNumber: cleanPin } });
        const raw = response?.data?.data || response?.data?.student || response?.data || {};
        const college = String(raw.college || raw.college_name || raw.collegeName || '').trim();
        const collegeCode = String(raw.collegeCode || raw.college_code || '').trim();
        if (college) {
          return { college, collegeCode: collegeCode || undefined };
        }
        return null;
      } catch (err: any) {
        if (!isMissingRouteError(err)) {
          return null;
        }
      }
    }
    return null;
  },

  /**
   * Verify Student Account Details by PIN Number before sending password/OTP SMS.
   * Primary website endpoint: POST /api/students/forgot-password/lookup
   */
  async verifyForgotPasswordDetails(pinNumber: string): Promise<ForgotPasswordVerifyResult> {
    const cleanPin = pinNumber.trim();
    logger.info('AUTH', `Verifying forgot-password details for PIN: "${cleanPin}"`);

    const candidates: Array<{ method: 'post' | 'get'; path: string }> = [
      { method: 'post', path: '/students/forgot-password/lookup' },
      { method: 'post', path: '/students/forgot-password/verify-details' },
      { method: 'post', path: '/students/forgot-password/verify' },
      { method: 'post', path: '/students/forgot-password/details' },
      { method: 'get', path: '/students/forgot-password/lookup' },
      { method: 'get', path: '/students/forgot-password/verify-details' },
    ];

    let response: any = null;
    let lastError: any = null;

    for (const candidate of candidates) {
      try {
        response =
          candidate.method === 'post'
            ? await api.post(candidate.path, { pinNumber: cleanPin })
            : await api.get(candidate.path, { params: { pinNumber: cleanPin } });
        break;
      } catch (err: any) {
        lastError = err;
        if (!isMissingRouteError(err)) {
          throw err;
        }
      }
    }

    if (!response) {
      if (lastError && isMissingRouteError(lastError)) {
        throw new Error(
          'Account verification endpoint is not available on the server. Please contact the administrator.'
        );
      }
      throw lastError || new Error('No student found with this PIN number');
    }

    const resData = response.data;
    if (resData?.success === false) {
      throw new Error(resData.message || 'No student found with this PIN number');
    }

    const raw = resData?.data || resData?.student || resData?.user || resData || {};
    const studentName = String(
      raw.studentName ||
        raw.student_name ||
        raw.fullName ||
        raw.full_name ||
        raw.name ||
        ''
    ).trim();
    const resolvedPin = String(
      raw.pinNumber ||
        raw.pin_no ||
        raw.pin ||
        raw.rollNumber ||
        raw.roll_number ||
        raw.admission_number ||
        raw.admissionNumber ||
        cleanPin
    ).trim();
    const rawPhone =
      raw.maskedPhone ||
      raw.masked_phone ||
      raw.maskedPhoneNumber ||
      raw.masked_phone_number ||
      raw.maskedMobile ||
      raw.masked_mobile ||
      raw.phoneNumber ||
      raw.phone_number ||
      raw.phone ||
      raw.mobile ||
      raw.mobileNumber ||
      raw.mobile_number ||
      raw.student_mobile ||
      raw.studentMobile ||
      '';

    return {
      studentName: studentName || 'Student',
      pinNumber: resolvedPin,
      maskedPhone: maskPhoneNumber(rawPhone),
    };
  },

  /**
   * Request Password Reset / OTP via Student PIN Number
   * Endpoint: POST /api/students/forgot-password
   */
  async forgotPassword(pinNumber: string): Promise<ForgotPasswordSendResult> {
    const cleanPin = pinNumber.trim();
    logger.info('AUTH', `Requesting password reset SMS for PIN: "${cleanPin}"`);
    try {
      const response = await api.post('/students/forgot-password', {
        pinNumber: cleanPin,
      });
      recordForgotPasswordRateLimit(cleanPin, response.data);
      return response.data;
    } catch (err: any) {
      recordForgotPasswordRateLimit(cleanPin, err?.response?.data);
      throw err;
    }
  },

  /**
   * Send OTP for Parent Portal Login
   * Endpoint: POST /api/auth/parent/otp/send
   */
  async sendParentOtp(mobileNumber: string): Promise<ParentOtpSendResponse> {
    logger.info('AUTH', `Sending parent OTP to mobile: ${mobileNumber}`);
    const response = await api.post('/auth/parent/otp/send', {
      mobileNumber: mobileNumber.trim(),
    });
    return response.data;
  },

  /**
   * Verify OTP for Parent Portal Login
   * Endpoint: POST /api/auth/parent/otp/verify
   */
  async verifyParentOtp(mobileNumber: string, otp: string): Promise<ParentVerifyResponse> {
    logger.info('AUTH', `Verifying parent OTP for mobile: ${mobileNumber}`);
    const response = await api.post('/auth/parent/otp/verify', {
      mobileNumber: mobileNumber.trim(),
      otp: otp.trim(),
    });
    return response.data;
  },

  /**
   * Select Student for Multi-child Parent Portal Login
   * Endpoint: POST /api/auth/parent/select-student
   */
  async selectParentStudent(selectionToken: string, studentId: number | string): Promise<{ success: boolean; token: string; user: ParentUser; message?: string }> {
    logger.info('AUTH', `Selecting student ID ${studentId} for parent`);
    const response = await api.post(
      '/auth/parent/select-student',
      { selectionToken, studentId },
      { headers: { Authorization: `Bearer ${selectionToken}` } }
    );
    return response.data;
  },

  /**
   * Issue a fresh short-lived SSO URL for launching CRT Training Portal (students only).
   * Endpoint: GET /api/auth/crt-sso
   */
  async getCrtSsoUrl(): Promise<string> {
    const response = await api.get('/auth/crt-sso');
    const data = response.data;
    if (!data?.success || !data?.url) {
      throw new Error(data?.message || 'Failed to generate CRT SSO login link');
    }
    return String(data.url);
  },
};

export default authService;
