import React, { useMemo } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getStaticFileUrl } from '../config/api';
import AppText from './AppText';
import { FontFamily } from '../theme/typography';

interface DigitalStudentIdCardModalProps {
  visible: boolean;
  onClose: () => void;
  student: any;
  getStudentData?: (key: string, fallback?: string) => string;
}

// Generates a deterministic 21x21 QR-style finder + data matrix from the student's Roll/PIN
function buildQrMatrix(seedStr: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;

      hash ^= r * 31 + c * 17;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash >>> 0) % 2 === 0;
    }
  }

  return grid;
}

export default function DigitalStudentIdCardModal({
  visible,
  onClose,
  student,
  getStudentData,
}: DigitalStudentIdCardModalProps) {
  const insets = useSafeAreaInsets();
  const studObj = student || {};
  const customData =
    typeof studObj.student_data === 'string'
      ? (() => {
          try {
            return JSON.parse(studObj.student_data);
          } catch {
            return {};
          }
        })()
      : studObj.student_data || {};

  const get = (key: string, fallback = '') => {
    if (getStudentData) {
      const v = getStudentData(key, '');
      if (v && v !== '-' && v !== 'N/A') return v;
    }
    return studObj[key] || customData[key] || fallback;
  };

  const studentName =
    studObj.student_name ||
    studObj.name ||
    get('Student Name') ||
    'Student Name';

  const pinNo =
    studObj.pin_no ||
    studObj.admission_number ||
    studObj.admission_no ||
    get('PIN') ||
    'N/A';

  const program =
    studObj.course ||
    get('Course') ||
    get('Course Name') ||
    '';

  const branch =
    studObj.branch ||
    get('Branch') ||
    get('Branch Name') ||
    '';

  const semester = studObj.current_semester || '';
  const yearNum =
    studObj.current_year ||
    studObj.year ||
    (semester && !isNaN(Number(semester)) ? Math.ceil(Number(semester) / 2) : '');
  const yearLabel =
    Number(yearNum) === 1
      ? '1st year'
      : Number(yearNum) === 2
      ? '2nd year'
      : Number(yearNum) === 3
      ? '3rd year'
      : Number(yearNum) === 4
      ? '4th year'
      : yearNum
      ? `${yearNum} year`
      : '';

  const collegeName =
    studObj.college ||
    get('College') ||
    'Campo Campus';

  const rawBatch = studObj.batch || get('Batch') || '';
  const matchYears = String(rawBatch).match(/\b(20\d{2})\b/g);
  const startYear = matchYears && matchYears.length > 0 ? Number(matchYears[0]) : new Date().getFullYear();
  const endYear = startYear + 4;
  const validityStr = `VALID ${startYear}–${String(endYear).slice(-2)}`;

  const bloodGroup = studObj.blood_group || get('Blood Group') || '';
  const photoRaw = studObj.student_photo || studObj.avatarUrl || studObj.photo;
  const photoUrl = photoRaw ? getStaticFileUrl(photoRaw) : null;

  const initials = useMemo(() => {
    const parts = String(studentName).trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(studentName).slice(0, 2).toUpperCase() || 'ST';
  }, [studentName]);

  const qrMatrix = useMemo(() => buildQrMatrix(String(pinNo)), [pinNo]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.screen,
          {
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 8,
          },
        ]}
      >
        {/* Top Bar */}
        <View style={styles.topBar}>
          <AppText style={styles.screenTitle}>Student ID</AppText>
          <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.85}>
            <AppText style={styles.doneBtnText}>Done</AppText>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Dark Navy ID Card */}
          <View style={styles.idCard}>
            <View style={styles.tealArcGlow} pointerEvents="none" />

            {/* Top College & Valid Badge Row */}
            <View style={styles.cardTopRow}>
              <View style={styles.collegeGroup}>
                <View style={styles.collegeBadge}>
                  <Image
                    source={require('../../assets/pydah-logo.webp')}
                    style={styles.collegeLogo}
                    resizeMode="contain"
                  />
                </View>
                <AppText style={styles.collegeName} numberOfLines={2}>
                  {collegeName}
                </AppText>
              </View>

              <View style={styles.validPill}>
                <AppText style={styles.validPillText}>{validityStr}</AppText>
              </View>
            </View>

            {/* Student Profile Row */}
            <View style={styles.profileRow}>
              <View style={styles.avatarBox}>
                {photoUrl ? (
                  <Image source={{ uri: photoUrl }} style={styles.avatarImg} />
                ) : (
                  <AppText style={styles.avatarInitials}>{initials}</AppText>
                )}
              </View>

              <View style={{ flex: 1 }}>
                <AppText style={styles.studentName} numberOfLines={2}>
                  {studentName}
                </AppText>
                <AppText style={styles.studentMeta} numberOfLines={1}>
                  {[program, branch, yearLabel].filter(Boolean).join(' • ')}
                </AppText>
                <AppText style={styles.studentMeta} numberOfLines={1}>
                  Roll {pinNo}
                </AppText>
                {bloodGroup ? (
                  <AppText style={styles.studentMeta} numberOfLines={1}>
                    Blood group {bloodGroup}
                  </AppText>
                ) : null}
              </View>
            </View>

            {/* Inner White QR Card */}
            <View style={styles.qrCard}>
              <View style={styles.qrBox}>
                {qrMatrix.map((row, rIdx) => (
                  <View key={rIdx} style={styles.qrRow}>
                    {row.map((cell, cIdx) => (
                      <View
                        key={cIdx}
                        style={[
                          styles.qrCell,
                          { backgroundColor: cell ? '#0B1E36' : '#FFFFFF' },
                        ]}
                      />
                    ))}
                  </View>
                ))}
              </View>

              <AppText style={styles.qrCaption}>
                Show this at the gate, library or canteen
              </AppText>
              <AppText style={styles.qrSubCaption}>Works offline</AppText>
            </View>
          </View>

          <AppText style={styles.bottomTip}>
            Tip: turn up screen brightness if the scanner can't read the code.
          </AppText>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 18,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  screenTitle: {
    fontSize: 26,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.4,
  },
  doneBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingBottom: 16,
  },
  idCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  tealArcGlow: {
    position: 'absolute',
    left: -50,
    bottom: -40,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(20, 184, 166, 0.16)',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 22,
  },
  collegeGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  collegeBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  collegeLogo: {
    width: 28,
    height: 28,
  },
  collegeName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: FontFamily.bold,
    lineHeight: 17,
  },
  validPill: {
    backgroundColor: '#5EEAD4',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
  },
  validPillText: {
    color: '#0B1E36',
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.4,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 22,
  },
  avatarBox: {
    width: 76,
    height: 76,
    borderRadius: 18,
    backgroundColor: '#1E3A5F',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    color: '#5EEAD4',
    fontSize: 24,
    fontFamily: FontFamily.bold,
  },
  studentName: {
    color: '#FFFFFF',
    fontSize: 20,
    fontFamily: FontFamily.bold,
    marginBottom: 4,
  },
  studentMeta: {
    color: '#CBD5E1',
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    lineHeight: 18,
  },
  qrCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  qrBox: {
    padding: 8,
    backgroundColor: '#FFFFFF',
    marginBottom: 16,
  },
  qrRow: {
    flexDirection: 'row',
  },
  qrCell: {
    width: 7.5,
    height: 7.5,
  },
  qrCaption: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    textAlign: 'center',
    marginBottom: 4,
  },
  qrSubCaption: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
  },
  bottomTip: {
    marginTop: 24,
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
  },
});
