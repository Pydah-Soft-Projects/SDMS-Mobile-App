import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StudentModuleView } from '../../src/components/StudentModuleDetailModal';
import { getStudentModuleById } from '../../src/components/StudentSidebarDrawer';
import { useAuth } from '../../src/context/AuthContext';
import RegistrationPendingModal from '../../src/components/RegistrationPendingModal';
import {
  isAllowedWhenRegistrationPending,
  isRegistrationPendingForUser,
} from '../../src/utils/registrationRestriction';

export default function StudentModuleScreen() {
  const router = useRouter();
  const { user, userType } = useAuth();
  const { id, clubId } = useLocalSearchParams();
  const moduleId = String(id || '');

  React.useEffect(() => {
    if (moduleId === 'timetable') {
      router.replace('/(tabs)/attendance' as any);
    }
  }, [moduleId, router]);

  if (moduleId === 'timetable') {
    return <View style={{ flex: 1, backgroundColor: '#F1F5F9' }} />;
  }

  const moduleItem = getStudentModuleById(moduleId);

  const isRestricted =
    isRegistrationPendingForUser(user, userType) &&
    !isAllowedWhenRegistrationPending(moduleId);

  if (isRestricted) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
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
      initialClubId={clubId ? String(clubId) : undefined}
      onBack={() => router.back()}
    />
  );
}

