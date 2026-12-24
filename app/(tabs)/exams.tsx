import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import StudentExamsAndFeesView from '../../src/components/StudentExamsAndFeesView';
import { useAuth } from '../../src/context/AuthContext';
import RegistrationPendingModal from '../../src/components/RegistrationPendingModal';
import { isRegistrationPendingForUser } from '../../src/utils/registrationRestriction';

export default function ExamsTabScreen() {
  const router = useRouter();
  const { user, userType } = useAuth();

  if (isRegistrationPendingForUser(user, userType)) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F4F7FB' }}>
        <RegistrationPendingModal
          visible={true}
          onClose={() => router.replace('/(tabs)' as any)}
        />
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#F4F7FB' }} edges={['top']}>
      <StudentExamsAndFeesView showTitle />
    </SafeAreaView>
  );
}
