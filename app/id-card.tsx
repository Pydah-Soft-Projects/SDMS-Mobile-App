import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import { ChevronLeft, RefreshCw } from 'lucide-react-native';
import { useAuth } from '../src/context/AuthContext';
import { STATIC_BASE_URL } from '../src/config/env';
import { FontFamily } from '../src/theme/typography';

const RNWebView = WebView as any;

const ISOLATE_ID_CARD_JS = `
  (function() {
    try {
      var style = document.getElementById('campo-mobile-id-card-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'campo-mobile-id-card-style';
        style.innerHTML = [
          'aside, nav, header, footer, .print\\\\:hidden { display: none !important; }',
          '[role="dialog"], [aria-modal="true"], .swal2-container, [data-hot-toast], .fixed.inset-0, div[style*="z-index: 50"], div[style*="z-index: 999"] { display: none !important; }',
          'html, body { background: #F4F7FB !important; margin: 0 !important; padding: 0 !important; overflow-x: hidden !important; }',
          '.campo-card-stage { display: flex; flex-direction: column; align-items: center; gap: 20px; padding: 16px 12px 32px; background: #F4F7FB; min-height: 100vh; box-sizing: border-box; }',
          '.campo-card-stage .id-card-print-front, .campo-card-stage .id-card-print-back { box-shadow: 0 12px 28px rgba(11,30,54,0.14) !important; border-radius: 16px !important; margin: 0 auto !important; }'
        ].join(' ');
        (document.head || document.documentElement).appendChild(style);
      }

      var tries = 0;
      function isolateCards() {
        var front = document.querySelector('.id-card-print-front');
        var back = document.querySelector('.id-card-print-back');
        if (front || back) {
          if (document.getElementById('campo-card-stage')) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cards_ready' }));
            }
            return;
          }
          var stage = document.createElement('div');
          stage.id = 'campo-card-stage';
          stage.className = 'campo-card-stage';
          if (front) stage.appendChild(front.cloneNode(true));
          if (back) stage.appendChild(back.cloneNode(true));
          document.body.innerHTML = '';
          document.body.appendChild(stage);
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cards_ready' }));
          }
          return;
        }
        tries += 1;
        if (tries < 40) {
          setTimeout(isolateCards, 200);
        } else if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'cards_ready' }));
        }
      }
      isolateCards();
    } catch (e) {}
  })();
  true;
`;

export default function IdCardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user } = useAuth();
  const webViewRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // Safety timeout so loading spinner can never stay stuck forever
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setLoading(false), 9000);
    return () => clearTimeout(t);
  }, [loading, reloadKey]);

  const webCardUrl = useMemo(() => {
    const base = String(STATIC_BASE_URL || 'https://sdms.pydah.edu.in').replace(/\/+$/, '');
    return `${base}/student/id-card`;
  }, []);

  const authSeedScript = useMemo(() => {
    const safeToken = JSON.stringify(token || '');
    const userJsonString = JSON.stringify(JSON.stringify(user || {}));
    return `
      (function() {
        try {
          window.alert = function() {};
          window.confirm = function() { return false; };
          window.prompt = function() { return null; };
          if (${safeToken}) {
            localStorage.setItem('token', ${safeToken});
            localStorage.setItem('user', ${userJsonString});
            localStorage.setItem('userType', 'student');
            localStorage.removeItem('isSSO');
          }
        } catch (e) {}
      })();
      true;
    `;
  }, [token, user]);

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
        <Text style={styles.headerTitle}>Digital ID Card</Text>
        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={() => {
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Refresh ID card"
        >
          <RefreshCw size={18} color="#0B1E36" />
        </TouchableOpacity>
      </View>

      {/* Live Web ID Card */}
      <View style={styles.webContainer}>
        <RNWebView
          key={reloadKey}
          ref={webViewRef}
          source={{ uri: webCardUrl }}
          style={[styles.webView, loading && { opacity: 0 }]}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          cacheEnabled={false}
          injectedJavaScriptBeforeContentLoaded={authSeedScript}
          injectedJavaScript={ISOLATE_ID_CARD_JS}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => {
            webViewRef.current?.injectJavaScript(ISOLATE_ID_CARD_JS);
          }}
          onMessage={(event: any) => {
            try {
              const payload = JSON.parse(event?.nativeEvent?.data || '{}');
              if (payload.type === 'cards_ready') {
                setLoading(false);
              }
            } catch {}
          }}
          onError={(e: any) => {
            console.warn('ID card WebView error:', e?.nativeEvent);
            setLoading(false);
          }}
        />

        {loading && (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="large" color="#0B1E36" />
            <Text style={styles.loadingText}>Loading ID card…</Text>
          </View>
        )}
      </View>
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
    paddingBottom: 12,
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
    flex: 1,
    fontSize: 22,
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
  webContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#F4F7FB',
  },
  webView: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F4F7FB',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    fontFamily: FontFamily.medium,
    color: '#475569',
  },
});
