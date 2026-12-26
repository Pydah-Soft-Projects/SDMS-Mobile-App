import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Alert,
  TouchableOpacity,
  BackHandler,
  Platform,
  Text,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import { ShieldCheck, X, RefreshCw, Lock, AlertTriangle } from 'lucide-react-native';
import feeService from '../../src/services/feeService';
import { resolveHostForMobile } from '../../src/config/env';
import logger from '../../src/utils/logger';

// Type adapter for React 19 compatibility with react-native-webview
const RNCWebView = WebView as unknown as React.ComponentType<any>;

// Injected JavaScript bridge to communicate PPG/SDK events to React Native WebView
const injectedBridgeScript = `
  (function() {
    // Listen for postMessage from PPG hosted checkout page
    window.addEventListener('message', function(event) {
      if (window.ReactNativeWebView && event.data) {
        window.ReactNativeWebView.postMessage(
          typeof event.data === 'string' ? event.data : JSON.stringify(event.data)
        );
      }
    });

    // In case checkout page calls window.parent.postMessage when window.parent === window
    if (window.parent === window) {
      var origPost = window.postMessage;
      window.postMessage = function(data, targetOrigin) {
        if (window.ReactNativeWebView && data) {
          window.ReactNativeWebView.postMessage(
            typeof data === 'string' ? data : JSON.stringify(data)
          );
        }
        return origPost.apply(window, arguments);
      };
    }
  })();
  true;
`;

export default function PaymentWebViewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    checkoutUrl?: string;
    paymentId?: string;
    amount?: string;
    title?: string;
    studentYear?: string;
    studentId?: string;
    paymentPurpose?: string;
  }>();

  const checkoutUrl = params.checkoutUrl ? decodeURIComponent(params.checkoutUrl) : '';
  const initialPaymentId = params.paymentId || '';
  const amountStr = params.amount || '0';
  const feeTitle = params.title || 'Fee Payment';
  const studentYear = params.studentYear || '';
  const paymentPurpose = params.paymentPurpose || '';

  // Resolve localhost/127.0.0.1 to LAN IP for local testing on physical devices/emulators
  const resolvedCheckoutUrl = useMemo(() => {
    return resolveHostForMobile(checkoutUrl);
  }, [checkoutUrl]);

  const webViewRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const isCompletedRef = useRef(false);

  // Format currency
  const formatAmount = (amt: any) => {
    const val = Number(amt) || 0;
    return new Intl.NumberFormat('en-IN').format(val);
  };

  // Exit Confirmation
  const confirmExit = useCallback(() => {
    if (isCompletedRef.current) {
      router.back();
      return;
    }

    Alert.alert(
      'Cancel Payment?',
      'Are you sure you want to cancel this transaction? If you have already authorized the payment in your UPI app, please wait a moment.',
      [
        { text: 'Continue Payment', style: 'cancel' },
        {
          text: 'Cancel Transaction',
          style: 'destructive',
          onPress: () => router.back(),
        },
      ]
    );
  }, [router]);

  // Hardware back button handler on Android
  useEffect(() => {
    const onBackPress = () => {
      confirmExit();
      return true;
    };

    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, [confirmExit]);

  // Handle successful payment
  const handlePaymentSuccess = useCallback(
    async (resolvedPaymentId: string) => {
      if (isCompletedRef.current) return;
      isCompletedRef.current = true;
      setIsVerifying(true);

      logger.info('PAYMENT_WEBVIEW', `Payment succeeded at gateway. Verifying ID: ${resolvedPaymentId}`);

      try {
        const confirmResult = await feeService.confirmPayment(resolvedPaymentId, paymentPurpose || undefined);
        logger.info('PAYMENT_WEBVIEW', 'Payment confirmation response', confirmResult);

        const receiptNumber =
          confirmResult?.receiptNumber ||
          confirmResult?.transaction?.receiptNumber ||
          `RCPT-${resolvedPaymentId.slice(-6).toUpperCase()}`;

        router.replace({
          pathname: '/payment/receipt',
          params: {
            paymentId: resolvedPaymentId,
            receiptNumber,
            amount: amountStr,
            title: feeTitle,
            studentYear,
            status: 'SUCCESS',
            date: confirmResult?.transaction?.paymentDate || new Date().toISOString(),
          },
        });
      } catch (err: any) {
        logger.error('PAYMENT_WEBVIEW', 'Confirmation API error', err?.message);
        // Even if local confirm API failed or timed out, payment succeeded at PPG
        router.replace({
          pathname: '/payment/receipt',
          params: {
            paymentId: resolvedPaymentId,
            receiptNumber: `PENDING-${resolvedPaymentId.slice(-6).toUpperCase()}`,
            amount: amountStr,
            title: feeTitle,
            studentYear,
            status: 'PENDING_VERIFICATION',
            date: new Date().toISOString(),
          },
        });
      } finally {
        setIsVerifying(false);
      }
    },
    [amountStr, feeTitle, studentYear, paymentPurpose, router]
  );

  // Handle failed payment
  const handlePaymentFailure = useCallback(
    (reason?: string) => {
      if (isCompletedRef.current) return;
      isCompletedRef.current = true;

      Alert.alert(
        'Payment Incomplete',
        reason || 'The transaction was cancelled or declined at the payment gateway.',
        [
          {
            text: 'Retry',
            onPress: () => {
              isCompletedRef.current = false;
              setLoadError(null);
              webViewRef.current?.reload();
            },
          },
          {
            text: 'Return to Fees',
            style: 'cancel',
            onPress: () => router.back(),
          },
        ]
      );
    },
    [router]
  );

  // Check URL query parameters for completion redirects
  const checkPaymentStatusInUrl = useCallback(
    (url: string) => {
      if (!url) return false;
      const lowerUrl = url.toLowerCase();

      // Extract paymentId if present in query params
      let resolvedPaymentId = initialPaymentId;
      const match = url.match(/[?&](?:paymentId|payment_id)=([^&#]+)/i);
      if (match && match[1]) {
        resolvedPaymentId = decodeURIComponent(match[1]);
      }

      if (
        lowerUrl.includes('status=succeeded') ||
        lowerUrl.includes('status=success') ||
        lowerUrl.includes('payment_status=paid')
      ) {
        handlePaymentSuccess(resolvedPaymentId);
        return true;
      }

      if (
        lowerUrl.includes('status=failed') ||
        lowerUrl.includes('status=cancelled') ||
        lowerUrl.includes('payment_status=failed')
      ) {
        handlePaymentFailure();
        return true;
      }

      return false;
    },
    [initialPaymentId, handlePaymentSuccess, handlePaymentFailure]
  );

  // Handle messages posted from inside the WebView / PPG Checkout page
  const handleMessage = useCallback(
    (event: any) => {
      try {
        const rawData = event?.nativeEvent?.data;
        if (!rawData) return;
        const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
        logger.info('PAYMENT_WEBVIEW', 'Message received from WebView:', data);

        if (data?.type === 'PPG_PAYMENT_SUCCESS') {
          const pId = data.paymentId || initialPaymentId;
          handlePaymentSuccess(pId);
        } else if (data?.type === 'PPG_PAYMENT_FAILED') {
          handlePaymentFailure(data.error || 'Payment failed');
        } else if (data?.type === 'PPG_MODAL_CLOSE') {
          confirmExit();
        }
      } catch {
        // Non-JSON message from other scripts, ignore
      }
    },
    [initialPaymentId, handlePaymentSuccess, handlePaymentFailure, confirmExit]
  );

  // Handle UPI and custom app schemes
  const handleCustomScheme = async (url: string) => {
    try {
      let targetUrl = url;
      // Handle Android intent URLs containing UPI links
      if (url.startsWith('intent://')) {
        const schemeMatch = url.match(/scheme=([^;]+)/i);
        if (schemeMatch && schemeMatch[1] === 'upi') {
          const bodyMatch = url.match(/^intent:\/\/([^#]+)/i);
          if (bodyMatch) {
            targetUrl = `upi://${bodyMatch[1]}`;
          }
        }
      }

      logger.info('PAYMENT_WEBVIEW', `Opening native UPI app intent: ${targetUrl.slice(0, 40)}...`);

      const supported = await Linking.canOpenURL(targetUrl).catch(() => false);
      if (supported) {
        await Linking.openURL(targetUrl);
      } else {
        // Fallback: try opening URL directly (Android allows implicit UPI dispatch)
        await Linking.openURL(targetUrl).catch(() => {
          Alert.alert(
            'App Not Found',
            'No supported UPI app (such as PhonePe, Google Pay, or Paytm) was found on your device.'
          );
        });
      }
    } catch (err: any) {
      logger.warn('PAYMENT_WEBVIEW', 'Error handling custom scheme', err?.message);
      Alert.alert(
        'Payment App Error',
        'Could not open payment app. Please choose another payment method.'
      );
    }
  };

  const isUpiScheme = (url: string) => {
    const lower = url.toLowerCase();
    return (
      lower.startsWith('upi://') ||
      lower.startsWith('phonepe://') ||
      lower.startsWith('gpay://') ||
      lower.startsWith('paytmmp://') ||
      lower.startsWith('credpay://') ||
      lower.startsWith('bhim://') ||
      lower.startsWith('tez://') ||
      lower.startsWith('intent://')
    );
  };

  const handleShouldStartLoad = (event: { url: string }) => {
    const { url } = event;

    // 1. Intercept payment result URLs
    if (checkPaymentStatusInUrl(url)) {
      return false;
    }

    // 2. Intercept UPI intent protocols
    if (isUpiScheme(url)) {
      handleCustomScheme(url);
      return false; // Prevent WebView from trying to render custom protocol as webpage
    }

    return true;
  };

  const handleNavigationStateChange = (navState: { url: string; loading: boolean }) => {
    const { url, loading: navLoading } = navState;
    if (!navLoading) {
      setLoading(false);
    }
    checkPaymentStatusInUrl(url);
  };

  if (!resolvedCheckoutUrl) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <AlertTriangle size={48} color="#EF4444" />
        <Text style={styles.errorTitle}>Invalid Payment Session</Text>
        <Text style={styles.errorDesc}>
          Payment URL was not provided or has expired. Please initiate payment again from the fees screen.
        </Text>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backBtnText}>Return to Fees</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {/* Checkout Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.securityBadge}>
            <Lock size={13} color="#059669" />
            <Text style={styles.securityText}>256-bit Secure Gateway</Text>
          </View>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {feeTitle}
          </Text>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.amountBadge}>
            <Text style={styles.amountBadgeText}>₹{formatAmount(amountStr)}</Text>
          </View>

          <TouchableOpacity
            style={styles.closeBtn}
            onPress={confirmExit}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <X size={20} color="#475569" />
          </TouchableOpacity>
        </View>
      </View>

      {/* PPG Hosted Checkout WebView */}
      <View style={styles.webViewContainer}>
        {loadError ? (
          <View style={styles.errorContainer}>
            <AlertTriangle size={44} color="#EF4444" />
            <Text style={styles.errorTitle}>Unable to Load Payment</Text>
            <Text style={styles.errorDesc}>
              {loadError}. Ensure your device has an active internet connection and can reach the gateway server.
            </Text>
            <View style={styles.errorBtnRow}>
              <TouchableOpacity
                style={styles.retryBtn}
                onPress={() => {
                  setLoadError(null);
                  webViewRef.current?.reload();
                }}
              >
                <RefreshCw size={16} color="#FFFFFF" />
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => router.back()}>
                <Text style={styles.cancelBtnText}>Back to Fees</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <RNCWebView
            ref={webViewRef}
            source={{ uri: resolvedCheckoutUrl }}
            javaScriptEnabled={true}
            domStorageEnabled={true}
            startInLoadingState={true}
            allowsInlineMediaPlayback={true}
            mixedContentMode="always"
            injectedJavaScript={injectedBridgeScript}
            onMessage={handleMessage}
            originWhitelist={[
              'https://*',
              'http://*',
              'upi://*',
              'phonepe://*',
              'gpay://*',
              'paytmmp://*',
              'credpay://*',
              'bhim://*',
              'tez://*',
              'intent://*',
            ]}
            onShouldStartLoadWithRequest={handleShouldStartLoad}
            onNavigationStateChange={handleNavigationStateChange}
            onLoadStart={() => {
              setLoading(true);
              setLoadError(null);
            }}
            onLoadEnd={() => setLoading(false)}
            onError={(syntheticEvent: any) => {
              const { nativeEvent } = syntheticEvent;
              logger.warn('PAYMENT_WEBVIEW', 'WebView loading error', nativeEvent);
              setLoading(false);
              setLoadError(nativeEvent?.description || 'Failed to connect to payment gateway');
            }}
            renderLoading={() => (
              <View style={styles.loaderOverlay}>
                <ActivityIndicator size="large" color="#1E3A8A" />
                <Text style={styles.loadingText}>Connecting to Pydah Payment Gateway...</Text>
              </View>
            )}
          />
        )}

        {/* Verification Overlay */}
        {isVerifying && (
          <View style={styles.verifyingOverlay}>
            <View style={styles.verifyingCard}>
              <ActivityIndicator size="large" color="#059669" />
              <Text style={styles.verifyingTitle}>Verifying Payment</Text>
              <Text style={styles.verifyingDesc}>
                Recording transaction and allocating official fee receipt in SDMS...
              </Text>
            </View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  headerLeft: {
    flex: 1,
    marginRight: 10,
  },
  securityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 2,
  },
  securityText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  amountBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  amountBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  webViewContainer: {
    flex: 1,
    position: 'relative',
  },
  loaderOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  verifyingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  verifyingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    width: '100%',
    maxWidth: 320,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
  },
  verifyingTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  verifyingDesc: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
    gap: 14,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#EF4444',
  },
  errorDesc: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  backBtn: {
    marginTop: 10,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  backBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  errorBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  cancelBtn: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 10,
  },
  cancelBtnText: {
    color: '#475569',
    fontWeight: '600',
    fontSize: 14,
  },
});
