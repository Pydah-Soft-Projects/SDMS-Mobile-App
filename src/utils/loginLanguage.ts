import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type AuthLanguage = 'en' | 'te';

const LOGIN_LANGUAGE_STORAGE_KEY = '@sdms_login_language';

export const AUTH_TRANSLATIONS = {
  en: {
    // Header & Branding
    welcomeTitle: 'Welcome Back Buddy',
    parentPortalTitle: 'Parent Portal',

    // Role Tabs
    studentTab: 'Student',
    parentTab: 'Parent',

    // Student Login
    identifierLabel: 'Roll Number / PIN / Email',
    identifierPlaceholder: 'e.g. 246T1A0301 or PIN',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter your password',
    forgotPasswordLink: 'Forgot Password?',
    signInStudentBtn: 'Sign In as Student',

    // Student Errors
    errMissingIdentifier: 'Please enter your Roll Number, PIN, or Email',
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
    welcomeTitle: 'వెల్కమ్ బ్యాక్ బడ్డీ',
    parentPortalTitle: 'పేరెంట్ పోర్టల్',

    // Role Tabs
    studentTab: 'స్టూడెంట్',
    parentTab: 'పేరెంట్',

    // Student Login
    identifierLabel: 'రోల్ నంబర్ / పిన్ / ఈమెయిల్',
    identifierPlaceholder: 'ఇ.జి. 246T1A0301 ఆర్ పిన్',
    passwordLabel: 'పాస్‌వర్డ్',
    passwordPlaceholder: 'ఎంటర్ యువర్ పాస్‌వర్డ్',
    forgotPasswordLink: 'ఫర్గాట్ పాస్‌వర్డ్?',
    signInStudentBtn: 'సైన్ ఇన్ యాజ్ స్టూడెంట్',

    // Student Errors
    errMissingIdentifier: 'ప్లీజ్ ఎంటర్ యువర్ రోల్ నంబర్, పిన్, ఆర్ ఈమెయిల్',
    errMissingPassword: 'ప్లీజ్ ఎంటర్ యువర్ పాస్‌వర్డ్',
    errUnableSignIn: 'అనేబుల్ టు సైన్ ఇన్. ప్లీజ్ చెక్ యువర్ డీటెయిల్స్ అండ్ ట్రై ఎగైన్.',
    errUnableConnect: 'అనేబుల్ టు కనెక్ట్. చెక్ యువర్ ఇంటర్నెట్ కనెక్షన్ అండ్ ట్రై ఎగైన్.',

    // Parent Mobile Step
    parentMobileLabel: 'రిజిస్టర్డ్ మొబైల్ నంబర్',
    parentMobilePlaceholder: 'ఇ.జి. 9876543210',
    parentNotice:
      'వీ విల్ సెండ్ ఎ వన్-టైమ్ పాస్‌వర్డ్ (ఓటీపీ) టు ది మొబైల్ నంబర్ రిజిస్టర్డ్ ఇన్ యువర్ వార్డ్స్ కాలేజ్ రికార్డ్స్.',
    sendOtpBtn: 'సెండ్ ఓటీపీ',
    errInvalidMobile: 'ప్లీజ్ ఎంటర్ ఎ వాలిడ్ 10-డిజిట్ మొబైల్ నంబర్',
    errSendOtpFailed: 'ఫెయిల్డ్ టు సెండ్ ఓటీపీ. ప్లీజ్ చెక్ ది మొబైల్ నంబర్.',
    errNoLinkedStudent: 'నో లింక్డ్ స్టూడెంట్ ఫౌండ్ ఫర్ దిస్ నంబర్ ఆర్ ఎస్ఎంఎస్ ఎర్రర్.',

    // Parent OTP Step
    otpSentToPrefix: 'ఓటీపీ సెంట్ టు +91',
    editBtn: 'ఎడిట్',
    otpLabel: '6-డిజిట్ వెరిఫికేషన్ కోడ్',
    otpPlaceholder: 'ఇ.జి. 123456',
    resendOtpLink: 'రీసెండ్ ఓటీపీ',
    verifySignInBtn: 'వెరిఫై & సైన్ ఇన్',
    errEnterOtp: 'ప్లీజ్ ఎంటర్ ది 6-డిజిట్ ఓటీపీ',
    errInvalidOrExpiredOtp: 'ఇన్వాలిడ్ ఆర్ ఎక్స్‌పైర్డ్ ఓటీపీ',
    errIncompleteResponse: 'లాగిన్ రెస్పాన్స్ ఇన్‌కంప్లీట్. ప్లీజ్ ట్రై ఎగైన్.',
    errInvalidOtpRetry: 'ఇన్వాలిడ్ ఓటీపీ. ప్లీజ్ చెక్ అండ్ ట్రై ఎగైన్.',

    // Parent Select Ward Step
    selectWardHeading: 'సెలెక్ట్ వార్డ్ ప్రొఫైల్',
    selectWardSub: 'మల్టిపుల్ స్టూడెంట్స్ ఆర్ లింక్డ్ టు దిస్ నంబర్. సెలెక్ట్ విచ్ వార్డ్ టు సైన్ ఇన్‌టు:',
    admPrefix: 'యాడ్మ్:',
    errSelectStudent: 'కుడ్ నాట్ సెలెక్ట్ స్టూడెంట్. ప్లీజ్ రీట్రై.',
    errSignInWard: 'ఫెయిల్డ్ టు సైన్ ఇన్ ఫర్ సెలెక్టెడ్ వార్డ్.',

    // Footer
    securedByText: 'సెక్యూర్డ్ బై క్యాంపో యూనిఫైడ్ ఆథెంటికేషన్',
    supportText: 'నీడ్ అసిస్టెన్స్? రీచ్ అవుట్ టు యువర్ క్యాంపస్ అడ్మినిస్ట్రేషన్',

    // Forgot Password Screen
    forgotTitle: 'ఫర్గాట్ పాస్‌వర్డ్',
    forgotSubtitle: 'ఎంటర్ యువర్ రిజిస్టర్డ్ ఫోన్ నంబర్ టు రీసెట్ యువర్ పాస్‌వర్డ్.',
    phoneLabel: 'ఫోన్ నంబర్',
    phonePlaceholder: 'ఇ.జి. 9876543210',
    sendNewPasswordBtn: 'సెండ్ న్యూ పాస్‌వర్డ్',
    resetSentTitle: 'పాస్‌వర్డ్ రీసెట్ సెంట్',
    resetSentDefaultPrefix: 'న్యూ పాస్‌వర్డ్ హాజ్ బీన్ సెంట్ టు',
    rollAdmissionNoPrefix: 'రోల్ / అడ్మిషన్ నం:',
    returnToLoginBtn: 'రిటర్న్ టు లాగిన్',
    alertPhoneRequiredTitle: 'ఫోన్ రిక్వైర్డ్',
    alertPhoneRequiredMsg: 'ప్లీజ్ ఎంటర్ యువర్ రిజిస్టర్డ్ ఫోన్ నంబర్.',
    alertInvalidPhoneTitle: 'ఇన్వాలిడ్ ఫోన్',
    alertInvalidPhoneMsg: 'ప్లీజ్ ఎంటర్ ఎ వాలిడ్ 10-డిజిట్ ఫోన్ నంబర్.',
    alertRequestFailedTitle: 'రిక్వెస్ట్ ఫెయిల్డ్',
    alertCouldNotResetMsg: 'కుడ్ నాట్ రీసెట్ పాస్‌వర్డ్.',
    alertCouldNotProcessMsg: 'కుడ్ నాట్ ప్రాసెస్ రిక్వెస్ట్. ప్లీజ్ కాంటాక్ట్ ది అడ్మినిస్ట్రేటర్.',
    alertOkBtn: 'ఒకే',
    alertUnderstoodBtn: 'అండర్‌స్టుడ్',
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
