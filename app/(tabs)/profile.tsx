import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  User,
  UserCheck,
  Users,
  Mail,
  Phone,
  PhoneCall,
  Building2,
  GraduationCap,
  Calendar,
  MapPin,
  Lock,
  Edit3,
  Clock,
  AlertCircle,
  LogOut,
  ShieldAlert,
  BookOpen,
  KeyRound,
  X,
  Eye,
  EyeOff,
  CreditCard,
  Compass,
  FileText,
  Award,
  Heart,
  Landmark,
  Fingerprint,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import SweetAlert from '../../src/components/SweetAlert';
import Header from '../../src/components/Header';
import { ProfileSkeleton } from '../../src/components/SkeletonLoader';
import api, { getStaticFileUrl } from '../../src/config/api';
import authService from '../../src/services/authService';
import parentService from '../../src/services/parentService';
import passwordManagerService from '../../src/services/passwordManagerService';
import biometricAuthService from '../../src/services/biometricAuthService';
import DigitalStudentIdCardModal from '../../src/components/DigitalStudentIdCardModal';
import { useParentTranslation } from '../../src/utils/parentTranslations';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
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

  // Profile Requests State
  const [pendingRequest, setPendingRequest] = useState<any>(null);
  const [latestRequest, setLatestRequest] = useState<any>(null);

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

  // Digital ID Card State
  const [showIdCardModal, setShowIdCardModal] = useState(false);

  // Active Tab State (Personal | Contact | Academic)
  const [activeTab, setActiveTab] = useState<'personal' | 'contact' | 'academic'>('personal');

  // Edit Profile Modal State
  const [profileModalVisible, setProfileModalVisible] = useState(false);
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
        // In parent login, concurrently query parent profile, dashboard summary, children list, and student record
        const [profileRes, summaryRes, childrenRes, studentRes] = await Promise.allSettled([
          parentService.getProfile(),
          parentService.getDashboardSummary(),
          parentService.getChildren(),
          admissionNo ? api.get(`/students/${encodeURIComponent(admissionNo)}`) : Promise.resolve(null),
        ]);

        let merged: any = { ...(user || {}) };

        // 1. Merge matched child from getChildren
        if (childrenRes.status === 'fulfilled' && Array.isArray(childrenRes.value)) {
          const matchedChild = childrenRes.value.find(
            (c: any) =>
              c.admission_number === admissionNo ||
              c.pin_no === (user as any)?.pin_no ||
              String(c.id) === String((user as any)?.studentId)
          );
          if (matchedChild) {
            merged = { ...merged, ...matchedChild };
          }
        }

        // 2. Merge student from dashboard summary
        if (summaryRes.status === 'fulfilled' && summaryRes.value) {
          const s = summaryRes.value.student || summaryRes.value;
          if (s && typeof s === 'object') {
            merged = { ...merged, ...s };
          }
        }

        // 3. Merge from getProfile (unwrapping nested student / ward / data if present)
        if (profileRes.status === 'fulfilled' && profileRes.value) {
          const p = profileRes.value;
          if (p && typeof p === 'object') {
            const studentInside = p.student || p.ward || p.data;
            if (studentInside && typeof studentInside === 'object') {
              merged = { ...merged, ...p, ...studentInside };
            } else {
              merged = { ...merged, ...p };
            }
          }
        }

        // 4. Merge full database record from /students/:admissionNo (if accessible with parent token)
        if (studentRes.status === 'fulfilled' && studentRes.value?.data) {
          const sData = studentRes.value.data?.data || studentRes.value.data?.student || studentRes.value.data;
          if (sData && typeof sData === 'object') {
            merged = { ...merged, ...sData };
          }
        }

        setStudentData(merged);
      } else {
        const res = await api.get(`/students/${encodeURIComponent(admissionNo)}`);
        if (res.data?.success && res.data.data) {
          setStudentData(res.data.data);
        } else if (res.data && typeof res.data === 'object') {
          setStudentData(res.data.data || res.data.student || res.data);
        }
      }
    } catch {
      // Keep existing data or user fallback
    }
  }, [admissionNo, userType, user]);

  const fetchStudentRequests = useCallback(async () => {
    if (!isStudent) return;
    try {
      const res = await api.get('/profile-changes/my-requests');
      if (res.data?.success && Array.isArray(res.data.data)) {
        const pending = res.data.data.find((r: any) => r.status === 'pending');
        setPendingRequest(pending || null);
        if (res.data.data.length > 0) {
          setLatestRequest(res.data.data[0]);
        }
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

  // Case-insensitive lookup in student_data JSON dictionary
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

  const formatDate = (rawDate: any) => {
    if (!rawDate || rawDate === 'N/A' || rawDate === '—') return '—';
    try {
      const str = rawDate.toString().trim();
      if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        const parts = str.split('T')[0].split('-');
        if (parts.length === 3) {
          const [y, m, d] = parts;
          return `${d}/${m}/${y}`;
        }
      }
      const parsed = new Date(str);
      if (!isNaN(parsed.getTime())) {
        const day = String(parsed.getDate()).padStart(2, '0');
        const month = String(parsed.getMonth() + 1).padStart(2, '0');
        const year = parsed.getFullYear();
        return `${day}/${month}/${year}`;
      }
    } catch {
      // return fallback
    }
    return String(rawDate);
  };

  const photoRaw = displayData.student_photo || displayData.avatarUrl;
  const photoUrl = photoRaw ? getStaticFileUrl(photoRaw) : null;

  const courseVal =
    displayData.course ||
    getStudentData('Program') ||
    getStudentData('Course') ||
    '';
  const branchVal =
    displayData.branch ||
    getStudentData('Branch') ||
    getStudentData('Branch Name') ||
    '';
  const courseBranch =
    courseVal && branchVal && courseVal !== branchVal
      ? `${courseVal} - ${branchVal}`
      : courseVal || branchVal || '—';

  // Helper to extract non-empty, clean string value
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

  // Student Mobile
  const studentMobile =
    getVal(displayData.student_mobile) ||
    getVal(displayData.studentMobile) ||
    getVal(displayData.mobile) ||
    getVal(displayData.phone) ||
    getVal(student?.mobile) ||
    getVal(getStudentData('Student Mobile', '')) ||
    getVal(getStudentData('Student Mobile number', '')) ||
    getVal(getStudentData('Student Mobile No', '')) ||
    getVal(getStudentData('Mobile', '')) ||
    getVal(getStudentData('Mobile Number', '')) ||
    '';

  // Father Name
  const fatherName =
    getVal(displayData.father_name) ||
    getVal(displayData.fatherName) ||
    getVal(displayData.father) ||
    getVal(displayData.father_name_english) ||
    getVal(displayData.guardian_name) ||
    getVal(displayData.parent_name) ||
    getVal(getStudentData('Father Name', '')) ||
    getVal(getStudentData("Father's Name", '')) ||
    getVal(getStudentData('Father', '')) ||
    getVal(getStudentData('FATHER NAME', '')) ||
    getVal(getStudentData('Father_Name', '')) ||
    getVal(getStudentData('Guardian Name', '')) ||
    getVal(getStudentData('Parent Name', '')) ||
    getVal((user as any)?.father_name) ||
    getVal((user as any)?.fatherName) ||
    '-';

  // Father Mobile / Number
  const rawFatherMobile =
    getVal(displayData.father_mobile) ||
    getVal(displayData.fatherMobile) ||
    getVal(displayData.father_phone) ||
    getVal(displayData.fatherPhone) ||
    getVal(displayData.father_number) ||
    getVal(displayData.fatherNumber) ||
    getVal(displayData.father_contact) ||
    getVal(displayData.parent_mobile) ||
    getVal(displayData.parentMobile) ||
    getVal(displayData.parent_mobile1) ||
    getVal(displayData.parent_phone) ||
    getVal(displayData.guardian_mobile) ||
    getVal((user as any)?.parent_mobile) ||
    getVal((user as any)?.mobileNumber) ||
    getVal((user as any)?.mobile) ||
    getVal((user as any)?.phone) ||
    getVal(getStudentData('Father Mobile', '')) ||
    getVal(getStudentData('Father Mobile number', '')) ||
    getVal(getStudentData('Father Mobile No', '')) ||
    getVal(getStudentData("Father's Mobile", '')) ||
    getVal(getStudentData("Father's Mobile number", '')) ||
    getVal(getStudentData("Father's Mobile No", '')) ||
    getVal(getStudentData('Father Phone', '')) ||
    getVal(getStudentData('Father Number', '')) ||
    getVal(getStudentData('Father Contact', '')) ||
    getVal(getStudentData('Parent Mobile', '')) ||
    getVal(getStudentData('Parent Mobile Number', '')) ||
    getVal(getStudentData('Parent Mobile Number 1', '')) ||
    getVal(getStudentData('Parent Mobile 1', '')) ||
    getVal(getStudentData('Parent Phone', '')) ||
    getVal(getStudentData('Guardian Mobile', '')) ||
    '';

  const fatherMobile = rawFatherMobile || '-';

  // Mother Name
  const motherName =
    getVal(displayData.mother_name) ||
    getVal(displayData.motherName) ||
    getVal(displayData.mother) ||
    getVal(displayData.mother_name_english) ||
    getVal(getStudentData('Mother Name', '')) ||
    getVal(getStudentData("Mother's Name", '')) ||
    getVal(getStudentData('Mother', '')) ||
    getVal(getStudentData('MOTHER NAME', '')) ||
    getVal(getStudentData('Mother_Name', '')) ||
    getVal((user as any)?.mother_name) ||
    getVal((user as any)?.motherName) ||
    '-';

  // Mother Mobile / Number
  const rawMotherMobile =
    getVal(displayData.mother_mobile) ||
    getVal(displayData.motherMobile) ||
    getVal(displayData.mother_phone) ||
    getVal(displayData.motherPhone) ||
    getVal(displayData.mother_number) ||
    getVal(displayData.motherNumber) ||
    getVal(displayData.mother_contact) ||
    getVal(displayData.parent_mobile2) ||
    getVal(displayData.parentMobile2) ||
    getVal(getStudentData('Mother Mobile', '')) ||
    getVal(getStudentData('Mother Mobile number', '')) ||
    getVal(getStudentData('Mother Mobile No', '')) ||
    getVal(getStudentData("Mother's Mobile", '')) ||
    getVal(getStudentData("Mother's Mobile number", '')) ||
    getVal(getStudentData("Mother's Mobile No", '')) ||
    getVal(getStudentData('Mother Phone', '')) ||
    getVal(getStudentData('Mother Number', '')) ||
    getVal(getStudentData('Mother Contact', '')) ||
    getVal(getStudentData('Parent Mobile 2', '')) ||
    getVal(getStudentData('Parent Mobile Number 2', '')) ||
    getVal((user as any)?.mother_mobile) ||
    '';

  const motherMobile = rawMotherMobile || '-';

  // Preferred Mobile
  const rawPreferred =
    getVal(displayData.preferred_mobile) ||
    getVal(displayData.preferredMobile) ||
    getVal(displayData.preferred_phone) ||
    getVal(getStudentData('Preferred Mobile', '')) ||
    getVal(getStudentData('Preferred Mobile Number', '')) ||
    getVal(getStudentData('Preferred Mobile No', '')) ||
    getVal(getStudentData('Preferred Phone', '')) ||
    getVal(getStudentData('Preferred Number', '')) ||
    getVal(getStudentData('Preferred Contact', '')) ||
    '';

  let preferredType = 'Father Number';
  let preferredLabel = 'Father Number';
  let preferredValue = fatherMobile !== '-' ? fatherMobile : studentMobile || '-';

  if (rawPreferred) {
    const rawLower = String(rawPreferred).toLowerCase();
    if (rawLower.includes('father')) {
      preferredType = 'Father Number';
      preferredLabel = 'Father Number';
      preferredValue = fatherMobile !== '-' ? fatherMobile : rawPreferred;
    } else if (rawLower.includes('mother')) {
      preferredType = 'Mother Number';
      preferredLabel = 'Mother Number';
      preferredValue = motherMobile !== '-' ? motherMobile : rawPreferred;
    } else if (rawLower.includes('student') || rawLower.includes('same')) {
      preferredType = 'Same as Student';
      preferredLabel = 'Student Number';
      preferredValue = studentMobile || fatherMobile;
    } else if (studentMobile && rawPreferred === studentMobile) {
      preferredType = 'Same as Student';
      preferredLabel = 'Student Number';
      preferredValue = studentMobile;
    } else if (rawMotherMobile && rawPreferred === rawMotherMobile) {
      preferredType = 'Mother Number';
      preferredLabel = 'Mother Number';
      preferredValue = rawMotherMobile;
    } else if (rawFatherMobile && rawPreferred === rawFatherMobile) {
      preferredType = 'Father Number';
      preferredLabel = 'Father Number';
      preferredValue = rawFatherMobile;
    } else {
      preferredType = rawPreferred.length > 10 ? 'Father Number' : rawPreferred;
      preferredLabel = 'Father Number';
      preferredValue = rawFatherMobile || rawPreferred;
    }
  } else if (!rawFatherMobile && studentMobile) {
    preferredType = 'Same as Student';
    preferredLabel = 'Student Number';
    preferredValue = studentMobile;
  }

  // Open Edit Profile modal with pre-populated current values
  const handleOpenEditModal = () => {
    setEditMobile(
      displayData.student_mobile ||
      getStudentData('Student Mobile number') ||
      displayData.phone ||
      ''
    );
    setEditEmail(
      displayData.email || getStudentData('Email') || student?.email || ''
    );
    setEditAddress(
      displayData.student_address ||
      getStudentData('Student Address') ||
      ''
    );
    setEditCity(
      displayData.city_village || getStudentData('City') || ''
    );
    setEditMandal(
      displayData.mandal_name || getStudentData('Mandal') || ''
    );
    setEditDistrict(
      displayData.district || getStudentData('District') || ''
    );
    setProfileModalVisible(true);
  };

  const handleProfileRequest = async () => {
    const changes: Record<string, string> = {};

    const curMobile =
      displayData.student_mobile ||
      getStudentData('Student Mobile number') ||
      displayData.phone ||
      '';
    const curEmail = displayData.email || getStudentData('Email') || '';
    const curAddress =
      displayData.student_address || getStudentData('Student Address') || '';
    const curCity = displayData.city_village || getStudentData('City') || '';
    const curMandal =
      displayData.mandal_name || getStudentData('Mandal') || '';
    const curDistrict =
      displayData.district || getStudentData('District') || '';

    if (editMobile.trim() && editMobile.trim() !== curMobile.trim()) {
      changes.student_mobile = editMobile.trim();
    }
    if (editEmail.trim() && editEmail.trim() !== curEmail.trim()) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editEmail.trim())) {
        SweetAlert.warning(pt('Invalid Email'), pt('Please enter a valid email address.'));
        return;
      }
      changes.email = editEmail.trim();
    }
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

    if (Object.keys(changes).length === 0) {
      SweetAlert.info(
        pt('No Changes Detected'),
        pt('You have not changed any details to submit for review.')
      );
      return;
    }

    setSubmittingProfileRequest(true);
    try {
      await api.post('/profile-changes/request', {
        requested_changes: changes,
      });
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
    () =>
      [admissionNo, student?.pin_no, student?.username]
        .filter(Boolean)
        .map((v) => String(v).trim()),
    [admissionNo, student?.pin_no, student?.username]
  );

  // Load biometric status for the currently logged-in student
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
        const response = await api.post('/students/change-password', {
          newPassword: newPassword.trim(),
        });
        if (response.data?.success !== false) {
          await biometricAuthService.updateStoredPasswordIfEnabled(
            studentIdentifiers,
            newPassword.trim()
          );
          if (admissionNo || student?.username) {
            passwordManagerService
              .saveCredential(admissionNo || student?.username, newPassword.trim())
              .catch(() => {});
          }
          SweetAlert.success(pt('Password Updated'), pt('Your password has been updated successfully.'));
          setPasswordModalVisible(false);
          setNewPassword('');
          setConfirmPassword('');
          setCurrentPassword('');
          return;
        }
      }
      // Fallback for staff or alternative auth endpoint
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
      if (authRes.error && authRes.error !== 'cancelled') {
        SweetAlert.error('Verification Failed', authRes.error);
      }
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
        SweetAlert.success(
          `${biometricLabel} Disabled`,
          `${biometricLabel} login has been turned off for this device.`
        );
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
      if (match) {
        await enableBiometricWithCredentials(match.username, match.password);
      } else {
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
      await authService.studentLogin({
        rollNumber: loginId,
        username: loginId,
        password: cleanPass,
      });
      await passwordManagerService.saveCredential(loginId, cleanPass);
      setBiometricPasswordModalVisible(false);
      setBiometricConfirmPassword('');
      await enableBiometricWithCredentials(loginId, cleanPass);
    } catch (err: any) {
      SweetAlert.error(
        'Invalid Password',
        err?.response?.data?.message || 'The password you entered is incorrect.'
      );
    } finally {
      setTogglingBiometric(false);
    }
  };

  const handleLogout = () => {
    SweetAlert.confirm({
      title: pt('Sign Out'),
      message: pt('Are you sure you want to log out of your SDMS account?'),
      icon: 'logout',
      confirmText: pt('Sign Out'),
      cancelText: pt('Cancel'),
      isDestructive: true,
      onConfirm: logout,
    });
  };

  const parsedRequestedChanges = useMemo(() => {
    if (!pendingRequest?.requested_changes) return {};
    let ch = pendingRequest.requested_changes;
    if (typeof ch === 'string') {
      try {
        ch = JSON.parse(ch);
      } catch {
        ch = {};
      }
    }
    return typeof ch === 'object' && ch !== null ? ch : {};
  }, [pendingRequest]);

  return (
    <View style={styles.container}>
      <Header
        title="My Profile"
        subtitle="Account & Academic Records"
        showLogout={false}
        showBack
      />

      {loading ? (
        <ProfileSkeleton />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, 16) + 72 },
          ]}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          overScrollMode="never"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#1E3A8A']}
              tintColor="#1E3A8A"
            />
          }
        >
          {/* 1. HERO BANNER CARD (Vibrant Royal Blue Gradient with Building Watermark) */}
          <LinearGradient
            colors={['#0047BA', '#0052CC', '#0284C7']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            {/* Campus Architectural Building Watermark in Top Right */}
            <Building2
              size={135}
              color="rgba(255, 255, 255, 0.13)"
              style={styles.heroWatermark}
            />

            {/* Top Row: Avatar on Left, Name & Adm/Pin Pills on Right */}
            <View style={styles.heroTopRow}>
              <View style={styles.heroAvatarWrapper}>
                <View style={styles.heroAvatarCircle}>
                  {photoUrl ? (
                    <Image source={{ uri: photoUrl }} style={styles.heroAvatarImg} />
                  ) : (
                    <View style={styles.heroAvatarFallback}>
                      <User size={42} color="#0052CC" />
                    </View>
                  )}
                </View>
              </View>

              <View style={styles.heroNameCol}>
                <Text style={styles.heroStudentName} numberOfLines={2}>
                  {displayData.student_name || displayData.name || user?.name || 'Student'}
                </Text>
                <View style={styles.heroPillsRow}>
                  <View style={styles.heroPillBadge}>
                    <Text style={styles.heroPillText}>
                      {pt('Adm')}: {displayData.admission_number || student?.admission_number || '—'}
                    </Text>
                  </View>
                  <View style={styles.heroPillBadge}>
                    <Text style={styles.heroPillText}>
                      Pin:{' '}
                      {displayData.pin_no ||
                        displayData.pin_number ||
                        displayData.pin ||
                        getStudentData('PIN') ||
                        getStudentData('Pin Number') ||
                        getStudentData('Pin No') ||
                        pt('Not Assigned')}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </LinearGradient>

          {/* Subcard (Overlapping the bottom edge of blue card): Parent Details in Parent Login, Academic Subcard for others */}
          {isParent ? (
            <View style={styles.parentDetailsCard}>
              <View style={styles.parentDetailsHeader}>
                <Users size={20} color="#0047BA" />
                <Text style={styles.parentDetailsTitle}>{pt('Parent Details')}</Text>
              </View>

              <View style={styles.parentGridRow}>
                <View style={styles.parentGridCol}>
                  <Text style={styles.parentGridLabel}>{pt('Father Name')}</Text>
                  <Text style={styles.parentGridValue} numberOfLines={1}>
                    {fatherName}
                  </Text>
                </View>
                <View style={styles.parentGridCol}>
                  <Text style={styles.parentGridLabel}>{pt('Father Mobile')}</Text>
                  <Text style={styles.parentGridValue} numberOfLines={1}>
                    {fatherMobile}
                  </Text>
                </View>
              </View>

              <View style={styles.parentGridRow}>
                <View style={styles.parentGridCol}>
                  <Text style={styles.parentGridLabel}>{pt('Mother Name')}</Text>
                  <Text style={styles.parentGridValue} numberOfLines={1}>
                    {motherName}
                  </Text>
                </View>
                <View style={styles.parentGridCol}>
                  <Text style={styles.parentGridLabel}>{pt('Mother Mobile')}</Text>
                  <Text style={styles.parentGridValue} numberOfLines={1}>
                    {motherMobile}
                  </Text>
                </View>
              </View>

              <View style={[styles.parentGridRow, { marginBottom: 4 }]}>
                <View style={styles.parentGridCol}>
                  <Text style={styles.parentGridLabel}>{pt('Preferred Mobile')}</Text>
                  <Text style={styles.parentGridValue} numberOfLines={1}>
                    {preferredType}
                  </Text>
                </View>
                <View style={styles.parentGridCol}>
                  <Text style={styles.parentGridLabel}>{pt(preferredLabel)}</Text>
                  <Text style={styles.parentGridValue} numberOfLines={1}>
                    {preferredValue}
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.academicFloatingCard}>
              <View style={styles.academicRow}>
                <Building2 size={17} color="#0052CC" />
                <Text style={styles.academicRowText} numberOfLines={1}>
                  {displayData.college || getStudentData('College') || '—'}
                </Text>
              </View>

              <View style={styles.academicRow}>
                <GraduationCap size={17} color="#1E293B" />
                <Text style={styles.academicRowText} numberOfLines={1}>
                  {courseBranch}
                </Text>
              </View>

              <View style={[styles.academicRow, { borderBottomWidth: 0 }]}>
                <Calendar size={17} color="#EA580C" />
                <Text style={styles.academicRowText} numberOfLines={1}>
                  Year {displayData.current_year || getStudentData('Year') || '—'} / Sem{' '}
                  {displayData.current_semester || getStudentData('Semister') || '—'}
                </Text>
              </View>
            </View>
          )}

          {/* 2. ACTION BUTTONS ROW: Edit Profile, Password & ID Card */}
          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={[
                styles.actionBtn,
                pendingRequest ? styles.actionBtnWarning : styles.actionBtnPrimary,
              ]}
              onPress={handleOpenEditModal}
              activeOpacity={0.8}
            >
              {pendingRequest ? (
                <Clock size={14} color="#FFFFFF" />
              ) : (
                <Edit3 size={14} color="#FFFFFF" />
              )}
              <Text style={styles.actionBtnText} numberOfLines={1}>
                {pendingRequest ? pt('Pending') : pt('Edit Profile')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnDark]}
              onPress={() => setPasswordModalVisible(true)}
              activeOpacity={0.8}
            >
              <Lock size={14} color="#FFFFFF" />
              <Text style={styles.actionBtnText} numberOfLines={1}>
                {pt('Password')}
              </Text>
            </TouchableOpacity>

            {(isStudent || isParent) && (
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionBtnOrange]}
                onPress={() => setShowIdCardModal(true)}
                activeOpacity={0.8}
              >
                <CreditCard size={14} color="#FFFFFF" />
                <Text style={styles.actionBtnText} numberOfLines={1}>
                  {pt('ID Card')}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Pending Request Status Banner */}
          {pendingRequest && (
            <View style={styles.pendingBanner}>
              <View style={styles.pendingHeaderRow}>
                <View style={styles.pendingIconBox}>
                  <Clock size={16} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.pendingTitleRow}>
                    <Text style={styles.pendingTitle}>
                      {pt('Profile Change Request Under Review')}
                    </Text>
                    <View style={styles.pendingBadge}>
                      <Text style={styles.pendingBadgeText}>{pt('Pending Approval')}</Text>
                    </View>
                  </View>
                  <Text style={styles.pendingSubtitle}>
                    {pt('Your requested changes are awaiting approval from the College Principal and Super Admin.')}
                  </Text>
                </View>
              </View>

              {/* Requested Changes Chips */}
              {Object.keys(parsedRequestedChanges).length > 0 && (
                <View style={styles.chipsRow}>
                  {Object.entries(parsedRequestedChanges).map(([k, v]) => (
                    <View key={k} style={styles.chipPill}>
                      <Text style={styles.chipKey}>
                        {String(k).replace(/_/g, ' ')}:{' '}
                      </Text>
                      <Text style={styles.chipVal}>{String(v || '—')}</Text>
                    </View>
                  ))}
                </View>
              )}

              <TouchableOpacity
                style={styles.pendingViewBtn}
                onPress={handleOpenEditModal}
                activeOpacity={0.8}
              >
                <Clock size={13} color="#FFFFFF" />
                <Text style={styles.pendingViewBtnText}>{pt('View Request')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Rejection Notification Banner */}
          {!pendingRequest && latestRequest && latestRequest.status === 'rejected' && (
            <View style={styles.rejectedBanner}>
              <View style={styles.rejectedHeaderRow}>
                <View style={styles.rejectedIconBox}>
                  <AlertCircle size={16} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rejectedTitle}>
                    {pt('Previous Profile Update Request Not Approved')}
                  </Text>
                  <Text style={styles.rejectedSubtitle}>
                    {latestRequest.comments
                      ? `${pt('Remarks')}: "${latestRequest.comments}"`
                      : pt('Your previous change request was not approved.')}{' '}
                    {pt('You can review and submit an updated request.')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.rejectedEditBtn}
                onPress={handleOpenEditModal}
                activeOpacity={0.8}
              >
                <Edit3 size={13} color="#FFFFFF" />
                <Text style={styles.rejectedEditBtnText}>{pt('Edit Profile')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 3. SEGMENTED TABS PILL BAR: Personal | Contact | Academic */}
          {showStudentDetails && (
            <View style={styles.tabBarContainer}>
              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'personal' && styles.tabBtnActive]}
                onPress={() => setActiveTab('personal')}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    activeTab === 'personal' && styles.tabBtnTextActive,
                  ]}
                >
                  {pt('Personal')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'contact' && styles.tabBtnActive]}
                onPress={() => setActiveTab('contact')}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    activeTab === 'contact' && styles.tabBtnTextActive,
                  ]}
                >
                  {pt('Contact')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabBtn, activeTab === 'academic' && styles.tabBtnActive]}
                onPress={() => setActiveTab('academic')}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    activeTab === 'academic' && styles.tabBtnTextActive,
                  ]}
                >
                  {pt('Academic')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* 4. DETAILS CARD WITH ICON ROWS (Matching exact image alignment) */}
          {showStudentDetails ? (
            <View style={styles.detailsCard}>
              {/* Card Header with Icon Box */}
              <View style={styles.detailsCardHeader}>
                <View style={styles.detailsCardIconBox}>
                  {activeTab === 'personal' && <User size={16} color="#FFFFFF" />}
                  {activeTab === 'contact' && <Phone size={16} color="#FFFFFF" />}
                  {activeTab === 'academic' && <GraduationCap size={16} color="#FFFFFF" />}
                </View>
                <Text style={styles.detailsCardTitle}>
                  {activeTab === 'personal' && pt('Personal Details')}
                  {activeTab === 'contact' && pt('Contact Details')}
                  {activeTab === 'academic' && pt('Academic Details')}
                </Text>
              </View>

              {/* TAB 1: PERSONAL DETAILS */}
              {activeTab === 'personal' && (
                <View>
                  <DetailRow
                    icon={User}
                    label="Father Name"
                    value={fatherName !== '-' ? fatherName : (displayData.father_name || getStudentData('Father Name') || getStudentData('Father'))}
                  />
                  <DetailRow
                    icon={UserCheck}
                    label="Gender"
                    value={displayData.gender || getStudentData('Gender')}
                  />
                  <DetailRow
                    icon={Calendar}
                    label="Date of Birth"
                    value={formatDate(displayData.dob || getStudentData('DOB') || getStudentData('Date of Birth'))}
                  />
                  <DetailRow
                    icon={Users}
                    label="Caste / Subcaste"
                    value={displayData.caste || getStudentData('Caste') || getStudentData('Sub Caste') || getStudentData('Caste / Subcaste')}
                  />
                  <DetailRow
                    icon={CreditCard}
                    label="Aadhar Number"
                    value={displayData.adhar_no || displayData.aadhar_number || getStudentData('Adhar No') || getStudentData('Aadhar Number') || getStudentData('Aadhar')}
                  />
                  {(motherName !== '-' || displayData.mother_name || getStudentData('Mother Name')) && (
                    <DetailRow
                      icon={Heart}
                      label="Mother Name"
                      value={motherName !== '-' ? motherName : (displayData.mother_name || getStudentData('Mother Name'))}
                    />
                  )}
                  {(displayData.blood_group || getStudentData('Blood Group')) && (
                    <DetailRow
                      icon={ShieldAlert}
                      label="Blood Group"
                      value={displayData.blood_group || getStudentData('Blood Group')}
                      isLast
                    />
                  )}
                </View>
              )}

              {/* TAB 2: CONTACT DETAILS */}
              {activeTab === 'contact' && (
                <View>
                  <DetailRow
                    icon={Phone}
                    label="Student Mobile"
                    value={studentMobile || displayData.student_mobile || displayData.mobile || student?.mobile || getStudentData('Student Mobile') || getStudentData('Student Mobile number')}
                  />
                  <DetailRow
                    icon={Mail}
                    label="Student Email"
                    value={displayData.student_email || displayData.email || student?.email || getStudentData('Student Email')}
                  />
                  <DetailRow
                    icon={PhoneCall}
                    label="Parent Mobile 1"
                    value={fatherMobile !== '-' ? fatherMobile : (displayData.parent_mobile || displayData.parent_mobile1 || getStudentData('Parent Mobile') || getStudentData('Parent Mobile Number 1') || getStudentData('Father Mobile'))}
                  />
                  {(motherMobile !== '-' || displayData.parent_mobile2 || getStudentData('Parent Mobile Number 2')) && (
                    <DetailRow
                      icon={PhoneCall}
                      label="Parent Mobile 2"
                      value={motherMobile !== '-' ? motherMobile : (displayData.parent_mobile2 || getStudentData('Parent Mobile Number 2'))}
                    />
                  )}
                  <DetailRow
                    icon={MapPin}
                    label="Full Address"
                    value={displayData.student_address || displayData.address || getStudentData('Student Address') || getStudentData('Address')}
                  />
                  <DetailRow
                    icon={Building2}
                    label="City / Village"
                    value={displayData.city_village || displayData.city || getStudentData('City') || getStudentData('Town')}
                  />
                  <DetailRow
                    icon={Compass}
                    label="Mandal"
                    value={displayData.mandal_name || displayData.mandal || getStudentData('Mandal')}
                  />
                  <DetailRow
                    icon={MapPin}
                    label="District"
                    value={displayData.district || getStudentData('District')}
                    isLast
                  />
                </View>
              )}

              {/* TAB 3: ACADEMIC DETAILS */}
              {activeTab === 'academic' && (
                <View>
                  <DetailRow
                    icon={FileText}
                    label="Admission Number"
                    value={displayData.admission_number || student?.admission_number}
                  />
                  <DetailRow
                    icon={CreditCard}
                    label="PIN / Roll No"
                    value={displayData.pin_no || displayData.pin_number || displayData.pin || getStudentData('PIN')}
                  />
                  <DetailRow
                    icon={Building2}
                    label="College"
                    value={displayData.college || getStudentData('College')}
                  />
                  <DetailRow
                    icon={GraduationCap}
                    label="Course"
                    value={displayData.course || getStudentData('Course')}
                  />
                  <DetailRow
                    icon={BookOpen}
                    label="Branch"
                    value={displayData.branch || getStudentData('Branch')}
                  />
                  <DetailRow
                    icon={Calendar}
                    label="Year & Semester"
                    value={`Year ${displayData.current_year || getStudentData('Year') || '—'} / Sem ${displayData.current_semester || getStudentData('Semister') || '—'}`}
                  />
                  <DetailRow
                    icon={Clock}
                    label="Section / Batch"
                    value={displayData.section || getStudentData('Section') || displayData.batch || getStudentData('Batch')}
                  />
                  <DetailRow
                    icon={Award}
                    label="Regulation"
                    value={displayData.regulation || getStudentData('Regulation')}
                    isLast
                  />
                </View>
              )}
            </View>
          ) : (
            /* Staff fallback view */
            <View style={styles.staffCard}>
              <View style={styles.staffHeader}>
                <ShieldAlert size={20} color="#1E3A8A" />
                <Text style={styles.staffTitle}>Staff Authority & Scope</Text>
              </View>
              <View style={styles.staffRow}>
                <Text style={styles.staffLabel}>Role Level</Text>
                <Text style={styles.staffVal}>
                  {(student?.role || 'Staff').replace('_', ' ').toUpperCase()}
                </Text>
              </View>
              <View style={styles.staffRow}>
                <Text style={styles.staffLabel}>Assigned Modules</Text>
                <Text style={styles.staffVal}>
                  {Array.isArray(student?.modules) && student.modules.length > 0
                    ? student.modules.join(', ')
                    : 'All Operations Permitted'}
                </Text>
              </View>
            </View>
          )}

          {/* Fingerprint / Biometric Login Toggle (Student only) */}
          {isStudent && !isParent && biometricSupported && (
            <View style={styles.biometricCard}>
              <View style={styles.biometricIconBox}>
                <Fingerprint size={20} color="#1E3A8A" />
              </View>
              <View style={styles.biometricTextBox}>
                <Text style={styles.biometricCardTitle}>{biometricLabel} Login</Text>
                <Text style={styles.biometricCardSub}>
                  {biometricEnrolled
                    ? `Use ${biometricLabel.toLowerCase()} for quick sign-in on this device`
                    : `Enroll ${biometricLabel.toLowerCase()} in device settings to enable`}
                </Text>
              </View>
              <Switch
                value={biometricEnabled}
                onValueChange={handleToggleBiometric}
                disabled={togglingBiometric}
                trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                thumbColor={biometricEnabled ? '#1E3A8A' : '#F8FAFC'}
              />
            </View>
          )}

          {/* Bottom Logout Button */}
          <View style={styles.logoutContainer}>
            <TouchableOpacity
              style={styles.logoutButton}
              onPress={handleLogout}
              activeOpacity={0.85}
            >
              <LogOut size={18} color="#FFFFFF" />
              <Text style={styles.logoutButtonText}>{pt('LOGOUT')}</Text>
            </TouchableOpacity>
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
                <Fingerprint size={22} color="#1E3A8A" />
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
                <Lock size={22} color="#1E3A8A" />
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
                  {showPassword ? (
                    <EyeOff size={18} color="#64748B" />
                  ) : (
                    <Eye size={18} color="#64748B" />
                  )}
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
              <View style={[styles.modalIconBox, { backgroundColor: '#EFF6FF' }]}>
                <Edit3 size={22} color="#1E3A8A" />
              </View>
              <Text style={styles.modalTitle}>{pt('Request Profile Update')}</Text>
              <Text style={styles.modalSubtitle}>
                {pt('Submitted changes are reviewed and approved by college authorities.')}
              </Text>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 360 }}
              contentContainerStyle={{ paddingVertical: 4 }}
            >
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>{pt('Student Mobile Number')}</Text>
                <TextInput
                  style={styles.modalTextInput}
                  placeholder={pt('10-digit mobile number')}
                  placeholderTextColor="#94A3B8"
                  value={editMobile}
                  onChangeText={setEditMobile}
                  keyboardType="phone-pad"
                />
              </View>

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
                />
              </View>

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>{pt('Full Residential Address')}</Text>
                <TextInput
                  style={[styles.modalTextInput, { height: 64, textAlignVertical: 'top' }]}
                  placeholder={pt('House/Door No, Street name')}
                  placeholderTextColor="#94A3B8"
                  value={editAddress}
                  onChangeText={setEditAddress}
                  multiline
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
            father_name: fatherName !== '-' ? fatherName : displayData.father_name,
            parent_mobile1: fatherMobile !== '-' ? fatherMobile : displayData.parent_mobile1,
            parent_mobile: fatherMobile !== '-' ? fatherMobile : displayData.parent_mobile,
            student_mobile: studentMobile || displayData.student_mobile,
          }}
          getStudentData={getStudentData}
        />
      )}
    </View>
  );
}

// Clean, aligned DetailRow component matching the user's executive design
function DetailRow({
  icon: Icon,
  label,
  value,
  isLast = false,
}: {
  icon: any;
  label: string;
  value?: string | number | null;
  isLast?: boolean;
}) {
  const { pt } = useParentTranslation();
  const displayVal =
    value !== undefined &&
    value !== null &&
    String(value).trim() !== '' &&
    String(value) !== 'null' &&
    String(value) !== 'undefined'
      ? String(value)
      : '—';

  return (
    <View style={[styles.detailRow, isLast && { borderBottomWidth: 0 }]}>
      <View style={styles.detailRowLabelGroup}>
        <Icon size={16} color="#0052CC" />
        <Text style={styles.detailRowLabel}>{pt(label)}</Text>
      </View>
      <Text style={styles.detailRowValue} numberOfLines={2}>
        {displayVal}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  loaderCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loaderText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  content: {
    padding: 14,
    maxWidth: 720,
    alignSelf: 'center',
    width: '100%',
  },
  // 1. HERO BANNER CARD
  heroCard: {
    borderRadius: 24,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 42,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  heroWatermark: {
    position: 'absolute',
    top: -8,
    right: 4,
    opacity: 0.16,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroAvatarWrapper: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 5,
  },
  heroAvatarCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroAvatarImg: {
    width: '100%',
    height: '100%',
  },
  heroAvatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroNameCol: {
    flex: 1,
    justifyContent: 'center',
  },
  heroStudentName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 8,
    letterSpacing: -0.2,
  },
  heroPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  heroPillBadge: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 11,
    paddingVertical: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  heroPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0047BA',
    letterSpacing: 0.2,
  },
  // Floating Parent Details Subcard (Replacing academicFloatingCard in Parent Login)
  parentDetailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
    marginTop: -28,
    marginHorizontal: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    zIndex: 10,
  },
  parentDetailsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 12,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  parentDetailsTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  parentGridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  parentGridCol: {
    flex: 1,
    paddingRight: 8,
  },
  parentGridLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#475569',
    marginBottom: 4,
  },
  parentGridValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  // Floating Academic Subcard (Overlapping bottom edge of blue hero card)
  academicFloatingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 4,
    marginTop: -28,
    marginHorizontal: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    zIndex: 10,
  },
  academicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  academicRowText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    flex: 1,
  },
  // 2. Action Buttons Row (Edit Profile, Password, ID Card)
  actionButtonsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    marginBottom: 14,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  actionBtnPrimary: {
    backgroundColor: '#0052CC',
  },
  actionBtnWarning: {
    backgroundColor: '#D97706',
  },
  actionBtnDark: {
    backgroundColor: '#1E293B',
  },
  actionBtnOrange: {
    backgroundColor: '#EA580C',
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  // Pending Request Banner
  pendingBanner: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 16,
    padding: 12,
    marginTop: 14,
  },
  pendingHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  pendingIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  pendingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  pendingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
    flex: 1,
  },
  pendingBadge: {
    backgroundColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  pendingBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#92400E',
    textTransform: 'uppercase',
  },
  pendingSubtitle: {
    fontSize: 11,
    color: '#B45309',
    fontWeight: '500',
    marginTop: 3,
    lineHeight: 16,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  chipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  chipKey: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#B45309',
    textTransform: 'capitalize',
  },
  chipVal: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  pendingViewBtn: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 8,
  },
  pendingViewBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  // Rejection Banner
  rejectedBanner: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 16,
    padding: 12,
    marginTop: 14,
  },
  rejectedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  rejectedIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  rejectedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  rejectedSubtitle: {
    fontSize: 11,
    color: '#B91C1C',
    fontWeight: '500',
    marginTop: 3,
    lineHeight: 16,
  },
  rejectedEditBtn: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 8,
  },
  rejectedEditBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  // 3. SEGMENTED TABS CONTAINER
  tabBarContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 24,
  },
  tabBtnActive: {
    backgroundColor: '#0047BA',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  tabBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  // 4. DETAILS CARD
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  detailsCardHeader: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  detailsCardIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#0047BA',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  detailsCardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#0047BA',
    letterSpacing: -0.2,
  },
  // DETAIL ROW TABLE ITEMS
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailRowLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  detailRowLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#475569',
  },
  detailRowValue: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'right',
    marginLeft: 12,
  },
  // Staff fallback card
  staffCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 16,
    marginTop: 14,
    gap: 10,
  },
  staffHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 8,
  },
  staffTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  staffRow: {
    gap: 2,
  },
  staffLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  staffVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  // Biometric Security Card
  biometricCard: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  biometricIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  biometricTextBox: {
    flex: 1,
  },
  biometricCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  biometricCardSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  // Bottom Logout Button
  logoutContainer: {
    marginTop: 20,
    alignItems: 'center',
  },
  logoutButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingVertical: 13,
    borderRadius: 16,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  logoutButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  // Modals
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 8,
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    zIndex: 10,
  },
  modalHeaderCenter: {
    alignItems: 'center',
    marginBottom: 16,
  },
  modalIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  modalTitle: {
    color: '#0F172A',
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  modalSubtitle: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 3,
    textAlign: 'center',
    lineHeight: 17,
  },
  inputGroup: {
    marginBottom: 12,
  },
  inputRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  inputWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  modalTextInput: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 13.5,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    padding: 6,
  },
  modalButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  modalBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  modalBtnCancel: {
    backgroundColor: '#F1F5F9',
  },
  modalBtnSubmit: {
    backgroundColor: '#1E3A8A',
  },
  modalBtnCancelText: {
    color: '#475569',
    fontSize: 13,
    fontWeight: '700',
  },
  modalBtnSubmitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
