import api, { getStaticFileUrl } from '../config/api';
import logger from '../utils/logger';
import { isExamRelated } from '../utils/filterUtils';
import {
  StudentUser,
  StudentAttendanceData,
  StudentFeeDetails,
  Announcement,
} from '../types';

type LayoutSettingsListener = (settings: Record<string, boolean>) => void;
const layoutSettingsListeners = new Set<LayoutSettingsListener>();
let latestLayoutSettings: Record<string, boolean> | null = null;

export const studentService = {
  /**
   * Fetch complete student profile from SDMS database
   * Endpoint: GET /api/students/:admissionNumber
   */
  async getProfile(admissionNumber: string): Promise<StudentUser> {
    logger.info('STUDENT_SERVICE', `Fetching profile for: ${admissionNumber}`);
    const response = await api.get(`/students/${admissionNumber}`);
    const s = response.data?.student || response.data?.data || response.data;

    let parsedData: any = {};
    if (s.student_data) {
      if (typeof s.student_data === 'string') {
        try {
          parsedData = JSON.parse(s.student_data);
        } catch {}
      } else {
        parsedData = s.student_data;
      }
    }

    return {
      id: s.id,
      admission_number: s.admission_number || admissionNumber,
      pin_no: s.pin_no || s.roll_number || admissionNumber,
      rollNumber: s.pin_no || s.roll_number || admissionNumber,
      username: s.username || admissionNumber,
      name: s.student_name || s.name || parsedData['Student Name'] || 'Student',
      email: s.email || parsedData['Email'] || parsedData['Student Email'] || '',
      phone: s.student_mobile || s.phone || parsedData['Student Mobile'] || '',
      batch: s.batch || parsedData['Batch'] || '',
      college: s.college || parsedData['College'] || '',
      college_name: s.college || parsedData['College'] || '',
      course: s.course || parsedData['Course'] || '',
      course_name: s.course || parsedData['Course'] || '',
      branch: s.branch || parsedData['Branch'] || '',
      branch_name: s.branch || parsedData['Branch'] || '',
      current_year: s.current_year || 1,
      current_semester: s.current_semester || 1,
      section: s.section || parsedData['Section'] || '',
      student_photo: s.student_photo || '',
      avatarUrl: s.student_photo || '',
      registration_status: s.registration_status || s.registration_status_computed || 'Regular',
      gender: s.gender || parsedData['Gender'] || '',
      dob: s.dob || parsedData['DOB (Date of Birth - DD-MM-YYYY)'] || '',
      caste: s.caste || parsedData['Caste Category'] || '',
      quota: s.quota || parsedData['Quota'] || '',
      parent_phone: s.parent_mobile || parsedData['Parent Mobile'] || '',
      role: 'student',
    };
  },

  /**
   * Fetch live attendance records from SDMS
   * Endpoint: GET /api/attendance/student
   */
  async getAttendance(): Promise<StudentAttendanceData | null> {
    logger.info('STUDENT_SERVICE', 'Fetching attendance records from /api/attendance/student');
    try {
      const response = await api.get('/attendance/student', {
        params: { _t: Date.now() },
      });

      if (response.data?.success && response.data?.data) {
        return response.data.data;
      }
      return null;
    } catch (e: any) {
      logger.warn('STUDENT_SERVICE', 'Failed to fetch attendance', e.message);
      return null;
    }
  },

  /**
   * Fetch student fee dues and payment history from SDMS
   * Endpoint: GET /api/fees/students/:admissionNumber/details
   */
  async getFeeDetails(admissionNumber: string): Promise<any> {
    logger.info('STUDENT_SERVICE', `Fetching fee details for: ${admissionNumber}`);
    try {
      const response = await api.get(`/fees/students/${admissionNumber}/details`);
      const data = response.data;

      if (!data) return null;

      const summary = data.summary || {};
      const totalAmount = Number(
        summary.totalFee ?? data.totalAmount ?? data.total_fee ?? data.totalFee ?? 0
      );
      const paidAmount = Number(
        summary.totalPaid ?? data.paidAmount ?? data.paid_fee ?? data.paidFee ?? 0
      );
      const dueAmount = Number(
        summary.dueAmount !== undefined
          ? summary.dueAmount
          : data.dueAmount !== undefined
          ? data.dueAmount
          : Math.max(0, totalAmount - paidAmount)
      );

      const feeHeaders = (data.feeHeaders || data.headers || data.fees || []).map((h: any) => ({
        id: h.id || h._id,
        name: h.name || h.feeHead?.name || h.fee_head || 'Tuition Fee',
        amount: Number(h.amount || 0),
        paidAmount: Number(h.paid_amount || h.paid || 0),
        dueAmount: Number(h.due_amount || (h.amount - (h.paid_amount || 0)) || 0),
        year: h.year || h.studentYear || h.current_year,
      }));

      const transactions = (data.transactions || []).map((t: any) => ({
        ...t,
        id: t.id || t._id || t.payment_id,
        receiptNumber: t.receiptNumber || t.receipt_number || t.receiptNo || `REC-${t.id || t._id}`,
        amount: Number(t.amount || 0),
        date: t.paymentDate || t.created_at || t.payment_date || new Date().toISOString(),
        paymentMode: t.paymentMode || t.payment_mode || t.method || 'Payment Gateway',
        rawStatus: t.status,
        status:
          t.status === 'success' || t.status === 'captured' || t.status === 'active'
            ? 'SUCCESS'
            : t.status || 'SUCCESS',
        semester: t.semester,
      }));

      return {
        ...data,
        totalAmount,
        paidAmount,
        dueAmount,
        dueDate: data.dueDate,
        feeHeaders,
        transactions,
        rawTransactions: Array.isArray(data.transactions) ? data.transactions : [],
        fees: data.fees || [],
        studentDetails: data.studentDetails || null,
        summary: data.summary || { totalFee: totalAmount, totalPaid: paidAmount, dueAmount },
      };
    } catch (e: any) {
      logger.warn('STUDENT_SERVICE', 'Failed to fetch fee details', e.message);
      return null;
    }
  },

  /**
   * Fetch announcements for student from SDMS
   * Endpoint: GET /api/announcements/student
   */
  async getAnnouncements(): Promise<Announcement[]> {
    logger.info('STUDENT_SERVICE', 'Fetching student announcements');
    try {
      const response = await api.get('/announcements/student', { params: { limit: 100 } });
      const list = response.data?.data || response.data?.announcements || response.data || [];

      if (!Array.isArray(list)) return [];

      return list.map((item: any) => {
        const rawImg =
          item.image_url ||
          item.imageUrl ||
          (item.has_image ? `/api/announcements/${item.id}/image` : null) ||
          item.attachment_url;
        const rawFile = item.file_url || item.attachment_url || null;
        return {
          id: item.id,
          title: item.title,
          content: item.content || item.description || '',
          priority: item.priority || 'medium',
          createdAt: item.created_at || item.createdAt || new Date().toISOString(),
          category: item.category || 'General',
          announcement_type: item.announcement_type || item.type || 'announcement',
          achievement_data: item.achievement_data || undefined,
          circular_numbers: item.circular_numbers || undefined,
          circular_signatory: item.circular_signatory || undefined,
          circular_designation: item.circular_designation || undefined,
          imageUrl: rawImg ? getStaticFileUrl(rawImg) : undefined,
          attachmentUrl: rawFile ? getStaticFileUrl(rawFile) : undefined,
        };
      });
    } catch (e: any) {
      logger.warn('STUDENT_SERVICE', 'Failed to fetch announcements', e.message);
      return [];
    }
  },

  /**
   * Fetch Mobile App Privileges (fallback to Student Portal Layout Settings)
   * Endpoint: GET /api/settings/mobile-app-privileges
   */
  async getLayoutSettings(): Promise<Record<string, boolean>> {
    try {
      let response;
      try {
        response = await api.get('/settings/mobile-app-privileges');
      } catch {
        response = await api.get('/settings/student-layout');
      }
      if (response.data?.success && response.data?.data) {
        latestLayoutSettings = response.data.data;
        layoutSettingsListeners.forEach((listener) => {
          try {
            listener(response.data.data);
          } catch {}
        });
        return response.data.data;
      }
    } catch {}
    return {
      dashboard: true,
      classes: true,
      pay: true,
      exams: true,
      me: true,
      'live-bus': true,
      hostel: true,
      library: true,
      placements: true,
      assignments: true,
      events: true,
      requests: true,
      certificates: true,
      newsletter: true,
      achievements: true,
      feedback: true,
      'ai-assistant': false,
      announcements: true,
      clubs: true,
      attendance: true,
      internship: true,
      'internship-attendance': true,
      timetable: true,
      'semester-registration': true,
      services: true,
      'my-tickets': true,
      transport: true,
      fees: true,
      scholarship: true,
      'my-documents': true,
      crt: true,
    };
  },

  subscribeLayoutSettings(listener: LayoutSettingsListener): () => void {
    layoutSettingsListeners.add(listener);
    if (latestLayoutSettings) {
      try {
        listener(latestLayoutSettings);
      } catch {}
    }
    return () => {
      layoutSettingsListeners.delete(listener);
    };
  },

  /**
   * Fetch active campus clubs for student
   * Endpoint: GET /api/clubs
   */
  async getClubs(): Promise<any[]> {
    try {
      const res = await api.get('/clubs');
      return res.data?.data || res.data || [];
    } catch (e: any) {
      logger.warn('STUDENT_SERVICE', 'Failed to fetch clubs', e.message);
      return [];
    }
  },

  /**
   * Join a student campus club
   * Endpoint: POST /api/clubs/:clubId/join
   */
  async joinClub(clubId: number | string): Promise<any> {
    const res = await api.post(`/clubs/${clubId}/join`);
    return res.data;
  },

  /**
   * Cancel a pending student club application
   * Endpoint: POST /api/clubs/:clubId/cancel
   */
  async cancelClubApplication(clubId: number | string): Promise<any> {
    const res = await api.post(`/clubs/${clubId}/cancel`);
    return res.data;
  },

  /**
   * Fetch campus events for student with pagination
   * Endpoint: GET /api/events/student
   */
  async getEventsPaginated(params?: {
    limit?: number;
    offset?: number;
  }): Promise<{
    data: any[];
    total: number;
    hasMore: boolean;
    nextOffset: number;
  }> {
    const offset = params?.offset || 0;
    const sortEvents = (items: any[]) =>
      items
        .filter((item: any) => String(item.event_type || '').toLowerCase() === 'event')
        .slice()
        .sort((a: any, b: any) => {
          const timeA = new Date(a.event_date || a.createdAt || 0).getTime();
          const timeB = new Date(b.event_date || b.createdAt || 0).getTime();
          if (timeB !== timeA) return timeB - timeA;
          return Number(b.id || 0) - Number(a.id || 0);
        });

    try {
      const requestParams = { ...params };
      let endpoint = '/events/student';
      let res;
      try {
        res = await api.get(endpoint, { params: requestParams });
      } catch (err: any) {
        if (err.response?.status === 404 || err.response?.status === 403) {
          endpoint = '/events/admin';
          res = await api.get(endpoint, { params: requestParams });
        } else {
          throw err;
        }
      }
      const raw = res?.data;
      const list = raw?.data || raw?.events || (Array.isArray(raw) ? raw : []);
      const total = typeof raw?.total === 'number' ? raw.total : (Array.isArray(list) ? list.length : 0);
      const hasMore = typeof raw?.hasMore === 'boolean' ? raw.hasMore : false;

      if (Array.isArray(list)) {
        const sorted = sortEvents(list);

        if (params?.limit && sorted.length === 0 && list.length > 0 && hasMore) {
          const fullRes = await api.get(endpoint);
          const fullRaw = fullRes?.data;
          const fullList = fullRaw?.data || fullRaw?.events || (Array.isArray(fullRaw) ? fullRaw : []);
          const allFiltered = Array.isArray(fullList) ? sortEvents(fullList) : [];
          const paged = allFiltered.slice(offset, offset + params.limit);
          return {
            data: paged,
            total: allFiltered.length,
            hasMore: offset + params.limit < allFiltered.length,
            nextOffset: offset + paged.length,
          };
        }

        return {
          data: sorted,
          total,
          hasMore,
          nextOffset: offset + list.length,
        };
      }
      return { data: [], total: 0, hasMore: false, nextOffset: offset };
    } catch (e: any) {
      logger.warn('STUDENT_SERVICE', 'Failed to fetch events', e.message);
      return { data: [], total: 0, hasMore: false, nextOffset: offset };
    }
  },

  /**
   * Fetch campus events for student
   * Endpoint: GET /api/events/student
   */
  async getEvents(params?: { limit?: number; offset?: number }): Promise<any[]> {
    const res = await this.getEventsPaginated(params);
    return res.data;
  },

  /**
   * Fetch academic content summary
   * Endpoint: GET /api/academic-content
   */
  async getAcademicContent(): Promise<any> {
    try {
      const res = await api.get('/academic-content');
      return res.data || null;
    } catch {
      return null;
    }
  },

  /**
   * Fetch student\'s transport pass status
   * Endpoint: GET /api/transport/my-details
   */
  async getTransportDetails(): Promise<{ hasActivePass: boolean; route?: any } | null> {
    try {
      const response = await api.get('/transport/my-details');
      if (response.data) {
        return {
          hasActivePass: Boolean(response.data.hasActivePass || response.data.activePass),
          route: response.data.activePass || response.data.route || null,
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  /**
   * Fetch student\'s internship assignment
   * Endpoint: GET /api/internship/my-assignment
   */
  async getInternshipAssignment(): Promise<any | null> {
    try {
      const response = await api.get('/internship/my-assignment');
      if (response.data?.success && response.data?.assignment) {
        return response.data.assignment;
      }
      return null;
    } catch {
      return null;
    }
  },

  /**
   * Fetch student\'s hostel registration status
   * Endpoint: GET /api/hostel/my-details
   */
  async getHostelDetails(): Promise<{ hasHostelAccount: boolean } | null> {
    try {
      const response = await api.get('/hostel/my-details');
      if (response.data) {
        return {
          hasHostelAccount: Boolean(response.data.success && response.data.hasHostelAccount),
        };
      }
      return null;
    } catch {
      return null;
    }
  },
};

export default studentService;
