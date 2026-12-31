import { initGlobalFont } from '../src/utils/customFont';
import React, { useEffect, useState, useRef } from 'react';
import { ActivityIndicator, Alert, AppState, AppStateStatus, Image, Platform, View, LogBox, Text, TouchableOpacity } from 'react-native';

// Initialize global bundled font family & disable OS font scaling before importing screen/component modules
initGlobalFont();

import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';

LogBox.ignoreAllLogs(true);
import * as Updates from 'expo-updates';
import { useFonts } from 'expo-font';
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_700Bold,
} from '@expo-google-fonts/roboto';
import { RobotoSlab_700Bold } from '@expo-google-fonts/roboto-slab';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import logger from '../src/utils/logger';
import UpdateModal from '../src/components/UpdateModal';
import { SkeletonBox } from '../src/components/SkeletonLoader';
import NotificationBanner from '../src/components/NotificationBanner';
import NotificationPermissionModal from '../src/components/NotificationPermissionModal';
import { SweetAlertContainer } from '../src/components/SweetAlert';
import { OfflinePageScreen } from '../src/components/OfflineNotice';
import { useNetworkStatus } from '../src/utils/networkStatus';
import notificationService, { isExpoGo } from '../src/services/notificationService';
import playInAppUpdateService, { PlayUpdateState } from '../src/services/playInAppUpdateService';
import AnimatedSplashScreen from '../src/components/AnimatedSplashScreen';

// Keep the native splash screen visible while JavaScript engine initializes
SplashScreen.preventAutoHideAsync().catch(() => {});

// Suppress known Expo Go push notification warning in local development
LogBox.ignoreLogs([
  '`expo-notifications` functionality is not fully supported in Expo Go',
  'expo-notifications: Android Push notifications',
]);

// Safely resolve expo-notifications only if running in standalone/dev binary (remote push removed from Expo Go in SDK 53+)
let Notifications: any = null;
if (!isExpoGo && Platform.OS !== 'web') {
  try {
    Notifications = require('expo-notifications');
  } catch {
    Notifications = null;
  }
}

function RootNavigation() {
  const { isAuthenticated, isLoading, user, userType } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { isOffline, retry: retryNetwork } = useNetworkStatus();
  const notificationAccountKey = user
    ? [
        userType || 'unknown',
        String(user.id ?? ''),
        'admission_number' in user ? user.admission_number : '',
        'studentId' in user ? String(user.studentId) : '',
      ].join(':')
    : 'signed-out';

  // Load bundled Roboto Slab Bold (Headings), Roboto Bold (Small headings), Roboto Regular (Descriptions)
  const [fontsLoaded, fontError] = useFonts({
    Roboto_400Regular,
    Roboto_500Medium,
    Roboto_700Bold,
    RobotoSlab_700Bold,
    'Roboto-Regular': Roboto_400Regular,
    'Roboto-Medium': Roboto_500Medium,
    'Roboto-Bold': Roboto_700Bold,
    'RobotoSlab-Bold': RobotoSlab_700Bold,
    'DancingScript': require('../assets/fonts/DancingScript-Bold.ttf'),
    'DancingScript-Bold': require('../assets/fonts/DancingScript-Bold.ttf'),
  });

  // Official live updates state hook
  const { isUpdateAvailable, isUpdatePending } = Updates.useUpdates();
  
  // Custom Update Modal State
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [modalIsPending, setModalIsPending] = useState(false);
  const [isApplyingUpdate, setIsApplyingUpdate] = useState(false);
  const userDismissedRef = useRef(false);

  // Notification Permission Request Modal State
  const [showPermissionModal, setShowPermissionModal] = useState(false);

  // Splash Screen animation state
  const [splashAnimationDone, setSplashAnimationDone] = useState(false);
  const prevAuthRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (prevAuthRef.current === false && isAuthenticated) {
      setSplashAnimationDone(false);
    }
    prevAuthRef.current = isAuthenticated;
  }, [isAuthenticated, isLoading]);

  // Google Play In-App Immediate Update state
  const [playUpdateState, setPlayUpdateState] = useState<PlayUpdateState>({
    isChecking: false,
    updateRequired: false,
    isUpdating: false,
    errorMessage: null,
  });

  useEffect(() => {
    const unsubscribe = playInAppUpdateService.subscribe(setPlayUpdateState);
    playInAppUpdateService.checkAndTriggerImmediateUpdate();

    const appStateSub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        playInAppUpdateService.checkAndTriggerImmediateUpdate();
      }
    });

    return () => {
      unsubscribe();
      appStateSub.remove();
    };
  }, []);

  useEffect(() => {
    // Hide native static splash screen as soon as React mounts
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  // 1. Trigger modal when update has finished downloading in the background via official hook
  useEffect(() => {
    if (!Updates.isEnabled || Platform.OS === 'web' || !isUpdatePending || userDismissedRef.current) return;

    setModalIsPending(true);
    setShowUpdateModal(true);
  }, [isUpdatePending]);

  // 2. Trigger modal when a new update is detected on the server via official hook
  useEffect(() => {
    if (!Updates.isEnabled || Platform.OS === 'web' || !isUpdateAvailable || isUpdatePending || userDismissedRef.current) return;

    setModalIsPending(false);
    setShowUpdateModal(true);
  }, [isUpdateAvailable, isUpdatePending]);

  // 3. Proactively check for updates on startup, every 45s while active, and whenever app resumes
  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web' || !Updates.isEnabled) return;

    let isChecking = false;

    const performUpdateCheck = async () => {
      if (isChecking || userDismissedRef.current) return;
      isChecking = true;
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          logger.info('UPDATES', 'New update detected on server!');
          // Immediately show update modal on whichever page the student is currently viewing
          setShowUpdateModal(true);
          setModalIsPending(false);

          // Fetch update in background
          try {
            const fetchResult = await Updates.fetchUpdateAsync();
            if (fetchResult.isNew) {
              setModalIsPending(true);
            }
          } catch (fetchErr) {
            logger.warn('UPDATES', 'Background update prefetch failed', fetchErr);
          }
        }
      } catch (error: any) {
        if (error?.code !== 'ERR_NOT_SUPPORTED') {
          logger.warn('UPDATES', 'Update check notice', error?.message);
        }
      } finally {
        isChecking = false;
      }
    };

    // Run immediately on boot
    performUpdateCheck();

    // Continuously check every 45 seconds so update appears on any page without reloading
    const updateInterval = setInterval(() => {
      performUpdateCheck();
    }, 45000);

    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        performUpdateCheck();
      }
    });

    return () => {
      clearInterval(updateInterval);
      subscription.remove();
    };
  }, []);

  // Handle action when user confirms update in modal
  const handleConfirmUpdate = async () => {
    setIsApplyingUpdate(true);
    try {
      if (modalIsPending) {
        await Updates.reloadAsync();
      } else {
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      }
    } catch (error: any) {
      setIsApplyingUpdate(false);
      if (error?.code !== 'ERR_NOT_SUPPORTED') {
        logger.error('UPDATES', 'Failed to apply update', error);
        Alert.alert(
          'Update Notice',
          'Unable to complete automatic update. Please restart the app manually to apply changes.'
        );
      }
    }
  };

  const handleDismissUpdate = () => {
    userDismissedRef.current = true;
    setShowUpdateModal(false);
  };

  useEffect(() => {
    if (isLoading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inTabsGroup = segments[0] === '(tabs)';
    const inOperation = segments[0] === 'operation' || segments[0] === 'student-module';
    const inPayment = segments[0] === 'payment';
    const inHighlights =
      segments[0] === 'campus-highlights' ||
      segments[0] === 'notice-board' ||
      segments[0] === 'notice-detail' ||
      segments[0] === 'startup-factory' ||
      segments[0] === 'internship-attendance' ||
      segments[0] === 'clubs' ||
      segments[0] === 'club-detail' ||
      segments[0] === 'id-card';
    const inAllowed = inTabsGroup || inOperation || inPayment || inHighlights;

    if (!isAuthenticated && !inAuthGroup) {
      // Redirect unauthenticated user to login
      router.replace('/(auth)/login');
    } else if (isAuthenticated && (inAuthGroup || !inAllowed)) {
      // Redirect authenticated user to dashboard tabs
      router.replace('/(tabs)');
    }
  }, [isAuthenticated, isLoading, segments]);

  // Initialize mobile push notifications, live alerts, and response listeners
  useEffect(() => {
    if (!isAuthenticated || Platform.OS === 'web') return;

    void (async () => {
      await notificationService.activateAccount();
      if (!isExpoGo) await notificationService.registerForPushNotifications();
      await notificationService.checkForNewAlerts();
    })();

    // Check if notification permission modal should be prompted to user
    const timer = setTimeout(() => {
      notificationService.shouldShowPermissionModal().then((shouldShow) => {
        if (shouldShow) {
          setShowPermissionModal(true);
        }
      });
    }, 600);

    // Check for new circulars and events every 45 seconds while active
    const pollInterval = setInterval(() => {
      notificationService.checkForNewAlerts();
    }, 45000);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        notificationService.checkForNewAlerts();
        notificationService.shouldShowPermissionModal().then((shouldShow) => {
          if (shouldShow) {
            setShowPermissionModal(true);
          }
        });
      }
    });

    let responseSubscription: any = null;
    let receivedSubscription: any = null;

    try {
      if (Notifications?.addNotificationReceivedListener) {
        receivedSubscription = Notifications.addNotificationReceivedListener(() => {
          notificationService.getUnreadCount();
        });
      }
    } catch {}

    try {
      if (Notifications?.addNotificationResponseReceivedListener) {
        responseSubscription = Notifications.addNotificationResponseReceivedListener((response: any) => {
          try {
            const data = response?.notification?.request?.content?.data;
            let targetUrl = data?.url || '/(tabs)/announcements';
            if (targetUrl.includes('announcement') || targetUrl.includes('event')) {
              targetUrl = '/(tabs)/announcements';
            }
            router.push(targetUrl as any);
          } catch {
            router.push('/(tabs)/announcements' as any);
          }
        });
      }
    } catch (e) {
      logger.warn('NOTIFICATIONS', 'Notification listener not supported on current binary', e);
    }

    return () => {
      clearTimeout(timer);
      clearInterval(pollInterval);
      appStateSub.remove();
      receivedSubscription?.remove?.();
      responseSubscription?.remove?.();
    };
  }, [isAuthenticated, notificationAccountKey]);

  const handleAllowNotifications = async () => {
    setShowPermissionModal(false);
    await notificationService.markPermissionModalDismissed();
    await notificationService.requestPermissionWithPrompt();
  };

  const handleDismissPermissionModal = async () => {
    setShowPermissionModal(false);
    await notificationService.markPermissionModalDismissed();
  };

  const isAppReady = !isLoading && (fontsLoaded || Boolean(fontError));

  // The app strictly waits until the splash animation is completely finished before mounting navigation routes
  if (!splashAnimationDone) {
    return (
      <View style={{ flex: 1, backgroundColor: '#0B1E36' }}>
        <StatusBar style="light" />
        <AnimatedSplashScreen
          isAppReady={isAppReady}
          fontsReady={fontsLoaded || Boolean(fontError)}
          onFinish={() => setSplashAnimationDone(true)}
        />
      </View>
    );
  }

  // Mandatory Google Play Immediate Update gate: block app access until update completes
  if (playUpdateState.updateRequired) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: '#0B1E36',
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 28,
        }}
      >
        <StatusBar style="light" />
        {playUpdateState.isUpdating || playUpdateState.isChecking ? (
          <ActivityIndicator size="large" color="#5EEAD4" />
        ) : (
          <View style={{ width: '100%', maxWidth: 340, alignItems: 'center' }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: 20,
                fontWeight: '700',
                textAlign: 'center',
                marginBottom: 8,
              }}
            >
              Update Required
            </Text>
            <Text
              style={{
                color: '#CBD5E1',
                fontSize: 14,
                textAlign: 'center',
                lineHeight: 20,
                marginBottom: 22,
              }}
            >
              {playUpdateState.errorMessage ||
                'A newer version is required on Google Play to continue using the app.'}
            </Text>
            <TouchableOpacity
              onPress={() => playInAppUpdateService.retryImmediateUpdate()}
              activeOpacity={0.85}
              style={{
                backgroundColor: '#5EEAD4',
                paddingHorizontal: 24,
                paddingVertical: 14,
                borderRadius: 14,
                width: '100%',
                alignItems: 'center',
              }}
            >
              <Text style={{ color: '#0B1E36', fontSize: 15, fontWeight: '700' }}>
                Update Now
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  const segs = segments as string[];
  const isDashboardOrAuthRoute =
    segs.length === 0 ||
    segs[0] === 'index' ||
    segs[0] === '(auth)' ||
    (segs[0] === '(tabs)' && (!segs[1] || segs[1] === 'index'));

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="operation/[key]" options={{ headerShown: false }} />
        <Stack.Screen name="student-module/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="campus-highlights" options={{ headerShown: false }} />
        <Stack.Screen name="notice-board" options={{ headerShown: false }} />
        <Stack.Screen name="notice-detail" options={{ headerShown: false }} />
        <Stack.Screen name="startup-factory" options={{ headerShown: false }} />
        <Stack.Screen name="internship-attendance" options={{ headerShown: false }} />
        <Stack.Screen name="clubs" options={{ headerShown: false }} />
        <Stack.Screen name="club-detail" options={{ headerShown: false }} />
        <Stack.Screen name="id-card" options={{ headerShown: false }} />
        <Stack.Screen name="payment/webview" options={{ headerShown: false }} />
        <Stack.Screen name="payment/receipt" options={{ headerShown: false }} />
      </Stack>

      {isOffline && !isDashboardOrAuthRoute && (
        <OfflinePageScreen
          onRetry={retryNetwork}
          onGoHome={() => router.replace('/(tabs)' as any)}
        />
      )}

      {/* In-App Sliding Notification Banner */}
      <NotificationBanner key={notificationAccountKey} />

      {/* Push Notification Permission Setup Modal */}
      <NotificationPermissionModal
        visible={showPermissionModal}
        onAllow={handleAllowNotifications}
        onDismiss={handleDismissPermissionModal}
      />

      {/* Modern OTA In-App Update Modal */}
      <UpdateModal
        visible={showUpdateModal}
        isPending={modalIsPending}
        isApplying={isApplyingUpdate}
        onConfirm={handleConfirmUpdate}
        onDismiss={handleDismissUpdate}
      />

      {/* Global Minimal SweetAlert Popup Dialogs */}
      <SweetAlertContainer />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigation />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
