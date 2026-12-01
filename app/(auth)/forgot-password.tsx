import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, KeyRound } from 'lucide-react-native';
import CustomInput from '../../src/components/CustomInput';
import CustomButton from '../../src/components/CustomButton';
import AuthLanguageSelector from '../../src/components/AuthLanguageSelector';
import authService from '../../src/services/authService';
import SweetAlert from '../../src/components/SweetAlert';
import { useLoginLanguage } from '../../src/utils/loginLanguage';

type ResetSuccessState = { rawMessage?: string; phoneUsed?: string } | null;

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { language, setLanguage, t } = useLoginLanguage();
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<ResetSuccessState>(null);
  const [resetAccounts, setResetAccounts] = useState<string[]>([]);

  const handleSubmit = async () => {
    const cleaned = phoneNumber.trim();
    if (!cleaned) {
      SweetAlert.show({
        title: t.alertPhoneRequiredTitle,
        message: t.alertPhoneRequiredMsg,
        icon: 'warning',
        confirmText: t.alertUnderstoodBtn,
      });
      return;
    }
    if (!/^\d{10}$/.test(cleaned)) {
      SweetAlert.show({
        title: t.alertInvalidPhoneTitle,
        message: t.alertInvalidPhoneMsg,
        icon: 'warning',
        confirmText: t.alertUnderstoodBtn,
      });
      return;
    }

    setLoading(true);
    try {
      const res = await authService.forgotPassword(cleaned);
      if (res?.success === false) {
        SweetAlert.show({
          title: t.alertRequestFailedTitle,
          message: res.message || t.alertCouldNotResetMsg,
          icon: 'error',
          confirmText: t.alertOkBtn,
          isDestructive: true,
        });
        return;
      }
      const accounts = Array.isArray(res?.data)
        ? res.data.filter((item: any) => item?.admission_number).map((item: any) => item.admission_number)
        : [];
      setResetAccounts(accounts);
      setSuccessMessage(res?.message ? { rawMessage: res.message } : { phoneUsed: cleaned });
    } catch (err: any) {
      SweetAlert.show({
        title: t.alertRequestFailedTitle,
        message: err.response?.data?.message || t.alertCouldNotProcessMsg,
        icon: 'error',
        confirmText: t.alertOkBtn,
        isDestructive: true,
      });
    } finally {
      setLoading(false);
    }
  };

  const displaySuccessMessage = successMessage
    ? successMessage.rawMessage || `${t.resetSentDefaultPrefix} ${successMessage.phoneUsed}.`
    : null;

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft size={24} color="#1E3A8A" />
        </TouchableOpacity>
        <AuthLanguageSelector language={language} onSelectLanguage={setLanguage} />
      </View>

      <View style={styles.header}>
        <View style={styles.iconCircle}>
          <KeyRound size={32} color="#1E3A8A" />
        </View>
        <Text style={styles.title}>{t.forgotTitle}</Text>
        <Text style={styles.subtitle}>{t.forgotSubtitle}</Text>
      </View>

      {displaySuccessMessage ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>{t.resetSentTitle}</Text>
          <Text style={styles.successText}>
            {displaySuccessMessage}
            {resetAccounts.length > 0 ? `\n${t.rollAdmissionNoPrefix} ${resetAccounts.join(', ')}` : ''}
          </Text>
          <CustomButton
            title={t.returnToLoginBtn}
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: 20 }}
          />
        </View>
      ) : (
        <View>
          <CustomInput
            label={t.phoneLabel}
            placeholder={t.phonePlaceholder}
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            keyboardType="phone-pad"
            maxLength={10}
          />

          <CustomButton
            title={t.sendNewPasswordBtn}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  backBtn: {
    padding: 8,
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
