import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { StudentModuleView } from '../../src/components/StudentModuleDetailModal';
import { getStudentModuleById } from '../../src/components/StudentSidebarDrawer';
import { useAuth } from '../../src/context/AuthContext';
import RegistrationPendingModal from '../../src/components/RegistrationPendingModal';
import { isRegistrationPendingForUser } from '../../src/utils/registrationRestriction';

export default function ExamsTabScreen() {
  const router = useRouter();
  const { user, userType } = useAuth();
  const moduleItem = getStudentModuleById('internal-marks');

  if (isRegistrationPendingForUser(user, userType)) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F1F5F9' }}>
        <RegistrationPendingModal
          visible={true}
          onClose={() => router.replace('/(tabs)' as any)}
        />
      </View>
    );
  }

  return (
    <StudentModuleView
      module={moduleItem}
      onBack={() => router.replace('/(tabs)' as any)}
    />
  );
}
