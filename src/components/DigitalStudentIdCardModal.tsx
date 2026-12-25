import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { RefreshCw, X } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { STATIC_BASE_URL } from '../config/env';
import AppText from './AppText';
import { FontFamily } from '../theme/typography';

const RNWebView = WebView as any;

interface DigitalStudentIdCardModalProps {
  visible: boolean;
  onClose: () => void;
  student: any;
  getStudentData?: (key: string, fallback?: string) => string;
}

const HIDE_WEB_CHROME_JS = `
  (function() {
    try {
      var style = document.createElement('style');
      style.id = 'campo-mobile-id-card-style';
      style.innerHTML = [
        'aside, nav, header, footer { display: none !important; }',
        'main, #root, body, html { background: #F4F7FB !important; margin: 0 !important; padding: 0 !important; }',
        '.print\\\\:hidden { display: none !important; }',
        'button { display: none !important; }'
      ].join(' ');
      if (!document.getElementById('campo-mobile-id-card-style')) {
        (document.head || document.documentElement).appendChild(style);
      }
    } catch (e) {}
  })();
  true;
`;

export default function DigitalStudentIdCardModal({
  visible,
  onClose,
  student,
}: DigitalStudentIdCardModalProps) {
  const insets = useSafeAreaInsets();
  const { token, user } = useAuth();
  const webViewRef = useRef<WebView | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const webCardUrl = useMemo(() => {
    const base = String(STATIC_BASE_URL || 'https://sdms.pydah.edu.in').replace(/\/+$/, '');
    return `${base}/student/id-card`;
  }, []);

  const authSeedScript = useMemo(() => {
    const safeToken = JSON.stringify(token || '');
    const safeUser = JSON.stringify(user || student || {});
    return `
      (function() {
        try {
          if (${safeToken}) {
            localStorage.setItem('token', ${safeToken});
            localStorage.setItem('user', JSON.stringify(${safeUser}));
            localStorage.setItem('userType', 'student');
            localStorage.removeItem('isSSO');
          }
        } catch (e) {}
      })();
      true;
    `;
  }, [token, user, student]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        {/* Header */}
        <View style={styles.header}>
          <AppText style={styles.headerTitle}>Digital ID Card</AppText>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconBtn}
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
            <TouchableOpacity
              style={styles.iconBtn}
              onPress={onClose}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Close ID card"
            >
              <X size={20} color="#0B1E36" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Live Web ID Card */}
        <View style={styles.webContainer}>
          {visible && (
            <RNWebView
              key={reloadKey}
              ref={webViewRef}
              source={{ uri: webCardUrl }}
              style={styles.webView}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              cacheEnabled={false}
              injectedJavaScriptBeforeContentLoaded={authSeedScript}
              injectedJavaScript={HIDE_WEB_CHROME_JS}
              onLoadStart={() => setLoading(true)}
              onLoadEnd={() => {
                setLoading(false);
                webViewRef.current?.injectJavaScript(HIDE_WEB_CHROME_JS);
              }}
              onError={() => setLoading(false)}
            />
          )}

          {loading && (
            <View style={styles.loadingOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color="#0B1E36" />
              <AppText style={styles.loadingText}>Loading ID card…</AppText>
            </View>
          )}
        </View>
      </View>
    </Modal>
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
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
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
