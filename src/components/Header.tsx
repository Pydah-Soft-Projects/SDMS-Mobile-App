import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Image,
  Platform,
  StatusBar as RNStatusBar,
  Text,
} from 'react-native';
import { BellRing, ArrowLeft } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import notificationService from '../services/notificationService';
import { getStaticFileUrl } from '../config/api';
import NotificationPopupModal from './NotificationPopupModal';
import { useParentTranslation } from '../utils/parentTranslations';

export interface HeaderProps {
  title: string;
  subtitle?: string;
  showLogout?: boolean;
  showPydianTag?: boolean;
  showBuddyTag?: boolean;
  tagText?: string;
  tagColor?: string;
  showBack?: boolean;
  onBack?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showLogout = false,
  showPydianTag,
  showBuddyTag,
  tagText,
  tagColor,
  showBack = false,
  onBack,
}) => {
  const insets = useSafeAreaInsets();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? RNStatusBar.currentHeight || 24 : 0,
    16
  );
  const router = useRouter();
  const { user, userType } = useAuth();
  const { isParentTelugu, pt } = useParentTranslation();
  const student = user as any;
  const isParent = userType === 'parent';
  const isStudent =
    userType === 'student' ||
    (!userType && !student?.role?.includes('admin') && !student?.role?.includes('staff'));
  const showActions = isStudent || isParent;

  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotificationModal, setShowNotificationModal] = useState(false);

  useEffect(() => {
    if (!showActions) return;
    notificationService.getUnreadCount().then(setUnreadCount);
    const unsubscribe = notificationService.subscribeBadge(setUnreadCount);
    return unsubscribe;
  }, [showActions]);

  // Determine cursive script tag text and color (e.g., "Buddy" for students, "Parent" for parents)
  let resolvedTagText: string | null = null;
  let resolvedTagColor = '#1E3A8A';

  if (tagText !== undefined) {
    resolvedTagText = tagText;
    resolvedTagColor = tagColor || (isParent ? '#B47B2B' : '#1E3A8A');
  } else if (isParent) {
    const shouldShow =
      showBuddyTag !== undefined
        ? showBuddyTag
        : showPydianTag !== undefined
        ? showPydianTag
        : title.toLowerCase().includes('good');
    if (shouldShow) {
      resolvedTagText = 'Parent';
      resolvedTagColor = tagColor || '#B47B2B';
    }
  } else {
    const shouldShow =
      showBuddyTag !== undefined
        ? showBuddyTag
        : showPydianTag !== undefined
        ? showPydianTag
        : title.toLowerCase().includes('good');
    if (shouldShow) {
      resolvedTagText = 'Buddy';
      resolvedTagColor = tagColor || '#1E3A8A';
    }
  }

  const initialLetter =
    (student?.student_name || student?.name || (isParent ? 'P' : 'S'))?.charAt(0)?.toUpperCase() ||
    (isParent ? 'P' : 'S');
  const studentPhotoUri =
    student?.avatarUrl || student?.student_photo
      ? getStaticFileUrl(student.avatarUrl || student.student_photo)
      : null;

  const handleBackPress = () => {
    if (onBack) {
      onBack();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push('/(tabs)' as any);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: topInset + 8 }]}>
      {/* Left: Back Button (optional) + Brand Icon + Divider (Matching Web TopHeaderBar) */}
      <View style={styles.brandGroup}>
        {showBack && (
          <TouchableOpacity
            onPress={handleBackPress}
            style={styles.backBtn}
            hitSlop={10}
            activeOpacity={0.7}
          >
            <ArrowLeft size={20} color="#1E293B" />
          </TouchableOpacity>
        )}
        <Image
          source={require('../../assets/campo-icon.png')}
          style={styles.brandIcon}
          resizeMode="contain"
        />
        <View style={styles.verticalDivider} />
      </View>

      {/* Middle: Title & Cursive Tag (Buddy / Parent) */}
      <View style={styles.titleContainer}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {isParent ? pt(title) : title}
          </Text>
          {resolvedTagText ? (
            <Text
              style={[
                isParentTelugu ? styles.teluguTagText : styles.cursiveText,
                { color: resolvedTagColor },
              ]}
            >
              {isParent ? pt(resolvedTagText) : resolvedTagText}
            </Text>
          ) : null}
        </View>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={1} ellipsizeMode="tail">
            {isParent ? pt(subtitle) : subtitle}
          </Text>
        )}
      </View>

      {/* Right: Notifications Bell + Profile Avatar Button */}
      <View style={styles.actions}>
        {showActions && (
          <>
            {/* Notification Bell */}
            <TouchableOpacity
              onPress={() => {
                setShowNotificationModal(true);
              }}
              style={styles.bellBtn}
              hitSlop={8}
              activeOpacity={0.7}
            >
              <BellRing size={19} color="#0047BA" />
              {unreadCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>

            {/* Profile Avatar Button */}
            <TouchableOpacity
              onPress={() => router.push('/(tabs)/profile' as any)}
              style={styles.profileBtn}
              activeOpacity={0.7}
            >
              {studentPhotoUri ? (
                <Image source={{ uri: studentPhotoUri }} style={styles.profileBtnImg} />
              ) : (
                <Text style={styles.profileInitialText}>{initialLetter}</Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </View>

      {/* Latest Notifications Popup Modal */}
      <NotificationPopupModal
        visible={showNotificationModal}
        onClose={() => setShowNotificationModal(false)}
        onMarkAllAsRead={() => {
          setUnreadCount(0);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
  },
  backBtn: {
    paddingVertical: 4,
    paddingRight: 6,
    paddingLeft: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  verticalDivider: {
    width: 1,
    height: 22,
    backgroundColor: '#E2E8F0',
    marginLeft: 10,
  },
  titleContainer: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  cursiveText: {
    fontFamily: 'DancingScript-Bold',
    fontSize: 20,
    color: '#1E3A8A',
    marginLeft: 3,
    transform: [{ translateY: -1 }],
  },
  teluguTagText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#B47B2B',
    marginLeft: 3,
  },
  subtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 8,
  },
  bellBtn: {
    position: 'relative',
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 8.5,
    fontWeight: '700',
  },
  profileBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E3A8A',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#DBEAFE',
  },
  profileBtnImg: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
  },
  profileInitialText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});

export default Header;
