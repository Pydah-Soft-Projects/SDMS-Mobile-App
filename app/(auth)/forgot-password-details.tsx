import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Text, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, KeyRound, CheckCircle2 } from 'lucide-react-native';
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
    <ScrollView
      contentContainerStyle={[
        styles.container,
        { paddingTop: Math.max(insets.top + 12, 48), paddingBottom: Math.max(insets.bottom + 24, 40) },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
        <ArrowLeft size={24} color="#1E3A8A" />
      </TouchableOpacity>

      <View style={styles.header}>
        <View style={styles.iconCircle}>
          <KeyRound size={32} color="#1E3A8A" />
        </View>
        <Text style={styles.title}>Reset Password</Text>
        <Text style={styles.subtitle}>
          Confirm your details below, then click Send OTP to receive your new password via SMS.
        </Text>
      </View>

      {!sentMessage && <ForgotPasswordAttemptsBanner rateLimit={rateLimit} />}

      <View style={styles.detailsCard}>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Name</Text>
          <Text style={styles.detailValue} numberOfLines={2}>
            {studentName}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>PIN Number</Text>
          <Text style={[styles.detailValue, styles.monoValue]}>{pinNumber || 'Not available'}</Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Phone Number</Text>
          <Text style={[styles.phoneValue, styles.monoValue]}>{maskedPhone}</Text>
        </View>
      </View>

      {sentMessage ? (
        <View style={styles.successBox}>
          <View style={styles.successHeader}>
            <CheckCircle2 size={20} color="#15803D" />
            <Text style={styles.successTitle}>OTP Sent</Text>
          </View>
          <Text style={styles.successText}>{sentMessage}</Text>
          <CustomButton
            title="Return to Login"
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: 18 }}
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
            title="Send OTP"
            onPress={handleSendOtp}
            isLoading={sending}
            disabled={sendDisabled}
            style={styles.sendActionBtn}
          />
        </View>
      )}
    </ScrollView>
  );
}

const monoFont = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    backgroundColor: '#FFFFFF',
  },
  backBtn: {
    padding: 8,
    marginBottom: 20,
    alignSelf: 'flex-start',
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  detailsCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    gap: 12,
  },
  detailLabel: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '700',
  },
  phoneValue: {
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '700',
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
  },
  sendActionBtn: {
    flex: 2,
  },
  successBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 12,
    padding: 20,
    marginTop: 20,
  },
  successHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#15803D',
  },
  successText: {
    fontSize: 14,
    color: '#166534',
    lineHeight: 22,
  },
});
