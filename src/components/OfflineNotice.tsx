import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RefreshCw, WifiOff, Home } from 'lucide-react-native';
import { FontFamily } from '../theme/typography';

interface OfflineDashboardBannerProps {
  isOffline: boolean;
  onRetry: () => Promise<boolean> | void;
}

export const OfflineDashboardBanner: React.FC<OfflineDashboardBannerProps> = ({
  isOffline,
  onRetry,
}) => {
  const [checking, setChecking] = useState(false);

  if (!isOffline) return null;

  const handleRetry = async () => {
    setChecking(true);
    try {
      await onRetry();
    } finally {
      setChecking(false);
    }
  };

  return (
    <View style={styles.banner}>
      <View style={styles.bannerLeft}>
        <View style={styles.bannerIconBox}>
          <WifiOff size={15} color="#DC2626" />
        </View>
        <Text style={styles.bannerText} numberOfLines={2}>
          No internet connection. Connect to Wi-Fi or mobile data to load updates.
        </Text>
      </View>
      <TouchableOpacity
        style={styles.bannerRetryBtn}
        onPress={handleRetry}
        disabled={checking}
        activeOpacity={0.8}
      >
        {checking ? (
          <ActivityIndicator size="small" color="#DC2626" />
        ) : (
          <>
            <RefreshCw size={12} color="#DC2626" />
            <Text style={styles.bannerRetryText}>Retry</Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
};

interface OfflinePageScreenProps {
  onRetry: () => Promise<boolean> | void;
  onGoHome?: () => void;
}

export const OfflinePageScreen: React.FC<OfflinePageScreenProps> = ({
  onRetry,
  onGoHome,
}) => {
  const [checking, setChecking] = useState(false);

  const handleRetry = async () => {
    setChecking(true);
    try {
      await onRetry();
    } finally {
      setChecking(false);
    }
  };

  return (
    <View style={styles.pageOverlay}>
      <View style={styles.pageCard}>
        <View style={styles.pageIconCircle}>
          <WifiOff size={34} color="#DC2626" />
        </View>
        <Text style={styles.pageTitle}>Internet Not Connected</Text>
        <Text style={styles.pageSub}>
          You are not connected to the internet. Please turn on Wi-Fi or mobile data and try again.
        </Text>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={handleRetry}
          disabled={checking}
          activeOpacity={0.85}
        >
          {checking ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <RefreshCw size={15} color="#FFFFFF" />
          )}
          <Text style={styles.primaryBtnText}>
            {checking ? 'Checking...' : 'Retry Connection'}
          </Text>
        </TouchableOpacity>

        {onGoHome && (
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={onGoHome}
            activeOpacity={0.8}
          >
            <Home size={15} color="#334155" />
            <Text style={styles.secondaryBtnText}>Back to Dashboard</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  bannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bannerIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bannerText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FontFamily.semiBold,
    color: '#991B1B',
    lineHeight: 16,
  },
  bannerRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  bannerRetryText: {
    fontSize: 11.5,
    fontFamily: FontFamily.bold,
    color: '#DC2626',
  },
  pageOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    zIndex: 999,
  },
  pageCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
  },
  pageIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 19,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    textAlign: 'center',
  },
  pageSub: {
    fontSize: 13.5,
    fontFamily: FontFamily.regular,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 20,
  },
  primaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1E3A8A',
    borderRadius: 12,
    paddingVertical: 13,
    marginBottom: 10,
  },
  primaryBtnText: {
    fontSize: 14,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 12,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
    color: '#334155',
  },
});
