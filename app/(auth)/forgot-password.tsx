import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Alert, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, KeyRound, UserCheck } from 'lucide-react-native';
import CustomInput from '../../src/components/CustomInput';
import CustomButton from '../../src/components/CustomButton';
import authService from '../../src/services/authService';
import { API_BASE_URL } from '../../src/config/env';
import SweetAlert from '../../src/components/SweetAlert';

interface VerifiedStudentInfo {
  studentName: string;
  pinNumber: string;
  admissionNumber?: string;
  maskedMobile: string;
}

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [pinNumber, setPinNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [verifiedStudent, setVerifiedStudent] = useState<VerifiedStudentInfo | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [resetAccounts, setResetAccounts] = useState<string[]>([]);

  const showRequestError = (err: any, fallbackText: string) => {
    const apiMessage = err?.response?.data?.message || err?.response?.data?.error;
    const fallbackMessage = !err?.response
      ? `Unable to reach the server (${API_BASE_URL}). Please check your internet connection or make sure the backend server is running.`
      : err?.message || fallbackText;
    SweetAlert.error('Request Failed', apiMessage || fallbackMessage);
  };

  const handleLookup = async () => {
    const cleaned = pinNumber.trim();
    if (!cleaned) {
      SweetAlert.warning('PIN Required', 'Please enter your PIN number.');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.lookupStudentForForgotPassword(cleaned);
      if (!res?.success || !res?.data) {
        SweetAlert.error('Not Found', res?.message || 'Could not find a student with this PIN number.');
        return;
      }
      setVerifiedStudent(res.data);
    } catch (err: any) {
      showRequestError(err, 'Could not verify PIN number. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendPassword = async () => {
    const targetPin = verifiedStudent?.pinNumber || pinNumber.trim();
    if (!targetPin) {
      SweetAlert.warning('PIN Required', 'Please enter your PIN number.');
      return;
    }

    setLoading(true);
    try {
      const res = await authService.forgotPassword(targetPin);
      if (res?.success === false) {
        SweetAlert.error('Request Failed', res.message || 'Could not reset password.');
        return;
      }
      const accounts = Array.isArray(res?.data)
        ? res.data
            .filter((item: any) => item?.pin_no || item?.admission_number)
            .map((item: any) => item.pin_no || item.admission_number)
        : [];
      setResetAccounts(accounts);
      setSuccessMessage(
        res?.message ||
          `New password has been sent via SMS to the mobile number registered with PIN ${targetPin}.`
      );
    } catch (err: any) {
      showRequestError(err, 'Could not process request. Please contact the administrator.');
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
          {successMessage
            ? 'Your new password has been sent via SMS.'
            : verifiedStudent
            ? 'Confirm your account details below to send the new password via SMS.'
            : 'Enter your PIN number to verify your account and receive a new password via SMS.'}
        </Text>
      </View>

      {successMessage ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>Password Reset Sent</Text>
          <Text style={styles.successText}>
            {successMessage}
            {verifiedStudent?.studentName ? `\nFull Name: ${verifiedStudent.studentName}` : ''}
            {resetAccounts.length > 0
              ? `\nPIN No: ${resetAccounts.join(', ')}`
              : verifiedStudent?.pinNumber
              ? `\nPIN No: ${verifiedStudent.pinNumber}`
              : ''}
          </Text>
          <CustomButton
            title="Return to Login"
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: 20 }}
          />
        </View>
      ) : verifiedStudent ? (
        <View>
          <View style={styles.confirmCard}>
            <View style={styles.confirmHeader}>
              <UserCheck size={18} color="#1E3A8A" />
              <Text style={styles.confirmHeaderTitle}>Student Account Found</Text>
            </View>

            <View style={styles.confirmRow}>
              <Text style={styles.confirmLabel}>Full Name</Text>
              <Text style={styles.confirmValue}>{verifiedStudent.studentName}</Text>
            </View>

            <View style={styles.confirmRow}>
              <Text style={styles.confirmLabel}>PIN Number</Text>
              <Text style={styles.confirmValue}>{verifiedStudent.pinNumber}</Text>
            </View>

            <View style={[styles.confirmRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
              <Text style={styles.confirmLabel}>Registered Mobile</Text>
              <Text style={styles.confirmValue}>{verifiedStudent.maskedMobile}</Text>
            </View>
          </View>

          <CustomButton
            title="Send New Password"
            onPress={handleSendPassword}
            isLoading={loading}
            style={{ marginTop: 16 }}
          />

          <TouchableOpacity
            onPress={() => setVerifiedStudent(null)}
            disabled={loading}
            style={styles.changePinBtn}
          >
            <Text style={styles.changePinText}>Change PIN Number</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View>
          <CustomInput
            label="PIN Number"
            placeholder="e.g. 24A91A0501"
            value={pinNumber}
            onChangeText={setPinNumber}
            autoCapitalize="characters"
            autoCorrect={false}
          />

          <CustomButton
            title="Verify PIN"
            onPress={handleLookup}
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
  confirmCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 16,
  },
  confirmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  confirmHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  confirmLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  confirmValue: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  changePinBtn: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 8,
  },
  changePinText: {
    fontSize: 14,
    color: '#1E3A8A',
    fontWeight: '600',
  },
});
