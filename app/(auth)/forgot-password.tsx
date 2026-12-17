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
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, KeyRound, Hash } from 'lucide-react-native';
import CustomInput from '../../src/components/CustomInput';
import CustomButton from '../../src/components/CustomButton';
import authService, {
  ForgotPasswordRateLimitState,
  getForgotPasswordRateLimit,
  getReadableAuthErrorMessage,
} from '../../src/services/authService';
import ForgotPasswordAttemptsBanner from '../../src/components/ForgotPasswordAttemptsBanner';
import SweetAlert from '../../src/components/SweetAlert';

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

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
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
            Enter your PIN number to verify your account details.
          </Text>
        </View>

        <ForgotPasswordAttemptsBanner rateLimit={rateLimit} />

        <View>
          <CustomInput
            label="PIN Number"
            placeholder="Enter your PIN number"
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
            leftIcon={<Hash size={18} color="#64748B" />}
          />

          <CustomButton
            title="Continue"
            onPress={handleContinue}
            isLoading={loading}
            style={{ marginTop: 12 }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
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
    marginBottom: 28,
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
});
