import React from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StudentModuleView } from '../../src/components/StudentModuleDetailModal';
import {
  getStudentModuleById,
  STUDENT_MODULE_ALLOWLIST,
} from '../../src/components/StudentSidebarDrawer';
import { useAuth } from '../../src/context/AuthContext';
import studentService from '../../src/services/studentService';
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

  const isMergedClassesModule =
    moduleId === 'timetable' || moduleId === 'academic' || moduleId === 'academic-content';

  const [layoutSettings, setLayoutSettings] = React.useState<Record<string, boolean>>({});
  const moduleItem = getStudentModuleById(moduleId);

  React.useEffect(() => {
    const unsub = studentService.subscribeLayoutSettings((s) => {
      if (s) setLayoutSettings(s);
    });
    studentService.getLayoutSettings().then((s) => {
      if (s) setLayoutSettings(s);
    });
    return unsub;
  }, []);

  const isAllowedStudentModule =
    STUDENT_MODULE_ALLOWLIST.has(moduleItem.id) ||
    moduleId === 'feedback' ||
    moduleId === 'semester-registration';
  const isDisabledByLayout =
    userType === 'student' &&
    (!isAllowedStudentModule ||
      (Boolean(moduleItem?.layoutKey) && layoutSettings[moduleItem.layoutKey] === false));

  React.useEffect(() => {
    if (isMergedClassesModule) {
      router.replace('/(tabs)/attendance' as any);
    } else if (moduleId === 'my-documents') {
      router.replace('/student-module/services' as any);
    } else if (isDisabledByLayout) {
      router.replace('/(tabs)' as any);
    }
  }, [isMergedClassesModule, isDisabledByLayout, moduleId, router]);

  if (isMergedClassesModule || moduleId === 'my-documents' || isDisabledByLayout) {
    return <View style={{ flex: 1, backgroundColor: '#F1F5F9' }} />;
  }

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

