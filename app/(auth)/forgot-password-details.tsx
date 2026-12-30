import React, { useEffect, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Text,
  Platform,
  Image,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, CheckCircle2, User, Hash, Phone } from 'lucide-react-native';
import CustomButton from '../../src/components/CustomButton';
import authService, {
  ForgotPasswordRateLimitState,
  getForgotPasswordRateLimit,
  getReadableAuthErrorMessage,
  maskPhoneNumber,
  recordForgotPasswordRateLimit,
} from '../../src/services/authService';
import ForgotPasswordAttemptsBanner, {
  isForgotPasswordRateLimited,
} from '../../src/components/ForgotPasswordAttemptsBanner';
import SweetAlert from '../../src/components/SweetAlert';
import { FontFamily } from '../../src/theme/typography';

const STEPS = ['PIN number', 'Verify details', 'SMS sent'];

const formatResetResponseMessage = (
  baseMessage: string,
  attemptsRemaining?: number,
  retryAfterMs?: number,
  includeRetryAdvice = false
): string => {
  let msg = baseMessage.trim();
  if (
    typeof attemptsRemaining === 'number' &&
    Number.isInteger(attemptsRemaining) &&
    !/attempts?\s+left/i.test(msg)
  ) {
    msg += ` You have ${attemptsRemaining} ${attemptsRemaining === 1 ? 'attempt' : 'attempts'} left today.`;
  }
  if (includeRetryAdvice && typeof retryAfterMs === 'number' && retryAfterMs > 0) {
    msg +=
      attemptsRemaining === 0
        ? ' Please try again when your 24-hour limit resets.'
        : ' Please try again after one hour.';
  }
  return msg;
};

export default function ForgotPasswordDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    studentName?: string;
    pinNumber?: string;
    maskedPhone?: string;
  }>();

  const studentName = String(params.studentName || 'Student').trim();
  const pinNumber = String(params.pinNumber || '').trim();
  const rawMaskedPhone = String(params.maskedPhone || '').trim();
  const maskedPhone =
    !rawMaskedPhone || rawMaskedPhone === 'Not available'
      ? 'Not available'
      : maskPhoneNumber(rawMaskedPhone);

  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [rateLimit, setRateLimit] = useState<ForgotPasswordRateLimitState>(() =>
    getForgotPasswordRateLimit(pinNumber)
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const current = getForgotPasswordRateLimit(pinNumber);
    setRateLimit(current);
  }, [pinNumber]);

  useEffect(() => {
    const initialNow = Date.now();
    setNow(initialNow);
    const targetRetryUntil = rateLimit.retryUntil;
    if (!targetRetryUntil || targetRetryUntil <= initialNow) return;

    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= targetRetryUntil) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimit.retryUntil]);

  const sendDisabled = sending || isForgotPasswordRateLimited(rateLimit, now);
  const activeStep = sentMessage ? 2 : 1;

  const handleSendOtp = async () => {
    if (!pinNumber) {
      SweetAlert.warning('PIN Missing', 'PIN number is missing. Please verify your details again.');
      router.back();
      return;
    }

    if (isForgotPasswordRateLimited(rateLimit)) {
      return;
    }

    setSending(true);
    try {
      const res = await authService.forgotPassword(pinNumber);
      const updatedRateLimit = recordForgotPasswordRateLimit(pinNumber, res);
      setRateLimit(updatedRateLimit);

      if (res?.success === false) {
        const errMsg = formatResetResponseMessage(
          res.message || 'Failed to send OTP',
          res.attemptsRemaining
        );
        SweetAlert.error('Send Failed', errMsg);
        return;
      }

      const defaultSuccessMsg = `New password has been sent via SMS to your registered mobile number (${maskedPhone}).`;
      setSentMessage(
        formatResetResponseMessage(
          res?.message || defaultSuccessMsg,
          res?.attemptsRemaining,
          res?.retryAfterMs,
          true
        )
      );
    } catch (err: any) {
      const errData = err?.response?.data;
      const updatedRateLimit = recordForgotPasswordRateLimit(pinNumber, errData);
      setRateLimit(updatedRateLimit);

      const rawErrMsg = getReadableAuthErrorMessage(err, 'Failed to send OTP. Try again.');
      SweetAlert.error(
        'Send Failed',
        formatResetResponseMessage(rawErrMsg, errData?.attemptsRemaining)
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        {/* Dark Navy Hero Header */}
        <View
          style={[
            styles.heroHeader,
            { paddingTop: Math.max(insets.top, 16) + 8 },
          ]}
        >
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            activeOpacity={0.8}
            accessibilityLabel="Go back"
          >
            <ChevronLeft size={20} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.heroCenter}>
            <Image
              source={require('../../assets/campo-logo-white.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.heroTitle}>Reset your password</Text>
            <Text style={styles.heroSubtitle}>
              {sentMessage
                ? 'Check your registered mobile for the SMS.'
                : 'Confirm your details below, then tap Send OTP.'}
            </Text>
          </View>
        </View>

        {/* Rounded White Bottom Sheet */}
        <View
          style={[
            styles.sheetCard,
            { paddingBottom: Math.max(insets.bottom, 16) + 16 },
          ]}
        >
          {/* 3-Step Horizontal Progress Bar */}
          <View style={styles.progressRow}>
            {STEPS.map((label, idx) => {
              const isActiveOrDone = idx <= activeStep;
              return (
                <View key={label} style={styles.progressCol}>
                  <View
                    style={[
                      styles.progressBar,
                      isActiveOrDone
                        ? styles.progressBarActive
                        : styles.progressBarIdle,
                    ]}
                  />
                  <Text
                    style={[
                      styles.progressLabel,
                      isActiveOrDone && styles.progressLabelActive,
                    ]}
                    numberOfLines={1}
                  >
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>

          <Text style={styles.stepTitle}>
            {sentMessage ? 'Password sent' : 'Confirm your account'}
          </Text>

          {!sentMessage && <ForgotPasswordAttemptsBanner rateLimit={rateLimit} />}

          <View style={styles.detailsCard}>
            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <View style={styles.rowIconBox}>
                  <User size={14} color="#0D9488" />
                </View>
                <Text style={styles.detailLabel}>Name</Text>
              </View>
              <Text style={styles.detailValue} numberOfLines={2}>
                {studentName}
              </Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <View style={styles.rowIconBox}>
                  <Hash size={14} color="#0D9488" />
                </View>
                <Text style={styles.detailLabel}>PIN Number</Text>
              </View>
              <Text style={[styles.detailValue, styles.monoValue]}>
                {pinNumber || 'Not available'}
              </Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.detailRow}>
              <View style={styles.detailLabelGroup}>
                <View style={styles.rowIconBox}>
                  <Phone size={14} color="#0D9488" />
                </View>
                <Text style={styles.detailLabel}>Phone Number</Text>
              </View>
              <Text style={[styles.phoneValue, styles.monoValue]}>{maskedPhone}</Text>
            </View>
          </View>

          {sentMessage ? (
            <View style={styles.successBox}>
              <View style={styles.successHeader}>
                <CheckCircle2 size={20} color="#0F766E" />
                <Text style={styles.successTitle}>Password Sent</Text>
              </View>
              <Text style={styles.successText}>{sentMessage}</Text>
              <CustomButton
                title="Return to Login"
                onPress={() => router.replace('/(auth)/login')}
                style={styles.returnBtn}
                textStyle={styles.primaryBtnText}
              />
            </View>
          ) : (
            <View style={styles.buttonRow}>
              <CustomButton
                title="Back"
                variant="outline"
                onPress={() => router.back()}
                disabled={sending}
                style={styles.backActionBtn}
              />
              <CustomButton
                title="Reset Password"
                onPress={handleSendOtp}
                isLoading={sending}
                disabled={sendDisabled}
                style={styles.sendActionBtn}
                textStyle={styles.primaryBtnText}
              />
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0B1E36',
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroHeader: {
    backgroundColor: '#0B1E36',
    paddingHorizontal: 22,
    paddingBottom: 28,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  heroCenter: {
    alignItems: 'center',
  },
  logo: {
    width: 196,
    height: 58,
    marginBottom: 14,
  },
  heroTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 25,
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  heroSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#CBD5E1',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 19,
    maxWidth: 300,
  },
  sheetCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    paddingHorizontal: 24,
    paddingTop: 22,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 26,
  },
  progressCol: {
    flex: 1,
    gap: 6,
  },
  progressBar: {
    height: 3.5,
    borderRadius: 99,
  },
  progressBarActive: {
    backgroundColor: '#13B9A7',
  },
  progressBarIdle: {
    backgroundColor: '#E2E8F0',
  },
  progressLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
  },
  progressLabelActive: {
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  stepTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 20,
    color: '#0B1E36',
    marginBottom: 18,
    letterSpacing: -0.2,
  },
  detailsCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    gap: 12,
  },
  detailLabelGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  rowIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: '#E6FBF6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: '#64748B',
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#0B1E36',
  },
  phoneValue: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#0B1E36',
    letterSpacing: 0.6,
  },
  monoValue: {
    fontFamily: monoFont,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 22,
  },
  backActionBtn: {
    flex: 1,
    borderRadius: 28,
    height: 52,
    borderColor: '#0B1E36',
  },
  sendActionBtn: {
    flex: 2,
    borderRadius: 28,
    height: 52,
    backgroundColor: '#0B1E36',
  },
  returnBtn: {
    marginTop: 16,
    borderRadius: 28,
    height: 52,
    backgroundColor: '#0B1E36',
  },
  primaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  successBox: {
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 20,
    padding: 18,
    marginTop: 18,
  },
  successHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  successTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#0F766E',
  },
  successText: {
    fontFamily: FontFamily.regular,
    fontSize: 13.5,
    color: '#115E59',
    lineHeight: 20,
  },
});
