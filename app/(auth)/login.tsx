import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Image,
  Keyboard,
  ActivityIndicator,
  Text,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  User,
  Users,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Phone,
  RotateCw,
  ChevronRight,
  GraduationCap,
  Fingerprint,
  X,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/AuthContext';
import authService from '../../src/services/authService';
import passwordManagerService from '../../src/services/passwordManagerService';
import biometricAuthService, {
  BiometricAccountSummary,
} from '../../src/services/biometricAuthService';
import CustomInput from '../../src/components/CustomInput';
import CustomButton from '../../src/components/CustomButton';
import SweetAlert from '../../src/components/SweetAlert';
import AuthLanguageSelector from '../../src/components/AuthLanguageSelector';
import { useLoginLanguage, AUTH_TRANSLATIONS, AuthTextKey } from '../../src/utils/loginLanguage';

type LoginErrorState = { key?: AuthTextKey; rawMessage?: string } | null;

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { studentLogin, staffLogin, parentLogin } = useAuth();
  const { language, setLanguage } = useLoginLanguage();
  const scrollRef = useRef<ScrollView>(null);

  // Active Role Tab: 'student' | 'parent' | 'staff' (matches website)
  const [activeRoleTab, setActiveRoleTab] = useState<'student' | 'parent' | 'staff'>('student');
  const t = AUTH_TRANSLATIONS[activeRoleTab === 'parent' ? language : 'en'];

  // Student Login State
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<
    | string
    | { key: keyof typeof AUTH_TRANSLATIONS.en; rawMessage?: never }
    | { rawMessage: string; key?: never }
    | null
  >(null);
  const [fieldError, setFieldError] = useState<'identifier' | 'password' | 'both' | null>(null);
  const [loading, setLoading] = useState(false);
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);

  // Biometric / Fingerprint Login State
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Fingerprint');
  const [savedBiometricAccounts, setSavedBiometricAccounts] = useState<BiometricAccountSummary[]>([]);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [showBiometricPicker, setShowBiometricPicker] = useState(false);

  // Parent Login State
  const [parentMobile, setParentMobile] = useState('');
  const [parentOtp, setParentOtp] = useState('');
  const [parentStep, setParentStep] = useState<'mobile' | 'otp' | 'select'>('mobile');
  const [parentLoading, setParentLoading] = useState(false);
  const [selectionToken, setSelectionToken] = useState<string | null>(null);
  const [linkedStudents, setLinkedStudents] = useState<any[]>([]);
  const [selectingStudentId, setSelectingStudentId] = useState<number | string | null>(null);

  // Check if fingerprint / biometric login is available and configured
  useEffect(() => {
    let mounted = true;
    const checkBiometrics = async () => {
      const [status, accounts] = await Promise.all([
        biometricAuthService.getBiometricStatus(),
        biometricAuthService.getSavedBiometricAccounts(),
      ]);
      if (!mounted) return;
      setBiometricLabel(status.biometricLabel);
      if (status.isAvailable && accounts.length > 0) {
        setBiometricAvailable(true);
        setSavedBiometricAccounts(accounts);
      } else {
        setBiometricAvailable(false);
        setSavedBiometricAccounts([]);
      }
    };
    checkBiometrics();
    return () => {
      mounted = false;
    };
  }, []);

  // Automatically scroll up when keyboard opens while password field is focused
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        if (isPasswordFocused) {
          setTimeout(() => {
            scrollRef.current?.scrollToEnd({ animated: true });
          }, 80);
        }
      }
    );

    return () => {
      showSub.remove();
    };
  }, [isPasswordFocused]);

  const handlePasswordFocus = () => {
    setIsPasswordFocused(true);
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 150);
  };

  const switchRoleTab = (nextTab: 'student' | 'parent' | 'staff') => {
    setActiveRoleTab(nextTab);
    setError(null);
    setFieldError(null);
    setParentStep('mobile');
    setParentOtp('');
    setSelectionToken(null);
    setLinkedStudents([]);
  };

  const handleLogin = async () => {
    Keyboard.dismiss();
    setError(null);
    setFieldError(null);
    const cleanId = identifier.trim();

    if (!cleanId) {
      setFieldError('identifier');
      setError(activeRoleTab === 'staff' ? t.errMissingStaffIdentifier : t.errMissingIdentifier);
      return;
    }
    if (!password) {
      setFieldError('password');
      setError(t.errMissingPassword);
      return;
    }

    setLoading(true);

    try {
      if (activeRoleTab === 'staff') {
        await staffLogin({
          username: cleanId,
          password,
        });
      } else {
        await studentLogin({
          rollNumber: cleanId,
          username: cleanId,
          password,
        });
      }
      passwordManagerService.saveCredential(cleanId, password).catch(() => {});
    } catch (err: any) {
      const status = err.response?.status;
      const rawMessage =
        err.response?.data?.message ||
        err.response?.data?.error ||
        (!err.response && err.message && !/network/i.test(err.message) ? err.message : '');

      const isRoleOrAccountNotice =
        /cannot be used|student login|staff|employee|deactivated|inactive|suspended|blocked/i.test(
          String(rawMessage)
        );

      const isInvalidCredentials =
        !isRoleOrAccountNotice &&
        (status === 401 ||
          status === 400 ||
          /invalid|incorrect|wrong|not found|unauthorized|credentials/i.test(String(rawMessage)));

      if (isRoleOrAccountNotice) {
        setFieldError('identifier');
        setError(String(rawMessage));
      } else if (isInvalidCredentials) {
        setFieldError('both');
        setError('Invalid ID or password. Please check your credentials and try again.');
      } else {
        setError(
          rawMessage ||
            (err.response
              ? 'Unable to sign in. Please check your details and try again.'
              : 'Unable to connect. Check your internet connection and try again.')
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const authenticateAndSignIn = async (account: BiometricAccountSummary) => {
    Keyboard.dismiss();
    setError(null);
    setFieldError(null);

    const authResult = await biometricAuthService.authenticate(
      `Sign in as ${account.displayName || account.username}`
    );

    if (!authResult.success) {
      if (authResult.error && authResult.error !== 'cancelled') {
        setError(authResult.error);
      }
      return;
    }

    const creds = await biometricAuthService.getBiometricCredentials(account.username);
    if (!creds) {
      await biometricAuthService.disableBiometricLogin([account.username]);
      const remaining = await biometricAuthService.getSavedBiometricAccounts();
      setSavedBiometricAccounts(remaining);
      setBiometricAvailable(remaining.length > 0);
      setError('Saved biometric credentials were not found. Please sign in with your password.');
      return;
    }

    setBiometricLoading(true);
    try {
      await studentLogin({
        rollNumber: creds.username,
        username: creds.username,
        password: creds.password,
      });
    } catch (err: any) {
      const status = err.response?.status;
      const rawMessage =
        err.response?.data?.message ||
        err.response?.data?.error ||
        (!err.response && err.message && !/network/i.test(err.message) ? err.message : '');

      const isInvalidCredentials =
        status === 401 ||
        status === 400 ||
        /invalid|incorrect|wrong|not found|unauthorized|credentials/i.test(String(rawMessage));

      if (isInvalidCredentials) {
        await biometricAuthService.disableBiometricLogin([account.username]);
        const remaining = await biometricAuthService.getSavedBiometricAccounts();
        setSavedBiometricAccounts(remaining);
        setBiometricAvailable(remaining.length > 0);
        setError(
          `Saved password for ${account.username} is no longer valid. Please sign in with your password and re-enable fingerprint login.`
        );
      } else {
        setError(
          rawMessage ||
            (err.response
              ? 'Unable to sign in. Please try again.'
              : 'Unable to connect. Check your internet connection and try again.')
        );
      }
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleBiometricButtonPress = () => {
    if (savedBiometricAccounts.length === 0) return;
    if (savedBiometricAccounts.length === 1) {
      authenticateAndSignIn(savedBiometricAccounts[0]);
    } else {
      setShowBiometricPicker(true);
    }
  };

  // Parent Send OTP (With Auto-detection & Auto-fill)
  const handleSendParentOtp = async () => {
    Keyboard.dismiss();
    setError(null);
    const cleanMobile = parentMobile.trim().replace(/\D/g, '');

    if (!cleanMobile || cleanMobile.length < 10) {
      setError({ key: 'errInvalidMobile' });
      return;
    }

    setParentLoading(true);
    try {
      const res = await authService.sendParentOtp(cleanMobile);
      if (res.success) {
        setParentStep('otp');
        // Auto OTP detection (dev/SMS fallback)
        const autoOtp = res.debugOtp || res.otp;
        if (autoOtp) {
          const otpStr = String(autoOtp).trim();
          setParentOtp(otpStr);
          setTimeout(() => {
            handleVerifyParentOtp(otpStr);
          }, 450);
        }
      } else {
        setError(res.message ? { rawMessage: res.message } : { key: 'errSendOtpFailed' });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message;
      setError(msg ? { rawMessage: msg } : { key: 'errNoLinkedStudent' });
    } finally {
      setParentLoading(false);
    }
  };

  // Parent Verify OTP (Supports auto-trigger when 6 digits are entered/detected)
  const handleVerifyParentOtp = async (explicitOtp?: string) => {
    Keyboard.dismiss();
    setError(null);
    const cleanMobile = parentMobile.trim().replace(/\D/g, '');
    const cleanOtp = (explicitOtp || parentOtp).trim().replace(/\D/g, '');

    if (!cleanOtp || cleanOtp.length < 6) {
      setError({ key: 'errEnterOtp' });
      return;
    }

    setParentLoading(true);
    try {
      const res = await authService.verifyParentOtp(cleanMobile, cleanOtp);
      if (!res.success) {
        setError(res.message ? { rawMessage: res.message } : { key: 'errInvalidOrExpiredOtp' });
        return;
      }

      if (res.requiresSelection) {
        setSelectionToken(res.selectionToken || null);
        setLinkedStudents(res.students || []);
        setParentStep('select');
        return;
      }

      if (res.token && res.user) {
        await parentLogin(res.token, res.user);
      } else {
        setError({ key: 'errIncompleteResponse' });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message;
      setError(msg ? { rawMessage: msg } : { key: 'errInvalidOtpRetry' });
    } finally {
      setParentLoading(false);
    }
  };

  // Parent Select Student
  const handleSelectStudent = async (studentId: number | string) => {
    if (!selectionToken) return;
    setError(null);
    setSelectingStudentId(studentId);
    setParentLoading(true);

    try {
      const res = await authService.selectParentStudent(selectionToken, studentId);
      if (res.success && res.token && res.user) {
        await parentLogin(res.token, res.user);
      } else {
        setError(res.message ? { rawMessage: res.message } : { key: 'errSelectStudent' });
      }
    } catch (err: any) {
      const msg = err.response?.data?.message;
      setError(msg ? { rawMessage: msg } : { key: 'errSignInWard' });
    } finally {
      setParentLoading(false);
      setSelectingStudentId(null);
    }
  };

  const displayError =
    typeof error === 'string'
      ? error
      : error
      ? error.key
        ? t[error.key]
        : error.rawMessage || null
      : null;

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Background Image: Campo Login BG (WebP format, precisely fit edge-to-edge) */}
      <Image
        source={require('../../assets/Campo-Login-BG.webp')}
        style={styles.backgroundImage}
        resizeMode="stretch"
      />

      {/* Parent-Only Language Dropdown placed in front of the top-right cloud */}
      {activeRoleTab === 'parent' && (
        <View style={[styles.languageOverlay, { top: Math.max(insets.top, 20) + 10 }]}>
          <AuthLanguageSelector language={language} onSelectLanguage={setLanguage} />
        </View>
      )}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 20 : 0}
        style={styles.keyboardView}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Branding & Welcome Header */}
          <View style={styles.header}>
            <Image
              source={require('../../assets/campo-logo.png')}
              style={styles.logo}
              resizeMode="contain"
            />

            <Text style={styles.welcomeTitle}>
              {activeRoleTab === 'parent' ? t.parentPortalTitle : t.welcomeTitle}
            </Text>
          </View>

          {/* Form Container */}
          <View style={styles.formContainer}>
            {/* Role Switcher Segmented Control (Student | Parent | Staff, matching website) */}
            <View style={styles.roleTabsContainer}>
              <TouchableOpacity
                style={[styles.roleTab, activeRoleTab === 'student' && styles.roleTabActive]}
                onPress={() => switchRoleTab('student')}
                activeOpacity={0.8}
              >
                <User size={15} color={activeRoleTab === 'student' ? '#FFFFFF' : '#64748B'} />
                <Text
                  style={[
                    styles.roleTabText,
                    activeRoleTab === 'student' && styles.roleTabTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {t.studentTab}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.roleTab, activeRoleTab === 'parent' && styles.roleTabActive]}
                onPress={() => switchRoleTab('parent')}
                activeOpacity={0.8}
              >
                <Users size={15} color={activeRoleTab === 'parent' ? '#FFFFFF' : '#64748B'} />
                <Text
                  style={[
                    styles.roleTabText,
                    activeRoleTab === 'parent' && styles.roleTabTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {t.parentTab}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.roleTab, activeRoleTab === 'staff' && styles.roleTabActive]}
                onPress={() => switchRoleTab('staff')}
                activeOpacity={0.8}
              >
                <ShieldCheck size={15} color={activeRoleTab === 'staff' ? '#FFFFFF' : '#64748B'} />
                <Text
                  style={[
                    styles.roleTabText,
                    activeRoleTab === 'staff' && styles.roleTabTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {t.staffTab}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Error Banner (Parent tab) */}
            {activeRoleTab === 'parent' && error && (
              <View style={styles.errorBanner}>
                <AlertCircle size={18} color="#B91C1C" style={styles.errorIcon} />
                <Text style={styles.errorBannerText}>{displayError}</Text>
              </View>
            )}

            {/* TAB 1 & 3: STUDENT / STAFF LOGIN */}
            {(activeRoleTab === 'student' || activeRoleTab === 'staff') && (
              <>
                {/* Roll Number / PIN / Email or Staff Username / Email Field */}
                <CustomInput
                  label={activeRoleTab === 'student' ? t.identifierLabel : t.staffIdentifierLabel}
                  placeholder={
                    activeRoleTab === 'student'
                      ? t.identifierPlaceholder
                      : t.staffIdentifierPlaceholder
                  }
                  value={identifier}
                  onChangeText={(text) => {
                    setIdentifier(text);
                    if (error) setError(null);
                    if (fieldError) setFieldError(null);
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="username"
                  autoComplete="username"
                  importantForAutofill="yes"
                  nativeID="username"
                  id="username"
                  returnKeyType="next"
                  inputWrapperStyle={[
                    styles.roundedInputWrapper,
                    (fieldError === 'identifier' || fieldError === 'both') && styles.inputErrorBorder,
                  ]}
                  leftIcon={
                    <User
                      size={19}
                      color={fieldError === 'identifier' || fieldError === 'both' ? '#EF4444' : '#64748B'}
                    />
                  }
                />

                {/* Password Field */}
                <CustomInput
                  label={t.passwordLabel}
                  placeholder={t.passwordPlaceholder}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (error) setError(null);
                    if (fieldError) setFieldError(null);
                  }}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  textContentType="password"
                  autoComplete="password"
                  importantForAutofill="yes"
                  nativeID="password"
                  id="password"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                  onFocus={handlePasswordFocus}
                  onBlur={() => setIsPasswordFocused(false)}
                  inputWrapperStyle={[
                    styles.roundedInputWrapper,
                    (fieldError === 'password' || fieldError === 'both') && styles.inputErrorBorder,
                  ]}
                  leftIcon={
                    <Lock
                      size={19}
                      color={fieldError === 'password' || fieldError === 'both' ? '#EF4444' : '#64748B'}
                    />
                  }
                  rightIcon={
                    showPassword ? <EyeOff size={19} color="#64748B" /> : <Eye size={19} color="#64748B" />
                  }
                  onRightIconPress={() => setShowPassword(!showPassword)}
                />

                {/* Forgot Password Link */}
                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    onPress={() => {
                      if (activeRoleTab === 'staff') {
                        SweetAlert.info(
                          'Staff Password Reset',
                          'Please contact your Campus Administrator or use the CRM portal to reset your staff password.'
                        );
                        return;
                      }
                      router.push('/(auth)/forgot-password');
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.forgotText}>{t.forgotPasswordLink}</Text>
                  </TouchableOpacity>
                </View>

                {/* Inline Alert Line */}
                {displayError && (
                  <View style={styles.errorBanner} accessibilityLiveRegion="polite">
                    <AlertCircle size={18} color="#B91C1C" style={styles.errorIcon} />
                    <Text style={styles.errorBannerText}>{displayError}</Text>
                  </View>
                )}

                {/* Submit Button */}
                <CustomButton
                  title={activeRoleTab === 'student' ? t.signInStudentBtn : t.signInStaffBtn}
                  onPress={handleLogin}
                  isLoading={loading}
                  disabled={biometricLoading}
                  icon={!loading ? <ArrowRight size={18} color="#FFFFFF" /> : undefined}
                  style={styles.submitBtn}
                />

                {/* Fingerprint / Biometric Quick Sign-In (Student tab) */}
                {activeRoleTab === 'student' &&
                  biometricAvailable &&
                  savedBiometricAccounts.length > 0 && (
                  <View style={styles.biometricWrapper}>
                    <View style={styles.biometricDividerRow}>
                      <View style={styles.biometricDividerLine} />
                      <Text style={styles.biometricDividerText}>or</Text>
                      <View style={styles.biometricDividerLine} />
                    </View>

                    <TouchableOpacity
                      style={styles.biometricBtn}
                      onPress={handleBiometricButtonPress}
                      disabled={loading || biometricLoading}
                      activeOpacity={0.8}
                    >
                      {biometricLoading ? (
                        <ActivityIndicator size="small" color="#1E3A8A" />
                      ) : (
                        <Fingerprint size={21} color="#1E3A8A" />
                      )}
                      <View style={styles.biometricBtnTextGroup}>
                        <Text style={styles.biometricBtnTitle}>
                          Sign in with {biometricLabel}
                        </Text>
                        <Text style={styles.biometricBtnSub} numberOfLines={1}>
                          {savedBiometricAccounts.length === 1
                            ? savedBiometricAccounts[0].displayName
                              ? `${savedBiometricAccounts[0].displayName} (${savedBiometricAccounts[0].username})`
                              : savedBiometricAccounts[0].username
                            : `${savedBiometricAccounts.length} saved student accounts`}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}

            {/* TAB 2: PARENT PORTAL OTP LOGIN */}
            {activeRoleTab === 'parent' && (
              <>
                {parentStep === 'mobile' && (
                  <>
                    <CustomInput
                      label={t.parentMobileLabel}
                      placeholder={t.parentMobilePlaceholder}
                      value={parentMobile}
                      onChangeText={(text) => {
                        setParentMobile(text.replace(/\D/g, ''));
                        if (error) setError(null);
                      }}
                      keyboardType="phone-pad"
                      maxLength={10}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="done"
                      onSubmitEditing={handleSendParentOtp}
                      inputWrapperStyle={styles.roundedInputWrapper}
                      leftIcon={<Phone size={19} color="#64748B" />}
                    />

                    <Text style={styles.parentNoticeText}>
                      {t.parentNotice}
                    </Text>

                    <CustomButton
                      title={t.sendOtpBtn}
                      onPress={handleSendParentOtp}
                      isLoading={parentLoading}
                      icon={!parentLoading ? <ArrowRight size={18} color="#FFFFFF" /> : undefined}
                      style={styles.submitBtn}
                    />
                  </>
                )}

                {parentStep === 'otp' && (
                  <>
                    <View style={styles.otpSentBadge}>
                      <Text style={styles.otpSentBadgeText}>
                        {t.otpSentToPrefix} {parentMobile}
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          setParentStep('mobile');
                          setParentOtp('');
                          setError(null);
                        }}
                      >
                        <Text style={styles.changeMobileText}>{t.editBtn}</Text>
                      </TouchableOpacity>
                    </View>

                    <CustomInput
                      label={t.otpLabel}
                      placeholder={t.otpPlaceholder}
                      value={parentOtp}
                      onChangeText={(text) => {
                        const clean = text.replace(/\D/g, '');
                        setParentOtp(clean);
                        if (error) setError(null);
                        if (clean.length === 6) {
                          handleVerifyParentOtp(clean);
                        }
                      }}
                      keyboardType="number-pad"
                      maxLength={6}
                      textContentType="oneTimeCode"
                      autoComplete="sms-otp"
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="done"
                      onSubmitEditing={() => handleVerifyParentOtp()}
                      inputWrapperStyle={styles.roundedInputWrapper}
                      leftIcon={<ShieldCheck size={19} color="#64748B" />}
                    />

                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        onPress={handleSendParentOtp}
                        disabled={parentLoading}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.forgotText}>{t.resendOtpLink}</Text>
                      </TouchableOpacity>
                    </View>

                    <CustomButton
                      title={t.verifySignInBtn}
                      onPress={() => handleVerifyParentOtp()}
                      isLoading={parentLoading}
                      icon={!parentLoading ? <ArrowRight size={18} color="#FFFFFF" /> : undefined}
                      style={styles.submitBtn}
                    />
                  </>
                )}

                {parentStep === 'select' && (
                  <View style={styles.selectWardContainer}>
                    <Text style={styles.selectWardHeading}>{t.selectWardHeading}</Text>
                    <Text style={styles.selectWardSub}>
                      {t.selectWardSub}
                    </Text>

                    <View style={styles.studentCardsList}>
                      {linkedStudents.map((s) => (
                        <TouchableOpacity
                          key={s.id}
                          style={styles.studentSelectCard}
                          onPress={() => handleSelectStudent(s.id)}
                          disabled={parentLoading}
                          activeOpacity={0.85}
                        >
                          <View style={styles.studentCardAvatar}>
                            <User size={20} color="#0047BA" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.studentCardName}>{s.student_name}</Text>
                            <Text style={styles.studentCardAdm}>
                              {t.admPrefix} {s.admission_number}
                            </Text>
                            <Text style={styles.studentCardBranch}>
                              {s.course} • {s.branch}
                            </Text>
                          </View>
                          {selectingStudentId === s.id && parentLoading ? (
                            <ActivityIndicator size="small" color="#0047BA" />
                          ) : (
                            <ChevronRight size={18} color="#64748B" />
                          )}
                        </TouchableOpacity>
                      ))}
                    </View>

                    <TouchableOpacity
                      onPress={() => {
                        setParentStep('mobile');
                        setParentOtp('');
                        setSelectionToken(null);
                        setLinkedStudents([]);
                        setError(null);
                      }}
                      style={styles.changeNumberSelectBtn}
                    >
                      <Text style={styles.changeMobileText}>{t.editBtn}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </View>

          {/* Footer / Support Notice */}
          <View style={styles.footer}>
            <View style={styles.securityRow}>
              <ShieldCheck size={14} color="#64748B" />
              <Text style={styles.securityText}>{t.securedByText}</Text>
            </View>
            <Text style={styles.supportText}>
              {t.supportText}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      {/* Biometric Saved Account Picker Modal */}
      <Modal
        visible={showBiometricPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowBiometricPicker(false)}
      >
        <View style={styles.pickerBackdrop}>
          <View style={styles.pickerCard}>
            <View style={styles.pickerHeader}>
              <View style={styles.pickerTitleRow}>
                <Fingerprint size={20} color="#1E3A8A" />
                <Text style={styles.pickerTitle}>Choose Account</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowBiometricPicker(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            <Text style={styles.pickerSub}>
              Select which student account to sign into with {biometricLabel.toLowerCase()}:
            </Text>

            <View style={styles.pickerList}>
              {savedBiometricAccounts.map((acc) => (
                <TouchableOpacity
                  key={acc.username}
                  style={styles.pickerAccountRow}
                  activeOpacity={0.8}
                  onPress={() => {
                    setShowBiometricPicker(false);
                    authenticateAndSignIn(acc);
                  }}
                >
                  <View style={styles.pickerAvatar}>
                    <User size={18} color="#1E3A8A" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickerAccountName} numberOfLines={1}>
                      {acc.displayName || acc.username}
                    </Text>
                    {acc.displayName ? (
                      <Text style={styles.pickerAccountUser} numberOfLines={1}>
                        {acc.username}
                      </Text>
                    ) : null}
                  </View>
                  <ChevronRight size={18} color="#94A3B8" />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0F6FF',
  },
  backgroundImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'ios' ? 56 : 46,
    paddingBottom: 40,
    justifyContent: 'center',
  },
  languageOverlay: {
    position: 'absolute',
    right: 20,
    zIndex: 50,
  },
  header: {
    alignItems: 'center',
    marginBottom: 26,
  },
  logo: {
    width: 200,
    height: 58,
    marginBottom: 16,
  },
  welcomeTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  formContainer: {
    width: '100%',
  },

  // Role Switcher Tabs
  roleTabsContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 28,
    padding: 4,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 24,
    backgroundColor: 'transparent',
  },
  roleTabActive: {
    backgroundColor: '#1E3A8A',
  },
  roleTabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
  },
  roleTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Error Banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    marginBottom: 18,
  },
  errorIcon: {
    marginRight: 8,
  },
  errorBannerText: {
    color: '#B91C1C',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    lineHeight: 18,
  },

  roundedInputWrapper: {
    borderRadius: 28,
    paddingHorizontal: 18,
  },
  inputErrorBorder: {
    borderColor: '#EF4444',
    borderWidth: 1.5,
    backgroundColor: '#FEF2F2',
  },
  actionsRow: {
    alignItems: 'flex-end',
    marginTop: -4,
    marginBottom: 20,
  },
  forgotText: {
    fontSize: 13,
    color: '#1E3A8A',
    fontWeight: '600',
  },
  submitBtn: {
    backgroundColor: '#1E3A8A',
    borderRadius: 28,
    height: 52,
  },
  biometricWrapper: {
    marginTop: 14,
  },
  biometricDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  biometricDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  biometricDividerText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  biometricBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    borderRadius: 28,
    paddingVertical: 11,
    paddingHorizontal: 18,
  },
  biometricBtnTextGroup: {
    alignItems: 'flex-start',
  },
  biometricBtnTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  biometricBtnSub: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#64748B',
  },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  pickerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pickerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  pickerSub: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 14,
    lineHeight: 18,
  },
  pickerList: {
    gap: 10,
  },
  pickerAccountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pickerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerAccountName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  pickerAccountUser: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },

  // Parent Notices & Badges
  parentNoticeText: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
    marginTop: -4,
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  otpSentBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  otpSentBadgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  changeMobileText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E3A8A',
    textDecorationLine: 'underline',
  },
  changeNumberSelectBtn: {
    alignSelf: 'center',
    paddingVertical: 6,
    marginTop: 4,
  },

  // Select Ward Step
  selectWardContainer: {
    gap: 10,
    marginBottom: 10,
  },
  selectWardHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  selectWardSub: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  studentCardsList: {
    gap: 8,
    marginTop: 6,
  },
  studentSelectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  studentCardAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentCardName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  studentCardAdm: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
  },
  studentCardBranch: {
    fontSize: 11,
    color: '#1E3A8A',
    fontWeight: '700',
    marginTop: 1,
  },

  // Footer / Support Notice
  footer: {
    alignItems: 'center',
    marginTop: 28,
    paddingHorizontal: 16,
    gap: 6,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  securityText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  supportText: {
    fontSize: 11.5,
    color: '#94A3B8',
    textAlign: 'center',
  },
});
