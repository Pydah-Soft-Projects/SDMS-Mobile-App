import React from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/context/AuthContext';
import StaffFeesView from '../../src/components/StaffFeesView';
import StudentFeesView from '../../src/components/StudentFeesView';
import { FontFamily } from '../../src/theme/typography';

export default function FeesScreen() {
  const insets = useSafeAreaInsets();
  const { user, userType } = useAuth();

  if (userType === 'staff' || userType === 'admin') {
    return <StaffFeesView />;
  }

  const admissionNo =
    (user as any)?.admission_number ||
    (user as any)?.pin_no ||
    (user as any)?.admissionNumber ||
    (user as any)?.studentId ||
    (user as any)?.id;

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
        <Text style={styles.title}>Fees</Text>
      </View>
      <StudentFeesView admissionNo={admissionNo} user={user} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: '#F1F5F9',
  },
  title: {
    fontSize: 28,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    letterSpacing: -0.5,
  },
});
