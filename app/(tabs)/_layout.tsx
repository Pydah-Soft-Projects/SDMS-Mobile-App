import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Dimensions,
  Platform,
  Text,
  AppState,
} from 'react-native';
import { Tabs } from 'expo-router';
import {
  Home,
  CalendarCheck,
  CreditCard,
  Bell,
  User,
  LayoutDashboard,
  ShieldCheck,
  Award,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/context/AuthContext';
import notificationService from '../../src/services/notificationService';
import studentService from '../../src/services/studentService';
import { useParentTranslation } from '../../src/utils/parentTranslations';
import RegistrationPendingModal from '../../src/components/RegistrationPendingModal';
import {
  isAllowedWhenRegistrationPending,
  isRegistrationPendingForUser,
} from '../../src/utils/registrationRestriction';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

const THEME_COLOR = '#2DD4BF';
const TAB_BAR_BG = '#0B1E36';

function SlidingTabBar({
  state,
  descriptors,
  navigation,
  insets,
  unreadCount,
  isStaff,
  isRegPending,
  onRestrictedPress,
  isTabVisible,
}: BottomTabBarProps & {
  insets: any;
  unreadCount: number;
  isStaff: boolean;
  isRegPending: boolean;
  onRestrictedPress: () => void;
  isTabVisible: (routeName: string) => boolean;
}) {
  const visibleRoutes = state.routes.filter((route) => isTabVisible(route.name));
  const totalTabs = Math.max(visibleRoutes.length, 1);
  const [tabBarWidth, setTabBarWidth] = useState(Dimensions.get('window').width);
  const tabWidth = tabBarWidth / totalTabs;

  const activeRoute = state.routes[state.index];
  const visibleActiveIndex = visibleRoutes.findIndex((r) => r.key === activeRoute?.key);

  // No top bar needed for floating pill design

  useEffect(() => {
    if (
      activeRoute &&
      activeRoute.name !== 'announcements' &&
      !isTabVisible(activeRoute.name) &&
      visibleRoutes.length > 0
    ) {
      navigation.navigate(visibleRoutes[0].name);
    }
  }, [activeRoute?.name, visibleRoutes.length, isTabVisible, navigation]);

  if (visibleRoutes.length === 0) {
    return null;
  }

  return (
    <View
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) setTabBarWidth(w);
      }}
      style={[
        styles.tabBarContainer,
        {
          bottom: Math.max(insets.bottom, 10),
        },
      ]}
    >
      {visibleRoutes.map((route) => {
        const { options } = descriptors[route.key];
        const isFocused = activeRoute?.key === route.key;
        const activeTextColor = THEME_COLOR;
        const inactiveTextColor = '#94A3B8';

        const onPress = () => {
          if (isRegPending && !isAllowedWhenRegistrationPending(route.name)) {
            onRestrictedPress();
            return;
          }

          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (route.name === 'announcements') {
            notificationService.markAllAsSeen();
          }

          if (!isFocused && !event.defaultPrevented) {
            navigation.navigate(route.name);
          }
        };

        const renderIcon = () => {
          const size = 21;
          const strokeWidth = isFocused ? 2.2 : 1.8;
          const iconColor = isFocused ? THEME_COLOR : '#94A3B8';

          switch (route.name) {
            case 'index':
              return isStaff ? (
                <LayoutDashboard size={size} color={iconColor} strokeWidth={strokeWidth} />
              ) : (
                <Home size={size} color={iconColor} strokeWidth={strokeWidth} />
              );
            case 'attendance':
              return <CalendarCheck size={size} color={iconColor} strokeWidth={strokeWidth} />;
            case 'fees':
              return <CreditCard size={size} color={iconColor} strokeWidth={strokeWidth} />;
            case 'exams':
              return <Award size={size} color={iconColor} strokeWidth={strokeWidth} />;
            case 'announcements':
              return (
                <View style={styles.iconBadgeWrapper}>
                  <Bell size={size} color={iconColor} strokeWidth={strokeWidth} />
                  {unreadCount > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                    </View>
                  )}
                </View>
              );
            case 'profile':
              return isStaff ? (
                <ShieldCheck size={size} color={iconColor} strokeWidth={strokeWidth} />
              ) : (
                <User size={size} color={iconColor} strokeWidth={strokeWidth} />
              );
            default:
              return null;
          }
        };

        const label =
          options.title !== undefined
            ? options.title
            : options.tabBarLabel !== undefined
            ? options.tabBarLabel
            : route.name;

        return (
          <TouchableOpacity
            key={route.key}
            onPress={onPress}
            activeOpacity={0.7}
            style={styles.tabButton}
          >
            <View style={styles.iconContainer}>
              {renderIcon()}
            </View>
            <Text
              style={[
                styles.tabLabel,
                {
                  color: isFocused ? activeTextColor : inactiveTextColor,
                  fontWeight: isFocused ? '700' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {typeof label === 'string' ? label : ''}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { user, userType } = useAuth();
  const { pt } = useParentTranslation();
  const isStaff = userType === 'staff' || userType === 'admin';
  const isStudent = userType === 'student';
  const isRegPending = isRegistrationPendingForUser(user, userType);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showRestrictionModal, setShowRestrictionModal] = useState(false);
  const [layoutSettings, setLayoutSettings] = useState<Record<string, boolean>>({});

  useEffect(() => {
    notificationService.getUnreadCount().then(setUnreadCount);
    const unsubscribe = notificationService.subscribeBadge(setUnreadCount);
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (isStaff || !user) {
      setLayoutSettings({});
      return;
    }

    const unsubscribe = studentService.subscribeLayoutSettings((settings) => {
      setLayoutSettings(settings || {});
    });

    studentService.getLayoutSettings().then((settings) => {
      if (settings) setLayoutSettings(settings);
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        studentService.getLayoutSettings().then((settings) => {
          if (settings) setLayoutSettings(settings);
        });
      }
    });

    return () => {
      unsubscribe();
      appStateSub.remove();
    };
  }, [isStaff, user]);

  const isTabVisible = useCallback(
    (routeName: string): boolean => {
      if (isStaff) return true;
      switch (routeName) {
        case 'index':
          return layoutSettings.dashboard !== false;
        case 'attendance':
          return layoutSettings.attendance !== false;
        case 'fees':
          return layoutSettings.fees !== false;
        case 'exams':
          return (
            isStudent &&
            layoutSettings.examinations !== false &&
            layoutSettings['internal-marks'] !== false
          );
        case 'announcements':
          return !isStudent && layoutSettings.announcements !== false;
        case 'profile':
          return layoutSettings.profile !== false;
        default:
          return true;
      }
    },
    [isStaff, isStudent, layoutSettings]
  );

  return (
    <>
      <Tabs
        tabBar={(props) => (
          <SlidingTabBar
            {...props}
            insets={insets}
            unreadCount={unreadCount}
            isStaff={isStaff}
            isRegPending={isRegPending}
            onRestrictedPress={() => setShowRestrictionModal(true)}
            isTabVisible={isTabVisible}
          />
        )}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: isStaff ? 'Console' : isStudent ? 'Home' : pt('Home'),
          href: isTabVisible('index') ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: isStudent ? 'Classes' : pt('Attendance'),
          href: isTabVisible('attendance') ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="fees"
        options={{
          title: isStaff ? 'Accounts' : isStudent ? 'Pay' : pt('Fees'),
          href: isTabVisible('fees') ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="exams"
        options={{
          title: 'Exams',
          href: isTabVisible('exams') ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="announcements"
        options={{
          title: pt('Notifications'),
          href: isTabVisible('announcements') ? undefined : null,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: isStaff ? 'Staff Profile' : isStudent ? 'Me' : pt('Profile'),
          href: isTabVisible('profile') ? undefined : null,
        }}
      />
    </Tabs>
    <RegistrationPendingModal
      visible={showRestrictionModal}
      onClose={() => setShowRestrictionModal(false)}
    />
    </>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    position: 'absolute',
    left: 14,
    right: 14,
    height: 62,
    flexDirection: 'row',
    backgroundColor: TAB_BAR_BG,
    borderRadius: 26,
    paddingHorizontal: 6,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#0B1E36',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 16,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
  },
  iconContainer: {
    height: 26,
    width: 26,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBadgeWrapper: {
    position: 'relative',
  },
  tabLabel: {
    fontSize: 10.5,
    marginTop: 2,
    letterSpacing: -0.1,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: '#F97316',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: TAB_BAR_BG,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
  },
});
