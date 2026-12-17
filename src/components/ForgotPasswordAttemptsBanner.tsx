import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ForgotPasswordRateLimitState } from '../services/authService';

interface ForgotPasswordAttemptsBannerProps {
  rateLimit: ForgotPasswordRateLimitState;
}

/**
 * Displays remaining daily forgot-password attempts and cooldown wait time for a PIN,
 * matching the SDMS web portal Reset Password modal behavior.
 */
export const ForgotPasswordAttemptsBanner: React.FC<ForgotPasswordAttemptsBannerProps> = ({
  rateLimit,
}) => {
  const { attemptsRemaining, retryUntil } = rateLimit;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const initialNow = Date.now();
    setNow(initialNow);
    if (!retryUntil || retryUntil <= initialNow) return;

    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryUntil) {
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);

  if (attemptsRemaining === null || !Number.isInteger(attemptsRemaining)) {
    return null;
  }

  const isCooldownActive = Boolean(retryUntil && now < retryUntil);
  const minutesLeft = isCooldownActive && retryUntil ? Math.ceil((retryUntil - now) / 60000) : 0;

  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <Text style={styles.statusText}>
        You have {attemptsRemaining} forgot password{' '}
        {attemptsRemaining === 1 ? 'attempt' : 'attempts'} left today.
      </Text>
      {isCooldownActive && (
        <Text style={styles.dangerText}>
          Try again in {minutesLeft} minute(s).
        </Text>
      )}
      {attemptsRemaining === 0 && (
        <Text style={styles.dangerText}>
          The daily limit has been reached. Try again when your 24-hour limit resets.
        </Text>
      )}
    </View>
  );
};

export const isForgotPasswordRateLimited = (
  rateLimit: ForgotPasswordRateLimitState,
  now = Date.now()
): boolean => {
  if (rateLimit.attemptsRemaining === 0) return true;
  if (rateLimit.retryUntil !== null && now < rateLimit.retryUntil) return true;
  return false;
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  statusText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
    lineHeight: 18,
  },
  dangerText: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '600',
    marginTop: 4,
    lineHeight: 18,
  },
});

export default ForgotPasswordAttemptsBanner;
