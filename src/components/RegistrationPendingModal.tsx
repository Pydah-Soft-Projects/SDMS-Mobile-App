import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertTriangle, ArrowRight } from 'lucide-react-native';
import { FontFamily } from '../theme/typography';

interface RegistrationPendingModalProps {
  visible: boolean;
  onClose: () => void;
}

export default function RegistrationPendingModal({
  visible,
  onClose,
}: RegistrationPendingModalProps) {
  const router = useRouter();

  const handleGoToRegistration = () => {
    onClose();
    router.push('/student-module/semester-registration' as any);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View style={styles.iconCircle}>
              <AlertTriangle size={30} color="#D97706" />
            </View>
            <Text style={styles.title}>Registration Pending</Text>
          </View>

          <View style={styles.body}>
            <Text style={styles.message}>
              Access to this section is restricted. You must complete your semester registration to access the full student portal features.
            </Text>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleGoToRegistration}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryBtnText}>Complete Registration</Text>
              <ArrowRight size={17} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={onClose}
              activeOpacity={0.8}
            >
              <Text style={styles.secondaryBtnText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
  },
  header: {
    backgroundColor: '#FFFBEB',
    paddingVertical: 22,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#FEF3C7',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 19,
    fontFamily: FontFamily.bold,
    color: '#0F172A',
    textAlign: 'center',
  },
  body: {
    padding: 20,
    gap: 11,
  },
  message: {
    fontSize: 13.5,
    fontFamily: FontFamily.regular,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 8,
  },
  primaryBtn: {
    backgroundColor: '#D97706',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: FontFamily.bold,
  },
  secondaryBtn: {
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: '#475569',
    fontSize: 13.5,
    fontFamily: FontFamily.semiBold,
  },
});
