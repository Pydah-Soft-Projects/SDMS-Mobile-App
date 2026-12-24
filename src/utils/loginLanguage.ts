import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AuthLanguage = 'en' | 'te';

const LOGIN_LANGUAGE_STORAGE_KEY = '@sdms_login_language';

export const AUTH_TRANSLATIONS = {
  en: {
    // Header & Branding
    welcomeTitle: 'Student sign in',
    brandTagline: 'Your campus, in your pocket',
    parentPortalTitle: 'Parent sign in',

    // Role Tabs
    studentTab: 'Student',
    parentTab: 'Parent',
    staffTab: 'Staff',

    // Student & Staff Login
    identifierLabel: 'Roll number',
    identifierPlaceholder: 'e.g. 24A31A0512',
    staffIdentifierLabel: 'Username / Email',
    staffIdentifierPlaceholder: 'Enter your username or email',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Your password',
    forgotPasswordLink: 'Forgot password?',
    signInStudentBtn: 'Sign in',
    signInStaffBtn: 'Sign In as Staff',

    // Student & Staff Errors
    errMissingIdentifier: 'Please enter your Roll Number, PIN, or Email',
    errMissingStaffIdentifier: 'Please enter your Username or Email',
    errMissingPassword: 'Please enter your password',
    errUnableSignIn: 'Unable to sign in. Please check your details and try again.',
    errUnableConnect: 'Unable to connect. Check your internet connection and try again.',

    // Parent Mobile Step
    parentMobileLabel: 'Registered Mobile Number',
    parentMobilePlaceholder: 'e.g. 9876543210',
    parentNotice:
      "We will send a one-time password (OTP) to the mobile number registered in your ward's college records.",
    sendOtpBtn: 'Send OTP',
    errInvalidMobile: 'Please enter a valid 10-digit mobile number',
    errSendOtpFailed: 'Failed to send OTP. Please check the mobile number.',
    errNoLinkedStudent: 'No linked student found for this number or SMS error.',

    // Parent OTP Step
    otpSentToPrefix: 'OTP sent to +91',
    editBtn: 'Edit',
    otpLabel: '6-Digit Verification Code',
    otpPlaceholder: 'e.g. 123456',
    resendOtpLink: 'Resend OTP',
    verifySignInBtn: 'Verify & Sign In',
    errEnterOtp: 'Please enter the 6-digit OTP',
    errInvalidOrExpiredOtp: 'Invalid or expired OTP',
    errIncompleteResponse: 'Login response incomplete. Please try again.',
    errInvalidOtpRetry: 'Invalid OTP. Please check and try again.',

    // Parent Select Ward Step
    selectWardHeading: 'Select Ward Profile',
    selectWardSub: 'Multiple students are linked to this number. Select which ward to sign into:',
    admPrefix: 'Adm:',
    errSelectStudent: 'Could not select student. Please retry.',
    errSignInWard: 'Failed to sign in for selected ward.',

    // Footer
    securedByText: 'Secured by Campo Unified Authentication',
    supportText: 'Need assistance? Reach out to your Campus Administration',

    // Forgot Password Screen
    forgotTitle: 'Forgot Password',
    forgotSubtitle: 'Enter your registered phone number to reset your password.',
    phoneLabel: 'Phone Number',
    phonePlaceholder: 'e.g. 9876543210',
    sendNewPasswordBtn: 'Send New Password',
    resetSentTitle: 'Password Reset Sent',
    resetSentDefaultPrefix: 'New password has been sent to',
    rollAdmissionNoPrefix: 'Roll / Admission No:',
    returnToLoginBtn: 'Return to Login',
    alertPhoneRequiredTitle: 'Phone Required',
    alertPhoneRequiredMsg: 'Please enter your registered phone number.',
    alertInvalidPhoneTitle: 'Invalid Phone',
    alertInvalidPhoneMsg: 'Please enter a valid 10-digit phone number.',
    alertRequestFailedTitle: 'Request Failed',
    alertCouldNotResetMsg: 'Could not reset password.',
    alertCouldNotProcessMsg: 'Could not process request. Please contact the administrator.',
    alertOkBtn: 'Okay',
    alertUnderstoodBtn: 'Understood',
  },
  te: {
    // Header & Branding
    welcomeTitle: 'మళ్ళీ స్వాగతం',
    brandTagline: 'మీ క్యాంపస్, మీ చేతిలో',
    parentPortalTitle: 'పేరెంట్ పోర్టల్',

    // Role Tabs
    studentTab: 'విద్యార్థి',
    parentTab: 'తల్లిదండ్రులు',
    staffTab: 'సిబ్బంది',

    // Student & Staff Login
    identifierLabel: 'రోల్ నంబర్ / పిన్ / ఇమెయిల్',
    identifierPlaceholder: 'ఉదా. 246T1A0301 లేదా పిన్',
    staffIdentifierLabel: 'యూజర్ నేమ్ / ఇమెయిల్',
    staffIdentifierPlaceholder: 'మీ యూజర్ నేమ్ లేదా ఇమెయిల్ ఎంటర్ చేయండి',
    passwordLabel: 'పాస్‌వర్డ్',
    passwordPlaceholder: 'మీ పాస్‌వర్డ్ ఎంటర్ చేయండి',
    forgotPasswordLink: 'పాస్‌వర్డ్ మర్చిపోయారా?',
    signInStudentBtn: 'విద్యార్థిగా లాగిన్ అవ్వండి',
    signInStaffBtn: 'సిబ్బందిగా లాగిన్ అవ్వండి',

    // Student & Staff Errors
    errMissingIdentifier: 'దయచేసి మీ రోల్ నంబర్, పిన్ లేదా ఇమెయిల్ ఎంటర్ చేయండి',
    errMissingStaffIdentifier: 'దయచేసి మీ యూజర్ నేమ్ లేదా ఇమెయిల్ ఎంటర్ చేయండి',
    errMissingPassword: 'దయచేసి మీ పాస్‌వర్డ్ ఎంటర్ చేయండి',
    errUnableSignIn: 'లాగిన్ అవ్వడం కుదరలేదు. దయచేసి మీ వివరాలు చెక్ చేసి మళ్ళీ ప్రయత్నించండి.',
    errUnableConnect: 'కనెక్ట్ అవ్వడం కుదరలేదు. మీ ఇంటర్నెట్ కనెక్షన్ చెక్ చేసి మళ్ళీ ప్రయత్నించండి.',

    // Parent Mobile Step
    parentMobileLabel: 'రిజిస్టర్ చేసిన మొబైల్ నంబర్',
    parentMobilePlaceholder: 'ఉదా. 9876543210',
    parentNotice:
      'మీ పిల్లల కాలేజీ రికార్డులలో ఉన్న మొబైల్ నంబర్‌కు మేము OTP పంపుతాము.',
    sendOtpBtn: 'OTP పంపండి',
    errInvalidMobile: 'దయచేసి సరైన 10 అంకెల మొబైల్ నంబర్ ఎంటర్ చేయండి',
    errSendOtpFailed: 'OTP పంపడం కుదరలేదు. దయచేసి మొబైల్ నంబర్ చెక్ చేయండి.',
    errNoLinkedStudent: 'ఈ నంబర్‌కు లింక్ అయిన విద్యార్థి ఎవరూ లేరు లేదా SMS సమస్య ఉంది.',

    // Parent OTP Step
    otpSentToPrefix: 'OTP పంపిన నంబర్: +91',
    editBtn: 'మార్చండి',
    otpLabel: '6 అంకెల వెరిఫికేషన్ కోడ్',
    otpPlaceholder: 'ఉదా. 123456',
    resendOtpLink: 'OTP మళ్ళీ పంపండి',
    verifySignInBtn: 'వెరిఫై చేసి లాగిన్ అవ్వండి',
    errEnterOtp: 'దయచేసి 6 అంకెల OTP ఎంటర్ చేయండి',
    errInvalidOrExpiredOtp: 'OTP తప్పుగా ఉంది లేదా టైమ్ అయిపోయింది',
    errIncompleteResponse: 'లాగిన్ వివరాలు పూర్తిగా రాలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి.',
    errInvalidOtpRetry: 'తప్పు OTP. దయచేసి చెక్ చేసి మళ్ళీ ప్రయత్నించండి.',

    // Parent Select Ward Step
    selectWardHeading: 'విద్యార్థి ప్రొఫైల్ ఎంచుకోండి',
    selectWardSub:
      'ఈ నంబర్‌కు ఒకరి కంటే ఎక్కువ మంది విద్యార్థులు ఉన్నారు. లాగిన్ అవ్వడానికి విద్యార్థిని ఎంచుకోండి:',
    admPrefix: 'అడ్మిషన్:',
    errSelectStudent: 'విద్యార్థిని ఎంచుకోవడం కుదరలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి.',
    errSignInWard: 'ఎంచుకున్న విద్యార్థి కోసం లాగిన్ అవ్వడం కుదరలేదు.',

    // Footer
    securedByText: 'క్యాంపో యూనిఫైడ్ ఆథెంటికేషన్ ద్వారా సురక్షితం',
    supportText: 'సహాయం కావాలా? మీ క్యాంపస్ అడ్మినిస్ట్రేషన్‌ను సంప్రదించండి',

    // Forgot Password Screen
    forgotTitle: 'పాస్‌వర్డ్ మర్చిపోయారా?',
    forgotSubtitle: 'మీ పాస్‌వర్డ్‌ను రీసెట్ చేయడానికి మీ రిజిస్టర్ చేసిన ఫోన్ నంబర్‌ను ఎంటర్ చేయండి.',
    phoneLabel: 'ఫోన్ నంబర్',
    phonePlaceholder: 'ఉదా. 9876543210',
    sendNewPasswordBtn: 'కొత్త పాస్‌వర్డ్ పంపండి',
    resetSentTitle: 'కొత్త పాస్‌వర్డ్ పంపాము',
    resetSentDefaultPrefix: 'కొత్త పాస్‌వర్డ్ ఈ నంబర్‌కు పంపాము:',
    rollAdmissionNoPrefix: 'రోల్ / అడ్మిషన్ నం:',
    returnToLoginBtn: 'లాగిన్ పేజీకి వెళ్ళండి',
    alertPhoneRequiredTitle: 'ఫోన్ నంబర్ కావాలి',
    alertPhoneRequiredMsg: 'దయచేసి మీ రిజిస్టర్ చేసిన ఫోన్ నంబర్‌ను ఎంటర్ చేయండి.',
    alertInvalidPhoneTitle: 'తప్పు ఫోన్ నంబర్',
    alertInvalidPhoneMsg: 'దయచేసి సరైన 10 అంకెల ఫోన్ నంబర్‌ను ఎంటర్ చేయండి.',
    alertRequestFailedTitle: 'రిక్వెస్ట్ ఫెయిల్ అయింది',
    alertCouldNotResetMsg: 'పాస్‌వర్డ్ రీసెట్ చేయడం కుదరలేదు.',
    alertCouldNotProcessMsg:
      'రిక్వెస్ట్ ప్రాసెస్ చేయడం కుదరలేదు. దయచేసి అడ్మినిస్ట్రేటర్‌ను సంప్రదించండి.',
    alertOkBtn: 'సరే',
    alertUnderstoodBtn: 'అర్థమైంది',
  },
} as const;

export type AuthTextKey = keyof typeof AUTH_TRANSLATIONS.en;

let currentAuthLanguage: AuthLanguage = 'en';
let hasLoadedFromStorage = false;
const listeners = new Set<(lang: AuthLanguage) => void>();

async function ensureLanguageLoaded() {
  if (hasLoadedFromStorage) return;
  hasLoadedFromStorage = true;
  try {
    const saved = await AsyncStorage.getItem(LOGIN_LANGUAGE_STORAGE_KEY);
    if (saved === 'en' || saved === 'te') {
      currentAuthLanguage = saved;
      listeners.forEach((listener) => listener(saved));
    }
  } catch {
    // Ignore storage read errors and keep default English
  }
}

export function setAuthLanguage(lang: AuthLanguage) {
  currentAuthLanguage = lang;
  hasLoadedFromStorage = true;
  listeners.forEach((listener) => listener(lang));
  AsyncStorage.setItem(LOGIN_LANGUAGE_STORAGE_KEY, lang).catch(() => {});
}

export function useLoginLanguage() {
  const [language, setLocalLanguage] = useState<AuthLanguage>(currentAuthLanguage);

  useEffect(() => {
    listeners.add(setLocalLanguage);
    ensureLanguageLoaded();
    return () => {
      listeners.delete(setLocalLanguage);
    };
  }, []);

  const updateLanguage = useCallback((lang: AuthLanguage) => {
    setAuthLanguage(lang);
  }, []);

  return {
    language,
    setLanguage: updateLanguage,
    t: AUTH_TRANSLATIONS[language],
  };
}
