import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import Constants from 'expo-constants';
import {
  Briefcase,
  Camera,
  CheckCircle,
  ChevronLeft,
  Clock,
  Lock,
  MapPin,
  Navigation,
  RefreshCw,
} from 'lucide-react-native';
import api from '../src/config/api';
import studentService from '../src/services/studentService';
import SweetAlert from '../src/components/SweetAlert';
import { FontFamily } from '../src/theme/typography';

const DEVICE_FP_KEY = 'pydah_internship_device_fp';

interface AttendanceWindow {
  start: string;
  end: string;
}

interface AttendanceWindows {
  serverTimeIST?: string;
  checkInWindow?: AttendanceWindow;
  checkOutWindow?: AttendanceWindow;
}

const parseTimeToMinutes = (timeStr?: string | null): number | null => {
  if (!timeStr) return null;
  const [hours, minutes] = String(timeStr).split(':').map(Number);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  return hours * 60 + minutes;
};

const formatDisplayTime = (isoOrDate?: string | null): string => {
  if (!isoOrDate) return '--:--';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return String(isoOrDate);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const hashDjb2 = (input: string): string => {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) + hash + input.charCodeAt(i);
  }
  return (hash >>> 0).toString(16);
};

async function getDeviceFingerprint(): Promise<string> {
  try {
    let installSalt = await AsyncStorage.getItem(DEVICE_FP_KEY);
    if (!installSalt) {
      installSalt = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      await AsyncStorage.setItem(DEVICE_FP_KEY, installSalt);
    }
    const { width, height } = Dimensions.get('window');
    const components = [
      Platform.OS,
      String(Platform.Version),
      Constants.deviceName || 'unknown-device',
      `${Math.round(width)}x${Math.round(height)}`,
      String(new Date().getTimezoneOffset()),
      installSalt,
    ];
    return hashDjb2(components.join('|||'));
  } catch {
    return `mobile-${Date.now()}`;
  }
}

export default function InternshipAttendanceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fetchingLoc, setFetchingLoc] = useState(false);

  const [locations, setLocations] = useState<any[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>('');
  const [status, setStatus] = useState<string | null>(null);
  const [todayRecord, setTodayRecord] = useState<any>(null);
  const [assignedInternship, setAssignedInternship] = useState<any>(null);
  const [attendanceWindows, setAttendanceWindows] = useState<AttendanceWindows | null>(null);

  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [pendingLocationData, setPendingLocationData] = useState<{
    lat: number;
    long: number;
    accuracy: number;
  } | null>(null);

  const fetchMyAssignment = useCallback(async () => {
    try {
      const res = await api.get('/internship/my-assignment');
      if (res.data?.success && res.data?.assignment) {
        setAssignedInternship(res.data.assignment);
        setSelectedLocation(String(res.data.assignment.internship_id || ''));
      } else {
        setAssignedInternship(null);
      }
      if (res.data?.attendanceWindows) {
        setAttendanceWindows(res.data.attendanceWindows);
      }
    } catch {
      // Keep existing state on transient error
    }
  }, []);

  const fetchLocations = useCallback(async () => {
    try {
      const res = await api.get('/internship/list');
      if (res.data?.success && Array.isArray(res.data?.data)) {
        setLocations(res.data.data);
      }
    } catch {
      // Ignore
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await api.get('/internship/status');
      if (res.data?.success) {
        setStatus(res.data.status || 'NOT_STARTED');
        if (res.data.attendanceWindows) {
          setAttendanceWindows(res.data.attendanceWindows);
        }
        if (res.data.data) {
          setTodayRecord(res.data.data);
          const locId = res.data.data?.internship_id || res.data.data?.internshipId?._id;
          if (locId) setSelectedLocation(String(locId));
        } else {
          setTodayRecord(null);
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  const loadAll = useCallback(async () => {
    await Promise.all([fetchMyAssignment(), fetchStatus(), fetchLocations()]);
  }, [fetchMyAssignment, fetchStatus, fetchLocations]);

  useEffect(() => {
    let active = true;
    const checkLayout = (settings?: Record<string, boolean>) => {
      if (active && settings && settings['internship-attendance'] === false) {
        router.replace('/(tabs)' as any);
      }
    };
    const unsub = studentService.subscribeLayoutSettings(checkLayout);
    studentService.getLayoutSettings().then(checkLayout);
    return () => {
      active = false;
      unsub();
    };
  }, [router]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await loadAll();
      if (mounted) setInitialLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [loadAll]);

  // Refresh server IST clock every minute so the button state stays accurate
  useEffect(() => {
    const interval = setInterval(() => {
      fetchStatus();
      fetchMyAssignment();
    }, 60 * 1000);
    return () => clearInterval(interval);
  }, [fetchStatus, fetchMyAssignment]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  const isWithinServerWindow = useCallback(
    (win?: AttendanceWindow) => {
      if (!win || !attendanceWindows?.serverTimeIST) return false;
      const nowMinutes = parseTimeToMinutes(attendanceWindows.serverTimeIST);
      const startMinutes = parseTimeToMinutes(win.start);
      const endMinutes = parseTimeToMinutes(win.end);
      if (nowMinutes == null || startMinutes == null || endMinutes == null) return false;
      return nowMinutes >= startMinutes && nowMinutes <= endMinutes;
    },
    [attendanceWindows]
  );

  const activeMarkingWindow = useMemo(() => {
    return status === 'CHECKED_IN'
      ? attendanceWindows?.checkOutWindow
      : attendanceWindows?.checkInWindow;
  }, [status, attendanceWindows]);

  const canMarkAttendance =
    Boolean(activeMarkingWindow) && isWithinServerWindow(activeMarkingWindow);

  const markingWindowMessage = activeMarkingWindow
    ? `${status === 'CHECKED_IN' ? 'Check-out' : 'Check-in'} is allowed between ${activeMarkingWindow.start} and ${activeMarkingWindow.end} IST`
    : null;

  const submitAttendance = async (
    lat: number,
    long: number,
    accuracy: number,
    image: string | null = null
  ) => {
    try {
      setLoading(true);
      const deviceFingerprint = await getDeviceFingerprint();
      const internshipId =
        selectedLocation ||
        assignedInternship?.internship_id ||
        todayRecord?.internship_id ||
        todayRecord?.internshipId?._id;

      const payload = {
        internshipId,
        latitude: lat,
        longitude: long,
        accuracy,
        image,
        deviceFingerprint,
      };

      const res = await api.post('/internship/mark-attendance', payload);

      if (res.data?.success) {
        SweetAlert.success('Success', res.data.message || 'Attendance marked successfully.');
        await fetchStatus();
        setShowPhotoModal(false);
        setCapturedImage(null);
        setPendingLocationData(null);
      } else {
        SweetAlert.error('Attendance Failed', res.data?.message || 'Unable to mark attendance.');
      }
    } catch (error: any) {
      const data = error?.response?.data;
      const msg = data?.message || 'Attendance failed. Please try again.';

      if (data?.requiresPhoto) {
        SweetAlert.warning('Verification Required', msg);
        setPendingLocationData({ lat, long, accuracy });
        setCapturedImage(null);
        setShowPhotoModal(true);
      } else {
        SweetAlert.error('Attendance Failed', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestLocation = () => {
    if (!assignedInternship) {
      SweetAlert.error('Access Restricted', 'You do not have an active internship assignment.');
      return;
    }
    if (!selectedLocation && status === 'NOT_STARTED') {
      SweetAlert.error('Location Required', 'Please select an internship location first.');
      return;
    }
    if (!canMarkAttendance) {
      SweetAlert.warning(
        'Outside Attendance Window',
        markingWindowMessage
          ? `${markingWindowMessage}. Current server time: ${attendanceWindows?.serverTimeIST || '—'} IST.`
          : 'Attendance marking is not available at this time.'
      );
      return;
    }
    setShowLocationModal(true);
  };

  const handleConfirmLocation = async () => {
    setShowLocationModal(false);
    setFetchingLoc(true);
    try {
      const { status: permStatus } = await Location.requestForegroundPermissionsAsync();
      if (permStatus !== 'granted') {
        setFetchingLoc(false);
        SweetAlert.error(
          'Location Permission Denied',
          'Please allow location access in your device settings to mark internship attendance.'
        );
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const { latitude, longitude, accuracy } = position.coords;
      setFetchingLoc(false);
      await submitAttendance(latitude, longitude, accuracy ?? 0);
    } catch {
      setFetchingLoc(false);
      SweetAlert.error(
        'Location Unavailable',
        'Unable to retrieve your GPS location. Please ensure GPS/Location services are enabled.'
      );
    }
  };

  const handleCapturePhoto = async () => {
    try {
      const { status: camStatus } = await ImagePicker.requestCameraPermissionsAsync();
      if (camStatus !== 'granted') {
        SweetAlert.error(
          'Camera Permission Denied',
          'Please allow camera access to capture your verification photo.'
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.7,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        if (asset.base64) {
          setCapturedImage(`data:image/jpeg;base64,${asset.base64}`);
        } else {
          SweetAlert.error('Capture Failed', 'Could not read image data. Please try again.');
        }
      }
    } catch {
      SweetAlert.error('Camera Error', 'Unable to open camera. Please try again.');
    }
  };

  const handlePhotoSubmit = async () => {
    if (!capturedImage) {
      SweetAlert.error('Photo Required', 'Please capture a verification photo first.');
      return;
    }
    if (!pendingLocationData) return;
    await submitAttendance(
      pendingLocationData.lat,
      pendingLocationData.long,
      pendingLocationData.accuracy,
      capturedImage
    );
  };

  const renderStatusCard = () => {
    if (loading || fetchingLoc) {
      return (
        <View style={styles.stateCard}>
          <ActivityIndicator size="large" color="#4F46E5" style={{ marginBottom: 14 }} />
          <Text style={styles.stateTitle}>
            {fetchingLoc ? 'Acquiring GPS Signal...' : 'Verifying Location...'}
          </Text>
          <Text style={styles.stateSub}>Please stand still in an open area.</Text>
        </View>
      );
    }

    if (status === 'COMPLETED') {
      return (
        <View style={[styles.stateCard, styles.completedCard]}>
          <View style={[styles.iconCircle, { backgroundColor: '#DCFCE7' }]}>
            <CheckCircle size={32} color="#16A34A" />
          </View>
          <Text style={[styles.stateTitle, { color: '#166534', fontSize: 21 }]}>
            Attendance Completed
          </Text>
          <Text style={[styles.stateSub, { color: '#15803D' }]}>
            You have successfully checked out for today.
          </Text>

          <View style={styles.summaryBox}>
            <View style={[styles.summaryRow, styles.summaryRowBorder]}>
              <Text style={styles.summaryLabel}>Location</Text>
              <Text style={styles.summaryValue} numberOfLines={1}>
                {todayRecord?.internshipId?.companyName || assignedInternship?.company_name || '—'}
              </Text>
            </View>
            <View style={[styles.summaryRow, styles.summaryRowBorder]}>
              <Text style={styles.summaryLabel}>Check In</Text>
              <Text style={[styles.summaryValue, { color: '#4338CA' }]}>
                {formatDisplayTime(todayRecord?.checkInTime)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Check Out</Text>
              <Text style={[styles.summaryValue, { color: '#15803D' }]}>
                {formatDisplayTime(todayRecord?.checkOutTime)}
              </Text>
            </View>
          </View>
        </View>
      );
    }

    if (status === 'CHECKED_IN') {
      return (
        <View style={[styles.stateCard, styles.checkedInCard]}>
          <View style={[styles.iconCircle, { backgroundColor: '#DBEAFE' }]}>
            <Clock size={32} color="#2563EB" />
          </View>
          <Text style={[styles.stateTitle, { color: '#1E40AF', fontSize: 21 }]}>
            Currently Checked In
          </Text>
          <Text style={[styles.stateSub, { color: '#2563EB' }]}>
            Don't forget to check out before leaving.
          </Text>

          <View style={styles.sincePill}>
            <Text style={styles.sincePillText}>
              Since {formatDisplayTime(todayRecord?.checkInTime)}
            </Text>
          </View>

          <TouchableOpacity
            style={[
              styles.actionBtn,
              canMarkAttendance ? styles.checkoutBtn : styles.disabledBtn,
            ]}
            onPress={handleRequestLocation}
            disabled={loading || fetchingLoc || !canMarkAttendance}
            activeOpacity={0.85}
          >
            <Navigation size={18} color={canMarkAttendance ? '#FFFFFF' : '#6B7280'} />
            <Text
              style={[
                styles.actionBtnText,
                !canMarkAttendance && styles.disabledBtnText,
              ]}
            >
              Mark Check Out
            </Text>
          </TouchableOpacity>

          {!canMarkAttendance && markingWindowMessage ? (
            <Text style={styles.windowWarnText}>
              {markingWindowMessage}. Server time: {attendanceWindows?.serverTimeIST || '—'} IST.
            </Text>
          ) : null}
        </View>
      );
    }

    // Default: NOT_STARTED
    const selectedLocObj = locations.find(
      (l) => String(l._id || l.id) === String(selectedLocation)
    );
    const locationLabel = assignedInternship
      ? `${assignedInternship.company_name} (Assigned)`
      : selectedLocObj?.companyName || selectedLocObj?.company_name || 'Assigned Location';

    const isCheckInReady = Boolean(selectedLocation && canMarkAttendance);

    return (
      <View style={styles.defaultCard}>
        <Text style={styles.fieldLabel}>Internship Location</Text>
        <View style={styles.locationBox}>
          <MapPin size={18} color="#0F766E" />
          <Text style={styles.locationBoxText} numberOfLines={2}>
            {locationLabel}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.actionBtn,
            isCheckInReady ? styles.checkinBtn : styles.disabledBtn,
          ]}
          onPress={handleRequestLocation}
          disabled={loading || fetchingLoc || !isCheckInReady}
          activeOpacity={0.85}
        >
          <MapPin size={18} color={isCheckInReady ? '#FFFFFF' : '#6B7280'} />
          <Text style={[styles.actionBtnText, !isCheckInReady && styles.disabledBtnText]}>
            Mark Check In
          </Text>
        </TouchableOpacity>

        {markingWindowMessage ? (
          <Text style={canMarkAttendance ? styles.windowInfoText : styles.windowWarnText}>
            {markingWindowMessage}. Server time: {attendanceWindows?.serverTimeIST || '—'} IST.
          </Text>
        ) : null}

        <Text style={styles.gpsHintText}>
          Requires GPS permission. Accuracy must be within 100m.
        </Text>
      </View>
    );
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ChevronLeft size={22} color="#0B1E36" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Internship Attendance
          </Text>
        </View>
        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={onRefresh}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Refresh"
        >
          <RefreshCw size={18} color="#0B1E36" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 28 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#0F766E']}
            tintColor="#0F766E"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {initialLoading ? (
          <View style={styles.stateCard}>
            <ActivityIndicator size="large" color="#0F766E" style={{ marginBottom: 12 }} />
            <Text style={styles.stateTitle}>Loading Internship Details...</Text>
          </View>
        ) : !assignedInternship ? (
          <View style={styles.restrictedCard}>
            <View style={[styles.iconCircle, { backgroundColor: '#F1F5F9' }]}>
              <Lock size={28} color="#64748B" />
            </View>
            <Text style={styles.restrictedTitle}>Internship Access Required</Text>
            <Text style={styles.restrictedSub}>
              Only students with an active internship assignment are allowed to mark internship
              attendance. Please contact your coordinator if you believe this is an error.
            </Text>
            <TouchableOpacity
              style={styles.backHomeBtn}
              onPress={() => router.back()}
              activeOpacity={0.85}
            >
              <Text style={styles.backHomeBtnText}>Go Back</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Assignment Summary Banner */}
            <View style={styles.assignmentCard}>
              <Text style={styles.eyebrow}>ACTIVE INTERNSHIP</Text>
              <View style={styles.assignmentTop}>
                <View style={styles.assignmentIcon}>
                  <Briefcase size={20} color="#0F766E" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.assignmentCompany} numberOfLines={1}>
                    {assignedInternship.company_name || 'Assigned Internship'}
                  </Text>
                  {assignedInternship.address ? (
                    <Text style={styles.assignmentAddress} numberOfLines={2}>
                      {assignedInternship.address}
                    </Text>
                  ) : null}
                </View>
              </View>

              {attendanceWindows?.checkInWindow || attendanceWindows?.checkOutWindow ? (
                <View style={styles.windowPillsRow}>
                  {attendanceWindows?.checkInWindow ? (
                    <View style={styles.windowPill}>
                      <Text style={styles.windowPillLabel}>Check-In</Text>
                      <Text style={styles.windowPillValue}>
                        {attendanceWindows.checkInWindow.start} - {attendanceWindows.checkInWindow.end}
                      </Text>
                    </View>
                  ) : null}
                  {attendanceWindows?.checkOutWindow ? (
                    <View style={styles.windowPill}>
                      <Text style={styles.windowPillLabel}>Check-Out</Text>
                      <Text style={styles.windowPillValue}>
                        {attendanceWindows.checkOutWindow.start} - {attendanceWindows.checkOutWindow.end}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>

            {renderStatusCard()}
          </>
        )}
      </ScrollView>

      {/* Location Permission Modal */}
      <Modal
        visible={showLocationModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLocationModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={[styles.iconCircle, { backgroundColor: '#CCFBF1' }]}>
              <MapPin size={30} color="#0F766E" />
            </View>
            <Text style={styles.modalTitle}>Location Required</Text>
            <Text style={styles.modalDesc}>
              We need to access your location to verify you are at the internship site. Please
              tap "Allow Access" when prompted.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setShowLocationModal(false)}
                activeOpacity={0.8}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={handleConfirmLocation}
                activeOpacity={0.85}
              >
                <Text style={styles.modalConfirmText}>Allow Access</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Photo Verification Modal */}
      <Modal
        visible={showPhotoModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPhotoModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.photoModalCard}>
            <Text style={styles.photoModalTitle}>Detailed Verification Required</Text>
            <Text style={styles.photoModalDesc}>
              Please take a clear photo of your surroundings to verify your location.
            </Text>

            <View style={styles.photoPreviewBox}>
              {capturedImage ? (
                <Image
                  source={{ uri: capturedImage }}
                  style={styles.photoPreviewImg}
                  resizeMode="cover"
                />
              ) : (
                <TouchableOpacity
                  style={styles.capturePlaceholder}
                  onPress={handleCapturePhoto}
                  activeOpacity={0.85}
                >
                  <Camera size={36} color="#0F766E" />
                  <Text style={styles.capturePlaceholderText}>Tap to Open Camera</Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.modalActions}>
              {capturedImage ? (
                <>
                  <TouchableOpacity
                    style={styles.retakeBtn}
                    onPress={handleCapturePhoto}
                    activeOpacity={0.8}
                  >
                    <RefreshCw size={16} color="#334155" />
                    <Text style={styles.retakeBtnText}>Retake</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalConfirmBtn, loading && { opacity: 0.7 }]}
                    onPress={handlePhotoSubmit}
                    disabled={loading}
                    activeOpacity={0.85}
                  >
                    {loading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <CheckCircle size={16} color="#FFFFFF" />
                    )}
                    <Text style={styles.modalConfirmText}>Submit</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setShowPhotoModal(false)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 4,
    gap: 16,
  },
  eyebrow: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.9,
    color: '#0F766E',
    marginBottom: 10,
  },
  assignmentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  assignmentTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  assignmentIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#CCFBF1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  assignmentCompany: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  assignmentAddress: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 2,
  },
  windowPillsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  windowPill: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  windowPillLabel: {
    fontSize: 11,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  windowPillValue: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#1E293B',
    marginTop: 2,
  },
  stateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  completedCard: {
    backgroundColor: '#F0FDF4',
    borderColor: '#DCFCE7',
  },
  checkedInCard: {
    backgroundColor: '#EFF6FF',
    borderColor: '#DBEAFE',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  stateTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    textAlign: 'center',
  },
  stateSub: {
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 6,
  },
  summaryBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    gap: 12,
  },
  summaryRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  summaryLabel: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#64748B',
  },
  summaryValue: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0F172A',
    flexShrink: 1,
    textAlign: 'right',
  },
  sincePill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  sincePillText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#2563EB',
  },
  defaultCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  fieldLabel: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
    marginBottom: 8,
  },
  locationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
  },
  locationBoxText: {
    flex: 1,
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0F766E',
  },
  actionBtn: {
    width: '100%',
    paddingVertical: 15,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  checkinBtn: {
    backgroundColor: '#0F766E',
  },
  checkoutBtn: {
    backgroundColor: '#DC2626',
  },
  disabledBtn: {
    backgroundColor: '#E2E8F0',
  },
  actionBtnText: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  disabledBtnText: {
    color: '#64748B',
  },
  windowInfoText: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 14,
  },
  windowWarnText: {
    fontSize: 12,
    fontFamily: FontFamily.medium,
    color: '#D97706',
    textAlign: 'center',
    marginTop: 14,
  },
  gpsHintText: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 8,
  },
  restrictedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 12,
  },
  restrictedTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    textAlign: 'center',
  },
  restrictedSub: {
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  backHomeBtn: {
    marginTop: 20,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  backHomeBtnText: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 19,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalDesc: {
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
  },
  modalConfirmBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#0F766E',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modalConfirmText: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  photoModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
  },
  photoModalTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    marginBottom: 6,
  },
  photoModalDesc: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginBottom: 16,
  },
  photoPreviewBox: {
    width: '100%',
    height: 280,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  photoPreviewImg: {
    width: '100%',
    height: '100%',
  },
  capturePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  capturePlaceholderText: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#0F766E',
  },
  retakeBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  retakeBtnText: {
    fontSize: 14,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
});
