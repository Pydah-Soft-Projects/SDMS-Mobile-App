import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, FileText } from 'lucide-react-native';
import { useAuth } from '../src/context/AuthContext';
import studentService from '../src/services/studentService';
import SweetAlert from '../src/components/SweetAlert';
import { isCircularItem } from '../src/utils/filterUtils';
import { FontFamily } from '../src/theme/typography';

function getCircularNumber(item: any): string {
  const nums = item?.circular_numbers;
  if (!nums) return '';
  if (typeof nums === 'string') {
    const trimmed = nums.trim();
    if (!trimmed) return '';
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        const firstVal = Object.values(parsed).find(Boolean);
        return firstVal ? String(firstVal) : '';
      }
      return trimmed;
    } catch {
      return trimmed;
    }
  }
  if (typeof nums === 'object') {
    const firstVal = Object.values(nums).find(Boolean);
    return firstVal ? String(firstVal) : '';
  }
  return '';
}

function formatNoticeDate(value?: string): string {
  if (!value) return 'Recent';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatNumericDate(value?: string): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${d.getFullYear()}`;
}

function getCollegeInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['of', 'and', 'the', 'for'].includes(w.toLowerCase()));
  if (words.length === 0) return 'CLG';
  if (words.length === 1) return words[0].slice(0, 4).toUpperCase();
  return words
    .slice(0, 4)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function getDownloadFilename(item: any, circularNo: string, url?: string): string {
  if (circularNo) {
    const safe = circularNo.replace(/[\/\\\s]+/g, '-');
    return /\.pdf$/i.test(safe) ? safe : `${safe}.pdf`;
  }
  if (url) {
    const lastPart = url.split('?')[0].split('/').pop();
    if (lastPart && lastPart.includes('.')) return lastPart;
  }
  return `notice-${item?.id || 'document'}.pdf`;
}

export default function NoticeDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ id?: string }>();
  const collegeName = String(
    (user as any)?.college || (user as any)?.college_name || ''
  ).trim();
  const collegeInitials = getCollegeInitials(collegeName);

  const [item, setItem] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);

  const loadItem = useCallback(async () => {
    try {
      const list = await studentService.getAnnouncements();
      const match = (Array.isArray(list) ? list : []).find(
        (entry) => String(entry.id) === String(params.id)
      );
      setItem(match || null);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    loadItem();
  }, [loadItem]);

  const handleOpenAttachment = async (url?: string) => {
    if (!url) return;
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        SweetAlert.warning('Cannot Open File', 'No app found to open this circular attachment.');
      }
    } catch {
      SweetAlert.error('Error', 'Unable to open this circular right now.');
    }
  };

  if (loading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <ChevronLeft size={22} color="#0B1E36" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Circular</Text>
        </View>
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#0B1E36" />
        </View>
      </View>
    );
  }

  if (!item) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <ChevronLeft size={22} color="#0B1E36" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Notice</Text>
        </View>
        <View style={styles.emptyCard}>
          <FileText size={32} color="#94A3B8" />
          <Text style={styles.emptyTitle}>Circular not found</Text>
          <Text style={styles.emptySub}>
            This notice or circular may have expired or been removed.
          </Text>
        </View>
      </View>
    );
  }

  const circularNo = getCircularNumber(item);
  const isCircular = isCircularItem(item);
  const signatoryLine = [item.circular_signatory, item.circular_designation]
    .filter(Boolean)
    .join(' · ');
  const shortSignatory =
    item.circular_designation || item.circular_signatory || item.category || '';
  const metaHeaderLine = [circularNo, shortSignatory, formatNoticeDate(item.createdAt)]
    .filter(Boolean)
    .join(' · ');
  const fileUrl = item.attachmentUrl || item.imageUrl;
  const isImageFile =
    Boolean(item.imageUrl) &&
    !/\.pdf(\?|$)/i.test(String(item.imageUrl)) &&
    !previewImgFailed;
  const isPdfUrl = Boolean(fileUrl && /\.pdf(\?|$)/i.test(String(fileUrl)));
  const titleBase = String(item.title || '').trim();
  const downloadName = titleBase
    ? isPdfUrl && !/\.pdf$/i.test(titleBase)
      ? `${titleBase}.pdf`
      : titleBase
    : getDownloadFilename(item, circularNo, fileUrl);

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
        <Text style={styles.headerTitle}>{isCircular ? 'Circular' : 'Notice'}</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.detailScroll,
          { paddingBottom: Math.max(insets.bottom, 20) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Title & Meta */}
        <Text style={styles.detailTitle}>{item.title}</Text>
        {metaHeaderLine ? <Text style={styles.detailMeta}>{metaHeaderLine}</Text> : null}

        {/* Download Card */}
        {fileUrl ? (
          <View style={styles.downloadCard}>
            <View
              style={[
                styles.downloadBadge,
                isCircular ? styles.pdfBadge : styles.noticeBadge,
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  isCircular ? styles.pdfBadgeText : styles.noticeBadgeText,
                ]}
              >
                {isCircular ? 'PDF' : 'DOC'}
              </Text>
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text
                style={styles.downloadName}
                numberOfLines={1}
                ellipsizeMode="tail"
              >
                {downloadName}
              </Text>
              <Text style={styles.downloadSub}>
                {isCircular ? 'Official circular file' : 'Attachment'}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.downloadBtn}
              onPress={() => handleOpenAttachment(fileUrl)}
              activeOpacity={0.85}
            >
              <Text style={styles.downloadBtnText}>Download</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Document Preview Card: File Directly */}
        <View style={styles.paperCard}>
          {isImageFile && item.imageUrl ? (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => handleOpenAttachment(item.imageUrl)}
              style={styles.paperImageWrap}
            >
              <Image
                source={{ uri: item.imageUrl }}
                style={styles.paperImage}
                resizeMode="contain"
                onError={() => setPreviewImgFailed(true)}
              />
            </TouchableOpacity>
          ) : fileUrl ? (
            <View style={styles.pdfPreviewWrap}>
              <WebView
                source={{
                  uri:
                    Platform.OS === 'android'
                      ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(fileUrl)}`
                      : fileUrl,
                }}
                style={styles.pdfWebView}
                startInLoadingState
                renderLoading={() => (
                  <View style={styles.pdfLoading}>
                    <ActivityIndicator size="small" color="#0B1E36" />
                  </View>
                )}
              />
            </View>
          ) : (
            <View style={styles.noFileWrap}>
              <FileText size={28} color="#94A3B8" />
              <Text style={styles.noFileText}>No file attached to this circular.</Text>
            </View>
          )}
        </View>
      </ScrollView>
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
    gap: 12,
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
  headerTitle: {
    fontSize: 23,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    marginHorizontal: 16,
    paddingVertical: 44,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  emptySub: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
  },
  detailScroll: {
    paddingHorizontal: 16,
    paddingTop: 2,
  },
  detailTitle: {
    fontSize: 22,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    lineHeight: 28,
    marginBottom: 4,
  },
  detailMeta: {
    fontSize: 13.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginBottom: 16,
  },
  downloadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  downloadBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  pdfBadge: {
    backgroundColor: '#FEE2E2',
  },
  noticeBadge: {
    backgroundColor: '#CCFBF1',
  },
  badgeText: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.4,
  },
  pdfBadgeText: {
    color: '#B91C1C',
  },
  noticeBadgeText: {
    color: '#0F766E',
  },
  downloadName: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  downloadSub: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 1,
  },
  downloadBtn: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  downloadBtnText: {
    fontSize: 13,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  paperCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 18,
    paddingVertical: 20,
    minHeight: 380,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  letterheadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  collegeCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#6D2812',
    alignItems: 'center',
    justifyContent: 'center',
  },
  collegeCircleText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.4,
  },
  letterheadName: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#6D2812',
  },
  letterheadSub: {
    fontSize: 11,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 2,
  },
  letterheadRule: {
    height: 1.5,
    backgroundColor: '#6D2812',
    marginBottom: 10,
  },
  paperMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  paperMetaText: {
    fontSize: 11.5,
    fontFamily: FontFamily.regular,
    color: '#334155',
  },
  paperHeading: {
    textAlign: 'center',
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: 0.8,
    marginBottom: 16,
  },
  paperSubLine: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#0B1E36',
    marginBottom: 14,
    lineHeight: 18,
  },
  paperBoldLabel: {
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  paperBody: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#1E293B',
    lineHeight: 20,
    marginBottom: 16,
  },
  paperImageWrap: {
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#F8FAFC',
  },
  paperImage: {
    width: '100%',
    height: 440,
  },
  pdfPreviewWrap: {
    height: 480,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#F8FAFC',
  },
  pdfWebView: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  pdfLoading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  noFileWrap: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 8,
  },
  noFileText: {
    fontSize: 13,
    fontFamily: FontFamily.regular,
    color: '#64748B',
  },
  signatureBlock: {
    alignItems: 'flex-end',
    marginTop: 24,
    paddingRight: 8,
  },
  signatureName: {
    fontSize: 12.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  signatureRole: {
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
    marginTop: 2,
  },
});
