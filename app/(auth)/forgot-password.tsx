import React, { useCallback, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Text,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Image,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, Hash } from 'lucide-react-native';
import CustomInput from '../../src/components/CustomInput';
import CustomButton from '../../src/components/CustomButton';
import authService, {
  ForgotPasswordRateLimitState,
  getForgotPasswordRateLimit,
  getReadableAuthErrorMessage,
} from '../../src/services/authService';
import ForgotPasswordAttemptsBanner from '../../src/components/ForgotPasswordAttemptsBanner';
import SweetAlert from '../../src/components/SweetAlert';
import { FontFamily } from '../../src/theme/typography';

const STEPS = ['PIN number', 'Verify details', 'SMS sent'];

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [pinNumber, setPinNumber] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [rateLimit, setRateLimit] = useState<ForgotPasswordRateLimitState>({
    attemptsRemaining: null,
    retryUntil: null,
  });

  useFocusEffect(
    useCallback(() => {
      setRateLimit(getForgotPasswordRateLimit(pinNumber));
    }, [pinNumber])
  );

  const handleContinue = async () => {
    Keyboard.dismiss();
    const cleaned = pinNumber.trim();
    if (!cleaned) {
      setFieldError('Please enter your PIN number.');
      SweetAlert.warning('PIN Required', 'Please enter your PIN number.');
      return;
    }

    setFieldError(undefined);
    setLoading(true);
    try {
      const details = await authService.verifyForgotPasswordDetails(cleaned);
      router.push({
        pathname: '/(auth)/forgot-password-details',
        params: {
          studentName: details.studentName,
          pinNumber: details.pinNumber,
          maskedPhone: details.maskedPhone,
        },
      });
    } catch (err: any) {
      SweetAlert.error(
        'Verification Failed',
        getReadableAuthErrorMessage(err, 'No student found with this PIN number')
      );
    } finally {
      setLoading(false);
    }
  };

  const activeStep = 0;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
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
                We&apos;ll send your new password to your registered mobile.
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

            <Text style={styles.stepTitle}>Enter your PIN number</Text>

            <ForgotPasswordAttemptsBanner rateLimit={rateLimit} />

            <CustomInput
              label="PIN number"
              placeholder="e.g. 24A31A0512"
              value={pinNumber}
              onChangeText={(text) => {
                setPinNumber(text);
                setRateLimit(getForgotPasswordRateLimit(text));
                if (fieldError) setFieldError(undefined);
              }}
              error={fieldError}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleContinue}
              inputWrapperStyle={styles.cleanInputWrapper}
              leftIcon={<Hash size={18} color="#64748B" />}
            />

            <CustomButton
              title="Continue"
              onPress={handleContinue}
              isLoading={loading}
              style={styles.primaryBtn}
              textStyle={styles.primaryBtnText}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0B1E36',
  },
  flex: {
    flex: 1,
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
  cleanInputWrapper: {
    backgroundColor: '#F1F5F9',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    minHeight: 54,
  },
  primaryBtn: {
    backgroundColor: '#0B1E36',
    borderRadius: 28,
    height: 54,
    marginTop: 14,
  },
  primaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#FFFFFF',
  },
});
