import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from 'expo-router';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  GraduationCap,
  Layers,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react-native';
import api from '../config/api';
import SweetAlert from './SweetAlert';
import logger from '../utils/logger';
import { useParentTranslation } from '../utils/parentTranslations';

export interface StudentAcademicsViewProps {
  data: any;
  selectedSubjectKey: string | null;
  onSelectSubjectKey: (key: string | null) => void;
}

interface SubjectGroup {
  key: string;
  subjectId?: any;
  subjectName: string;
  subjectCode: string;
  subjectType?: string;
  items: any[];
}

function getFileVisual(mimeType?: string, fileName?: string) {
  const mime = String(mimeType || '').toLowerCase();
  const name = String(fileName || '').toLowerCase();

  if (mime.includes('pdf') || name.endsWith('.pdf')) {
    return { label: 'PDF', color: '#DC2626', bg: '#FEF2F2', border: '#FECACA', Icon: FileText };
  }
  if (mime.includes('presentation') || mime.includes('powerpoint') || name.endsWith('.ppt') || name.endsWith('.pptx')) {
    return { label: 'PPT', color: '#D97706', bg: '#FFFBEB', border: '#FDE68A', Icon: Layers };
  }
  if (mime.includes('sheet') || mime.includes('excel') || name.endsWith('.xls') || name.endsWith('.xlsx') || name.endsWith('.csv')) {
    return { label: 'SHEET', color: '#059669', bg: '#ECFDF5', border: '#A7F3D0', Icon: FileSpreadsheet };
  }
  if (mime.includes('word') || mime.includes('document') || name.endsWith('.doc') || name.endsWith('.docx')) {
    return { label: 'DOC', color: '#2563EB', bg: '#EFF6FF', border: '#BFDBFE', Icon: FileText };
  }
  return { label: 'FILE', color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE', Icon: FileText };
}

function formatFileSize(bytes?: number | string | null): string | null {
  if (!bytes) return null;
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return null;
  const kb = Math.max(1, Math.round(num / 1024));
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

export const StudentAcademicsView: React.FC<StudentAcademicsViewProps> = ({
  data,
  selectedSubjectKey,
  onSelectSubjectKey,
}) => {
  const { pt } = useParentTranslation();
  const { width: screenWidth } = useWindowDimensions();
  const isTabletWide = screenWidth >= 600;
  const navigation = useNavigation();

  const [subjectFilter, setSubjectFilter] = useState<'all' | 'uploaded'>('all');
  const [subjectSearchQuery, setSubjectSearchQuery] = useState('');
  const [fileSearchQuery, setFileSearchQuery] = useState('');
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const items: any[] = useMemo(
    () => (Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []),
    [data]
  );
  const enrolledSubjects: any[] = useMemo(
    () => (Array.isArray(data?.subjects) ? data.subjects : []),
    [data]
  );

  const materials = useMemo(
    () =>
      items.filter(
        (i: any) =>
          i.type === 'note' ||
          i.content_type === 'note' ||
          i.content_type === 'material' ||
          i.source === 'academic_portal'
      ),
    [items]
  );

  const subjectGroupsAll: SubjectGroup[] = useMemo(() => {
    const subjectMap = new Map<string, SubjectGroup>();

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
          subjectType: s.subject_type || 'theory',
          items: [],
        });
      }
    });

    materials.forEach((m: any) => {
      const sName =
        String(m.subject_name || m.subject || pt('General'))
          .replace(/^"+|"+$/g, '')
          .trim() || pt('General');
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
        targetGroup = {
          key: exactKey,
          subjectId: m.subject_id,
          subjectName: sName,
          subjectCode: sCode,
          items: [],
        };
        subjectMap.set(exactKey, targetGroup);
      }
      targetGroup.items.push(m);
    });

    return Array.from(subjectMap.values()).sort((a, b) => {
      if (b.items.length !== a.items.length) return b.items.length - a.items.length;
      return a.subjectName.localeCompare(b.subjectName);
    });
  }, [enrolledSubjects, materials, pt]);

  const activeGroup = useMemo(
    () => subjectGroupsAll.find((g) => g.key === selectedSubjectKey) || null,
    [subjectGroupsAll, selectedSubjectKey]
  );

  const subjectsWithUploadsCount = useMemo(
    () => subjectGroupsAll.filter((g) => g.items.length > 0).length,
    [subjectGroupsAll]
  );

  const filteredSubjects = useMemo(() => {
    const base =
      subjectFilter === 'uploaded'
        ? subjectGroupsAll.filter((g) => g.items.length > 0)
        : subjectGroupsAll;
    const sq = subjectSearchQuery.trim().toLowerCase();
    if (!sq) return base;
    return base.filter((grp) => {
      if (grp.subjectName.toLowerCase().includes(sq) || grp.subjectCode.toLowerCase().includes(sq)) {
        return true;
      }
      return grp.items.some(
        (i: any) =>
          i.title?.toLowerCase().includes(sq) ||
          i.file_name?.toLowerCase().includes(sq) ||
          i.description?.toLowerCase().includes(sq)
      );
    });
  }, [subjectGroupsAll, subjectFilter, subjectSearchQuery]);

  const filteredGroupFiles = useMemo(() => {
    if (!activeGroup) return [];
    const fq = fileSearchQuery.trim().toLowerCase();
    if (!fq) return activeGroup.items;
    return activeGroup.items.filter(
      (i: any) =>
        i.title?.toLowerCase().includes(fq) ||
        i.file_name?.toLowerCase().includes(fq) ||
        i.faculty_name?.toLowerCase().includes(fq) ||
        i.description?.toLowerCase().includes(fq)
    );
  }, [activeGroup, fileSearchQuery]);

  // Intercept hardware back button & swipe-back gesture when viewing a subject's files
  useEffect(() => {
    if (!selectedSubjectKey) return;
    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      onSelectSubjectKey(null);
      setFileSearchQuery('');
      setShowSearchBar(false);
      return true;
    });

    const unsubNav = navigation.addListener('beforeRemove', (e: any) => {
      e.preventDefault();
      onSelectSubjectKey(null);
      setFileSearchQuery('');
      setShowSearchBar(false);
    });

    return () => {
      backSub.remove();
      unsubNav();
    };
  }, [selectedSubjectKey, navigation, onSelectSubjectKey]);

  const handleDirectDownload = async (item: any) => {
    if (!item?.file_url && !item?.id) return;
    const itemKey = String(item.id || item.file_url);
    const rawName = String(item.file_name || item.title || 'material.pdf').trim();
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const mimeType = item.mime_type || 'application/pdf';

    try {
      setDownloadingId(itemKey);
      const tok = await AsyncStorage.getItem('token');
      const base = String(api.defaults.baseURL || '').replace(/\/$/, '');
      const downloadUrl =
        base && item.id && tok
          ? `${base}/academic-content/download?id=${encodeURIComponent(String(item.id))}&token=${encodeURIComponent(tok)}`
          : item.file_url;

      if (Platform.OS === 'android') {
        if (Number(Platform.Version) < 33 && PermissionsAndroid?.PERMISSIONS?.WRITE_EXTERNAL_STORAGE) {
          await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE).catch(() => {});
        }
        const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions.granted) {
          SweetAlert.info('Permission Required', 'Please select a folder (such as Downloads) to save the file.');
          return;
        }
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
        await Linking.openURL(downloadUrl);
      }
    } catch (err: any) {
      logger.warn('MATERIAL_DOWNLOAD', 'Direct download failed', err?.message || err);
      SweetAlert.error('Download Failed', 'Unable to download the file. Please try again.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* 1. HERO HEADER CARD */}
      <LinearGradient
        colors={['#0B245B', '#17429E', '#2563EB']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroCard}
      >
        <View style={styles.heroDecorCircleOne} />
        <View style={styles.heroDecorCircleTwo} />

        <View style={styles.heroTopRow}>
          {activeGroup ? (
            <TouchableOpacity
              onPress={() => {
                onSelectSubjectKey(null);
                setFileSearchQuery('');
                setShowSearchBar(false);
              }}
              activeOpacity={0.8}
              style={styles.heroBackPill}
            >
              <ArrowLeft size={14} color="#FFFFFF" />
              <Text style={styles.heroBackPillText}>{pt('Subjects')}</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.heroEyebrowPill}>
              <Sparkles size={12} color="#93C5FD" />
              {/* <Text style={styles.heroEyebrowText}>{pt('ACADEMIC PORTAL')}</Text> */}
            </View>
          )}

          <TouchableOpacity
            onPress={() => {
              if (showSearchBar) {
                if (activeGroup) setFileSearchQuery('');
                else setSubjectSearchQuery('');
                setShowSearchBar(false);
              } else {
                setShowSearchBar(true);
              }
            }}
            activeOpacity={0.8}
            style={[styles.heroSearchToggle, showSearchBar && styles.heroSearchToggleActive]}
          >
            {showSearchBar ? (
              <X size={17} color="#FFFFFF" />
            ) : (
              <Search size={17} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.heroTitleBlock}>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {activeGroup ? activeGroup.subjectName : pt('Materials')}
          </Text>
          <Text style={styles.heroSubtitle} numberOfLines={2}>
            {activeGroup
              ? `${activeGroup.subjectCode ? `${activeGroup.subjectCode} • ` : ''}${activeGroup.items.length} ${
                  activeGroup.items.length === 1 ? pt('Material Uploaded') : pt('Materials Uploaded')
                }`
              : pt('Lecture notes, study guides & subject resources')}
          </Text>
        </View>

        {!activeGroup && (
          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatPill}>
              <BookOpen size={13} color="#BFDBFE" />
              <Text style={styles.heroStatText}>
                {subjectGroupsAll.length} {subjectGroupsAll.length === 1 ? pt('Subject') : pt('Subjects')}
              </Text>
            </View>
            <View style={styles.heroStatPill}>
              <FileText size={13} color="#BFDBFE" />
              <Text style={styles.heroStatText}>
                {materials.length} {materials.length === 1 ? pt('File') : pt('Files')}
              </Text>
            </View>
          </View>
        )}

        {showSearchBar && (
          <View style={styles.heroSearchInputWrap}>
            <Search size={15} color="#64748B" />
            <TextInput
              style={styles.heroSearchInput}
              autoFocus
              placeholder={
                activeGroup ? pt('Search files, title, faculty...') : pt('Search subject, code, title...')
              }
              placeholderTextColor="#94A3B8"
              value={activeGroup ? fileSearchQuery : subjectSearchQuery}
              onChangeText={(val) =>
                activeGroup ? setFileSearchQuery(val) : setSubjectSearchQuery(val)
              }
              autoCapitalize="none"
              autoCorrect={false}
            />
            {(activeGroup ? fileSearchQuery : subjectSearchQuery).length > 0 && (
              <TouchableOpacity
                onPress={() => (activeGroup ? setFileSearchQuery('') : setSubjectSearchQuery(''))}
                hitSlop={8}
              >
                <X size={15} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>
        )}
      </LinearGradient>

      {/* 2. SUBJECTS VIEW vs SUBJECT FILES VIEW */}
      {activeGroup ? (
        filteredGroupFiles.length > 0 ? (
          <View style={[styles.gridWrap, isTabletWide && styles.gridWrapWide]}>
            {filteredGroupFiles.map((item: any, idx: number) => {
              const visual = getFileVisual(item.mime_type, item.file_name || item.title);
              const FileIcon = visual.Icon;
              const sizeStr = formatFileSize(item.file_size);
              const postedStr = item.created_at
                ? new Date(item.created_at).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : '';
              const itemKey = String(item.id || item.file_url || idx);
              const isDownloading = downloadingId === itemKey;

              return (
                <View
                  key={itemKey}
                  style={[styles.fileCard, isTabletWide && styles.cardHalfWidth]}
                >
                  <View>
                    <View style={styles.fileCardTopRow}>
                      <View style={styles.fileTypeBadgeRow}>
                        <View
                          style={[
                            styles.fileTypeIconBox,
                            { backgroundColor: visual.bg, borderColor: visual.border },
                          ]}
                        >
                          <FileIcon size={16} color={visual.color} />
                        </View>
                        <View
                          style={[
                            styles.fileTypePill,
                            { backgroundColor: visual.bg, borderColor: visual.border },
                          ]}
                        >
                          <Text style={[styles.fileTypePillText, { color: visual.color }]}>
                            {visual.label}
                          </Text>
                        </View>
                      </View>

                      {sizeStr ? (
                        <View style={styles.sizePill}>
                          <Text style={styles.sizePillText}>{sizeStr}</Text>
                        </View>
                      ) : null}
                    </View>

                    <Text style={styles.fileTitle} numberOfLines={2}>
                      {item.title || item.file_name || pt('Study Material')}
                    </Text>

                    <View style={styles.fileMetaRow}>
                      {item.faculty_name ? (
                        <View style={styles.metaChip}>
                          <User size={12} color="#1D4ED8" />
                          <Text style={styles.metaChipTextPrimary} numberOfLines={1}>
                            {pt('by')} {item.faculty_name}
                          </Text>
                        </View>
                      ) : null}
                      {postedStr ? (
                        <View style={styles.metaChip}>
                          <Calendar size={12} color="#64748B" />
                          <Text style={styles.metaChipText}>{postedStr}</Text>
                        </View>
                      ) : null}
                    </View>

                    {item.description ? (
                      <Text style={styles.fileDesc} numberOfLines={3}>
                        {item.description}
                      </Text>
                    ) : null}
                  </View>

                  {item.file_url ? (
                    <View style={styles.fileActionsRow}>
                      <TouchableOpacity
                        style={styles.viewBtn}
                        activeOpacity={0.8}
                        onPress={() => Linking.openURL(item.file_url)}
                      >
                        <Eye size={15} color="#1D4ED8" />
                        <Text style={styles.viewBtnText}>{pt('View')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.downloadBtn, isDownloading && { opacity: 0.75 }]}
                        activeOpacity={0.8}
                        disabled={isDownloading}
                        onPress={() => handleDirectDownload(item)}
                      >
                        {isDownloading ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Download size={15} color="#FFFFFF" />
                        )}
                        <Text style={styles.downloadBtnText}>
                          {isDownloading ? pt('Downloading...') : pt('Download')}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <FolderOpen size={28} color="#64748B" />
            </View>
            <Text style={styles.emptyTitle}>
              {fileSearchQuery.trim() ? pt('No matching files found') : pt('No materials uploaded yet')}
            </Text>
            <Text style={styles.emptySub}>
              {fileSearchQuery.trim()
                ? pt(`No files matched "${fileSearchQuery.trim()}".`)
                : pt('No study materials have been uploaded for this subject yet.')}
            </Text>
          </View>
        )
      ) : (
        <>
          {/* Filter Pills */}
          {subjectGroupsAll.length > 0 && (
            <View style={styles.filterPillsRow}>
              <TouchableOpacity
                onPress={() => setSubjectFilter('all')}
                activeOpacity={0.8}
                style={[styles.filterPill, subjectFilter === 'all' && styles.filterPillActive]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    subjectFilter === 'all' && styles.filterPillTextActive,
                  ]}
                >
                  {pt('All Subjects')} ({subjectGroupsAll.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setSubjectFilter('uploaded')}
                activeOpacity={0.8}
                style={[styles.filterPill, subjectFilter === 'uploaded' && styles.filterPillActive]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    subjectFilter === 'uploaded' && styles.filterPillTextActive,
                  ]}
                >
                  {pt('With Uploads')} ({subjectsWithUploadsCount})
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {filteredSubjects.length > 0 ? (
            <View style={[styles.gridWrap, isTabletWide && styles.gridWrapWide]}>
              {filteredSubjects.map((group) => {
                const count = group.items.length;
                const hasFiles = count > 0;
                return (
                  <TouchableOpacity
                    key={group.key}
                    style={[
                      styles.subjectCard,
                      hasFiles && styles.subjectCardActive,
                      isTabletWide && styles.cardHalfWidth,
                    ]}
                    activeOpacity={0.78}
                    onPress={() => {
                      onSelectSubjectKey(group.key);
                      setFileSearchQuery('');
                      setShowSearchBar(false);
                    }}
                  >
                    <View
                      style={[
                        styles.subjectAccentBar,
                        { backgroundColor: hasFiles ? '#2563EB' : '#CBD5E1' },
                      ]}
                    />
                    <View
                      style={[
                        styles.subjectIconBox,
                        {
                          backgroundColor: hasFiles ? '#EFF6FF' : '#F8FAFC',
                          borderColor: hasFiles ? '#DBEAFE' : '#E2E8F0',
                        },
                      ]}
                    >
                      <GraduationCap size={20} color={hasFiles ? '#1D4ED8' : '#64748B'} />
                    </View>

                    <View style={styles.subjectInfo}>
                      <Text style={styles.subjectName} numberOfLines={2}>
                        {group.subjectName}
                      </Text>
                      <View style={styles.subjectMetaRow}>
                        {group.subjectCode ? (
                          <View style={styles.codeTag}>
                            <Text style={styles.codeTagText}>{group.subjectCode}</Text>
                          </View>
                        ) : null}
                        <Text style={styles.subjectHintText}>
                          {hasFiles ? pt('Tap to open files') : pt('No uploads yet')}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.subjectRight}>
                      <View
                        style={[
                          styles.countBadge,
                          hasFiles ? styles.countBadgeActive : styles.countBadgeMuted,
                        ]}
                      >
                        <Text
                          style={[
                            styles.countBadgeNum,
                            { color: hasFiles ? '#1D4ED8' : '#64748B' },
                          ]}
                        >
                          {count}
                        </Text>
                        <Text
                          style={[
                            styles.countBadgeLabel,
                            { color: hasFiles ? '#2563EB' : '#94A3B8' },
                          ]}
                        >
                          {count === 1 ? pt('File') : pt('Files')}
                        </Text>
                      </View>
                      <ChevronRight size={18} color={hasFiles ? '#2563EB' : '#94A3B8'} />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <BookOpen size={28} color="#64748B" />
              </View>
              <Text style={styles.emptyTitle}>{pt('No Subjects Found')}</Text>
              <Text style={styles.emptySub}>
                {subjectSearchQuery.trim()
                  ? pt('No subjects or materials matched your search.')
                  : pt('No subjects or study materials found for your section yet.')}
              </Text>
            </View>
          )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  heroCard: {
    borderRadius: 20,
    padding: 18,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 5,
  },
  heroDecorCircleOne: {
    position: 'absolute',
    right: -28,
    top: -32,
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroDecorCircleTwo: {
    position: 'absolute',
    right: 36,
    bottom: -44,
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  heroEyebrowText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#DBEAFE',
    letterSpacing: 0.6,
  },
  heroBackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  heroBackPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroSearchToggle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroSearchToggleActive: {
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  heroTitleBlock: {
    marginTop: 14,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.85)',
    marginTop: 4,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  heroStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  heroStatText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroSearchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginTop: 14,
    height: 42,
  },
  heroSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: '#0F172A',
    paddingHorizontal: 8,
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  gridWrap: {
    gap: 10,
  },
  gridWrapWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  cardHalfWidth: {
    width: '48.8%',
  },
  subjectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingRight: 14,
    paddingLeft: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  subjectCardActive: {
    borderColor: '#BFDBFE',
  },
  subjectAccentBar: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 4,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  subjectIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  subjectInfo: {
    flex: 1,
  },
  subjectName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 20,
  },
  subjectMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 5,
  },
  codeTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  codeTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  subjectHintText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  subjectRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countBadge: {
    minWidth: 46,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 11,
    alignItems: 'center',
    borderWidth: 1,
  },
  countBadgeActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#DBEAFE',
  },
  countBadgeMuted: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  countBadgeNum: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 16,
  },
  countBadgeLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    marginTop: 1,
  },
  fileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'space-between',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  fileCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  fileTypeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fileTypeIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileTypePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  fileTypePillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  sizePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: '#F1F5F9',
  },
  sizePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#475569',
  },
  fileTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 21,
  },
  fileMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaChipTextPrimary: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  metaChipText: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
  },
  fileDesc: {
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 18,
    marginTop: 8,
  },
  fileActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  viewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  viewBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  downloadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 11,
    backgroundColor: '#1D4ED8',
  },
  downloadBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 36,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
});

export default StudentAcademicsView;
