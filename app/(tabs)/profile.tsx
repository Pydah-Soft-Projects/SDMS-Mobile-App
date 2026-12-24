import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  TextInput,
  ActivityIndicator,
  Platform,
  RefreshControl,
  KeyboardAvoidingView,
  Text,
  Switch,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  User,
  Lock,
  Edit3,
  LogOut,
  X,
  Eye,
  EyeOff,
  Award,
  Fingerprint,
  ChevronRight,
  Pencil,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import SweetAlert from '../../src/components/SweetAlert';
import { ProfileSkeleton } from '../../src/components/SkeletonLoader';
import api, { getStaticFileUrl } from '../../src/config/api';
import authService from '../../src/services/authService';
import parentService from '../../src/services/parentService';
import studentService from '../../src/services/studentService';
import passwordManagerService from '../../src/services/passwordManagerService';
import biometricAuthService from '../../src/services/biometricAuthService';
import DigitalStudentIdCardModal from '../../src/components/DigitalStudentIdCardModal';
import { useParentTranslation } from '../../src/utils/parentTranslations';
import { FontFamily } from '../../src/theme/typography';

function buildCompactQrMatrix(seedStr: string): boolean[][] {
  const size = 15;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const isBorder = r === 0 || r === 4 || c === 0 || c === 4;
        const isCenter = r === 2 && c === 2;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, size - 5);
  placeFinder(size - 5, 0);

  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if ((r < 6 && c < 6) || (r < 6 && c >= size - 6) || (r >= size - 6 && c < 6)) continue;
      hash ^= r * 31 + c * 17;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash >>> 0) % 2 === 0;
    }
  }
  return grid;
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, userType, logout } = useAuth();
  const { pt } = useParentTranslation();
  const student = user as any;

  const isParent = userType === 'parent';
  const isStudent =
    userType === 'student' ||
    (!userType && !student?.role?.includes('admin') && !student?.role?.includes('staff') && !isParent);
  const showStudentDetails = isStudent || isParent;

  const admissionNo =
    student?.admission_number || student?.admission_no || student?.username || '';

  const [studentData, setStudentData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Profile Change Requests State
  const [changeRequests, setChangeRequests] = useState<any[]>([]);
  const [layoutSettings, setLayoutSettings] = useState<Record<string, boolean>>({});
  const [hasHostelAccount, setHasHostelAccount] = useState(false);
  const [hasTransportPass, setHasTransportPass] = useState(false);

  // Password Modal State
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  // Biometric / Fingerprint Login State
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Fingerprint');
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [togglingBiometric, setTogglingBiometric] = useState(false);
  const [biometricPasswordModalVisible, setBiometricPasswordModalVisible] = useState(false);
  const [biometricConfirmPassword, setBiometricConfirmPassword] = useState('');

  // Digital ID Card Modal State
  const [showIdCardModal, setShowIdCardModal] = useState(false);

  // Active Tab State (Student | Parents | Guardian | Scholarship)
  const [activeTab, setActiveTab] = useState<'student' | 'parents' | 'guardian' | 'scholarship'>('student');

  // Edit Profile Modal State
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [editingField, setEditingField] = useState<'name' | 'mobile' | 'email' | 'address' | null>(null);
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editMandal, setEditMandal] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [submittingProfileRequest, setSubmittingProfileRequest] = useState(false);

  const fetchProfileData = useCallback(async () => {
    if (!admissionNo && userType !== 'parent') {
      setLoading(false);
      return;
    }
    try {
      if (userType === 'parent') {
        const [profileRes, summaryRes, childrenRes, studentRes] = await Promise.allSettled([
          parentService.getProfile(),
          parentService.getDashboardSummary(),
          parentService.getChildren(),
          admissionNo ? api.get(`/students/${encodeURIComponent(admissionNo)}`) : Promise.resolve(null),
        ]);

        let merged: any = { ...(user || {}) };
        if (childrenRes.status === 'fulfilled' && Array.isArray(childrenRes.value)) {
          const matchedChild = childrenRes.value.find(
            (c: any) =>
              c.admission_number === admissionNo ||
              c.pin_no === (user as any)?.pin_no ||
              String(c.id) === String((user as any)?.studentId)
          );
          if (matchedChild) merged = { ...merged, ...matchedChild };
        }
        if (summaryRes.status === 'fulfilled' && summaryRes.value) {
          const s = summaryRes.value.student || summaryRes.value;
          if (s && typeof s === 'object') merged = { ...merged, ...s };
        }
        if (profileRes.status === 'fulfilled' && profileRes.value) {
          const p = profileRes.value;
          if (p && typeof p === 'object') {
            const studentInside = p.student || p.ward || p.data;
            merged = studentInside && typeof studentInside === 'object'
              ? { ...merged, ...p, ...studentInside }
              : { ...merged, ...p };
          }
        }
        if (studentRes.status === 'fulfilled' && studentRes.value?.data) {
          const sData = studentRes.value.data?.data || studentRes.value.data?.student || studentRes.value.data;
          if (sData && typeof sData === 'object') merged = { ...merged, ...sData };
        }
        setStudentData(merged);
      } else {
        const [res, layoutRes, hostelRes, transportRes] = await Promise.allSettled([
          api.get(`/students/${encodeURIComponent(admissionNo)}`),
          studentService.getLayoutSettings(),
          studentService.getHostelDetails(),
          studentService.getTransportDetails(),
        ]);
        if (res.status === 'fulfilled' && res.value?.data) {
          const d = res.value.data;
          if (d?.success && d.data) setStudentData(d.data);
          else if (typeof d === 'object') setStudentData(d.data || d.student || d);
        }
        if (layoutRes.status === 'fulfilled' && layoutRes.value) {
          setLayoutSettings(layoutRes.value);
        }
        if (hostelRes.status === 'fulfilled' && hostelRes.value?.hasHostelAccount) {
          setHasHostelAccount(true);
        }
        setHasTransportPass(
          transportRes.status === 'fulfilled' && Boolean(transportRes.value?.hasActivePass)
        );
      }
    } catch {
      // Keep fallback
    }
  }, [admissionNo, userType, user]);

  const fetchStudentRequests = useCallback(async () => {
    if (!isStudent) return;
    try {
      const res = await api.get('/profile-changes/my-requests');
      if (res.data?.success && Array.isArray(res.data.data)) {
        setChangeRequests(res.data.data);
      }
    } catch {
      // Proceed silently
    }
  }, [isStudent]);

  const loadAll = useCallback(async () => {
    await Promise.all([fetchProfileData(), fetchStudentRequests()]);
    setLoading(false);
  }, [fetchProfileData, fetchStudentRequests]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const displayData = studentData || user || {};

  const getStudentData = useCallback(
    (key: string, fallback = '—') => {
      if (!displayData) return fallback;
      let parsed =
        displayData.student_data ||
        (displayData as any)?.student?.student_data ||
        (displayData as any)?.ward?.student_data ||
        (displayData as any)?.parsedData;
      if (typeof parsed === 'string') {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          parsed = null;
        }
      }
      if (!parsed || typeof parsed !== 'object') return fallback;

      const keys = Object.keys(parsed);
      const target = keys.find((k) => k.toLowerCase() === key.toLowerCase());
      const val = target ? parsed[target] : undefined;
      return val !== undefined && val !== null && String(val).trim() !== ''
        ? String(val).trim()
        : fallback;
    },
    [displayData]
  );

  const getVal = (val: any) => {
    if (val === undefined || val === null) return '';
    const s = String(val).trim();
    if (
      s === '' ||
      s === '—' ||
      s === '-' ||
      s.toLowerCase() === 'n/a' ||
      s.toLowerCase() === 'null' ||
      s.toLowerCase() === 'undefined'
    ) {
      return '';
    }
    return s;
  };

  const formatDate = (rawDate: any) => {
    if (!rawDate || rawDate === 'N/A' || rawDate === '—') return '—';
    try {
      const str = rawDate.toString().trim();
      const parsed = new Date(str);
      if (!isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
      }
    } catch {}
    return String(rawDate);
  };

  const photoRaw = displayData.student_photo || displayData.avatarUrl;
  const photoUrl = photoRaw ? getStaticFileUrl(photoRaw) : null;

  const studentName = displayData.student_name || displayData.name || user?.name || 'Student';
  const initials = useMemo(() => {
    const parts = String(studentName).trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(studentName).slice(0, 2).toUpperCase() || 'ST';
  }, [studentName]);

  const pinNo = displayData.pin_no || displayData.admission_number || student?.admission_number || '—';
  const courseVal = displayData.course || getStudentData('Program', '') || getStudentData('Course', '') || '';
  const branchVal = displayData.branch || getStudentData('Branch', '') || getStudentData('Branch Name', '') || '';
  const semesterVal = displayData.current_semester || '';
  const sectionVal = displayData.section || getStudentData('Section', '') || '';
  const yearVal = displayData.current_year || (semesterVal ? Math.ceil(Number(semesterVal) / 2) : '');
  const yearLabel =
    Number(yearVal) === 1
      ? '1st year'
      : Number(yearVal) === 2
      ? '2nd year'
      : Number(yearVal) === 3
      ? '3rd year'
      : Number(yearVal) === 4
      ? '4th year'
      : yearVal
      ? `Year ${yearVal}`
      : '';

  const collegeName = displayData.college || getStudentData('College', '') || 'Campo Campus';
  const rawBatch = displayData.batch || getStudentData('Batch', '') || '';
  const matchYears = String(rawBatch).match(/\b(20\d{2})\b/g);
  const startYear = matchYears && matchYears.length > 0 ? Number(matchYears[0]) : new Date().getFullYear();
  const validityStr = `VALID ${startYear}–${String(startYear + 4).slice(-2)}`;

  const bloodGroup = getVal(displayData.blood_group) || getVal(getStudentData('Blood Group', ''));
  const dob = formatDate(displayData.dob || displayData.date_of_birth || getStudentData('DOB', ''));
  const gender = getVal(displayData.gender) || getVal(getStudentData('Gender', '')) || '—';
  const rawAadhaar = getVal(displayData.aadhaar_number) || getVal(getStudentData('Aadhaar', '')) || getVal(getStudentData('Aadhar No', ''));
  const maskedAadhaar = rawAadhaar && rawAadhaar.length >= 4 ? `XXXX XXXX ${rawAadhaar.slice(-4)}` : '—';

  const studentMobile =
    getVal(displayData.student_mobile) ||
    getVal(displayData.mobile) ||
    getVal(displayData.phone) ||
    getVal(getStudentData('Student Mobile number', '')) ||
    getVal(getStudentData('Mobile', ''));
  const studentEmail = getVal(displayData.email) || getVal(getStudentData('Email', '')) || '—';
  const studentAddress =
    [
      getVal(displayData.student_address) || getVal(getStudentData('Student Address', '')),
      getVal(displayData.city_village) || getVal(getStudentData('City', '')),
      getVal(displayData.mandal_name) || getVal(getStudentData('Mandal', '')),
      getVal(displayData.district) || getVal(getStudentData('District', '')),
    ]
      .filter(Boolean)
      .join(', ') || '—';

  const admissionDate = formatDate(displayData.admission_date || getStudentData('Admission Date', ''));
  const quotaVal = getVal(displayData.quota) || getVal(displayData.stud_type) || getVal(getStudentData('Quota', '')) || '—';

  const fatherName =
    getVal(displayData.father_name) || getVal(getStudentData('Father Name', '')) || '—';
  const fatherMobile =
    getVal(displayData.father_mobile) ||
    getVal(displayData.parent_mobile1) ||
    getVal(displayData.parent_mobile) ||
    getVal(getStudentData('Father Mobile', '')) ||
    '—';
  const motherName =
    getVal(displayData.mother_name) || getVal(getStudentData('Mother Name', '')) || '—';
  const motherMobile =
    getVal(displayData.mother_mobile) ||
    getVal(displayData.parent_mobile2) ||
    getVal(getStudentData('Mother Mobile', '')) ||
    '—';
  const guardianName =
    getVal(displayData.guardian_name) || getVal(getStudentData('Guardian Name', '')) || fatherName;
  const guardianMobile =
    getVal(displayData.guardian_mobile) || getVal(getStudentData('Guardian Mobile', '')) || fatherMobile;
  const scholarStatus =
    getVal(displayData.scholar_status) || getVal(getStudentData('Scholar Status', '')) || '—';
  const casteVal =
    getVal(displayData.caste) || getVal(getStudentData('Caste', '')) || getVal(getStudentData('Category', '')) || '—';

  const regStatusRaw = String(displayData.registration_status || '').trim();
  const isRegistrationCompleted = ['completed', 'regular', 'temporary'].includes(
    regStatusRaw.toLowerCase()
  );

  const compactQr = useMemo(() => buildCompactQrMatrix(String(pinNo)), [pinNo]);

  const isEnabled = (key: string) => {
    if (!layoutSettings || Object.keys(layoutSettings).length === 0) return true;
    return layoutSettings[key] !== false;
  };

  // Edit Profile Modal (field-specific)
  const handleOpenEditModal = (field: 'name' | 'mobile' | 'email' | 'address') => {
    setEditingField(field);
    setEditName(studentName === '—' ? '' : studentName);
    setEditMobile(studentMobile);
    setEditEmail(studentEmail === '—' ? '' : studentEmail);
    setEditAddress(getVal(displayData.student_address) || getVal(getStudentData('Student Address', '')));
    setEditCity(getVal(displayData.city_village) || getVal(getStudentData('City', '')));
    setEditMandal(getVal(displayData.mandal_name) || getVal(getStudentData('Mandal', '')));
    setEditDistrict(getVal(displayData.district) || getVal(getStudentData('District', '')));
    setProfileModalVisible(true);
  };

  const handleProfileRequest = async () => {
    const changes: Record<string, string> = {};
    const curName = studentName === '—' ? '' : studentName;
    const curMobile = studentMobile;
    const curEmail = studentEmail === '—' ? '' : studentEmail;
    const curAddress = getVal(displayData.student_address) || getVal(getStudentData('Student Address', ''));
    const curCity = getVal(displayData.city_village) || getVal(getStudentData('City', ''));
    const curMandal = getVal(displayData.mandal_name) || getVal(getStudentData('Mandal', ''));
    const curDistrict = getVal(displayData.district) || getVal(getStudentData('District', ''));

    if (editingField === 'name') {
      if (editName.trim() && editName.trim() !== curName.trim()) {
        changes.student_name = editName.trim();
      }
    } else if (editingField === 'mobile') {
      if (editMobile.trim() && editMobile.trim() !== curMobile.trim()) {
        changes.student_mobile = editMobile.trim();
      }
    } else if (editingField === 'email') {
      if (editEmail.trim() && editEmail.trim() !== curEmail.trim()) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
          SweetAlert.warning(pt('Invalid Email'), pt('Please enter a valid email address.'));
          return;
        }
        changes.email = editEmail.trim();
      }
    } else if (editingField === 'address') {
      if (editAddress.trim() && editAddress.trim() !== curAddress.trim()) {
        changes.student_address = editAddress.trim();
      }
      if (editCity.trim() && editCity.trim() !== curCity.trim()) {
        changes.city_village = editCity.trim();
      }
      if (editMandal.trim() && editMandal.trim() !== curMandal.trim()) {
        changes.mandal_name = editMandal.trim();
      }
      if (editDistrict.trim() && editDistrict.trim() !== curDistrict.trim()) {
        changes.district = editDistrict.trim();
      }
    }

    if (Object.keys(changes).length === 0) {
      SweetAlert.info(pt('No Changes Detected'), pt('You have not changed any details to submit for review.'));
      return;
    }

    setSubmittingProfileRequest(true);
    try {
      await api.post('/profile-changes/request', { requested_changes: changes });
      setProfileModalVisible(false);
      SweetAlert.success(
        pt('Request Submitted'),
        pt('Your profile update request has been submitted for principal and admin review.')
      );
      await fetchStudentRequests();
    } catch (err: any) {
      SweetAlert.error(
        pt('Submission Failed'),
        err.response?.data?.message || pt('Unable to submit change request. Please try again.')
      );
    } finally {
      setSubmittingProfileRequest(false);
    }
  };

  const studentIdentifiers = useMemo(
    () => [admissionNo, student?.pin_no, student?.username].filter(Boolean).map((v) => String(v).trim()),
    [admissionNo, student?.pin_no, student?.username]
  );

  useEffect(() => {
    if (!isStudent || isParent) return;
    let mounted = true;
    const loadBiometricState = async () => {
      const [status, enabled] = await Promise.all([
        biometricAuthService.getBiometricStatus(),
        biometricAuthService.isBiometricEnabledForUser(studentIdentifiers),
      ]);
      if (!mounted) return;
      setBiometricSupported(status.isSupported);
      setBiometricEnrolled(status.isEnrolled);
      setBiometricLabel(status.biometricLabel);
      setBiometricEnabled(enabled);
    };
    loadBiometricState();
    return () => {
      mounted = false;
    };
  }, [isStudent, isParent, studentIdentifiers]);

  const handleChangePassword = async () => {
    if (!newPassword.trim()) {
      SweetAlert.warning(pt('Password Required'), pt('Please enter your new password.'));
      return;
    }
    if (newPassword.trim().length < 6) {
      SweetAlert.warning(pt('Password Too Short'), pt('Password must be at least 6 characters long.'));
      return;
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      SweetAlert.error(pt('Passwords Mismatch'), pt('The passwords entered do not match.'));
      return;
    }

    setChangingPassword(true);
    try {
      if (isStudent) {
        const response = await api.post('/students/change-password', { newPassword: newPassword.trim() });
        if (response.data?.success !== false) {
          await biometricAuthService.updateStoredPasswordIfEnabled(studentIdentifiers, newPassword.trim());
          if (admissionNo || student?.username) {
            passwordManagerService.saveCredential(admissionNo || student?.username, newPassword.trim()).catch(() => {});
          }
          SweetAlert.success(pt('Password Updated'), pt('Your password has been updated successfully.'));
          setPasswordModalVisible(false);
          setNewPassword('');
          setConfirmPassword('');
          setCurrentPassword('');
          return;
        }
      }
      await authService.changePassword(currentPassword, newPassword.trim());
      SweetAlert.success(pt('Password Updated'), pt('Your password has been updated successfully.'));
      setPasswordModalVisible(false);
      setNewPassword('');
      setConfirmPassword('');
      setCurrentPassword('');
    } catch (err: any) {
      SweetAlert.error(
        pt('Password Change Failed'),
        err.response?.data?.message || pt('Unable to update password. Please check your credentials.')
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const enableBiometricWithCredentials = async (username: string, passwordValue: string) => {
    const authRes = await biometricAuthService.authenticate(
      `Verify your ${biometricLabel.toLowerCase()} to enable quick sign-in`
    );
    if (!authRes.success) {
      if (authRes.error && authRes.error !== 'cancelled') SweetAlert.error('Verification Failed', authRes.error);
      return;
    }
    const saved = await biometricAuthService.enableBiometricLogin(
      username,
      passwordValue,
      student?.name || student?.student_name,
      studentIdentifiers
    );
    if (saved) {
      setBiometricEnabled(true);
      SweetAlert.success(
        `${biometricLabel} Enabled`,
        `You can now use ${biometricLabel.toLowerCase()} to sign in on the login screen.`
      );
    } else {
      SweetAlert.error('Setup Failed', 'Could not save biometric login securely on this device.');
    }
  };

  const handleToggleBiometric = async (nextValue: boolean) => {
    if (togglingBiometric) return;
    if (!nextValue) {
      setTogglingBiometric(true);
      try {
        await biometricAuthService.disableBiometricLogin(studentIdentifiers);
        setBiometricEnabled(false);
        SweetAlert.success(`${biometricLabel} Disabled`, `${biometricLabel} login has been turned off.`);
      } finally {
        setTogglingBiometric(false);
      }
      return;
    }
    if (!biometricEnrolled) {
      SweetAlert.warning(
        `No ${biometricLabel} Enrolled`,
        `Please enroll a ${biometricLabel.toLowerCase()} in your device settings first.`
      );
      return;
    }
    setTogglingBiometric(true);
    try {
      const savedList = await passwordManagerService.getSavedCredentials();
      const candidates = [admissionNo, student?.pin_no, student?.username]
        .filter(Boolean)
        .map((v) => String(v).trim().toLowerCase());
      const match = savedList.find((c) => candidates.includes(c.username.toLowerCase()));
      if (match) await enableBiometricWithCredentials(match.username, match.password);
      else {
        setBiometricConfirmPassword('');
        setBiometricPasswordModalVisible(true);
      }
    } finally {
      setTogglingBiometric(false);
    }
  };

  const handleConfirmPasswordForBiometric = async () => {
    const cleanPass = biometricConfirmPassword;
    const loginId = (admissionNo || student?.pin_no || student?.username || '').trim();
    if (!cleanPass || !loginId) {
      SweetAlert.warning('Password Required', 'Please enter your current password.');
      return;
    }
    setTogglingBiometric(true);
    try {
      await authService.studentLogin({ rollNumber: loginId, username: loginId, password: cleanPass });
      await passwordManagerService.saveCredential(loginId, cleanPass);
      setBiometricPasswordModalVisible(false);
      setBiometricConfirmPassword('');
      await enableBiometricWithCredentials(loginId, cleanPass);
    } catch (err: any) {
      SweetAlert.error('Invalid Password', err?.response?.data?.message || 'The password you entered is incorrect.');
    } finally {
      setTogglingBiometric(false);
    }
  };

  const handleLogout = () => {
    SweetAlert.confirm({
      title: pt('Sign Out'),
      message: pt('Are you sure you want to log out of your account?'),
      icon: 'logout',
      confirmText: pt('Sign Out'),
      cancelText: pt('Cancel'),
      isDestructive: true,
      onConfirm: logout,
    });
  };

  const moduleRows = useMemo(() => {
    return [
      { key: 'transport', code: 'Lb', bg: '#E0F2FE', color: '#0284C7', label: 'Live bus', route: '/student-module/transport', show: hasTransportPass && isEnabled('live-bus') },
      { key: 'hostel', code: 'Hs', bg: '#E6FBF6', color: '#0D9488', label: 'Hostel', route: '/student-module/hostel', show: hasHostelAccount && isEnabled('hostel') },
      { key: 'library', code: 'Lb', bg: '#EEF2FF', color: '#4F46E5', label: 'Library', route: '/student-module/library', show: isEnabled('library') },
      { key: 'placements', code: 'Pl', bg: '#ECFDF5', color: '#059669', label: 'Placements', route: '/student-module/placements', show: isEnabled('placements') },
      { key: 'assignments', code: 'As', bg: '#FFF7ED', color: '#EA580C', label: 'Assignments', route: '/student-module/assignments', show: isEnabled('assignments') },
      { key: 'events', code: 'Ev', bg: '#FDF2F8', color: '#DB2777', label: 'Events', route: '/(tabs)/announcements?tab=events', show: isEnabled('events') },
      { key: 'my-tickets', code: 'Rq', bg: '#FFF7ED', color: '#EA580C', label: 'Requests', route: '/student-module/my-tickets', show: isEnabled('requests') },
      { key: 'services', code: 'Ct', bg: '#FDF2F8', color: '#DB2777', label: 'Certificates', route: '/student-module/services', show: isEnabled('certificates') },
      { key: 'announcements', code: 'Nl', bg: '#FEF3C7', color: '#D97706', label: 'Newsletter', route: '/(tabs)/announcements?tab=announcements', show: isEnabled('newsletter') },
      { key: 'achievements', code: 'Ac', bg: '#F3E8FF', color: '#7C3AED', label: 'Achievements', route: '/student-module/achievements', show: isEnabled('achievements') },
    ].filter((r) => r.show);
  }, [hasTransportPass, hasHostelAccount, layoutSettings]);

  const appVersion = Constants.expoConfig?.version || '1.0.0';

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <View style={[styles.screenHeader, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
        <Text style={styles.screenTitle}>{showStudentDetails ? 'Me' : 'Staff Profile'}</Text>
      </View>

      {loading ? (
        <ProfileSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 16) + 92 },
          ]}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0B1E36" />}
        >
          {showStudentDetails ? (
            <>
              {/* Registration Banner (only if not completed) */}
              {!isRegistrationCompleted && isEnabled('semester-registration') && (
                <View style={styles.regBanner}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.regBannerTitle}>
                      {semesterVal ? `Semester ${semesterVal} registration is open` : 'Semester registration is open'}
                    </Text>
                    <Text style={styles.regBannerSub}>
                      Complete your verification & registration steps
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.regContinueBtn}
                    onPress={() => router.push('/student-module/semester-registration' as any)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.regContinueBtnText}>Continue</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Dark Navy Student ID Card */}
              <TouchableOpacity
                style={styles.idCard}
                onPress={() => setShowIdCardModal(true)}
                activeOpacity={0.92}
              >
                <View style={styles.idCardArc} pointerEvents="none" />

                <View style={styles.idCardTopRow}>
                  <View style={styles.idCollegeRow}>
                    <View style={styles.idCollegeBadge}>
                      <Image
                        source={require('../../assets/campo-icon.png')}
                        style={styles.idCollegeLogo}
                        resizeMode="contain"
                      />
                    </View>
                    <Text style={styles.idCollegeName} numberOfLines={2}>
                      {collegeName}
                    </Text>
                  </View>
                  <View style={styles.validPill}>
                    <Text style={styles.validPillText}>{validityStr}</Text>
                  </View>
                </View>

                <View style={styles.idProfileRow}>
                  <View style={styles.idAvatarBox}>
                    {photoUrl ? (
                      <Image source={{ uri: photoUrl }} style={styles.idAvatarImg} />
                    ) : (
                      <Text style={styles.idAvatarInitials}>{initials}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.idStudentName} numberOfLines={2}>
                      {studentName}
                    </Text>
                    <Text style={styles.idMetaText} numberOfLines={1}>
                      {[courseVal, branchVal, yearLabel].filter(Boolean).join(' • ')}
                    </Text>
                    <Text style={styles.idMetaText}>Roll {pinNo}</Text>
                    {bloodGroup ? (
                      <Text style={styles.idMetaText}>Blood group {bloodGroup}</Text>
                    ) : null}
                  </View>
                </View>

                <View style={styles.idQrCard}>
                  <View style={styles.compactQrBox}>
                    {compactQr.map((row, rIdx) => (
                      <View key={rIdx} style={{ flexDirection: 'row' }}>
                        {row.map((cell, cIdx) => (
                          <View
                            key={cIdx}
                            style={{
                              width: 4.5,
                              height: 4.5,
                              backgroundColor: cell ? '#0B1E36' : '#FFFFFF',
                            }}
                          />
                        ))}
                      </View>
                    ))}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.idQrTitle}>Scan at gate, library & canteen</Text>
                    <Text style={styles.idQrSub}>Works offline • Tap for full ID</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* Semester Registration Row Card */}
              {isEnabled('semester-registration') && (
                <TouchableOpacity
                  style={styles.quickLinkCard}
                  onPress={() => router.push('/student-module/semester-registration' as any)}
                  activeOpacity={0.85}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.quickLinkTitle}>Semester registration</Text>
                    <Text style={styles.quickLinkSub}>
                      {semesterVal ? `Semester ${semesterVal} • ` : ''}
                      {isRegistrationCompleted ? 'Completed' : 'Pending completion'}
                    </Text>
                  </View>
                  <ChevronRight size={18} color="#64748B" />
                </TouchableOpacity>
              )}

              {/* My Certifications / Services Row Card */}
              <TouchableOpacity
                style={styles.quickLinkCard}
                onPress={() => router.push('/student-module/services' as any)}
                activeOpacity={0.85}
              >
                <View style={styles.certIconBox}>
                  <Award size={20} color="#D97706" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.quickLinkTitle}>My certifications & requests</Text>
                  <Text style={styles.quickLinkSub}>Bonafide, study & transfer certificates</Text>
                </View>
                <ChevronRight size={18} color="#64748B" />
              </TouchableOpacity>

              {/* MY DETAILS CARD */}
              <View style={styles.detailsCard}>
                <View style={styles.detailsHeader}>
                  <View style={styles.tealAccentBar} />
                  <Text style={styles.detailsTitle}>My details</Text>
                </View>

                {/* 4-Tab Pill Switcher */}
                <View style={styles.detailsTabsTrack}>
                  {(['student', 'parents', 'guardian', 'scholarship'] as const).map((tabKey) => {
                    const isActive = activeTab === tabKey;
                    const label = tabKey.charAt(0).toUpperCase() + tabKey.slice(1);
                    return (
                      <TouchableOpacity
                        key={tabKey}
                        style={[styles.detailsTabPill, isActive && styles.detailsTabPillActive]}
                        onPress={() => setActiveTab(tabKey)}
                        activeOpacity={0.85}
                      >
                        <Text
                          style={[
                            styles.detailsTabText,
                            isActive && styles.detailsTabTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {activeTab === 'student' && (
                  <>
                    <Text style={styles.subSectionKicker}>PERSONAL</Text>
                    <DetailRow
                      label="Full name"
                      value={studentName}
                      onEdit={isStudent ? () => handleOpenEditModal('name') : undefined}
                    />
                    <DetailRow label="Date of birth" value={dob} />
                    <DetailRow label="Gender" value={gender} />
                    <DetailRow label="Blood group" value={bloodGroup || '—'} />
                    <DetailRow label="Aadhaar" value={maskedAadhaar} />
                    <DetailRow
                      label="Mobile"
                      value={studentMobile || '—'}
                      onEdit={isStudent ? () => handleOpenEditModal('mobile') : undefined}
                    />
                    <DetailRow
                      label="Email"
                      value={studentEmail}
                      onEdit={isStudent ? () => handleOpenEditModal('email') : undefined}
                    />
                    <DetailRow
                      label="Address"
                      value={studentAddress}
                      onEdit={isStudent ? () => handleOpenEditModal('address') : undefined}
                      isLast
                    />

                    <Text style={[styles.subSectionKicker, { marginTop: 18 }]}>ACADEMIC</Text>
                    <DetailRow label="Roll number" value={pinNo} />
                    <DetailRow
                      label="Programme"
                      value={[courseVal, branchVal].filter(Boolean).join(' • ') || '—'}
                    />
                    <DetailRow
                      label="Year & section"
                      value={[yearLabel, sectionVal ? `Section ${sectionVal}` : ''].filter(Boolean).join(' • ') || '—'}
                    />
                    <DetailRow label="Admission date" value={admissionDate} />
                    <DetailRow label="Admission category" value={quotaVal} isLast />

                    {isStudent && (
                      <Text style={styles.detailsHelperNote}>
                        Tap the pencil to request a correction. Details marked without a pencil can only be changed by the office.
                      </Text>
                    )}
                  </>
                )}

                {activeTab === 'parents' && (
                  <>
                    <Text style={styles.subSectionKicker}>PARENTS</Text>
                    <DetailRow label="Father name" value={fatherName} />
                    <DetailRow label="Father mobile" value={fatherMobile} />
                    <DetailRow label="Mother name" value={motherName} />
                    <DetailRow label="Mother mobile" value={motherMobile} isLast />
                  </>
                )}

                {activeTab === 'guardian' && (
                  <>
                    <Text style={styles.subSectionKicker}>GUARDIAN</Text>
                    <DetailRow label="Guardian name" value={guardianName} />
                    <DetailRow label="Guardian mobile" value={guardianMobile} />
                    <DetailRow label="Emergency contact" value={fatherMobile} isLast />
                  </>
                )}

                {activeTab === 'scholarship' && (
                  <>
                    <Text style={styles.subSectionKicker}>SCHOLARSHIP & CATEGORY</Text>
                    <DetailRow label="Scholarship status" value={scholarStatus} />
                    <DetailRow label="Category / Caste" value={casteVal} />
                    <DetailRow label="Admission quota" value={quotaVal} isLast />
                  </>
                )}
              </View>

              {/* CHANGE REQUESTS CARD (only when requests exist) */}
              {isStudent && changeRequests.length > 0 && (
                <View style={styles.detailsCard}>
                  <View style={styles.changeReqHeader}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={styles.tealAccentBar} />
                      <Text style={styles.detailsTitle}>Change requests</Text>
                    </View>
                    <Text style={styles.changeReqCount}>{changeRequests.length}</Text>
                  </View>

                  {changeRequests.slice(0, 5).map((reqItem: any, idx: number) => {
                    let changesObj: Record<string, any> = {};
                    try {
                      changesObj =
                        typeof reqItem.requested_changes === 'string'
                          ? JSON.parse(reqItem.requested_changes)
                          : reqItem.requested_changes || {};
                    } catch {}
                    const firstField = Object.keys(changesObj)[0] || 'profile';
                    const newVal = changesObj[firstField];
                    const statusUpper = String(reqItem.status || 'pending').toUpperCase();
                    const isApproved = statusUpper === 'APPROVED';
                    const isRejected = statusUpper === 'REJECTED';

                    return (
                      <View
                        key={reqItem.id || idx}
                        style={[
                          styles.changeReqItem,
                          idx < Math.min(changeRequests.length, 5) - 1 && styles.rowDivider,
                        ]}
                      >
                        <View style={styles.changeReqTopRow}>
                          <Text style={styles.changeReqKicker}>STUDENT • PROFILE</Text>
                          <View
                            style={[
                              styles.statusPill,
                              isApproved
                                ? styles.statusPillApproved
                                : isRejected
                                ? styles.statusPillRejected
                                : styles.statusPillPending,
                            ]}
                          >
                            <Text
                              style={[
                                styles.statusPillText,
                                isApproved
                                  ? { color: '#0F766E' }
                                  : isRejected
                                  ? { color: '#DC2626' }
                                  : { color: '#B45309' },
                              ]}
                            >
                              {statusUpper}
                            </Text>
                          </View>
                        </View>

                        <Text style={styles.changeReqField}>
                          {firstField.replace(/_/g, ' ')}
                        </Text>

                        {newVal ? (
                          <View style={styles.diffBox}>
                            <Text style={styles.diffNewVal} numberOfLines={1}>
                              → {String(newVal)}
                            </Text>
                          </View>
                        ) : null}

                        <Text style={styles.changeReqDate}>
                          Requested {formatDate(reqItem.created_at || reqItem.createdAt)}
                        </Text>

                        {reqItem.admin_remarks || reqItem.rejection_reason ? (
                          <Text
                            style={[
                              styles.officeNote,
                              { color: isRejected ? '#DC2626' : '#0F766E' },
                            ]}
                          >
                            Office: {reqItem.admin_remarks || reqItem.rejection_reason}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              )}

              {/* MODULE LINKS & SECURITY CARD */}
              <View style={styles.modulesListCard}>
                {moduleRows.map((row, idx) => (
                  <TouchableOpacity
                    key={row.key}
                    style={[
                      styles.moduleRow,
                      (idx < moduleRows.length - 1 || isStudent) && styles.rowDivider,
                    ]}
                    onPress={() => router.push(row.route as any)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.moduleCodeBadge, { backgroundColor: row.bg }]}>
                      <Text style={[styles.moduleCodeText, { color: row.color }]}>{row.code}</Text>
                    </View>
                    <Text style={styles.moduleRowLabel}>{row.label}</Text>
                    <ChevronRight size={17} color="#64748B" />
                  </TouchableOpacity>
                ))}

                {isStudent && !isParent && (
                  <TouchableOpacity
                    style={[
                      styles.moduleRow,
                      biometricSupported && styles.rowDivider,
                    ]}
                    onPress={() => setPasswordModalVisible(true)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.moduleCodeBadge, { backgroundColor: '#F1F5F9' }]}>
                      <Lock size={17} color="#0B1E36" />
                    </View>
                    <Text style={styles.moduleRowLabel}>Change password</Text>
                    <ChevronRight size={17} color="#64748B" />
                  </TouchableOpacity>
                )}

                {isStudent && !isParent && biometricSupported && (
                  <View style={styles.moduleRow}>
                    <View style={[styles.moduleCodeBadge, { backgroundColor: '#E6FBF6' }]}>
                      <Fingerprint size={18} color="#0D9488" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.moduleRowLabel}>{biometricLabel} login</Text>
                      <Text style={styles.moduleRowSub}>
                        {biometricEnrolled ? 'Quick sign-in on this device' : 'Not enrolled in device settings'}
                      </Text>
                    </View>
                    <Switch
                      value={biometricEnabled}
                      onValueChange={handleToggleBiometric}
                      disabled={togglingBiometric}
                      trackColor={{ false: '#CBD5E1', true: '#5EEAD4' }}
                      thumbColor={biometricEnabled ? '#0D9488' : '#F8FAFC'}
                    />
                  </View>
                )}
              </View>
            </>
          ) : (
            /* Staff Fallback Card */
            <View style={styles.detailsCard}>
              <DetailRow label="Name" value={student?.name || 'Staff Member'} />
              <DetailRow label="Username" value={student?.username || '—'} />
              <DetailRow label="Role" value={student?.role || userType || 'Staff'} isLast />
            </View>
          )}

          {/* Sign Out Card */}
          <TouchableOpacity
            style={styles.signOutCard}
            onPress={handleLogout}
            activeOpacity={0.85}
          >
            <LogOut size={18} color="#DC2626" />
            <Text style={styles.signOutText}>Sign out</Text>
          </TouchableOpacity>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>{collegeName}</Text>
            <Text style={styles.footerSubText}>Powered by Campo • version {appVersion}</Text>
          </View>
        </ScrollView>
      )}

      {/* Confirm Password Modal to Enable Biometric Login */}
      <Modal
        visible={biometricPasswordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setBiometricPasswordModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setBiometricPasswordModalVisible(false)}
              hitSlop={8}
            >
              <X size={18} color="#64748B" />
            </TouchableOpacity>

            <View style={styles.modalHeaderCenter}>
              <View style={styles.modalIconBox}>
                <Fingerprint size={22} color="#0B1E36" />
              </View>
              <Text style={styles.modalTitle}>Enable {biometricLabel} Login</Text>
              <Text style={styles.modalSubtitle}>
                Enter your current password once to link {biometricLabel.toLowerCase()} sign-in.
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Current Password</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder="Enter your password"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  value={biometricConfirmPassword}
                  onChangeText={setBiometricConfirmPassword}
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => setBiometricPasswordModalVisible(false)}
                disabled={togglingBiometric}
              >
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnSubmit, togglingBiometric && { opacity: 0.7 }]}
                onPress={handleConfirmPasswordForBiometric}
                disabled={togglingBiometric}
              >
                {togglingBiometric ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnSubmitText}>Verify & Enable</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setPasswordModalVisible(false)}
              hitSlop={8}
            >
              <X size={18} color="#64748B" />
            </TouchableOpacity>

            <View style={styles.modalHeaderCenter}>
              <View style={styles.modalIconBox}>
                <Lock size={22} color="#0B1E36" />
              </View>
              <Text style={styles.modalTitle}>{pt('Change Password')}</Text>
              <Text style={styles.modalSubtitle}>
                {pt('Protect your account with a secure password')}
              </Text>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{pt('New Password')}</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder={pt('Min. 6 characters')}
                  placeholderTextColor="#94A3B8"
                  value={newPassword}
                  onChangeText={setNewPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword(!showPassword)}
                  hitSlop={8}
                >
                  {showPassword ? <EyeOff size={18} color="#64748B" /> : <Eye size={18} color="#64748B" />}
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>{pt('Confirm New Password')}</Text>
              <View style={styles.inputWrapper}>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder={pt('Re-enter new password')}
                  placeholderTextColor="#94A3B8"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => setPasswordModalVisible(false)}
                disabled={changingPassword}
              >
                <Text style={styles.modalBtnCancelText}>{pt('Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnSubmit]}
                onPress={handleChangePassword}
                disabled={changingPassword}
              >
                {changingPassword ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnSubmitText}>{pt('Update Password')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal
        visible={profileModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setProfileModalVisible(false)}
              hitSlop={8}
            >
              <X size={18} color="#64748B" />
            </TouchableOpacity>

            <View style={styles.modalHeaderCenter}>
              <View style={styles.modalIconBox}>
                <Edit3 size={22} color="#0B1E36" />
              </View>
              <Text style={styles.modalTitle}>{pt('Request Profile Update')}</Text>
              <Text style={styles.modalSubtitle}>
                {pt('Submitted changes are reviewed and approved by college authorities.')}
              </Text>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 360 }}>
              {editingField === 'name' && (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{pt('Full Name')}</Text>
                  <TextInput
                    style={styles.modalTextInput}
                    placeholder={pt('Enter full name')}
                    placeholderTextColor="#94A3B8"
                    value={editName}
                    onChangeText={setEditName}
                    autoFocus
                  />
                </View>
              )}

              {editingField === 'mobile' && (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{pt('Student Mobile Number')}</Text>
                  <TextInput
                    style={styles.modalTextInput}
                    placeholder={pt('10-digit mobile number')}
                    placeholderTextColor="#94A3B8"
                    value={editMobile}
                    onChangeText={setEditMobile}
                    keyboardType="phone-pad"
                    autoFocus
                  />
                </View>
              )}

              {editingField === 'email' && (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{pt('Email Address')}</Text>
                  <TextInput
                    style={styles.modalTextInput}
                    placeholder="name@example.com"
                    placeholderTextColor="#94A3B8"
                    value={editEmail}
                    onChangeText={setEditEmail}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoFocus
                  />
                </View>
              )}

              {editingField === 'address' && (
                <>
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>{pt('Full Residential Address')}</Text>
                    <TextInput
                      style={[styles.modalTextInput, { height: 64, textAlignVertical: 'top' }]}
                      placeholder={pt('House/Door No, Street name')}
                      placeholderTextColor="#94A3B8"
                      value={editAddress}
                      onChangeText={setEditAddress}
                      multiline
                      autoFocus
                    />
                  </View>

                  <View style={styles.inputRow}>
                    <View style={{ flex: 1, marginRight: 6 }}>
                      <Text style={styles.inputLabel}>{pt('City / Village')}</Text>
                      <TextInput
                        style={styles.modalTextInput}
                        placeholder={pt('City or Village')}
                        placeholderTextColor="#94A3B8"
                        value={editCity}
                        onChangeText={setEditCity}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 6 }}>
                      <Text style={styles.inputLabel}>{pt('Mandal')}</Text>
                      <TextInput
                        style={styles.modalTextInput}
                        placeholder={pt('Mandal name')}
                        placeholderTextColor="#94A3B8"
                        value={editMandal}
                        onChangeText={setEditMandal}
                      />
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>{pt('District')}</Text>
                    <TextInput
                      style={styles.modalTextInput}
                      placeholder={pt('District')}
                      placeholderTextColor="#94A3B8"
                      value={editDistrict}
                      onChangeText={setEditDistrict}
                    />
                  </View>
                </>
              )}
            </ScrollView>

            <View style={styles.modalButtonsRow}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => setProfileModalVisible(false)}
                disabled={submittingProfileRequest}
              >
                <Text style={styles.modalBtnCancelText}>{pt('Cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnSubmit]}
                onPress={handleProfileRequest}
                disabled={submittingProfileRequest}
              >
                {submittingProfileRequest ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalBtnSubmitText}>{pt('Submit Request')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Digital Student ID Card Modal */}
      {(isStudent || isParent) && (
        <DigitalStudentIdCardModal
          visible={showIdCardModal}
          onClose={() => setShowIdCardModal(false)}
          student={{
            ...displayData,
            father_name: fatherName !== '—' ? fatherName : displayData.father_name,
            parent_mobile1: fatherMobile !== '—' ? fatherMobile : displayData.parent_mobile1,
            parent_mobile: fatherMobile !== '—' ? fatherMobile : displayData.parent_mobile,
            student_mobile: studentMobile || displayData.student_mobile,
          }}
          getStudentData={getStudentData}
        />
      )}
    </View>
  );
}

const DetailRow: React.FC<{
  label: string;
  value: string;
  onEdit?: () => void;
  isLast?: boolean;
}> = ({ label, value, onEdit, isLast }) => (
  <View style={[styles.detailRow, !isLast && styles.rowDivider]}>
    <View style={{ flex: 1, paddingRight: 10 }}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || '—'}</Text>
    </View>
    {onEdit && (
      <TouchableOpacity style={styles.pencilBtn} onPress={onEdit} activeOpacity={0.75}>
        <Pencil size={15} color="#0D9488" />
      </TouchableOpacity>
    )}
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  screenHeader: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#F1F5F9',
  },
  screenTitle: {
    fontSize: 28,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.5,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },

  // Registration Banner
  regBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 14,
  },
  regBannerTitle: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#9A3412',
    marginBottom: 2,
  },
  regBannerSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#B45309',
  },
  regContinueBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  regContinueBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FontFamily.bold,
  },

  // Dark Navy Student ID Card
  idCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  idCardArc: {
    position: 'absolute',
    left: -40,
    bottom: -40,
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(20, 184, 166, 0.16)',
  },
  idCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 18,
  },
  idCollegeRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  idCollegeBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  idCollegeLogo: {
    width: 28,
    height: 28,
  },
  idCollegeName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FontFamily.bold,
    lineHeight: 17,
  },
  validPill: {
    backgroundColor: '#5EEAD4',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  validPillText: {
    color: '#0B1E36',
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
  },
  idProfileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 18,
  },
  idAvatarBox: {
    width: 70,
    height: 70,
    borderRadius: 18,
    backgroundColor: '#1E3A5F',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  idAvatarImg: {
    width: '100%',
    height: '100%',
  },
  idAvatarInitials: {
    color: '#5EEAD4',
    fontSize: 22,
    fontFamily: FontFamily.bold,
  },
  idStudentName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontFamily: FontFamily.bold,
    marginBottom: 3,
  },
  idMetaText: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    lineHeight: 18,
  },
  idQrCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
  },
  compactQrBox: {
    padding: 4,
    backgroundColor: '#FFFFFF',
  },
  idQrTitle: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  idQrSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },

  // Quick Link Cards
  quickLinkCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  certIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLinkTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 2,
  },
  quickLinkSub: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },

  // My Details Card
  detailsCard: {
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
  detailsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  tealAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  detailsTitle: {
    fontSize: 17,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  detailsTabsTrack: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  detailsTabPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsTabPillActive: {
    backgroundColor: '#FFFFFF',
  },
  detailsTabText: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  detailsTabTextActive: {
    color: '#0B1E36',
    fontFamily: FontFamily.bold,
  },
  subSectionKicker: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    color: '#0D9488',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailLabel: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
    lineHeight: 20,
  },
  pencilBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#E6FBF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsHelperNote: {
    marginTop: 12,
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    lineHeight: 17,
  },

  // Change Requests Card
  changeReqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  changeReqCount: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0D9488',
  },
  changeReqItem: {
    paddingVertical: 12,
  },
  changeReqTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  changeReqKicker: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    color: '#0D9488',
    letterSpacing: 0.5,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  statusPillApproved: {
    backgroundColor: '#CCFBF1',
  },
  statusPillRejected: {
    backgroundColor: '#FEE2E2',
  },
  statusPillPending: {
    backgroundColor: '#FEF3C7',
  },
  statusPillText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
  },
  changeReqField: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    textTransform: 'capitalize',
    marginBottom: 6,
  },
  diffBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 6,
  },
  diffNewVal: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
  },
  changeReqDate: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  officeNote: {
    marginTop: 4,
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
  },

  // Modules & Security List Card
  modulesListCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginBottom: 14,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
  },
  moduleCodeBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleCodeText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
  },
  moduleRowLabel: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
  },
  moduleRowSub: {
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 1,
  },

  // Sign out & Footer
  signOutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 18,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  signOutText: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
  },
  footer: {
    alignItems: 'center',
    gap: 2,
    paddingBottom: 12,
  },
  footerText: {
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: '#64748B',
    textAlign: 'center',
  },
  footerSubText: {
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    color: '#94A3B8',
    textAlign: 'center',
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(11, 30, 54, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
  },
  modalCloseBtn: {
    position: 'absolute',
    right: 16,
    top: 16,
    zIndex: 10,
    padding: 4,
  },
  modalHeaderCenter: {
    alignItems: 'center',
    marginBottom: 16,
  },
  modalIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#E6FBF6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalTextInput: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FontFamily.medium,
    color: '#0B1E36',
  },
  eyeBtn: {
    paddingHorizontal: 12,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  modalBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnCancel: {
    backgroundColor: '#F1F5F9',
  },
  modalBtnCancelText: {
    color: '#475569',
    fontSize: 14,
    fontFamily: FontFamily.bold,
  },
  modalBtnSubmit: {
    backgroundColor: '#0B1E36',
  },
  modalBtnSubmitText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: FontFamily.bold,
  },
});
