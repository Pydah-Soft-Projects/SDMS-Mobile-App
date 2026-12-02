import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, KeyRound } from 'lucide-react-native';
import CustomInput from '../../src/components/CustomInput';
import CustomButton from '../../src/components/CustomButton';
import authService from '../../src/services/authService';
import SweetAlert from '../../src/components/SweetAlert';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [resetAccounts, setResetAccounts] = useState<string[]>([]);

  const handleSubmit = async () => {
    const cleaned = phoneNumber.trim();
    if (!cleaned) {
      SweetAlert.warning('Phone Required', 'Please enter your registered phone number.');
      return;
    }
    if (!/^\d{10}$/.test(cleaned)) {
      SweetAlert.warning('Invalid Phone', 'Please enter a valid 10-digit phone number.');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.forgotPassword(cleaned);
      if (res?.success === false) {
        SweetAlert.error('Request Failed', res.message || 'Could not reset password.');
        return;
      }
      const accounts = Array.isArray(res?.data)
        ? res.data.filter((item: any) => item?.admission_number).map((item: any) => item.admission_number)
        : [];
      setResetAccounts(accounts);
      setSuccessMessage(
        res?.message || `New password has been sent to ${cleaned}.`
      );
    } catch (err: any) {
      SweetAlert.error(
        'Request Failed',
        err.response?.data?.message || 'Could not process request. Please contact the administrator.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
        <ArrowLeft size={24} color="#1E3A8A" />
      </TouchableOpacity>

      <View style={styles.header}>
        <View style={styles.iconCircle}>
          <KeyRound size={32} color="#1E3A8A" />
        </View>
        <Text style={styles.title}>Forgot Password</Text>
        <Text style={styles.subtitle}>
          Enter your registered phone number to reset your password.
        </Text>
      </View>

      {successMessage ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>Password Reset Sent</Text>
          <Text style={styles.successText}>
            {successMessage}
            {resetAccounts.length > 0 ? `\nRoll / Admission No: ${resetAccounts.join(', ')}` : ''}
          </Text>
          <CustomButton
            title="Return to Login"
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: 20 }}
          />
        </View>
      ) : (
        <View>
          <CustomInput
            label="Phone Number"
            placeholder="e.g. 9876543210"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            keyboardType="phone-pad"
            maxLength={10}
          />

          <CustomButton
            title="Send New Password"
            onPress={handleSubmit}
            isLoading={loading}
            style={{ marginTop: 12 }}
          />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
    backgroundColor: '#FFFFFF',
  },
  backBtn: {
    padding: 8,
    marginBottom: 20,
    alignSelf: 'flex-start',
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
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
  successBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 12,
    padding: 20,
    marginTop: 12,
  },
  successTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#15803D',
    marginBottom: 8,
  },
  successText: {
    fontSize: 14,
    color: '#166534',
    lineHeight: 22,
  },
});
