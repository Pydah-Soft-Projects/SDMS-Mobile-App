import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  Image,
  Platform,
  StatusBar as RNStatusBar,
  TextInput,
  KeyboardAvoidingView,
  Dimensions,
  useWindowDimensions,
  Keyboard,
  RefreshControl,
  Text,
  BackHandler,
  PermissionsAndroid,
  Share,
} from 'react-native';
import {
  X,
  ArrowLeft,
  Clock,
  BookOpen,
  Award,
  FileText,
  Calendar,
  CreditCard,
  Bus,
  Users,
  MessageSquare,
  Ticket,
  Briefcase,
  ShieldCheck,
  Download,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  Inbox,
  Sparkles,
  Check,
  CheckCircle2,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  Star,
  Eye,
  MapPin,
  RotateCcw,
  Zap,
  Droplets,
  Hammer,
  Wrench,
  Wifi,
  Wind,
  Home,
  ImagePlus,
} from 'lucide-react-native';
import * as ImagePicker from '../utils/imagePickerWrapper';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter, useNavigation } from 'expo-router';
import api, { getStaticFileUrl } from '../config/api';
import { useAuth } from '../context/AuthContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DefaultEventPoster from './DefaultEventPoster';
import { isExamRelated } from '../utils/filterUtils';
import StudentTimetableView from './StudentTimetableView';
import StudentLibraryView from './StudentLibraryView';
import StudentFeesView from './StudentFeesView';
import StudentFeedbackView from './StudentFeedbackView';
import StudentTransportView from './StudentTransportView';
import StudentServicesView from './StudentServicesView';
import StudentHostelView from './StudentHostelView';
import { ModuleContentSkeleton } from './SkeletonLoader';
import logger from '../utils/logger';
import studentService from '../services/studentService';
import Header from './Header';
import SweetAlert, { SweetAlertContainer } from './SweetAlert';
import { useParentTranslation } from '../utils/parentTranslations';

export interface StudentModuleItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'academics' | 'finance' | 'campus' | 'support';
  iconName: string;
  badge?: string;
}

export interface StudentModuleViewProps {
  module: StudentModuleItem;
  initialClubId?: string;
  onBack?: () => void;
}

interface StudentModuleDetailModalProps {
  visible: boolean;
  module: StudentModuleItem | null;
  onClose: () => void;
}

const getComplaintCategoryConfig = (categoryName?: string) => {
  const norm = (categoryName || '').toLowerCase();
  if (norm.includes('electric') || norm.includes('power') || norm.includes('light') || norm.includes('fan') || norm.includes('wiring') || norm.includes('switch') || norm.includes('plug')) {
    return {
      Icon: Zap,
      color: '#D97706',
      bg: '#FEF3C7',
      border: '#FDE68A',
      label: 'Electrical',
    };
  }
  if (norm.includes('plumb') || norm.includes('water') || norm.includes('tap') || norm.includes('pipe') || norm.includes('leak') || norm.includes('drain') || norm.includes('washroom') || norm.includes('toilet')) {
    return {
      Icon: Droplets,
      color: '#0284C7',
      bg: '#E0F2FE',
      border: '#BAE6FD',
      label: 'Plumbing',
    };
  }
  if (norm.includes('carpent') || norm.includes('furnitur') || norm.includes('wood') || norm.includes('door') || norm.includes('window') || norm.includes('desk') || norm.includes('bench') || norm.includes('lock') || norm.includes('chair')) {
    return {
      Icon: Hammer,
      color: '#B45309',
      bg: '#FFEDD5',
      border: '#FED7AA',
      label: 'Carpentry',
    };
  }
  if (norm.includes('wifi') || norm.includes('net') || norm.includes('it') || norm.includes('internet') || norm.includes('comput') || norm.includes('lan') || norm.includes('system')) {
    return {
      Icon: Wifi,
      color: '#4F46E5',
      bg: '#EEF2FF',
      border: '#C7D2FE',
      label: 'IT & Network',
    };
  }
  if (norm.includes('clean') || norm.includes('sanitat') || norm.includes('waste') || norm.includes('housekeep') || norm.includes('sweep') || norm.includes('garbage') || norm.includes('dust')) {
    return {
      Icon: Sparkles,
      color: '#059669',
      bg: '#D1FAE5',
      border: '#A7F3D0',
      label: 'Housekeeping',
    };
  }
  if (norm.includes('ac') || norm.includes('air') || norm.includes('cool') || norm.includes('hvac') || norm.includes('vent')) {
    return {
      Icon: Wind,
      color: '#0891B2',
      bg: '#ECFEFF',
      border: '#CFFAFE',
      label: 'AC / HVAC',
    };
  }
  if (norm.includes('hostel') || norm.includes('room') || norm.includes('bed') || norm.includes('mess') || norm.includes('dorm')) {
    return {
      Icon: Home,
      color: '#7C3AED',
      bg: '#F3E8FF',
      border: '#E9D5FF',
      label: 'Hostel',
    };
  }
  return {
    Icon: Wrench,
    color: '#0047BA',
    bg: '#EFF6FF',
    border: '#BFDBFE',
    label: categoryName || 'Maintenance',
  };
};

export const StudentModuleView: React.FC<StudentModuleViewProps> = ({
  module,
  initialClubId,
  onBack,
}) => {
  const { pt } = useParentTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? RNStatusBar.currentHeight || 24 : 0,
    16
  );
  const [selectedClubDetail, setSelectedClubDetail] = useState<any | null>(null);
  const [clubDetailTab, setClubDetailTab] = useState<'about' | 'activities'>('about');

  const handleSelectClub = async (item: any) => {
    setSelectedClubDetail(item);
    setClubDetailTab('about');
    if (!item?.id) return;
    try {
      const res = await api.get(`/clubs/${item.id}`);
      if (res.data?.success && res.data?.data) {
        setSelectedClubDetail((prev: any) => ({ ...prev, ...res.data.data }));
      } else if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)) {
        setSelectedClubDetail((prev: any) => ({ ...prev, ...(res.data.club || res.data) }));
      }
    } catch {
      // keep fallback item
    }
  };

  const handleBack = () => {
    if (expandedMaterialSubject) {
      setExpandedMaterialSubject(null);
      setMaterialFileSearchQuery('');
      setShowMaterialSearch(false);
      return;
    }
    if (selectedClubDetail) {
      setSelectedClubDetail(null);
      return;
    }
    if (onBack) {
      onBack();
    } else {
      router.back();
    }
  };
  const navigation = useNavigation();
  const { width: screenWidth } = useWindowDimensions();
  const isTabletWide = screenWidth >= 600;
  const { user } = useAuth();
  const student = user as any;
  const admissionNo = student?.admission_number || student?.pin_no || '';
  const initialLetter =
    (student?.name || student?.student_name || 'S')?.charAt(0)?.toUpperCase() || 'S';
  const studentPhotoUri =
    student?.avatarUrl || student?.student_photo
      ? getStaticFileUrl(student.avatarUrl || student.student_photo)
      : null;

  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [selectedService, setSelectedService] = useState<any>(null);
  const [servicePurpose, setServicePurpose] = useState('');
  const [submittingServiceRequest, setSubmittingServiceRequest] = useState(false);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);
  const [borrowPurpose, setBorrowPurpose] = useState('');
  const [borrowReturnDate, setBorrowReturnDate] = useState('');
  const [submittingBorrowRequest, setSubmittingBorrowRequest] = useState(false);
  const [joiningClubId, setJoiningClubId] = useState<number | string | null>(null);
  const [complaintCategories, setComplaintCategories] = useState<any[]>([]);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [subCategoryDropdownOpen, setSubCategoryDropdownOpen] = useState(false);
  const [complaintForm, setComplaintForm] = useState({
    category_id: '',
    sub_category_id: '',
    title: '',
    description: '',
    block_no: '',
    room_no: '',
  });
  const [selectedImage, setSelectedImage] = useState<{
    uri: string;
    name?: string;
    type?: string;
    size?: number;
    base64?: string;
  } | null>(null);
  const [fullImageViewUri, setFullImageViewUri] = useState<string | null>(null);
  const [submittingComplaint, setSubmittingComplaint] = useState(false);
  const [complaintFilter, setComplaintFilter] = useState<'all' | 'pending' | 'in_progress' | 'completed'>('all');
  const [refreshingComplaints, setRefreshingComplaints] = useState(false);
  const [refreshingModule, setRefreshingModule] = useState(false);
  const [expandedMaterialSubject, setExpandedMaterialSubject] = useState<string | null>(null);
  const [materialSearchQuery, setMaterialSearchQuery] = useState('');
  const [materialFileSearchQuery, setMaterialFileSearchQuery] = useState('');
  const [showMaterialSearch, setShowMaterialSearch] = useState(false);
  const [downloadingMaterialId, setDownloadingMaterialId] = useState<string | null>(null);

  // Intercept hardware back button & navigation back gesture when inside a subject's files view
  useEffect(() => {
    if (!expandedMaterialSubject && !selectedClubDetail) return;
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (expandedMaterialSubject) {
        setExpandedMaterialSubject(null);
        setMaterialFileSearchQuery('');
        setShowMaterialSearch(false);
        return true;
      }
      if (selectedClubDetail) {
        setSelectedClubDetail(null);
        return true;
      }
      return false;
    });

    const unsubNav = navigation.addListener('beforeRemove', (e: any) => {
      if (expandedMaterialSubject) {
        e.preventDefault();
        setExpandedMaterialSubject(null);
        setMaterialFileSearchQuery('');
        setShowMaterialSearch(false);
      } else if (selectedClubDetail) {
        e.preventDefault();
        setSelectedClubDetail(null);
      }
    });

    return () => {
      backSub.remove();
      unsubNav();
    };
  }, [expandedMaterialSubject, selectedClubDetail, navigation]);

  const handleDirectDownloadMaterial = async (item: any) => {
    if (!item?.file_url && !item?.id) return;
    const itemKey = String(item.id || item.file_url);
    const rawName = String(item.file_name || item.title || 'material.pdf').trim();
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const mimeType = item.mime_type || 'application/pdf';

    try {
      setDownloadingMaterialId(itemKey);

      if (Platform.OS === 'android') {
        // Request legacy storage permission on Android < 13 if applicable
        if (Number(Platform.Version) < 33 && PermissionsAndroid?.PERMISSIONS?.WRITE_EXTERNAL_STORAGE) {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE).catch(() => {});
        }

        const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions.granted) {
          SweetAlert.info('Permission Required', 'Please select a folder (such as Downloads) to save the file.');
          return;
        }

        const tok = await AsyncStorage.getItem('token');
        const base = String(api.defaults.baseURL || '').replace(/\/$/, '');
        const downloadUrl =
          base && item.id && tok
            ? `${base}/academic-content/download?id=${encodeURIComponent(String(item.id))}&token=${encodeURIComponent(tok)}`
            : item.file_url;

        const cacheUri = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${Date.now()}_${safeName}`;
        const result = await FileSystem.downloadAsync(downloadUrl, cacheUri);
        const base64Data = await FileSystem.readAsStringAsync(result.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permissions.directoryUri,
          safeName,
          mimeType
        );
        await FileSystem.writeAsStringAsync(destUri, base64Data, {
          encoding: FileSystem.EncodingType.Base64,
        });

        SweetAlert.success('Downloaded', `${rawName} has been saved to your selected folder.`);
      } else {
        const tok = await AsyncStorage.getItem('token');
        const base = String(api.defaults.baseURL || '').replace(/\/$/, '');
        const downloadUrl =
          base && item.id && tok
            ? `${base}/academic-content/download?id=${encodeURIComponent(String(item.id))}&token=${encodeURIComponent(tok)}`
            : item.file_url;

        const localUri = `${FileSystem.documentDirectory}${Date.now()}_${safeName}`;
        const result = await FileSystem.downloadAsync(downloadUrl, localUri);
        await Share.share({ url: result.uri, title: rawName });
      }
    } catch (err: any) {
      logger.warn('MATERIAL_DOWNLOAD', 'Direct download failed', err?.message || err);
      SweetAlert.error('Download Failed', 'Unable to download the file. Please try again.');
    } finally {
      setDownloadingMaterialId(null);
    }
  };
  const [reopeningTicketId, setReopeningTicketId] = useState<number | string | null>(null);
  const [selectedTicketForDetails, setSelectedTicketForDetails] = useState<any | null>(null);
  const [showTicketDetailsModal, setShowTicketDetailsModal] = useState(false);
  const [selectedTicketForFeedback, setSelectedTicketForFeedback] = useState<any | null>(null);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => setKeyboardHeight(e.endCoordinates.height)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardHeight(0)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleRefreshComplaints = async () => {
    try {
      setRefreshingComplaints(true);
      const [ticketsRes, catsRes] = await Promise.all([
        api.get('/tickets/student/my-tickets').catch(() => ({ data: { data: [] } })),
        api.get('/complaint-categories/active').catch(() => ({ data: { data: [] } })),
      ]);
      setData(ticketsRes.data?.data || ticketsRes.data?.tickets || []);
      setComplaintCategories(catsRes.data?.data || []);
    } catch (_) {
      // silently proceed
    } finally {
      setRefreshingComplaints(false);
    }
  };

  const handleReopenComplaint = (ticketItem: any) => {
    if (!ticketItem?.id) return;
    const ticketIdLabel = ticketItem.complaint_number || ticketItem.ticket_number || ticketItem.id;
    SweetAlert.confirm({
      title: 'Re-Raise Complaint',
      message: `Are you sure you want to re-raise complaint #${ticketIdLabel}? The campus maintenance team will reopen it as pending.`,
      icon: 'warning',
      confirmText: 'Yes, Re-Raise',
      cancelText: 'Cancel',
      isDestructive: true,
      onConfirm: async () => {
        try {
          setReopeningTicketId(ticketItem.id);
          await api.post(`/tickets/${ticketItem.id}/reopen`);
          SweetAlert.success('Complaint Reopened', 'The complaint status has been changed back to pending.');
          await handleRefreshComplaints();
          if (selectedTicketForDetails?.id === ticketItem.id) {
            setShowTicketDetailsModal(false);
            setSelectedTicketForDetails(null);
          }
        } catch (err: any) {
          SweetAlert.error('Reopen Error', err.response?.data?.message || 'Failed to reopen complaint.');
        } finally {
          setReopeningTicketId(null);
        }
      },
    });
  };

  const handleOpenFeedback = (ticketItem: any) => {
    setSelectedTicketForFeedback(ticketItem);
    setFeedbackRating(5);
    setFeedbackText('');
    setShowFeedbackModal(true);
  };

  const handleSubmitFeedback = async () => {
    if (!selectedTicketForFeedback?.id) return;
    try {
      setSubmittingFeedback(true);
      await api.post(`/tickets/${selectedTicketForFeedback.id}/feedback`, {
        rating: feedbackRating,
        feedback_text: feedbackText.trim() || undefined,
      });
      SweetAlert.success('Thank You', 'Your feedback has been submitted successfully.');
      setShowFeedbackModal(false);
      setSelectedTicketForFeedback(null);
      if (selectedTicketForDetails?.id === selectedTicketForFeedback.id) {
        setShowTicketDetailsModal(false);
        setSelectedTicketForDetails(null);
      }
      await handleRefreshComplaints();
    } catch (err: any) {
      SweetAlert.error('Feedback Error', err.response?.data?.message || 'Failed to submit feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handlePickImage = async () => {
    try {
      if (!ImagePicker || typeof ImagePicker.launchImageLibraryAsync !== 'function') {
        SweetAlert.error('Not Available', 'Photo gallery picker is not supported on this environment.');
        return;
      }

      if (typeof ImagePicker.requestMediaLibraryPermissionsAsync === 'function') {
        const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (permissionResult && !permissionResult.granted) {
          SweetAlert.warning('Permission Denied', 'Please grant photo library access to attach an image.');
          return;
        }
      }

      // Launch gallery picker (does not open camera)
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions?.Images || ('Images' as any),
        allowsEditing: false,
        quality: 0.8,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const fileSize = asset.fileSize;
        if (fileSize && fileSize > 5 * 1024 * 1024) {
          SweetAlert.warning('File Too Large', 'Please select an image smaller than 5MB.');
          return;
        }

        const fileName = asset.fileName || asset.uri.split('/').pop() || 'complaint-photo.jpg';
        const mimeType = asset.mimeType || 'image/jpeg';
        const base64Data = asset.base64 ? `data:${mimeType};base64,${asset.base64}` : undefined;

        setSelectedImage({
          uri: asset.uri,
          name: fileName,
          type: mimeType,
          size: fileSize,
          base64: base64Data,
        });
      }
    } catch (err: any) {
      SweetAlert.error('Image Picker Error', err?.message || 'Could not select image.');
    }
  };

  const handleRemoveImage = () => {
    setSelectedImage(null);
  };

  const handleSubmitComplaint = async () => {
    if (!complaintForm.category_id) {
      SweetAlert.warning('Category Required', 'Please select a complaint category.');
      return;
    }
    if (!complaintForm.title.trim()) {
      SweetAlert.warning('Subject Required', 'Please enter a brief complaint subject or title.');
      return;
    }

    try {
      setSubmittingComplaint(true);

      let uploadedS3Url: string | undefined = undefined;

      // If an image is attached, upload directly to AWS S3 bucket 'team-pydah'
      if (selectedImage?.uri) {
        try {
          const fileResp = await fetch(selectedImage.uri);
          const blob = await fileResp.blob();
          const ext = selectedImage.type?.includes('png') ? 'png' : 'jpg';
          const s3Filename = `ticket-${Date.now()}-${Math.floor(Math.random() * 1e9)}.${ext}`;
          const s3Endpoint = `https://team-pydah.s3.ap-south-1.amazonaws.com/complaints/${s3Filename}`;

          const uploadRes = await fetch(s3Endpoint, {
            method: 'PUT',
            headers: {
              'Content-Type': selectedImage.type || 'image/jpeg',
            },
            body: blob,
          });

          if (uploadRes.ok) {
            uploadedS3Url = s3Endpoint;
          }
        } catch (s3Err: any) {
          logger.warn('S3_UPLOAD', 'Direct S3 upload fallback', s3Err?.message || s3Err);
        }
      }

      await api.post('/tickets', {
        category_id: complaintForm.category_id,
        sub_category_id: complaintForm.sub_category_id || undefined,
        title: complaintForm.title.trim(),
        description: complaintForm.description.trim() || undefined,
        block_no: complaintForm.block_no.trim() || undefined,
        room_no: complaintForm.room_no.trim() || undefined,
        reference_site: 'SDMS',
        photo_url: uploadedS3Url || selectedImage?.base64 || undefined,
      });

      SweetAlert.success('Complaint Submitted', 'Your maintenance complaint has been logged and assigned.');
      setShowComplaintModal(false);
      setSelectedImage(null);
      setComplaintForm({
        category_id: '',
        sub_category_id: '',
        title: '',
        description: '',
        block_no: '',
        room_no: '',
      });

      const res = await api.get('/tickets/student/my-tickets');
      setData(res.data?.data || res.data?.tickets || []);
    } catch (err: any) {
      SweetAlert.error('Submission Error', err.response?.data?.message || 'Failed to submit complaint. Please try again.');
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const course = student?.course || student?.course_name || '';
  const branch = student?.branch || student?.branch_name || '';
  const semester = student?.current_semester || '';
  const section = student?.section || '';
  const batch = student?.batch || '';
  const quota = student?.quota || student?.stud_type || '';

  const submitServiceRequest = async () => {
    const purpose = servicePurpose.trim();
    if (!selectedService || !purpose) {
      SweetAlert.warning('Purpose Required', 'Please enter why you need this service.');
      return;
    }

    setSubmittingServiceRequest(true);
    try {
      await api.post('/services/requests', {
        service_id: selectedService.id,
        purpose,
      });
      setData((current: any) => ({
        ...current,
        requests: [
          {
            service_name: selectedService.name || selectedService.title,
            purpose,
            status: 'pending',
            created_at: new Date().toISOString(),
          },
          ...(current?.requests || []),
        ],
      }));
      setSelectedService(null);
      setServicePurpose('');
      SweetAlert.success('Request Submitted', 'Your service request has been submitted.');
    } catch (error: any) {
      logger.error('MODULE_DETAIL', 'Failed to submit student service request', error.message);
      SweetAlert.error(
        'Request Failed',
        error.response?.data?.message || 'Unable to submit the service request. Please try again.'
      );
    } finally {
      setSubmittingServiceRequest(false);
    }
  };

  const submitBorrowRequest = async () => {
    const purpose = borrowPurpose.trim();
    const returnDate = borrowReturnDate.trim();
    if (!selectedCertificate || !purpose || !returnDate) {
      SweetAlert.warning('Details Required', 'Enter a purpose and return date to continue.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
      SweetAlert.warning('Invalid Date', 'Use YYYY-MM-DD for the return date.');
      return;
    }

    setSubmittingBorrowRequest(true);
    try {
      await api.post('/certificate-borrow/student/request', {
        admissionNumber: admissionNo,
        certificateKey: selectedCertificate.key,
        certificateName: selectedCertificate.name,
        purpose,
        returnDate,
      });
      setData((current: any) => ({
        ...current,
        history: [
          {
            certificate_name: selectedCertificate.name,
            certificate_key: selectedCertificate.key,
            status: 'pending',
            purpose,
            expected_return_date: returnDate,
          },
          ...(current?.history || []),
        ],
      }));
      setSelectedCertificate(null);
      setBorrowPurpose('');
      setBorrowReturnDate('');
      SweetAlert.success('Request Submitted', 'Your original-certificate request has been submitted.');
    } catch (error: any) {
      logger.error('MODULE_DETAIL', 'Failed to submit certificate request', error.message);
      SweetAlert.error(
        'Request Failed',
        error.response?.data?.message || 'Unable to submit the certificate request. Please try again.'
      );
    } finally {
      setSubmittingBorrowRequest(false);
    }
  };

  const joinClub = async (club: any) => {
    setJoiningClubId(club.id);
    try {
      const response = await studentService.joinClub(club.id);
      setData((current: any[]) =>
        current.map((item) =>
          item.id === club.id
            ? { ...item, userStatus: response?.status || response?.data?.status || 'pending' }
            : item
        )
      );
      SweetAlert.success('Request Submitted', `Your request to join ${club.name || club.club_name || 'this club'} has been submitted.`);
    } catch (error: any) {
      logger.error('MODULE_DETAIL', 'Failed to submit club membership request', error.message);
      SweetAlert.error(
        'Request Failed',
        error.response?.data?.message || 'Unable to submit the membership request. Please try again.'
      );
    } finally {
      setJoiningClubId(null);
    }
  };

  const fetchModuleData = useCallback(async (silent = false) => {
    if (!module) {
      setData(null);
      return;
    }
    if (silent) {
      setRefreshingModule(true);
    } else {
      setLoading(true);
    }
      try {
        if (module.id === 'timetable') {
          const branchCode = student?.branch || student?.branch_name;
          const currentYear = student?.current_year || 1;
          const currentSem = student?.current_semester || 1;
          const branchId = student?.branch_id;
          const res = await api
            .get('/timetable/my-timetable', {
              params: {
                branch: branchCode,
                year: currentYear,
                semester: currentSem,
                branch_id: branchId,
              },
            })
            .catch(() =>
              api.get('/timetable', {
                params: {
                  branch: branchCode,
                  year: currentYear,
                  semester: currentSem,
                  branch_id: branchId,
                },
              })
            );
          setData(res.data?.data || res.data?.timetable || []);
        } else if (module.id === 'events') {
          const res = await api.get('/events/student', { params: { exclude_exam: 'true' } });
          const rawEvents = res.data?.data || res.data?.events || [];
          const sorted = (Array.isArray(rawEvents) ? rawEvents : [])
            .filter((item: any) => !isExamRelated(item))
            .slice()
            .sort((a: any, b: any) => {
              const timeA = new Date(a.event_date || a.createdAt || 0).getTime();
              const timeB = new Date(b.event_date || b.createdAt || 0).getTime();
              if (timeB !== timeA) return timeB - timeA;
              return Number(b.id || 0) - Number(a.id || 0);
            });
          setData(sorted);
        } else if (module.id === 'semester-registration') {
          const [studRes, schRes] = await Promise.all([
            api.get(`/students/${admissionNo}`).catch(() => null),
            api.get(`/student-scholarship/${encodeURIComponent(admissionNo)}`).catch(() => null),
          ]);
          setData({
            student: studRes?.data?.data || studRes?.data?.student || student,
            scholarship: schRes?.data?.data || null,
          });
        } else if (module.id === 'scholarship') {
          const res = await api.get(`/student-scholarship/${encodeURIComponent(admissionNo)}`);
          setData(res.data?.data || null);
        } else if (module.id === 'services') {
          const [reqRes, listRes] = await Promise.all([
            api.get('/services/requests').catch(() => ({ data: { data: [] } })),
            api.get('/services').catch(() => ({ data: { data: [] } })),
          ]);
          setData({
            requests: reqRes.data?.data || reqRes.data?.requests || [],
            availableServices: listRes.data?.data || listRes.data || [],
          });
        } else if (module.id === 'my-documents') {
          const [submittedRes, historyRes] = await Promise.all([
            api.get(`/certificate-borrow/student/submitted-certificates/${encodeURIComponent(admissionNo)}`).catch(() => ({ data: { data: [] } })),
            api.get(`/certificate-borrow/student/history/${encodeURIComponent(admissionNo)}`).catch(() => ({ data: { data: [] } })),
          ]);
          setData({
            submitted: submittedRes.data?.data || submittedRes.data?.certificates || [],
            history: historyRes.data?.data || [],
          });
        } else if (module.id === 'library') {
          const [booksRes, catRes] = await Promise.all([
            api.get('/library/books', { params: { limit: 100 } }).catch((err) => {
              logger.warn('MODULE_DETAIL', `Failed to fetch library books: ${err.message}`);
              return { data: { success: false, data: { books: [] } } };
            }),
            api.get('/library/categories').catch(() => ({ data: { success: false, data: [] } })),
          ]);

          const rawData = booksRes.data?.data;
          let booksList: any[] = [];
          if (Array.isArray(rawData?.books)) {
            booksList = rawData.books;
          } else if (Array.isArray(rawData)) {
            booksList = rawData;
          } else if (Array.isArray(booksRes.data?.books)) {
            booksList = booksRes.data.books;
          }

          const categoriesList = Array.isArray(catRes.data?.data)
            ? catRes.data.data
            : [];

          setData({
            books: booksList,
            stats: rawData?.stats || {
              totalTitles: booksList.length,
              availableCopies: booksList.reduce(
                (acc: number, b: any) => acc + (b.available ?? b.available_copies ?? 0),
                0
              ),
              totalCopies: booksList.reduce(
                (acc: number, b: any) =>
                  acc + (b.total ?? b.available ?? b.available_copies ?? 0),
                0
              ),
              categoriesCount: new Set(booksList.map((b: any) => b.category).filter(Boolean)).size,
            },
            categories: categoriesList,
            isConnected: booksRes.data?.isConnected !== false,
          });
        } else if (module.id === 'transport') {
          const res = await api
            .get(`/transport/my-details?admission_number=${encodeURIComponent(admissionNo)}`)
            .catch(() => api.get('/transport/my-details'));
          setData(res.data || null);
        } else if (module.id === 'clubs') {
          const res = await api.get('/clubs');
          const list = res.data?.data || res.data?.clubs || (Array.isArray(res.data) ? res.data : []);
          setData(list);
        } else if (module.id === 'feedback') {
          const res = await api.get('/student-feedback/publications');
          setData(res.data?.data || res.data?.publications || []);
        } else if (module.id === 'my-tickets') {
          const [ticketsRes, catsRes] = await Promise.all([
            api.get('/tickets/student/my-tickets').catch(() => ({ data: { data: [] } })),
            api.get('/complaint-categories/active').catch(() => ({ data: { data: [] } })),
          ]);
          setData(ticketsRes.data?.data || ticketsRes.data?.tickets || []);
          setComplaintCategories(catsRes.data?.data || []);
        } else if (module.id === 'internship') {
          const [assignRes, statusRes] = await Promise.all([
            api.get('/internship/my-assignment').catch(() => null),
            api.get('/internship/status').catch(() => null),
          ]);
          setData({
            assignment: assignRes?.data?.assignment || null,
            status: statusRes?.data?.status || null,
            attendanceWindows: assignRes?.data?.attendanceWindows || statusRes?.data?.attendanceWindows || null,
          });
        } else if (module.id === 'crt' || module.id === 'crt-portal') {
          const ssoRes = await api.get('/auth/crt-sso').catch(() => null);
          setData({
            ssoUrl: ssoRes?.data?.url || 'https://crt.pydah.edu.in',
          });
        } else if (module.id === 'academic' || module.id === 'academic-content') {
          const res = await api
            .get('/academic-content', {
              params: {
                branch_id: student?.branch_id || undefined,
                branch: student?.branch || student?.branch_name || undefined,
                year: student?.current_year || undefined,
                semester: student?.current_semester || undefined,
                section: student?.section || undefined,
              },
            })
            .catch(() => null);
          setData({
            items: Array.isArray(res?.data?.data) ? res.data.data : (Array.isArray(res?.data) ? res.data : []),
            subjects: Array.isArray(res?.data?.subjects) ? res.data.subjects : [],
          });
        } else if (module.id === 'internal-marks') {
          const res = await api.get('/internal-marks/student/me').catch(() => null);
          setData(res?.data?.data || res?.data || []);
        } else if (module.id === 'hostel') {
          const res = await api.get('/hostel/my-details').catch(() => null);
          setData(res?.data || null);
        } else if (module.id === 'fees') {
          const feeRes = await studentService.getFeeDetails(admissionNo);
          setData(feeRes);
        } else if (module.id === 'attendance') {
          const attRes = await studentService.getAttendance();
          setData(attRes);
        } else if (module.id === 'announcements') {
          const notRes = await studentService.getAnnouncements();
          setData(notRes);
        } else if (module.id === 'ai-assistant') {
          setData({ active: true });
        }
      } catch (err: any) {
        logger.warn('MODULE_DETAIL', `Failed to fetch live data for ${module.id}: ${err.message}`);
        setData(null);
      } finally {
        setLoading(false);
        setRefreshingModule(false);
      }
  }, [module?.id, admissionNo, student]);

  useEffect(() => {
    fetchModuleData();
  }, [fetchModuleData]);

  useEffect(() => {
    if (module?.id === 'clubs' && initialClubId && Array.isArray(data) && data.length > 0) {
      const target = data.find((c: any) => String(c.id) === String(initialClubId));
      if (target) {
        handleSelectClub(target);
      }
    }
  }, [module?.id, initialClubId, data]);

  if (!module) return null;

  return (
    <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
        <Header
          title={module.title}
          subtitle={module.subtitle}
          showBack
          onBack={handleBack}
        />

        {loading ? (
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) + 24 }]} showsVerticalScrollIndicator={false}>
            <ModuleContentSkeleton />
          </ScrollView>
        ) : (
          <ScrollView
            contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 24) + 24 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={module.id === 'my-tickets' ? refreshingComplaints : refreshingModule}
                onRefresh={
                  module.id === 'my-tickets'
                    ? handleRefreshComplaints
                    : () => fetchModuleData(true)
                }
                colors={['#0047BA']}
                tintColor="#0047BA"
              />
            }
          >
            {/* 1. Timetable View (Matches Image 1 design & live period highlighting) */}
            {module.id === 'timetable' && (
              <StudentTimetableView data={data} student={student} />
            )}

            {/* 2. Events & Academic Calendar */}
            {module.id === 'events' && (
              <View style={styles.section}>
                {Array.isArray(data) && data.length > 0 ? (
                  data.map((item: any, idx: number) => (
                    <View key={item.id || idx} style={styles.card}>
                      <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>{item.title}</Text>
                        <View style={styles.pillBadge}>
                          <Text style={styles.pillBadgeText}>{pt((item.event_type || 'Event').toUpperCase())}</Text>
                        </View>
                      </View>
                      <Text style={styles.cardSub}>
                        {item.event_date ? new Date(item.event_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : pt('Scheduled')}
                        {item.start_time ? ` • ${item.start_time}` : ''}
                      </Text>
                      {item.description ? (
                        <Text style={styles.descText} numberOfLines={3} ellipsizeMode="tail">
                          {item.description}
                        </Text>
                      ) : null}
                    </View>
                  ))
                ) : (
                  <View style={styles.emptyCard}>
                    <Calendar size={28} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>{pt('No Upcoming Events')}</Text>
                    <Text style={styles.emptySub}>{pt('No institution or department events scheduled at this time.')}</Text>
                  </View>
                )}
              </View>
            )}

            {/* 3. Semester Registration Details */}
            {module.id === 'semester-registration' && (
              <View style={styles.section}>
                {data?.student ? (
                  <>
                    <View style={styles.card}>
                      <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>{pt('Academic Enrollment Record')}</Text>
                        <View style={[styles.pillBadge, { backgroundColor: '#DCFCE7' }]}>
                          <Text style={[styles.pillBadgeText, { color: '#15803D' }]}>
                            {pt((data.student.registration_status || 'Completed').toUpperCase())}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>{pt('Student Name')}:</Text>
                        <Text style={styles.infoVal}>{data.student.student_name || student?.name || pt('On File')}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>{pt('Admission No')}:</Text>
                        <Text style={styles.infoVal}>{data.student.admission_number || admissionNo}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>{pt('Branch & Term')}:</Text>
                        <Text style={styles.infoVal}>
                          {data.student.branch || branch} • {pt('Sem')} {data.student.current_semester || semester}
                        </Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>{pt('Enrollment Quota')}:</Text>
                        <Text style={styles.infoVal}>{data.student.stud_type || quota || 'CONV'}</Text>
                      </View>
                    </View>

                    {data?.scholarship && (
                      <View style={styles.card}>
                        <Text style={styles.cardTitle}>{pt('Registration Stage Verification')}</Text>
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>{pt('Scholarship Quota')}:</Text>
                          <Text style={[styles.infoVal, { color: '#15803D' }]}>
                            {data.scholarship.student?.scholar_status || pt('Eligible')}
                          </Text>
                        </View>
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>{pt('Linked JVD Years')}:</Text>
                          <Text style={styles.infoVal}>
                            {data.scholarship.years?.length || 0} {pt('Academic Year(s) Registered')}
                          </Text>
                        </View>
                      </View>
                    )}
                  </>
                ) : (
                  <View style={styles.emptyCard}>
                    <ShieldCheck size={28} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>{pt('Registration Status Regular')}</Text>
                    <Text style={styles.emptySub}>{pt('Active registered student record for admission #')}{admissionNo}.</Text>
                  </View>
                )}
              </View>
            )}

            {/* 4. Scholarship (JVD / RTF Live Data) */}
            {module.id === 'scholarship' && (
              <View style={styles.section}>
                {data && Array.isArray(data.years) && data.years.length > 0 ? (
                  <>
                    {/* Student Scholarship Overview Card */}
                    <View style={styles.card}>
                      <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle}>Jagananna Vidya Deevena (JVD)</Text>
                        <View style={[styles.pillBadge, { backgroundColor: '#DCFCE7' }]}>
                          <Text style={[styles.pillBadgeText, { color: '#15803D' }]}>
                            {(data.student?.scholar_status || 'ELIGIBLE').toUpperCase()}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Admission No:</Text>
                        <Text style={styles.infoVal}>{data.student?.admission_number || admissionNo}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Student Name:</Text>
                        <Text style={styles.infoVal}>{data.student?.student_name || student?.name}</Text>
                      </View>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Admitted Quota:</Text>
                        <Text style={styles.infoVal}>{data.student?.stud_type || quota || 'CONV'}</Text>
                      </View>
                      {data.student?.caste ? (
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>Social Category:</Text>
                          <Text style={styles.infoVal}>{data.student.caste}</Text>
                        </View>
                      ) : null}
                    </View>

                    {/* Academic Year Applications */}
                    {data.years.map((year: any, yIdx: number) => (
                      <View key={year.id || year.student_year || yIdx} style={styles.card}>
                        <View style={styles.cardHeader}>
                          <Text style={styles.cardTitle}>
                            Year {year.student_year} ({year.academic_year_label || 'AY'})
                          </Text>
                          <View
                            style={[
                              styles.pillBadge,
                              {
                                backgroundColor:
                                  year.eligible === 'eligible'
                                    ? '#DCFCE7'
                                    : year.eligible === 'not_eligible'
                                    ? '#FEE2E2'
                                    : '#FEF3C7',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.pillBadgeText,
                                {
                                  color:
                                    year.eligible === 'eligible'
                                      ? '#15803D'
                                      : year.eligible === 'not_eligible'
                                      ? '#B91C1C'
                                      : '#B45309',
                                },
                              ]}
                            >
                              {(year.eligible || 'PENDING').toUpperCase()}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>JVD Application ID:</Text>
                          <Text style={[styles.infoVal, { fontWeight: '700', color: '#1E3A8A' }]}>
                            {year.application_id || 'Not Assigned'}
                          </Text>
                        </View>

                        {year.sanctioned_amount !== undefined && year.sanctioned_amount !== null ? (
                          <View style={styles.infoRow}>
                            <Text style={styles.infoLabel}>Sanctioned Amount:</Text>
                            <Text style={[styles.infoVal, { color: '#059669', fontWeight: '700' }]}>
                              ₹{Number(year.sanctioned_amount).toLocaleString('en-IN')}
                            </Text>
                          </View>
                        ) : null}

                        {/* Releases / Installments */}
                        {Array.isArray(year.releases) && year.releases.length > 0 ? (
                          <View style={{ marginTop: 10 }}>
                            <Text style={styles.subSectionLabel}>Released Transactions</Text>
                            {year.releases.map((rel: any, rIdx: number) => (
                              <View key={rel.id || rIdx} style={styles.transactionRow}>
                                <View style={{ flex: 1 }}>
                                  <Text style={styles.transTitle}>{rel.proceeding || 'Govt Proceeding'}</Text>
                                  <Text style={styles.transDate}>
                                    {rel.from_date ? `Period: ${rel.from_date} to ${rel.to_date || 'Current'}` : 'RTF Release'}
                                  </Text>
                                </View>
                                <Text style={styles.transAmount}>
                                  ₹{Number(rel.released_amount || rel.paid_amount || 0).toLocaleString('en-IN')}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ) : null}

                        {/* Semesters */}
                        {Array.isArray(year.semesters) && year.semesters.length > 0 ? (
                          <View style={styles.semesterRow}>
                            {year.semesters.map((s: any, sIdx: number) => (
                              <View key={sIdx} style={styles.semPill}>
                                <Text style={styles.semPillText}>
                                  Sem {s.student_semester}: {(s.eligible || 'Eligible').toUpperCase()}
                                  {s.fee_paid ? ' • Paid' : ''}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    ))}
                  </>
                ) : (
                  <View style={styles.emptyCard}>
                    <Award size={28} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>No Scholarship Record</Text>
                    <Text style={styles.emptySub}>
                      No government JVD/RTF application details recorded for admission #{admissionNo}.
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* 5. Student Services & Certificate Requests */}
            {module.id === 'services' && (
              <StudentServicesView
                data={data}
                student={student}
                admissionNo={admissionNo}
                onRefresh={fetchModuleData}
              />
            )}

            {/* 6. Document Vault */}
            {module.id === 'my-documents' && (
              <View style={styles.section}>
                {data?.submitted && Array.isArray(data.submitted) && data.submitted.length > 0 ? (
                  <>
                    <Text style={styles.subSectionLabel}>Original Certificates in Custody</Text>
                    {data.submitted.map((item: any, idx: number) => (
                      <View key={item.id || idx} style={styles.card}>
                        <View style={styles.cardHeader}>
                          <Text style={styles.cardTitle}>{item.certificate_name || item.name || 'Certificate'}</Text>
                          <View style={[styles.pillBadge, { backgroundColor: '#DCFCE7' }]}>
                            <Text style={[styles.pillBadgeText, { color: '#15803D' }]}>IN CUSTODY</Text>
                          </View>
                        </View>
                        <Text style={styles.cardSub}>
                          {item.certificate_number ? `Doc No: ${item.certificate_number}` : 'Verified & Registered'}
                        </Text>
                        {(() => {
                          const certificateKey =
                            item.certificate_key || item.certificateKey || item.key ||
                            item.certificate_name || item.name;
                          const certificateName = item.certificate_name || item.name || 'Certificate';
                          const hasActiveRequest = (data.history || []).some(
                            (request: any) =>
                              String(request.certificate_key || request.certificateKey || '') === String(certificateKey) &&
                              ['pending', 'approved', 'issued'].includes(String(request.status || '').toLowerCase())
                          );

                          return (
                            <TouchableOpacity
                              style={[
                                styles.moduleActionButton,
                                hasActiveRequest && styles.moduleActionButtonDisabled,
                              ]}
                              onPress={() =>
                                setSelectedCertificate({ key: certificateKey, name: certificateName })
                              }
                              disabled={hasActiveRequest}
                              activeOpacity={0.8}
                            >
                              <Text style={styles.moduleActionButtonText}>
                                {hasActiveRequest ? 'Request In Progress' : 'Request Original'}
                              </Text>
                              {!hasActiveRequest && <ChevronRight size={16} color="#FFFFFF" />}
                            </TouchableOpacity>
                          );
                        })()}
                      </View>
                    ))}
                  </>
                ) : null}

                {data?.history && Array.isArray(data.history) && data.history.length > 0 ? (
                  <>
                    <Text style={[styles.subSectionLabel, { marginTop: 12 }]}>Borrow & Return History</Text>
                    {data.history.map((h: any, idx: number) => (
                      <View key={h.id || idx} style={styles.card}>
                        <Text style={styles.cardTitle}>{h.certificate_name}</Text>
                        <Text style={styles.cardSub}>
                          Borrowed: {h.borrowed_date || 'N/A'} • Return Due: {h.expected_return_date || 'N/A'}
                        </Text>
                      </View>
                    ))}
                  </>
                ) : null}

                {(!data?.submitted || data.submitted.length === 0) &&
                (!data?.history || data.history.length === 0) ? (
                  <View style={styles.emptyCard}>
                    <FolderOpen size={28} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>No Documents in Custody</Text>
                    <Text style={styles.emptySub}>
                      No original physical certificates recorded in college custody for admission #{admissionNo}.
                    </Text>
                  </View>
                ) : null}
              </View>
            )}

            {/* 7. Campus Library */}
            {module.id === 'library' && (
              <StudentLibraryView data={data} />
            )}

            {/* 8. Transport Details */}
            {module.id === 'transport' && (
              <StudentTransportView data={data} student={student} />
            )}

            {/* 9. Student Clubs */}
            {module.id === 'clubs' && (
              <View style={styles.section}>
                {selectedClubDetail ? (
                  /* CLUB DETAIL VIEW (Matches Web StudentClubs.jsx) */
                  <View style={styles.clubDetailContainer}>
                    {/* Back button link */}
                    <TouchableOpacity
                      style={styles.clubBackBar}
                      onPress={() => setSelectedClubDetail(null)}
                      activeOpacity={0.7}
                    >
                      <ArrowLeft size={15} color="#1D4ED8" />
                      <Text style={styles.clubBackBarText}>Back to all clubs</Text>
                    </TouchableOpacity>

                    {/* Hero Header Card */}
                    <View style={styles.clubHeroCard}>
                      <Image
                        source={
                          selectedClubDetail.image_url || selectedClubDetail.image || selectedClubDetail.club_image
                            ? { uri: getStaticFileUrl(selectedClubDetail.image_url || selectedClubDetail.image || selectedClubDetail.club_image) }
                            : (selectedClubDetail.has_image || selectedClubDetail.id)
                            ? { uri: getStaticFileUrl(`/api/clubs/${selectedClubDetail.id}/image`) }
                            : require('../../assets/campo-logo.png')
                        }
                        style={styles.clubHeroBanner}
                        resizeMode="cover"
                      />
                      <View style={styles.clubHeroOverlay} />
                      <View style={styles.clubHeroContent}>
                        <View style={styles.clubHeroHeader}>
                          <View style={styles.clubAvatarCircle}>
                            <Text style={styles.clubAvatarText}>
                              {(selectedClubDetail.name || 'C').charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.clubHeroTitle}>{selectedClubDetail.name}</Text>
                            <Text style={styles.clubHeroCategory}>{selectedClubDetail.category || 'Campus Student Association'}</Text>
                          </View>
                        </View>

                        <View style={styles.clubHeroBadgeRow}>
                          <View
                            style={[
                              styles.clubHeroBadge,
                              selectedClubDetail.userStatus === 'approved'
                                ? { backgroundColor: '#DCFCE7' }
                                : selectedClubDetail.userStatus === 'pending'
                                ? { backgroundColor: '#FEF3C7' }
                                : { backgroundColor: '#EFF6FF' },
                            ]}
                          >
                            {selectedClubDetail.userStatus === 'approved' ? (
                              <CheckCircle2 size={12} color="#15803D" />
                            ) : selectedClubDetail.userStatus === 'pending' ? (
                              <Clock size={12} color="#B45309" />
                            ) : (
                              <Sparkles size={12} color="#1D4ED8" />
                            )}
                            <Text
                              style={[
                                styles.clubHeroBadgeText,
                                selectedClubDetail.userStatus === 'approved'
                                  ? { color: '#15803D' }
                                  : selectedClubDetail.userStatus === 'pending'
                                  ? { color: '#B45309' }
                                  : { color: '#1D4ED8' },
                              ]}
                            >
                              {selectedClubDetail.userStatus === 'approved'
                                ? 'ACTIVE MEMBER'
                                : selectedClubDetail.userStatus === 'pending'
                                ? 'MEMBERSHIP PENDING'
                                : 'OPEN TO JOIN'}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>

                    {/* Segment Tabs: Overview | Activities */}
                    <View style={styles.clubTabsRow}>
                      <TouchableOpacity
                        style={[styles.clubTabItem, clubDetailTab === 'about' && styles.clubTabItemActive]}
                        onPress={() => setClubDetailTab('about')}
                        activeOpacity={0.8}
                      >
                        <Users size={14} color={clubDetailTab === 'about' ? '#1E3A8A' : '#64748B'} />
                        <Text style={[styles.clubTabItemText, clubDetailTab === 'about' && styles.clubTabItemTextActive]}>
                          Overview
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.clubTabItem, clubDetailTab === 'activities' && styles.clubTabItemActive]}
                        onPress={() => setClubDetailTab('activities')}
                        activeOpacity={0.8}
                      >
                        <Calendar size={14} color={clubDetailTab === 'activities' ? '#1E3A8A' : '#64748B'} />
                        <Text style={[styles.clubTabItemText, clubDetailTab === 'activities' && styles.clubTabItemTextActive]}>
                          Activities
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {/* Tab 1: Overview */}
                    {clubDetailTab === 'about' ? (
                      <View style={styles.clubTabContent}>
                        {/* About description */}
                        <View style={styles.clubInfoBox}>
                          <Text style={styles.clubSectionTitle}>About This Club</Text>
                          <Text style={styles.clubSectionDesc}>
                            {selectedClubDetail.description || 'Welcome to this campus student group! Participate in projects, events, and workshops.'}
                          </Text>
                        </View>

                        {/* Membership Fee & Community Stats */}
                        <View style={styles.clubStatsRow}>
                          <View style={styles.clubStatCard}>
                            <Text style={styles.clubStatNumber}>
                              {selectedClubDetail.memberCount || selectedClubDetail.member_count || 0}
                            </Text>
                            <Text style={styles.clubStatLabel}>Active Members</Text>
                          </View>
                          <View style={styles.clubStatCard}>
                            <Text style={styles.clubStatNumber}>
                              {Number(selectedClubDetail.membership_fee) > 0 ? `₹${selectedClubDetail.membership_fee}` : 'Free'}
                            </Text>
                            <Text style={styles.clubStatLabel}>Membership Fee</Text>
                          </View>
                        </View>

                        {/* Join / Status Action Button */}
                        {selectedClubDetail.userStatus !== 'approved' && selectedClubDetail.userStatus !== 'pending' ? (
                          <TouchableOpacity
                            style={styles.clubJoinActionBtn}
                            onPress={async () => {
                              await joinClub(selectedClubDetail);
                              setSelectedClubDetail((prev: any) => prev ? { ...prev, userStatus: 'pending' } : null);
                            }}
                            disabled={joiningClubId === selectedClubDetail.id}
                            activeOpacity={0.85}
                          >
                            {joiningClubId === selectedClubDetail.id ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Text style={styles.clubJoinActionBtnText}>Request Club Membership</Text>
                                <ChevronRight size={16} color="#FFFFFF" />
                              </>
                            )}
                          </TouchableOpacity>
                        ) : selectedClubDetail.userStatus === 'pending' ? (
                          <View style={styles.clubJoinedBannerPending}>
                            <Clock size={16} color="#B45309" />
                            <Text style={styles.clubJoinedBannerPendingText}>
                              Your membership request is currently awaiting coordinator approval.
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.clubJoinedBannerSuccess}>
                            <CheckCircle2 size={16} color="#15803D" />
                            <Text style={styles.clubJoinedBannerSuccessText}>
                              You are an active member of this club!
                            </Text>
                          </View>
                        )}
                      </View>
                    ) : (
                      /* Tab 2: Activities */
                      <View style={styles.clubTabContent}>
                        {Array.isArray(selectedClubDetail.activities) && selectedClubDetail.activities.length > 0 ? (
                          selectedClubDetail.activities.map((act: any, aIdx: number) => (
                            <View key={act.id || aIdx} style={styles.clubActivityCard}>
                              <View style={styles.clubActivityIconBox}>
                                <Calendar size={18} color="#1E3A8A" />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.clubActivityTitle}>{act.title || act.name}</Text>
                                <Text style={styles.clubActivityMeta}>
                                  {[act.date, act.time, act.location].filter(Boolean).join(' • ')}
                                </Text>
                                {act.description ? (
                                  <Text style={styles.clubActivityDesc}>{act.description}</Text>
                                ) : null}
                              </View>
                            </View>
                          ))
                        ) : (
                          <View style={styles.emptyCard}>
                            <Calendar size={28} color="#94A3B8" />
                            <Text style={styles.emptyTitle}>No Activities Yet</Text>
                            <Text style={styles.emptySub}>Upcoming workshops, sessions, and events will appear here.</Text>
                          </View>
                        )}
                      </View>
                    )}
                  </View>
                ) : (
                  /* LIST OF CLUBS VIEW */
                  Array.isArray(data) && data.length > 0 ? (
                    data.map((item: any, idx: number) => (
                      <TouchableOpacity
                        key={item.id || idx}
                        style={styles.card}
                        onPress={() => handleSelectClub(item)}
                        activeOpacity={0.88}
                      >
                        <View style={styles.cardBannerWrapper}>
                          <Image
                            source={
                              item.image_url || item.image || item.club_image
                                ? { uri: getStaticFileUrl(item.image_url || item.image || item.club_image) }
                                : (item.has_image || item.id)
                                ? { uri: getStaticFileUrl(`/api/clubs/${item.id}/image`) }
                                : require('../../assets/campo-logo.png')
                            }
                            style={styles.cardBannerImg}
                            resizeMode="contain"
                          />
                        </View>
                        <View style={styles.cardHeader}>
                          <Text style={styles.cardTitle}>{item.name || item.club_name || 'Student Club'}</Text>
                          <View
                            style={[
                              styles.pillBadge,
                              {
                                backgroundColor:
                                  item.userStatus === 'approved'
                                    ? '#DCFCE7'
                                    : item.userStatus === 'pending'
                                    ? '#FEF3C7'
                                    : '#EFF6FF',
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.pillBadgeText,
                                {
                                  color:
                                    item.userStatus === 'approved'
                                      ? '#15803D'
                                      : item.userStatus === 'pending'
                                      ? '#B45309'
                                      : '#1D4ED8',
                                },
                              ]}
                            >
                              {item.userStatus === 'approved'
                                ? 'ACTIVE MEMBER'
                                : item.userStatus === 'pending'
                                ? 'PENDING APPROVAL'
                                : 'OPEN TO JOIN'}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.cardSub}>{item.description || 'Active campus student association.'}</Text>
                        <View style={styles.cardFooter}>
                          <Text style={styles.cardSub}>Members: {item.memberCount || item.member_count || 0}</Text>
                          <Text style={styles.roomTag}>
                            {Number(item.membership_fee) > 0 ? `₹${item.membership_fee}` : 'Free'}
                          </Text>
                        </View>

                        {/* View Club Details button */}
                        <View style={styles.clubCardActionRow}>
                          <Text style={styles.clubCardActionText}>
                            {item.userStatus === 'approved' ? 'View Club & Portal' : 'View Club Details'}
                          </Text>
                          <ChevronRight size={15} color="#1D4ED8" />
                        </View>
                      </TouchableOpacity>
                    ))
                  ) : (
                    <View style={styles.emptyCard}>
                      <Users size={28} color="#94A3B8" />
                      <Text style={styles.emptyTitle}>No Clubs Found</Text>
                      <Text style={styles.emptySub}>No registered campus clubs available at this time.</Text>
                    </View>
                  )
                )}
              </View>
            )}

            {/* 10. Feedback Surveys (Faculty Evaluation Portal - Matches Web Version) */}
            {module.id === 'feedback' && (
              <StudentFeedbackView data={data} student={student} />
            )}

            {/* 11. Support & Maintenance Tickets */}
            {module.id === 'my-tickets' && (() => {
              const complaintsList = Array.isArray(data) ? data : [];
              const pendingCount = complaintsList.filter((t: any) => t.status === 'pending').length;
              const inProgCount = complaintsList.filter((t: any) => t.status === 'approaching' || t.status === 'resolving').length;
              const completedCount = complaintsList.filter((t: any) => t.status === 'completed' || t.status === 'closed').length;

              const filteredList = complaintsList.filter((t: any) => {
                if (complaintFilter === 'all') return true;
                if (complaintFilter === 'pending') return t.status === 'pending';
                if (complaintFilter === 'in_progress') return t.status === 'approaching' || t.status === 'resolving';
                if (complaintFilter === 'completed') return t.status === 'completed' || t.status === 'closed';
                return true;
              });

              const getStatusConfig = (st: string) => {
                switch ((st || '').toLowerCase()) {
                  case 'pending':
                    return { bg: '#FEF3C7', text: '#B45309', border: '#FDE68A', label: 'Pending' };
                  case 'approaching':
                    return { bg: '#E0F2FE', text: '#0369A1', border: '#BAE6FD', label: 'Assigned' };
                  case 'resolving':
                    return { bg: '#F3E8FF', text: '#6B21A8', border: '#E9D5FF', label: 'In Progress' };
                  case 'completed':
                    return { bg: '#DCFCE7', text: '#15803D', border: '#BBF7D0', label: 'Resolved' };
                  case 'closed':
                    return { bg: '#F1F5F9', text: '#475569', border: '#E2E8F0', label: 'Closed' };
                  default:
                    return { bg: '#F8FAFC', text: '#64748B', border: '#E2E8F0', label: st || 'Open' };
                }
              };

              return (
                <View style={styles.section}>
                  {/* Dashboard-style Maintenance Featured Banner Card with Raise Complaint button */}
                  <View style={styles.maintenanceBannerCard}>
                    <View style={styles.maintenanceBannerImgContainer}>
                      <Image
                        source={require('../../assets/dashboard/maintenance-report.webp')}
                        style={styles.maintenanceBannerImg}
                        resizeMode="cover"
                      />
                      <View style={styles.maintenanceBannerOverlay}>
                        <Text style={styles.maintenanceBannerImageTitle}>
                          Any Issues{'\n'}Buddy?
                        </Text>
                      </View>
                    </View>

                    <View style={styles.maintenanceBannerBody}>
                      {/* <Text style={styles.maintenanceBannerSub}>
                        Spot something that needs fixing on campus? Flag it in seconds and track real-time resolution right from your pocket.
                      </Text> */}

                      <TouchableOpacity
                        style={styles.maintenanceBannerBtn}
                        onPress={() => setShowComplaintModal(true)}
                        activeOpacity={0.85}
                      >
                        <Plus size={15} color="#FFFFFF" />
                        <Text style={styles.maintenanceBannerBtnText}>Raise Maintenance Ticket</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Overview Mini-Stats Cards (Aligned with other pages UI) */}
                  <View style={styles.ticketStatsRow}>
                    <View style={[styles.ticketStatCard, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}>
                      <Text style={[styles.ticketStatNum, { color: '#B45309' }]}>{pendingCount}</Text>
                      <Text style={[styles.ticketStatLabel, { color: '#92400E' }]}>Pending</Text>
                    </View>
                    <View style={[styles.ticketStatCard, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                      <Text style={[styles.ticketStatNum, { color: '#1D4ED8' }]}>{inProgCount}</Text>
                      <Text style={[styles.ticketStatLabel, { color: '#1E40AF' }]}>In Progress</Text>
                    </View>
                    <View style={[styles.ticketStatCard, { backgroundColor: '#DCFCE7', borderColor: '#BBF7D0' }]}>
                      <Text style={[styles.ticketStatNum, { color: '#15803D' }]}>{completedCount}</Text>
                      <Text style={[styles.ticketStatLabel, { color: '#166534' }]}>Resolved</Text>
                    </View>
                  </View>

                  {/* Segmented Filter Switcher (NO Horizontal Scroll) */}
                  <View style={styles.ticketSegmentTrack}>
                    {[
                      { id: 'all', label: 'All', count: complaintsList.length },
                      { id: 'pending', label: 'Pending', count: pendingCount },
                      { id: 'in_progress', label: 'Active', count: inProgCount },
                      { id: 'completed', label: 'Resolved', count: completedCount },
                    ].map((tab) => {
                      const active = complaintFilter === tab.id;
                      return (
                        <TouchableOpacity
                          key={tab.id}
                          onPress={() => setComplaintFilter(tab.id as any)}
                          style={[styles.ticketSegmentBtn, active && styles.ticketSegmentBtnActive]}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.ticketSegmentText, active && styles.ticketSegmentTextActive]} numberOfLines={1}>
                            {tab.label}
                          </Text>
                          <View style={[styles.ticketSegmentBadge, active && styles.ticketSegmentBadgeActive]}>
                            <Text style={[styles.ticketSegmentBadgeText, active && styles.ticketSegmentBadgeTextActive]}>
                              {tab.count}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Complaints Cards List */}
                  {filteredList.length > 0 ? (
                    filteredList.map((item: any, idx: number) => {
                      const stCfg = getStatusConfig(item.status);
                      const catCfg = getComplaintCategoryConfig(item.category_name);
                      const CatIcon = catCfg.Icon;

                      return (
                        <TouchableOpacity
                          key={item.id || idx}
                          activeOpacity={0.72}
                          onPress={() => {
                            setSelectedTicketForDetails(item);
                            setShowTicketDetailsModal(true);
                          }}
                          style={styles.complaintCard}
                        >
                          {/* Card Header: Category & Status */}
                          <View style={styles.complaintCardHeader}>
                            <View style={[styles.complaintCatTag, { backgroundColor: catCfg.bg, borderColor: catCfg.border }]}>
                              <CatIcon size={12} color={catCfg.color} />
                              <Text style={[styles.complaintCatTagText, { color: catCfg.color }]} numberOfLines={1} ellipsizeMode="tail">
                                {item.category_name || 'Maintenance'}
                                {item.sub_category_name ? ` • ${item.sub_category_name}` : ''}
                              </Text>
                            </View>

                            <View
                              style={[
                                styles.complaintStatusTag,
                                {
                                  backgroundColor: stCfg.bg,
                                  borderColor: stCfg.border,
                                },
                              ]}
                            >
                              <Text style={[styles.complaintStatusTagText, { color: stCfg.text }]}>
                                {stCfg.label}
                              </Text>
                            </View>
                          </View>

                          {/* Card Body: Truncated Title & Description */}
                          <Text
                            style={[
                              styles.complaintTitle,
                              !item.description && { marginBottom: 10 },
                            ]}
                            numberOfLines={1}
                            ellipsizeMode="tail"
                          >
                            {item.title || item.subject || 'Maintenance Request'}
                          </Text>

                          {item.description ? (
                            <Text style={styles.complaintDesc} numberOfLines={1} ellipsizeMode="tail">
                              {item.description}
                            </Text>
                          ) : null}

                          {/* Card Footer: Metadata (Location & Date) and View Details CTA */}
                          <View style={styles.complaintCardFooter}>
                            <View style={styles.complaintFooterMeta}>
                              {(item.block_no || item.room_no) ? (
                                <View style={styles.complaintMetaChip}>
                                  <MapPin size={11.5} color="#64748B" />
                                  <Text style={styles.complaintMetaText} numberOfLines={1}>
                                    {item.block_no ? `Block ${item.block_no}` : ''}
                                    {(item.block_no && item.room_no) ? ' • ' : ''}
                                    {item.room_no ? `Room ${item.room_no}` : ''}
                                  </Text>
                                </View>
                              ) : null}

                              {item.created_at ? (
                                <View style={styles.complaintMetaChip}>
                                  <Clock size={11.5} color="#94A3B8" />
                                  <Text style={styles.complaintMetaText} numberOfLines={1}>
                                    {new Date(item.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            <View style={styles.complaintFooterAction}>
                              <Text style={styles.complaintViewDetailsText}>View Details</Text>
                              <ChevronRight size={13} color="#0047BA" />
                            </View>
                          </View>
                        </TouchableOpacity>
                      );
                    })
                  ) : (
                    <View style={styles.emptyCard}>
                      <Ticket size={28} color="#94A3B8" />
                      <Text style={styles.emptyTitle}>
                        {complaintFilter === 'all' ? 'No Complaints Logged' : `No ${complaintFilter} Complaints`}
                      </Text>
                      <Text style={styles.emptySub}>
                        {complaintFilter === 'all'
                          ? 'You have not submitted any maintenance or facility complaints yet.'
                          : 'No complaints match the selected filter category.'}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })()}

            {/* 12. CRT Training Portal */}
            {module.id === 'crt' && (
              <View style={styles.section}>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Campus Recruitment Training (CRT)</Text>
                  <Text style={styles.cardSub}>
                    Institutional Single Sign-On link to official CRT training portal for coding, aptitude, and reasoning practice.
                  </Text>
                  <View style={styles.crtFeatureBox}>
                    <Text style={styles.crtFeatureText}>• Quantitative Aptitude & Analytical Reasoning</Text>
                    <Text style={styles.crtFeatureText}>• Technical Coding (Data Structures & Algorithms)</Text>
                    <Text style={styles.crtFeatureText}>• Verbal Ability, Soft Skills & Mock Assessments</Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#4338CA', marginTop: 14 }]}
                    onPress={() => Linking.openURL(data?.ssoUrl || 'https://crt.pydah.edu.in')}
                  >
                    <ExternalLink size={14} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>Launch CRT Training Portal</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* 13. Internship Assignment */}
            {module.id === 'internship' && (
              <View style={styles.section}>
                {data && data.assignment ? (
                  <View style={styles.card}>
                    <View style={styles.cardHeader}>
                      <Text style={styles.cardTitle}>
                        {data.assignment.company_name || data.assignment.organization || 'Industry Assignment'}
                      </Text>
                      <View style={[styles.pillBadge, { backgroundColor: '#DCFCE7' }]}>
                        <Text style={[styles.pillBadgeText, { color: '#15803D' }]}>
                          {(data.status || 'ACTIVE').toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.cardSub}>
                      {data.assignment.title || data.assignment.project_title || 'Industry Internship Project'}
                    </Text>
                    {data.assignment.supervisor_name ? (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Supervisor:</Text>
                        <Text style={styles.infoVal}>{data.assignment.supervisor_name}</Text>
                      </View>
                    ) : null}
                    {data.attendanceWindows?.checkInWindow ? (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Attendance Window:</Text>
                        <Text style={styles.infoVal}>
                          {data.attendanceWindows.checkInWindow.start} - {data.attendanceWindows.checkInWindow.end} IST
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.emptyCard}>
                    <Briefcase size={28} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>No Active Internship</Text>
                    <Text style={styles.emptySub}>No industry internship assignment record assigned to your account.</Text>
                  </View>
                )}
              </View>
            )}

            {/* 14. AI Assistant */}
            {module.id === 'ai-assistant' && (
              <View style={styles.section}>
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.cardTitle}>Campo AI Student Assistant</Text>
                    <Sparkles size={18} color="#7C3AED" />
                  </View>
                  <Text style={styles.cardSub}>
                    Get instant assistance for timetable questions, academic inquiries, syllabus topics, and college guidelines.
                  </Text>
                  <View style={styles.crtFeatureBox}>
                    <Text style={styles.crtFeatureText}>💬 "What are my total attendance credits this semester?"</Text>
                    <Text style={styles.crtFeatureText}>📚 "Show me the next scheduled CIE internal exam."</Text>
                    <Text style={styles.crtFeatureText}>📜 "How do I request a Bonafide Certificate?"</Text>
                  </View>
                </View>
              </View>
            )}

            {/* 15. Fee Management Details */}
            {module.id === 'fees' && (
              <StudentFeesView admissionNo={admissionNo} user={user} nested />
            )}

            {/* 16. Academic Content (Materials grouped by Subject, Assignments, Class Tests) */}
            {(module.id === 'academic' || module.id === 'academic-content') && (() => {
              const items = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
              const enrolledSubjects = Array.isArray(data?.subjects) ? data.subjects : [];
              const materials = items.filter(
                (i: any) =>
                  i.type === 'note' ||
                  i.content_type === 'note' ||
                  i.content_type === 'material' ||
                  i.source === 'academic_portal'
              );
              const assignments = items.filter((i: any) => i.type === 'assignment' || i.content_type === 'assignment');
              const tests = items.filter((i: any) => i.type === 'test' || i.content_type === 'test');
              const otherTasks = items.filter(
                (i: any) => i.type === 'assignment' || i.content_type === 'assignment' || i.type === 'test' || i.content_type === 'test'
              );

              // Seed all subjects the student has first, then attach uploaded materials
              const subjectMap = new Map<
                string,
                { key: string; subjectId?: any; subjectName: string; subjectCode: string; items: any[] }
              >();
              enrolledSubjects.forEach((s: any) => {
                const sName = String(s.subject_name || s.name || '').replace(/^"+|"+$/g, '').trim();
                const sCode = String(s.subject_code || s.code || '').trim();
                if (!sName) return;
                const mapKey = sCode ? `${sCode.toUpperCase()}::${sName.toLowerCase()}` : sName.toLowerCase();
                if (!subjectMap.has(mapKey)) {
                  subjectMap.set(mapKey, {
                    key: mapKey,
                    subjectId: s.subject_id || s.id,
                    subjectName: sName,
                    subjectCode: sCode,
                    items: [],
                  });
                }
              });

              materials.forEach((m: any) => {
                const sName = String(m.subject_name || m.subject || pt('General')).replace(/^"+|"+$/g, '').trim() || pt('General');
                const sCode = String(m.subject_code || '').trim();
                const exactKey = sCode ? `${sCode.toUpperCase()}::${sName.toLowerCase()}` : sName.toLowerCase();

                let targetGroup = subjectMap.get(exactKey);
                if (!targetGroup) {
                  for (const grp of subjectMap.values()) {
                    if (
                      (m.subject_id && grp.subjectId && String(m.subject_id) === String(grp.subjectId)) ||
                      (sCode && grp.subjectCode && sCode.toUpperCase() === grp.subjectCode.toUpperCase()) ||
                      grp.subjectName.toLowerCase() === sName.toLowerCase()
                    ) {
                      targetGroup = grp;
                      break;
                    }
                  }
                }
                if (!targetGroup) {
                  targetGroup = { key: exactKey, subjectId: m.subject_id, subjectName: sName, subjectCode: sCode, items: [] };
                  subjectMap.set(exactKey, targetGroup);
                }
                targetGroup.items.push(m);
              });

              const subjectGroupsAll = Array.from(subjectMap.values()).sort((a, b) => {
                if (b.items.length !== a.items.length) return b.items.length - a.items.length;
                return a.subjectName.localeCompare(b.subjectName);
              });

              const sq = materialSearchQuery.trim().toLowerCase();
              const subjectGroups = sq
                ? subjectGroupsAll.filter((grp) => {
                    if (grp.subjectName.toLowerCase().includes(sq) || grp.subjectCode.toLowerCase().includes(sq)) {
                      return true;
                    }
                    return grp.items.some(
                      (i: any) =>
                        i.title?.toLowerCase().includes(sq) ||
                        i.file_name?.toLowerCase().includes(sq) ||
                        i.description?.toLowerCase().includes(sq)
                    );
                  })
                : subjectGroupsAll;

              const activeGroup =
                subjectGroupsAll.find((g) => g.key === expandedMaterialSubject) || null;

              const fq = materialFileSearchQuery.trim().toLowerCase();
              const filteredGroupFiles = activeGroup
                ? fq
                  ? activeGroup.items.filter(
                      (i: any) =>
                        i.title?.toLowerCase().includes(fq) ||
                        i.file_name?.toLowerCase().includes(fq) ||
                        i.faculty_name?.toLowerCase().includes(fq) ||
                        i.description?.toLowerCase().includes(fq)
                    )
                  : activeGroup.items
                : [];

              return (
                <View style={styles.section}>
                  {/* Materials Heading + Summary + Collapsible Search */}
                  <View
                    style={[
                      styles.card,
                      {
                        marginBottom: 14,
                        padding: 14,
                        borderRadius: 16,
                        borderColor: '#E2E8F0',
                        backgroundColor: '#FFFFFF',
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                        {activeGroup ? (
                          <TouchableOpacity
                            onPress={() => {
                              setExpandedMaterialSubject(null);
                              setMaterialFileSearchQuery('');
                              setShowMaterialSearch(false);
                            }}
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 11,
                              backgroundColor: '#F1F5F9',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <ArrowLeft size={17} color="#0F172A" />
                          </TouchableOpacity>
                        ) : (
                          <View
                            style={{
                              width: 38,
                              height: 38,
                              borderRadius: 11,
                              backgroundColor: '#EFF6FF',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <BookOpen size={18} color="#1D4ED8" />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.cardTitle, { fontSize: 16 }]} numberOfLines={2}>
                            {activeGroup ? activeGroup.subjectName : pt('Materials')}
                          </Text>
                          <Text style={[styles.cardSub, { marginTop: 2 }]} numberOfLines={1}>
                            {activeGroup
                              ? `${activeGroup.subjectCode ? `${activeGroup.subjectCode} • ` : ''}${activeGroup.items.length} ${
                                  activeGroup.items.length === 1 ? pt('Material') : pt('Materials')
                                }`
                              : `${subjectGroupsAll.length} ${
                                  subjectGroupsAll.length === 1 ? pt('Subject') : pt('Subjects')
                                } • ${materials.length} ${
                                  materials.length === 1 ? pt('File') : pt('Files')
                                }`}
                          </Text>
                        </View>
                      </View>

                      <TouchableOpacity
                        onPress={() => {
                          if (showMaterialSearch) {
                            if (activeGroup) setMaterialFileSearchQuery('');
                            else setMaterialSearchQuery('');
                            setShowMaterialSearch(false);
                          } else {
                            setShowMaterialSearch(true);
                          }
                        }}
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 11,
                          backgroundColor: showMaterialSearch ? '#EFF6FF' : '#F8FAFC',
                          borderWidth: 1,
                          borderColor: showMaterialSearch ? '#BFDBFE' : '#E2E8F0',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {showMaterialSearch ? (
                          <X size={17} color="#1D4ED8" />
                        ) : (
                          <Search size={17} color="#475569" />
                        )}
                      </TouchableOpacity>
                    </View>

                    {showMaterialSearch && (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          backgroundColor: '#F8FAFC',
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: '#CBD5E1',
                          paddingHorizontal: 12,
                          marginTop: 12,
                        }}
                      >
                        <Search size={15} color="#64748B" />
                        <TextInput
                          style={{
                            flex: 1,
                            paddingVertical: 9,
                            paddingHorizontal: 8,
                            fontSize: 13.5,
                            color: '#0F172A',
                          }}
                          autoFocus
                          placeholder={
                            activeGroup
                              ? pt('Search files, title, faculty...')
                              : pt('Search subject, title...')
                          }
                          placeholderTextColor="#94A3B8"
                          value={activeGroup ? materialFileSearchQuery : materialSearchQuery}
                          onChangeText={(val) =>
                            activeGroup ? setMaterialFileSearchQuery(val) : setMaterialSearchQuery(val)
                          }
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                        {(activeGroup ? materialFileSearchQuery : materialSearchQuery).length > 0 && (
                          <TouchableOpacity
                            onPress={() =>
                              activeGroup ? setMaterialFileSearchQuery('') : setMaterialSearchQuery('')
                            }
                            hitSlop={8}
                          >
                            <X size={16} color="#64748B" />
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </View>

                  {activeGroup ? (
                    filteredGroupFiles.length > 0 ? (
                      <View
                        style={{
                          flexDirection: isTabletWide ? 'row' : 'column',
                          flexWrap: isTabletWide ? 'wrap' : 'nowrap',
                          gap: 12,
                        }}
                      >
                        {filteredGroupFiles.map((item: any, idx: number) => {
                          const sizeKb = item.file_size
                            ? Math.max(1, Math.round(Number(item.file_size) / 1024))
                            : null;
                          const postedStr = item.created_at
                            ? new Date(item.created_at).toLocaleDateString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '';
                          return (
                            <View
                              key={item.id || idx}
                              style={[
                                styles.card,
                                {
                                  padding: 14,
                                  borderRadius: 16,
                                  borderColor: '#E2E8F0',
                                  width: isTabletWide ? '48.8%' : '100%',
                                  justifyContent: 'space-between',
                                },
                              ]}
                            >
                              <View>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: 8,
                                    marginBottom: 8,
                                  }}
                                >
                                  <View
                                    style={[
                                      styles.statusBadge,
                                      { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3 },
                                    ]}
                                  >
                                    <Text style={[styles.statusBadgeText, { color: '#1D4ED8', fontSize: 10.5 }]}>
                                      {item.source === 'academic_portal'
                                        ? pt('Material')
                                        : pt((item.type || 'NOTE').toUpperCase())}
                                    </Text>
                                  </View>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    {sizeKb ? (
                                      <Text style={[styles.cardSub, { fontSize: 11 }]}>
                                        {sizeKb >= 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`}
                                      </Text>
                                    ) : null}
                                    {postedStr ? (
                                      <Text style={[styles.cardSub, { fontSize: 11 }]}>
                                        {sizeKb ? `• ${postedStr}` : postedStr}
                                      </Text>
                                    ) : null}
                                  </View>
                                </View>

                                <Text style={[styles.cardTitle, { fontSize: 14.5, lineHeight: 20 }]}>
                                  {item.title || item.file_name || pt('Study Material')}
                                </Text>
                                {item.faculty_name ? (
                                  <Text style={[styles.cardSub, { color: '#1D4ED8', marginTop: 4, fontWeight: '600' }]}>
                                    {item.faculty_name}
                                  </Text>
                                ) : null}
                                {item.description ? (
                                  <Text style={[styles.cardSub, { marginTop: 6, color: '#475569', lineHeight: 18 }]} numberOfLines={3}>
                                    {item.description}
                                  </Text>
                                ) : null}
                              </View>

                              {item.file_url ? (
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 10,
                                    marginTop: 14,
                                    paddingTop: 12,
                                    borderTopWidth: 1,
                                    borderTopColor: '#F1F5F9',
                                  }}
                                >
                                  <TouchableOpacity
                                    style={[
                                      styles.actionBtn,
                                      {
                                        flex: 1,
                                        justifyContent: 'center',
                                        paddingVertical: 10,
                                        borderRadius: 11,
                                        backgroundColor: '#EFF6FF',
                                        borderWidth: 1,
                                        borderColor: '#BFDBFE',
                                      },
                                    ]}
                                    activeOpacity={0.8}
                                    onPress={() => Linking.openURL(item.file_url)}
                                  >
                                    <Eye size={15} color="#1D4ED8" />
                                    <Text style={[styles.actionBtnText, { color: '#1D4ED8', fontSize: 13 }]}>
                                      {pt('View')}
                                    </Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    style={[
                                      styles.actionBtn,
                                      {
                                        flex: 1,
                                        justifyContent: 'center',
                                        paddingVertical: 10,
                                        borderRadius: 11,
                                        opacity: downloadingMaterialId === String(item.id || item.file_url) ? 0.7 : 1,
                                      },
                                    ]}
                                    activeOpacity={0.8}
                                    disabled={downloadingMaterialId === String(item.id || item.file_url)}
                                    onPress={() => handleDirectDownloadMaterial(item)}
                                  >
                                    {downloadingMaterialId === String(item.id || item.file_url) ? (
                                      <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                      <Download size={15} color="#FFFFFF" />
                                    )}
                                    <Text style={[styles.actionBtnText, { fontSize: 13 }]}>
                                      {downloadingMaterialId === String(item.id || item.file_url)
                                        ? pt('Downloading...')
                                        : pt('Download')}
                                    </Text>
                                  </TouchableOpacity>
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={[styles.emptyCard, { borderRadius: 16, paddingVertical: 32 }]}>
                        <FileText size={30} color="#94A3B8" />
                        <Text style={styles.emptyTitle}>
                          {fq ? pt('No matching files found') : pt('No materials uploaded yet')}
                        </Text>
                        <Text style={styles.emptySub}>
                          {fq
                            ? pt(`No files matched "${materialFileSearchQuery.trim()}".`)
                            : pt('No lecture notes or materials have been uploaded for this subject yet.')}
                        </Text>
                      </View>
                    )
                  ) : subjectGroups.length > 0 ? (
                    <View
                      style={{
                        flexDirection: isTabletWide ? 'row' : 'column',
                        flexWrap: isTabletWide ? 'wrap' : 'nowrap',
                        gap: 10,
                      }}
                    >
                      {subjectGroups.map((group) => {
                        const count = group.items.length;
                        return (
                          <TouchableOpacity
                            key={group.key}
                            style={[
                              styles.card,
                              {
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: 14,
                                borderRadius: 16,
                                borderColor: count > 0 ? '#DBEAFE' : '#E2E8F0',
                                width: isTabletWide ? '48.8%' : '100%',
                              },
                            ]}
                            activeOpacity={0.75}
                            onPress={() => {
                              setExpandedMaterialSubject(group.key);
                              setMaterialFileSearchQuery('');
                              setShowMaterialSearch(false);
                            }}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
                              <View
                                style={{
                                  width: 42,
                                  height: 42,
                                  borderRadius: 12,
                                  backgroundColor: count > 0 ? '#EFF6FF' : '#F8FAFC',
                                  borderWidth: 1,
                                  borderColor: count > 0 ? '#DBEAFE' : '#E2E8F0',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <BookOpen size={19} color={count > 0 ? '#1D4ED8' : '#64748B'} />
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={[styles.cardTitle, { fontSize: 14.5 }]} numberOfLines={2}>
                                  {group.subjectName}
                                </Text>
                                {group.subjectCode ? (
                                  <Text style={[styles.cardSub, { marginTop: 2, fontSize: 11.5 }]} numberOfLines={1}>
                                    {group.subjectCode}
                                  </Text>
                                ) : null}
                              </View>
                            </View>

                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <View
                                style={[
                                  styles.statusBadge,
                                  {
                                    backgroundColor: count > 0 ? '#EFF6FF' : '#F8FAFC',
                                    borderWidth: 1,
                                    borderColor: count > 0 ? '#DBEAFE' : '#E2E8F0',
                                    paddingHorizontal: 9,
                                    paddingVertical: 4,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.statusBadgeText,
                                    { color: count > 0 ? '#1D4ED8' : '#64748B', fontSize: 11 },
                                  ]}
                                >
                                  {count} {count === 1 ? pt('Material') : pt('Materials')}
                                </Text>
                              </View>
                              <ChevronRight size={18} color="#94A3B8" />
                            </View>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={[styles.emptyCard, { borderRadius: 16, paddingVertical: 32 }]}>
                      <BookOpen size={30} color="#94A3B8" />
                      <Text style={styles.emptyTitle}>{pt('No Subjects or Materials')}</Text>
                      <Text style={styles.emptySub}>
                        {sq
                          ? pt('No subjects or materials matched your search.')
                          : pt('No subjects or study materials found for your section yet.')}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })()}

            {/* 17. Internal Marks & Examination Results */}
            {module.id === 'internal-marks' && (
              <View style={styles.section}>
                {Array.isArray(data) && data.length > 0 ? (
                  <>
                    <View style={styles.grid2}>
                      <View style={styles.metricCard}>
                        <Text style={styles.metricLabel}>{pt('Exams Recorded')}</Text>
                        <Text style={styles.metricVal}>{data.length}</Text>
                      </View>
                      <View style={styles.metricCard}>
                        <Text style={styles.metricLabel}>{pt('Assessment Mode')}</Text>
                        <Text style={[styles.metricVal, { color: '#0284C7', fontSize: 16 }]}>{pt('CIE & Internal')}</Text>
                      </View>
                    </View>

                    <View style={{ marginTop: 14 }}>
                      <Text style={styles.subSectionLabel}>{pt('Assessment Marks List')}</Text>
                      {data.map((mark: any, idx: number) => {
                        const obtained = Number(mark.marks_obtained ?? mark.marks ?? 0);
                        const max = Number(mark.max_marks ?? mark.total_marks ?? 100);
                        const pct = max > 0 ? Math.round((obtained / max) * 100) : 0;
                        const isPass = pct >= 40;

                        return (
                          <View key={mark.id || idx} style={styles.card}>
                            <View style={styles.cardHeader}>
                              <Text style={[styles.cardTitle, { flex: 1 }]}>
                                {mark.subject_name || mark.subject || pt('Subject Assessment')}
                              </Text>
                              <Text style={[styles.cardHighlight, { color: isPass ? '#16A34A' : '#DC2626' }]}>
                                {obtained} / {max}
                              </Text>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                              <Text style={styles.cardSub}>
                                {mark.exam_type || mark.exam_name || pt('CIE Assessment')}
                                {mark.semester ? ` • ${pt('Sem')} ${mark.semester}` : ''}
                              </Text>
                              <View style={[styles.statusBadge, { backgroundColor: isPass ? '#DCFCE7' : '#FEE2E2' }]}>
                                <Text style={[styles.statusBadgeText, { color: isPass ? '#15803D' : '#DC2626' }]}>
                                  {pct}% {pt('Score')}
                                </Text>
                              </View>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </>
                ) : (
                  <View style={styles.emptyCard}>
                    <FileText size={28} color="#94A3B8" />
                    <Text style={styles.emptyTitle}>{pt('No Internal Marks Found')}</Text>
                    <Text style={styles.emptySub}>{pt('Examination marks have not been published for this semester yet.')}</Text>
                  </View>
                )}
              </View>
            )}

            {/* 18. Hostel Accommodation */}
            {module.id === 'hostel' && (
              <StudentHostelView
                hostelData={data}
                onRefresh={fetchModuleData}
                user={user}
              />
            )}
          </ScrollView>
        )}
        <Modal
          visible={Boolean(selectedService || selectedCertificate)}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setSelectedService(null);
            setSelectedCertificate(null);
          }}
        >
          <View style={styles.actionModalBackdrop}>
            <View style={styles.actionModalCard}>
              <Text style={styles.actionModalTitle}>
                {selectedService ? 'Request Service' : 'Request Original Certificate'}
              </Text>
              <Text style={styles.actionModalSubtitle}>
                {selectedService
                  ? selectedService.name || selectedService.title
                  : selectedCertificate?.name}
              </Text>
              <TextInput
                style={styles.actionModalInput}
                placeholder="Purpose"
                value={selectedService ? servicePurpose : borrowPurpose}
                onChangeText={selectedService ? setServicePurpose : setBorrowPurpose}
                multiline
                textAlignVertical="top"
              />
              {selectedCertificate ? (
                <TextInput
                  style={styles.actionModalInput}
                  placeholder="Return date (YYYY-MM-DD)"
                  value={borrowReturnDate}
                  onChangeText={setBorrowReturnDate}
                  autoCapitalize="none"
                />
              ) : null}
              <View style={styles.actionModalButtons}>
                <TouchableOpacity
                  style={[styles.actionModalButton, styles.actionModalCancelButton]}
                  onPress={() => {
                    setSelectedService(null);
                    setSelectedCertificate(null);
                  }}
                  disabled={submittingServiceRequest || submittingBorrowRequest}
                >
                  <Text style={styles.actionModalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionModalButton, styles.actionModalSubmitButton]}
                  onPress={selectedService ? submitServiceRequest : submitBorrowRequest}
                  disabled={submittingServiceRequest || submittingBorrowRequest}
                >
                  {submittingServiceRequest || submittingBorrowRequest ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.actionModalSubmitText}>Submit Request</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* File Complaint Modal */}
        {(() => {
          const topNavClearance = Math.max(insets.top, Platform.OS === 'ios' ? 48 : 28) + 56;
          const complaintModalMaxHeight = keyboardHeight > 0
            ? Math.max(Dimensions.get('window').height - keyboardHeight - topNavClearance - 24, 220)
            : Dimensions.get('window').height * 0.86;

          return (
            <Modal
              visible={showComplaintModal}
              transparent
              animationType="fade"
              onRequestClose={() => {
                if (!submittingComplaint) setShowComplaintModal(false);
              }}
              statusBarTranslucent
            >
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={[
                  styles.actionModalBackdrop,
                  keyboardHeight > 0 && {
                    justifyContent: 'flex-start',
                    paddingTop: topNavClearance,
                  },
                ]}
              >
                <View style={[styles.complaintModalCard, { maxHeight: complaintModalMaxHeight }]}>
                  {/* Modal Top Header with Close (X) button */}
                  <View style={styles.complaintModalHeader}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.actionModalTitle}>File Maintenance Complaint</Text>
                      <Text style={styles.actionModalSubtitle}>
                        Select category and specify issue details for campus maintenance.
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setShowComplaintModal(false);
                        setCategoryDropdownOpen(false);
                        setSubCategoryDropdownOpen(false);
                      }}
                      disabled={submittingComplaint}
                      style={styles.modalCloseCircleBtn}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <X size={18} color="#64748B" />
                    </TouchableOpacity>
                  </View>

                  <ScrollView
                    showsVerticalScrollIndicator={false}
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ paddingBottom: 28 }}
                    bounces={false}
                  >
                    {/* Category Dropdown Selector */}
                    {(() => {
                      const selectedCategory = complaintCategories.find(
                        c => String(c.id) === String(complaintForm.category_id)
                      );
                      const selectedCatCfg = selectedCategory
                        ? getComplaintCategoryConfig(selectedCategory.name)
                        : null;
                      const SelectedCatIcon = selectedCatCfg?.Icon;

                      return (
                        <View style={{ marginBottom: 12 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 }}>
                            Category *
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.dropdownTrigger,
                              categoryDropdownOpen && styles.dropdownTriggerActive,
                            ]}
                            onPress={() => {
                              setCategoryDropdownOpen(prev => !prev);
                              setSubCategoryDropdownOpen(false);
                            }}
                            activeOpacity={0.8}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                              {SelectedCatIcon ? (
                                <SelectedCatIcon size={16} color={selectedCatCfg.color} />
                              ) : null}
                              <Text style={[styles.dropdownTriggerText, !selectedCategory && { color: '#94A3B8' }]}>
                                {selectedCategory?.name || 'Select complaint category...'}
                              </Text>
                            </View>
                            <ChevronDown
                              size={16}
                              color={categoryDropdownOpen ? '#0047BA' : '#64748B'}
                              style={categoryDropdownOpen ? { transform: [{ rotate: '180deg' }] } : undefined}
                            />
                          </TouchableOpacity>

                          {categoryDropdownOpen && (
                            <View style={styles.dropdownMenu}>
                              <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ maxHeight: 180 }}>
                                {complaintCategories.map((cat: any) => {
                                  const isSelected = String(complaintForm.category_id) === String(cat.id);
                                  const itemCatCfg = getComplaintCategoryConfig(cat.name);
                                  const ItemCatIcon = itemCatCfg.Icon;
                                  return (
                                    <TouchableOpacity
                                      key={cat.id}
                                      style={[styles.dropdownItem, isSelected && styles.dropdownItemSelected]}
                                      onPress={() => {
                                        setComplaintForm(prev => ({
                                          ...prev,
                                          category_id: String(cat.id),
                                          sub_category_id: '',
                                        }));
                                        setCategoryDropdownOpen(false);
                                      }}
                                      activeOpacity={0.7}
                                    >
                                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                        <ItemCatIcon size={16} color={itemCatCfg.color} />
                                        <Text style={[styles.dropdownItemText, isSelected && styles.dropdownItemTextSelected]}>
                                          {cat.name}
                                        </Text>
                                      </View>
                                      {isSelected && <CheckCircle2 size={15} color="#0047BA" />}
                                    </TouchableOpacity>
                                  );
                                })}
                              </ScrollView>
                            </View>
                          )}
                        </View>
                      );
                    })()}

                    {/* Subcategories Dropdown Selector if available */}
                    {(() => {
                      const selectedCat = complaintCategories.find(
                        c => String(c.id) === String(complaintForm.category_id)
                      );
                      if (!selectedCat?.sub_categories?.length) return null;
                      const selectedSub = selectedCat.sub_categories.find(
                        (s: any) => String(s.id) === String(complaintForm.sub_category_id)
                      );

                      return (
                        <View style={{ marginBottom: 12 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 }}>
                            Sub-Category (Optional)
                          </Text>
                          <TouchableOpacity
                            style={[
                              styles.dropdownTrigger,
                              subCategoryDropdownOpen && styles.dropdownTriggerActive,
                            ]}
                            onPress={() => {
                              setSubCategoryDropdownOpen(prev => !prev);
                              setCategoryDropdownOpen(false);
                            }}
                            activeOpacity={0.8}
                          >
                            <Text style={[styles.dropdownTriggerText, !selectedSub && { color: '#94A3B8' }]}>
                              {selectedSub?.name || 'Select sub-category...'}
                            </Text>
                            <ChevronDown
                              size={16}
                              color={subCategoryDropdownOpen ? '#0047BA' : '#64748B'}
                              style={subCategoryDropdownOpen ? { transform: [{ rotate: '180deg' }] } : undefined}
                            />
                          </TouchableOpacity>

                          {subCategoryDropdownOpen && (
                            <View style={styles.dropdownMenu}>
                              <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ maxHeight: 150 }}>
                                {selectedCat.sub_categories.map((sub: any) => {
                                  const isSelected = String(complaintForm.sub_category_id) === String(sub.id);
                                  return (
                                    <TouchableOpacity
                                      key={sub.id}
                                      style={[styles.dropdownItem, isSelected && styles.dropdownItemSelected]}
                                      onPress={() => {
                                        setComplaintForm(prev => ({
                                          ...prev,
                                          sub_category_id: isSelected ? '' : String(sub.id),
                                        }));
                                        setSubCategoryDropdownOpen(false);
                                      }}
                                      activeOpacity={0.7}
                                    >
                                      <Text style={[styles.dropdownItemText, isSelected && styles.dropdownItemTextSelected]}>
                                        {sub.name}
                                      </Text>
                                      {isSelected && <CheckCircle2 size={15} color="#0047BA" />}
                                    </TouchableOpacity>
                                  );
                                })}
                              </ScrollView>
                            </View>
                          )}
                        </View>
                      );
                    })()}

                    {/* Subject / Title */}
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 }}>
                      Complaint Subject / Title *
                    </Text>
                    <TextInput
                      style={[styles.actionModalInput, { minHeight: 44 }]}
                      placeholder="e.g. Fan not working, Water leakage"
                      placeholderTextColor="#94A3B8"
                      value={complaintForm.title}
                      onChangeText={(val) => setComplaintForm(prev => ({ ...prev, title: val }))}
                    />

                    {/* Location row */}
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 4 }}>Block</Text>
                        <TextInput
                          style={[styles.actionModalInput, { minHeight: 40 }]}
                          placeholder="e.g. Block A"
                          placeholderTextColor="#94A3B8"
                          value={complaintForm.block_no}
                          onChangeText={(val) => setComplaintForm(prev => ({ ...prev, block_no: val }))}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 4 }}>Room No</Text>
                        <TextInput
                          style={[styles.actionModalInput, { minHeight: 40 }]}
                          placeholder="e.g. 204"
                          placeholderTextColor="#94A3B8"
                          value={complaintForm.room_no}
                          onChangeText={(val) => setComplaintForm(prev => ({ ...prev, room_no: val }))}
                        />
                      </View>
                    </View>

                    {/* Description */}
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 }}>
                      Description (Optional)
                    </Text>
                    <TextInput
                      style={[styles.actionModalInput, { minHeight: 70, maxHeight: 120 }]}
                      placeholder="Describe the issue in detail..."
                      placeholderTextColor="#94A3B8"
                      multiline
                      value={complaintForm.description}
                      onChangeText={(val) => setComplaintForm(prev => ({ ...prev, description: val }))}
                    />

                    {/* Attach Photo (Optional) - Gallery File Attachment */}
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6, marginTop: 4 }}>
                      Attach Photo (Optional)
                    </Text>
                    {selectedImage ? (
                      <View style={styles.complaintImagePreviewRow}>
                        <Image
                          source={{ uri: selectedImage.uri }}
                          style={styles.complaintImageThumb}
                          resizeMode="cover"
                        />
                        <View style={{ flex: 1, paddingHorizontal: 10 }}>
                          <Text style={styles.complaintImageName} numberOfLines={1}>
                            {selectedImage.name || 'Attached Photo'}
                          </Text>
                          <Text style={styles.complaintImageSub}>
                            {selectedImage.size ? `${(selectedImage.size / (1024 * 1024)).toFixed(2)} MB • ` : ''}Ready to attach
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.complaintImageRemoveBtn}
                          onPress={handleRemoveImage}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          activeOpacity={0.7}
                        >
                          <X size={15} color="#DC2626" />
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.complaintAttachBtn}
                        onPress={handlePickImage}
                        activeOpacity={0.7}
                      >
                        <View style={styles.complaintAttachIconCircle}>
                          <ImagePlus size={18} color="#0047BA" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.complaintAttachText}>Add Image File (Optional)</Text>
                          <Text style={styles.complaintAttachHint}>Select photo from device gallery (Optional • Max 5MB)</Text>
                        </View>
                      </TouchableOpacity>
                    )}

                    <View style={styles.actionModalButtons}>
                      <TouchableOpacity
                        style={[styles.actionModalButton, styles.actionModalCancelButton]}
                        onPress={() => setShowComplaintModal(false)}
                        disabled={submittingComplaint}
                      >
                        <Text style={styles.actionModalCancelText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionModalButton, styles.actionModalSubmitButton]}
                        onPress={handleSubmitComplaint}
                        disabled={submittingComplaint}
                      >
                        {submittingComplaint ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.actionModalSubmitText}>Submit Complaint</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </ScrollView>
                </View>
              </KeyboardAvoidingView>
            </Modal>
          );
        })()}

        {/* Complaint Details Modal */}
        <Modal
          visible={showTicketDetailsModal && !!selectedTicketForDetails}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setShowTicketDetailsModal(false);
            setSelectedTicketForDetails(null);
          }}
        >
          <View style={styles.actionModalBackdrop}>
            <View style={[styles.actionModalCard, { maxHeight: '88%' }]}>
              <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
                {selectedTicketForDetails && (() => {
                  const t = selectedTicketForDetails;
                  const isCompletedOrClosed = t.status === 'completed' || t.status === 'closed';

                  let historyList: any[] = [];
                  if (t.status_history) {
                    if (Array.isArray(t.status_history)) {
                      historyList = t.status_history;
                    } else if (typeof t.status_history === 'string') {
                      try {
                        const parsed = JSON.parse(t.status_history);
                        if (Array.isArray(parsed)) historyList = parsed;
                      } catch (_) {}
                    }
                  }

                  let assignmentsList: any[] = [];
                  if (t.assignments) {
                    if (Array.isArray(t.assignments)) {
                      assignmentsList = t.assignments;
                    } else if (typeof t.assignments === 'string') {
                      try {
                        const parsed = JSON.parse(t.assignments);
                        if (Array.isArray(parsed)) assignmentsList = parsed;
                      } catch (_) {}
                    }
                  }

                  let commentsList: any[] = [];
                  if (t.comments) {
                    if (Array.isArray(t.comments)) {
                      commentsList = t.comments;
                    } else if (typeof t.comments === 'string') {
                      try {
                        const parsed = JSON.parse(t.comments);
                        if (Array.isArray(parsed)) commentsList = parsed;
                      } catch (_) {}
                    }
                  }

                  return (
                    <View>
                      {/* Header */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={{ fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: '#64748B' }}>
                            #{t.complaint_number || t.ticket_number || t.id}
                          </Text>
                          <Text style={{ fontSize: 16, fontWeight: '700', color: '#0F172A', marginTop: 2 }}>
                            {t.title || t.subject}
                          </Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => {
                            setShowTicketDetailsModal(false);
                            setSelectedTicketForDetails(null);
                          }}
                          style={{ padding: 6, borderRadius: 16, backgroundColor: '#F1F5F9' }}
                        >
                          <X size={18} color="#64748B" />
                        </TouchableOpacity>
                      </View>

                      {/* Status and Category Badges */}
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                        <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: isCompletedOrClosed ? '#DCFCE7' : '#FEF3C7' }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: isCompletedOrClosed ? '#15803D' : '#B45309', textTransform: 'uppercase' }}>
                            {t.status || 'PENDING'}
                          </Text>
                        </View>
                        {t.category_name ? (
                          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: '#F1F5F9' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>
                              {t.category_name} {t.sub_category_name ? `• ${t.sub_category_name}` : ''}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {/* Status Progress Stepper */}
                      {(() => {
                        const progressSteps = [
                          { key: 'submitted', label: 'Submitted' },
                          { key: 'assigned', label: 'Assigned' },
                          { key: 'in_progress', label: 'In Progress' },
                          { key: 'resolved', label: 'Resolved' },
                        ];

                        const rawStatus = String(t.status || 'pending').toLowerCase();
                        let currentStepIndex = 0;
                        if (['completed', 'resolved', 'closed'].includes(rawStatus)) {
                          currentStepIndex = 3;
                        } else if (['resolving', 'in_progress', 'progress'].includes(rawStatus)) {
                          currentStepIndex = 2;
                        } else if (['approaching', 'assigned'].includes(rawStatus)) {
                          currentStepIndex = 1;
                        } else {
                          currentStepIndex = 0;
                        }

                        const assignedTech = (() => {
                          if (assignmentsList.length > 0) {
                            const first = assignmentsList[0];
                            return first.assigned_to || first.technician_name || first.name;
                          }
                          return t.assigned_to || null;
                        })();

                        return (
                          <View style={styles.complaintStepperCard}>
                            <View style={styles.complaintStepperHeader}>
                              <Text style={styles.complaintStepperTitle}>Status Progress</Text>
                              <Text
                                style={[
                                  styles.complaintStepperCurrentBadge,
                                  isCompletedOrClosed
                                    ? { color: '#15803D', backgroundColor: '#DCFCE7' }
                                    : { color: '#0047BA', backgroundColor: '#EFF6FF' },
                                ]}
                              >
                                {progressSteps[currentStepIndex].label}
                              </Text>
                            </View>

                            <View style={styles.complaintStepperTrackRow}>
                              {progressSteps.map((step, sIdx) => {
                                const isCompleted = sIdx <= currentStepIndex;
                                const isCurrent = sIdx === currentStepIndex;
                                const isAllDone = currentStepIndex === 3;

                                const nodeColor = isAllDone && isCompleted
                                  ? '#16A34A'
                                  : isCompleted
                                  ? '#0047BA'
                                  : '#F1F5F9';

                                const nodeBorder = isAllDone && isCompleted
                                  ? '#BBF7D0'
                                  : isCurrent
                                  ? '#BFDBFE'
                                  : isCompleted
                                  ? '#0047BA'
                                  : '#CBD5E1';

                                return (
                                  <View key={step.key} style={styles.complaintStepCol}>
                                    <View style={styles.complaintStepNodeRow}>
                                      <View
                                        style={[
                                          styles.complaintStepConnector,
                                          sIdx === 0 && { backgroundColor: 'transparent' },
                                          sIdx > 0 && {
                                            backgroundColor: sIdx <= currentStepIndex
                                              ? (isAllDone ? '#16A34A' : '#0047BA')
                                              : '#E2E8F0',
                                          },
                                        ]}
                                      />
                                      <View
                                        style={[
                                          styles.complaintStepCircle,
                                          {
                                            backgroundColor: nodeColor,
                                            borderColor: nodeBorder,
                                          },
                                          isCurrent && styles.complaintStepCircleActiveRing,
                                        ]}
                                      >
                                        {isCompleted ? (
                                          <Check size={12} color="#FFFFFF" strokeWidth={3} />
                                        ) : (
                                          <Text style={styles.complaintStepNumberText}>{sIdx + 1}</Text>
                                        )}
                                      </View>
                                      <View
                                        style={[
                                          styles.complaintStepConnector,
                                          sIdx === progressSteps.length - 1 && { backgroundColor: 'transparent' },
                                          sIdx < progressSteps.length - 1 && {
                                            backgroundColor: sIdx < currentStepIndex
                                              ? (isAllDone ? '#16A34A' : '#0047BA')
                                              : '#E2E8F0',
                                          },
                                        ]}
                                      />
                                    </View>
                                    <Text
                                      style={[
                                        styles.complaintStepLabel,
                                        isCurrent && (isAllDone ? { color: '#15803D', fontWeight: '700' } : styles.complaintStepLabelCurrent),
                                        isCompleted && !isCurrent && styles.complaintStepLabelCompleted,
                                      ]}
                                      numberOfLines={2}
                                    >
                                      {step.label}
                                    </Text>
                                  </View>
                                );
                              })}
                            </View>

                            {assignedTech && currentStepIndex >= 1 && (
                              <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E2E8F0', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>Assigned Technician</Text>
                                <Text style={{ fontSize: 11, color: '#0F172A', fontWeight: '700' }}>{assignedTech}</Text>
                              </View>
                            )}
                          </View>
                        );
                      })()}

                      {/* Location Information */}
                      {(t.block_no || t.room_no || t.floor_no) ? (
                        <View style={{ backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 12 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 4 }}>
                            Location
                          </Text>
                          <Text style={{ fontSize: 13, fontWeight: '600', color: '#334155' }}>
                            {t.block_no ? `Block: ${t.block_no}` : ''}
                            {t.floor_no ? ` • Floor: ${t.floor_no}` : ''}
                            {t.room_no ? ` • Room: ${t.room_no}` : ''}
                          </Text>
                        </View>
                      ) : null}

                      {/* Description */}
                      <View style={{ marginBottom: 14 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 4 }}>
                          Issue Description
                        </Text>
                        <Text style={{ fontSize: 13, color: '#334155', lineHeight: 20 }}>
                          {t.description || 'No description provided.'}
                        </Text>
                      </View>

                      {/* Photo if present */}
                      {t.photo_url ? (
                        (() => {
                          const imgUri = t.photo_url.startsWith('http') || t.photo_url.startsWith('data:')
                            ? t.photo_url
                            : getStaticFileUrl(t.photo_url);
                          return (
                            <View style={{ marginBottom: 14 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B' }}>
                                  Attached Photo
                                </Text>
                                <TouchableOpacity
                                  onPress={() => setFullImageViewUri(imgUri)}
                                  hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }}
                                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                                >
                                  <Eye size={12} color="#0047BA" />
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#0047BA' }}>Full View</Text>
                                </TouchableOpacity>
                              </View>
                              <TouchableOpacity
                                activeOpacity={0.9}
                                onPress={() => setFullImageViewUri(imgUri)}
                                style={{
                                  borderRadius: 12,
                                  overflow: 'hidden',
                                  borderWidth: 1,
                                  borderColor: '#E2E8F0',
                                  backgroundColor: '#0F172A',
                                  width: '100%',
                                  minHeight: 220,
                                  maxHeight: 340,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Image
                                  source={{ uri: imgUri }}
                                  style={{ width: '100%', height: 260 }}
                                  resizeMode="contain"
                                />
                              </TouchableOpacity>
                            </View>
                          );
                        })()
                      ) : null}

                      {/* Status History Timeline */}
                      {historyList.length > 0 && (
                        <View style={{ marginBottom: 14 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 8 }}>
                            Status Timeline
                          </Text>
                          <View style={{ gap: 8 }}>
                            {historyList.map((h: any, hIdx: number) => (
                              <View key={h.id || hIdx} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#1E3A8A', marginTop: 5 }} />
                                <View style={{ flex: 1 }}>
                                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#1E293B' }}>
                                    {h.new_status ? `${h.old_status || ''} ➔ ${h.new_status}`.trim() : (h.status || 'Updated')}
                                  </Text>
                                  {h.notes ? (
                                    <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                                      {h.notes}
                                    </Text>
                                  ) : null}
                                  {(h.created_at || h.updated_at) ? (
                                    <Text style={{ fontSize: 10, color: '#94A3B8', marginTop: 2 }}>
                                      {new Date(h.created_at || h.updated_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                                    </Text>
                                  ) : null}
                                </View>
                              </View>
                            ))}
                          </View>
                        </View>
                      )}

                      {/* Bottom Action Buttons in Modal */}
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                        {isCompletedOrClosed && (
                          <TouchableOpacity
                            onPress={() => handleReopenComplaint(t)}
                            disabled={reopeningTicketId === t.id}
                            style={{
                              flex: 1,
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              paddingVertical: 10,
                              borderRadius: 10,
                              backgroundColor: '#FEF3C7',
                              borderWidth: 1,
                              borderColor: '#FDE68A',
                            }}
                          >
                            {reopeningTicketId === t.id ? (
                              <ActivityIndicator size="small" color="#B45309" />
                            ) : (
                              <RefreshCw size={14} color="#B45309" />
                            )}
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#B45309' }}>
                              Raise Again
                            </Text>
                          </TouchableOpacity>
                        )}

                        {isCompletedOrClosed && !t.feedback && (
                          <TouchableOpacity
                            onPress={() => handleOpenFeedback(t)}
                            style={{
                              flex: 1,
                              flexDirection: 'row',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              paddingVertical: 10,
                              borderRadius: 10,
                              backgroundColor: '#DCFCE7',
                              borderWidth: 1,
                              borderColor: '#BBF7D0',
                            }}
                          >
                            <Star size={14} color="#15803D" />
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D' }}>
                              Rate Service
                            </Text>
                          </TouchableOpacity>
                        )}

                        <TouchableOpacity
                          onPress={() => {
                            setShowTicketDetailsModal(false);
                            setSelectedTicketForDetails(null);
                          }}
                          style={{
                            paddingHorizontal: 16,
                            paddingVertical: 10,
                            borderRadius: 10,
                            backgroundColor: '#F1F5F9',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>
                            Close
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })()}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Star Rating / Feedback Modal */}
        <Modal
          visible={showFeedbackModal && !!selectedTicketForFeedback}
          transparent
          animationType="fade"
          onRequestClose={() => {
            setShowFeedbackModal(false);
            setSelectedTicketForFeedback(null);
          }}
        >
          <View style={styles.actionModalBackdrop}>
            <View style={[styles.actionModalCard, { maxHeight: '80%' }]}>
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.actionModalTitle}>Rate Maintenance Service</Text>
                <Text style={styles.actionModalSubtitle}>
                  Please share your feedback on the resolution of complaint #{selectedTicketForFeedback?.complaint_number || selectedTicketForFeedback?.ticket_number || selectedTicketForFeedback?.id}.
                </Text>

                {/* Star Rating Selector */}
                <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, marginVertical: 16 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity
                      key={star}
                      onPress={() => setFeedbackRating(star)}
                      activeOpacity={0.7}
                      style={{ padding: 4 }}
                    >
                      <Star
                        size={32}
                        color={star <= feedbackRating ? '#EAB308' : '#CBD5E1'}
                        fill={star <= feedbackRating ? '#EAB308' : 'none'}
                      />
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Rating Label */}
                <Text style={{ textAlign: 'center', fontSize: 13, fontWeight: '700', color: '#64748B', marginBottom: 16 }}>
                  {feedbackRating === 1 && '1 - Very Unsatisfied (Poor)'}
                  {feedbackRating === 2 && '2 - Unsatisfied (Fair)'}
                  {feedbackRating === 3 && '3 - Neutral (Good)'}
                  {feedbackRating === 4 && '4 - Satisfied (Very Good)'}
                  {feedbackRating === 5 && '5 - Highly Satisfied (Excellent)'}
                </Text>

                {/* Comments */}
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 6 }}>
                  Feedback Comments (Optional)
                </Text>
                <TextInput
                  style={[styles.actionModalInput, { minHeight: 70, maxHeight: 110 }]}
                  placeholder="Share details regarding the service, speed, or technician..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  value={feedbackText}
                  onChangeText={setFeedbackText}
                />

                <View style={styles.actionModalButtons}>
                  <TouchableOpacity
                    style={[styles.actionModalButton, styles.actionModalCancelButton]}
                    onPress={() => {
                      setShowFeedbackModal(false);
                      setSelectedTicketForFeedback(null);
                    }}
                    disabled={submittingFeedback}
                  >
                    <Text style={styles.actionModalCancelText}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionModalButton, styles.actionModalSubmitButton]}
                    onPress={handleSubmitFeedback}
                    disabled={submittingFeedback}
                  >
                    {submittingFeedback ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.actionModalSubmitText}>Submit Feedback</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Full Image Preview Modal (Shows complete photo without any cropping) */}
        <Modal
          visible={!!fullImageViewUri}
          transparent
          animationType="fade"
          onRequestClose={() => setFullImageViewUri(null)}
        >
          <View style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.94)', justifyContent: 'center', alignItems: 'center' }}>
            <TouchableOpacity
              onPress={() => setFullImageViewUri(null)}
              style={{
                position: 'absolute',
                top: 50,
                right: 20,
                zIndex: 20,
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: 'rgba(255, 255, 255, 0.25)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <X size={22} color="#FFFFFF" />
            </TouchableOpacity>
            {fullImageViewUri ? (
              <Image
                source={{ uri: fullImageViewUri }}
                style={{ width: '95%', height: '82%' }}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </Modal>
      </View>
  );
};

export const StudentModuleDetailModal: React.FC<StudentModuleDetailModalProps> = ({
  visible,
  module,
  onClose,
}) => {
  if (!visible || !module) return null;
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <StudentModuleView module={module} onBack={onClose} />
      <SweetAlertContainer />
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  backBtn: {
    padding: 6,
    marginRight: 8,
    borderRadius: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  headerProfileBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1E3A8A',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#DBEAFE',
  },
  headerProfileImg: {
    width: '100%',
    height: '100%',
    borderRadius: 18,
  },
  headerProfileFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E3A8A',
  },
  headerProfileInitialText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  enrolledScopeCard: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
  },
  enrolledScopeDetail: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  enrolledPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  scopeMiniPill: {
    fontSize: 10,
    fontWeight: '600',
    color: '#475569',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  loaderContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loaderText: {
    fontSize: 13,
    color: '#64748B',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  section: {
    gap: 12,
  },
  subSectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  cardBannerWrapper: {
    width: '100%',
    height: 120,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
    marginBottom: 10,
  },
  cardBannerImg: {
    width: '100%',
    height: '100%',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
    flex: 1,
    marginRight: 8,
  },
  cardHighlight: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  cardTime: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  cardSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  descText: {
    fontSize: 12,
    color: '#475569',
    marginTop: 6,
    lineHeight: 17,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
  },
  roomTag: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1E293B',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  timeScheduleText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
    marginTop: 6,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  infoLabel: {
    fontSize: 12,
    color: '#64748B',
  },
  infoVal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
  pillBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pillBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  transactionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  transTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
  transDate: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  transAmount: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
  semesterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  semPill: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  semPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  grid3: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  grid2: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 4,
  },
  metricVal: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E293B',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E3A8A',
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 8,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  moduleActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 12,
  },
  moduleActionButtonDisabled: {
    backgroundColor: '#64748B',
  },
  moduleActionButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  actionModalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  actionModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
  },
  actionModalTitle: {
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '700',
  },
  actionModalSubtitle: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 4,
    marginBottom: 16,
  },
  actionModalInput: {
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 12,
  },
  actionModalButtons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  actionModalButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  actionModalCancelButton: {
    backgroundColor: '#F1F5F9',
  },
  actionModalSubmitButton: {
    backgroundColor: '#1E3A8A',
  },
  actionModalCancelText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '700',
  },
  actionModalSubmitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  crtFeatureBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
    gap: 4,
  },
  crtFeatureText: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 18,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
  },
  emptySub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  clubDetailContainer: {
    gap: 12,
  },
  clubBackBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 2,
    marginBottom: 4,
  },
  clubBackBarText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  clubHeroCard: {
    backgroundColor: '#1E3A8A',
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 140,
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  clubHeroBanner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    opacity: 0.45,
  },
  clubHeroOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  clubHeroContent: {
    padding: 14,
    gap: 10,
    zIndex: 2,
  },
  clubHeroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  clubAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  clubAvatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  clubHeroTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  clubHeroCategory: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 2,
  },
  clubHeroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  clubHeroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  clubHeroBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  clubTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  clubTabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
  },
  clubTabItemActive: {
    backgroundColor: '#EFF6FF',
  },
  clubTabItemText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  clubTabItemTextActive: {
    color: '#1E3A8A',
    fontWeight: '700',
  },
  clubTabContent: {
    gap: 12,
  },
  clubInfoBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  clubSectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  clubSectionDesc: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 19,
  },
  clubStatsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  clubStatCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  clubStatNumber: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  clubStatLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  clubJoinActionBtn: {
    backgroundColor: '#1E3A8A',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  clubJoinActionBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  clubJoinedBannerSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DCFCE7',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  clubJoinedBannerSuccessText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#15803D',
    flex: 1,
  },
  clubJoinedBannerPending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  clubJoinedBannerPendingText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#B45309',
    flex: 1,
  },
  clubActivityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  clubActivityIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  clubActivityTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  clubActivityMeta: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#2563EB',
    marginTop: 2,
  },
  clubActivityDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
    lineHeight: 17,
  },
  clubCardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    marginTop: 8,
  },
  clubCardActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  ticketTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  ticketSectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  ticketSectionSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  raiseTicketSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0047BA',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
  raiseTicketSmallBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  ticketRefreshSmallBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketStatsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  ticketStatCard: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ticketStatNum: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 21,
  },
  ticketStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  ticketSegmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    marginBottom: 14,
  },
  ticketSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 9,
  },
  ticketSegmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  ticketSegmentText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  ticketSegmentTextActive: {
    color: '#0047BA',
    fontWeight: '700',
  },
  ticketSegmentBadge: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
  },
  ticketSegmentBadgeActive: {
    backgroundColor: '#EFF6FF',
  },
  ticketSegmentBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#64748B',
  },
  ticketSegmentBadgeTextActive: {
    color: '#0047BA',
  },
  complaintModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  complaintModalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalCloseCircleBtn: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownTrigger: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  dropdownTriggerActive: {
    borderColor: '#0047BA',
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
  },
  dropdownTriggerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  dropdownMenu: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    marginBottom: 10,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  dropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownItemSelected: {
    backgroundColor: '#EFF6FF',
  },
  dropdownItemText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#334155',
  },
  dropdownItemTextSelected: {
    color: '#0047BA',
    fontWeight: '700',
  },
  complaintAttachBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    marginBottom: 6,
  },
  complaintAttachIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  complaintAttachText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  complaintAttachHint: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  complaintImagePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    marginBottom: 6,
  },
  complaintImageThumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  complaintImageName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  complaintImageSub: {
    fontSize: 10.5,
    color: '#16A34A',
    fontWeight: '600',
    marginTop: 2,
  },
  complaintImageRemoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  complaintCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    width: '100%',
  },
  complaintCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 9,
  },
  complaintCatTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    maxWidth: '70%',
  },
  complaintCatTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  complaintStatusTag: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 7,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  complaintStatusTagText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  complaintTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  complaintDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
    marginBottom: 10,
  },
  complaintCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  complaintFooterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  complaintMetaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  complaintMetaText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  complaintFooterAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginLeft: 'auto',
  },
  complaintViewDetailsText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0047BA',
  },
  complaintStepperCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  complaintStepperHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  complaintStepperTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  complaintStepperCurrentBadge: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  complaintStepperTrackRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    width: '100%',
  },
  complaintStepCol: {
    flex: 1,
    alignItems: 'center',
  },
  complaintStepNodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    justifyContent: 'center',
    marginBottom: 6,
  },
  complaintStepConnector: {
    flex: 1,
    height: 3,
    borderRadius: 1.5,
  },
  complaintStepCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  complaintStepCircleActiveRing: {
    borderWidth: 3,
    borderColor: '#BFDBFE',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
    elevation: 2,
  },
  complaintStepNumberText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
  },
  complaintStepLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 13,
  },
  complaintStepLabelCompleted: {
    color: '#334155',
    fontWeight: '700',
  },
  complaintStepLabelCurrent: {
    color: '#0047BA',
    fontWeight: '700',
  },
  maintenanceBannerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    marginBottom: 16,
    overflow: 'hidden',
  },
  maintenanceBannerImgContainer: {
    width: '100%',
    height: 140,
    backgroundColor: '#1E3A8A',
    position: 'relative',
  },
  maintenanceBannerImg: {
    width: '100%',
    height: '100%',
  },
  maintenanceBannerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    paddingVertical: 14,
    justifyContent: 'center',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  maintenanceBannerImageTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'left',
    lineHeight: 28,
    letterSpacing: -0.4,
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  maintenanceBannerBody: {
    padding: 14,
    gap: 12,
  },
  maintenanceBannerSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },
  maintenanceBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0047BA',
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 12,
    gap: 6,
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  maintenanceBannerBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
