import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Search,
  X,
} from 'lucide-react-native';
import { useAuth } from '../src/context/AuthContext';
import studentService from '../src/services/studentService';
import SweetAlert from '../src/components/SweetAlert';
import { classifyAnnouncement, isCircularItem } from '../src/utils/filterUtils';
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

function getSignatory(item: any): string {
  return String(
    item?.circular_designation ||
      item?.circular_signatory ||
      item?.category ||
      ''
  ).trim();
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

function isNoticeOrCircular(item: any): boolean {
  return classifyAnnouncement(item) === 'notice';
}

export default function NoticeBoardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ id?: string }>();
  const collegeName = String(
    (user as any)?.college || (user as any)?.college_name || ''
  ).trim();
  const collegeInitials = getCollegeInitials(collegeName);

  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItem, setSelectedItem] = useState<any | null>(null);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);

  const loadNotices = useCallback(async () => {
    try {
      const list = await studentService.getAnnouncements();
      const filtered = (Array.isArray(list) ? list : [])
        .filter((item) => isNoticeOrCircular(item))
        .sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
      setItems(filtered);

      if (params.id) {
        const match = filtered.find((item) => String(item.id) === String(params.id));
        if (match) setSelectedItem(match);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [params.id]);

  useEffect(() => {
    loadNotices();
  }, [loadNotices]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadNotices();
  }, [loadNotices]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = [
        item.title,
        item.content,
        item.category,
        getCircularNumber(item),
        item.circular_signatory,
        item.circular_designation,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, searchQuery]);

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
        <Text style={styles.headerTitle}>Notice board</Text>
      </View>

      {/* Search bar */}
      <View style={styles.searchWrap}>
        <Search size={17} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search circulars"
          placeholderTextColor="#94A3B8"
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <X size={16} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color="#0B1E36" />
          </View>
        ) : filteredItems.length > 0 ? (
          <View style={styles.listCard}>
            {filteredItems.map((item, idx) => {
              const circularNo = getCircularNumber(item);
              const signatory = getSignatory(item);
              const metaLine1 = [circularNo, signatory].filter(Boolean).join(' · ');
              const dateLine = formatNoticeDate(item.createdAt);
              const fileUrl = item.attachmentUrl || item.imageUrl;
              const isPdf =
                isCircularItem(item) ||
                Boolean(fileUrl && /\.pdf(\?|$)/i.test(String(fileUrl)));

              return (
                <TouchableOpacity
                  key={item.id || idx}
                  style={[
                    styles.row,
                    idx < filteredItems.length - 1 && styles.rowDivider,
                  ]}
                  activeOpacity={0.75}
                  onPress={() =>
                    router.push({
                      pathname: '/notice-detail',
                      params: { id: String(item.id) },
                    } as any)
                  }
                >
                  <View style={[styles.badge, isPdf ? styles.pdfBadge : styles.noticeBadge]}>
                    <Text style={[styles.badgeText, isPdf ? styles.pdfBadgeText : styles.noticeBadgeText]}>
                      {isPdf ? 'PDF' : 'NEW'}
                    </Text>
                  </View>

                  <View style={styles.rowBody}>
                    <Text style={styles.rowTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    {metaLine1 ? (
                      <Text style={styles.rowMeta} numberOfLines={2}>
                        {metaLine1}
                      </Text>
                    ) : null}
                    <Text style={styles.rowDate}>{dateLine}</Text>
                  </View>

                  <ChevronRight size={18} color="#475569" />
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <FileText size={32} color="#94A3B8" />
            <Text style={styles.emptyTitle}>
              {searchQuery.trim() ? 'No matching circulars' : 'No notices or circulars yet'}
            </Text>
            <Text style={styles.emptySub}>
              {searchQuery.trim()
                ? 'Try a different keyword or circular number.'
                : 'Official notices and circulars published for your college will appear here.'}
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Full-Screen Circular / Notice Reader Modal */}
      <Modal
        visible={Boolean(selectedItem)}
        animationType="slide"
        onRequestClose={() => setSelectedItem(null)}
      >
        <View style={[styles.detailScreen, { paddingTop: insets.top }]}>
          <StatusBar style="dark" />
          {selectedItem && (() => {
            const circularNo = getCircularNumber(selectedItem);
            const isCircular = isCircularItem(selectedItem);
            const signatoryLine = [
              selectedItem.circular_signatory,
              selectedItem.circular_designation,
            ]
              .filter(Boolean)
              .join(' · ');
            const shortSignatory =
              selectedItem.circular_designation ||
              selectedItem.circular_signatory ||
              selectedItem.category ||
              '';
            const metaHeaderLine = [
              circularNo,
              shortSignatory,
              formatNoticeDate(selectedItem.createdAt),
            ]
              .filter(Boolean)
              .join(' · ');
            const fileUrl = selectedItem.attachmentUrl || selectedItem.imageUrl;
            const isImageFile =
              Boolean(selectedItem.imageUrl) &&
              !/\.pdf(\?|$)/i.test(String(selectedItem.imageUrl)) &&
              !previewImgFailed;
            const downloadName = getDownloadFilename(selectedItem, circularNo, fileUrl);
            const numericDate = formatNumericDate(selectedItem.createdAt);

            return (
              <>
                {/* Header */}
                <View style={styles.header}>
                  <TouchableOpacity
                    style={styles.backBtn}
                    onPress={() => setSelectedItem(null)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                  >
                    <ChevronLeft size={22} color="#0B1E36" />
                  </TouchableOpacity>
                  <Text style={styles.headerTitle}>
                    {isCircular ? 'Circular' : 'Notice'}
                  </Text>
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
                  <Text style={styles.detailTitle}>{selectedItem.title}</Text>
                  {metaHeaderLine ? (
                    <Text style={styles.detailMeta}>{metaHeaderLine}</Text>
                  ) : null}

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
                        <Text style={styles.downloadName} numberOfLines={1}>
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

                  {/* Document Paper Preview Sheet */}
                  <View style={styles.paperCard}>
                    {isCircular || collegeName ? (
                      <>
                        <View style={styles.letterheadRow}>
                          <View style={styles.collegeCircle}>
                            <Text style={styles.collegeCircleText} numberOfLines={1}>
                              {collegeInitials}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.letterheadName} numberOfLines={2}>
                              {collegeName || 'Official College Notice'}
                            </Text>
                            {selectedItem.category ? (
                              <Text style={styles.letterheadSub} numberOfLines={1}>
                                {selectedItem.category}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <View style={styles.letterheadRule} />
                      </>
                    ) : null}

                    <View style={styles.paperMetaRow}>
                      <Text style={styles.paperMetaText} numberOfLines={1}>
                        {circularNo ? `Circular No: ${circularNo}` : ''}
                      </Text>
                      <Text style={styles.paperMetaText}>
                        {numericDate ? `Date: ${numericDate}` : ''}
                      </Text>
                    </View>

                    <Text style={styles.paperHeading}>
                      {isCircular ? 'CIRCULAR' : 'NOTICE'}
                    </Text>

                    <Text style={styles.paperSubLine}>
                      <Text style={styles.paperBoldLabel}>Sub: </Text>
                      {selectedItem.title}
                    </Text>

                    {selectedItem.content ? (
                      <Text style={styles.paperBody}>{selectedItem.content}</Text>
                    ) : null}

                    {isImageFile && selectedItem.imageUrl ? (
                      <TouchableOpacity
                        activeOpacity={0.9}
                        onPress={() => handleOpenAttachment(selectedItem.imageUrl)}
                        style={styles.paperImageWrap}
                      >
                        <Image
                          source={{ uri: selectedItem.imageUrl }}
                          style={styles.paperImage}
                          resizeMode="contain"
                          onError={() => setPreviewImgFailed(true)}
                        />
                      </TouchableOpacity>
                    ) : null}

                    {signatoryLine || shortSignatory ? (
                      <View style={styles.signatureBlock}>
                        {selectedItem.circular_signatory ? (
                          <Text style={styles.signatureName}>
                            {selectedItem.circular_signatory}
                          </Text>
                        ) : null}
                        <Text style={styles.signatureRole}>
                          {selectedItem.circular_designation || selectedItem.category || ''}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </ScrollView>
              </>
            );
          })()}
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

  // Search Bar
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginHorizontal: 16,
    marginBottom: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FontFamily.regular,
    color: '#0B1E36',
    paddingVertical: 0,
  },

  scrollContent: {
    paddingHorizontal: 16,
  },
  centerState: {
    paddingTop: 60,
    alignItems: 'center',
  },

  // List Container Card
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 4,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    gap: 14,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  badge: {
    width: 46,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    lineHeight: 20,
  },
  rowMeta: {
    fontSize: 12.5,
    fontFamily: FontFamily.regular,
    color: '#475569',
    lineHeight: 17,
  },
  rowDate: {
    fontSize: 12,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    marginTop: 1,
  },

  // Empty State
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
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

  // Full-Screen Circular / Notice Reader
  detailScreen: {
    flex: 1,
    backgroundColor: '#F4F7FB',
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
    marginBottom: 16,
  },
  paperImage: {
    width: '100%',
    height: 280,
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
