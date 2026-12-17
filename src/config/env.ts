import Constants from 'expo-constants';
import { Platform } from 'react-native';
import logger from '../utils/logger';

// Resolve environment defined via EAS Build or local .env
const appEnv =
  process.env.EXPO_PUBLIC_APP_ENV ||
  Constants.expoConfig?.extra?.APP_ENV ||
  (__DEV__ ? 'development' : 'production');

// Smart host detection: Extract developer computer IP from Expo hostUri or use known LAN IP
export const getAutoDetectedHost = (): string => {
  try {
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any)?.manifest2?.extra?.expoGo?.debuggerHost;
    if (hostUri) {
      const ip = hostUri.split(':')[0];
      if (
        ip &&
        ip !== 'localhost' &&
        ip !== '127.0.0.1' &&
        !ip.includes('exp.direct') &&
        !ip.includes('ngrok')
      ) {
        return ip;
      }
    }
  } catch {
    // fallback
  }

  // Developer local LAN IP
  return '192.168.2.240';
};

/**
 * Automatically rewrites localhost/127.0.0.1 URLs to the host computer LAN IP
 * so physical mobile devices and emulators can reach local development services.
 */
export const resolveHostForMobile = (url: string): string => {
  if (!url) return '';
  if (Platform.OS !== 'web' && (url.includes('localhost') || url.includes('127.0.0.1'))) {
    const hostIp = getAutoDetectedHost();
    return url.replace('localhost', hostIp).replace('127.0.0.1', hostIp);
  }
  return url;
};

let rawApiUrl =
  process.env.EXPO_PUBLIC_API_URL ||
  Constants.expoConfig?.extra?.API_URL ||
  'https://sdms.pydah.edu.in/api';

// Automatically replace localhost/127.0.0.1 with machine's LAN IP
rawApiUrl = resolveHostForMobile(rawApiUrl);

// Clean trailing slash and ensure it ends with /api
const normalizeUrl = (url: string) => {
  const clean = url.trim().replace(/\/$/, '');
  return clean.endsWith('/api') ? clean : `${clean}/api`;
};

export let API_BASE_URL = normalizeUrl(rawApiUrl);
export let STATIC_BASE_URL = API_BASE_URL.replace(/\/api$/, '');

// Dynamic switcher for runtime URL adjustments
export const setRuntimeApiUrl = (newUrl: string) => {
  API_BASE_URL = normalizeUrl(resolveHostForMobile(newUrl));
  STATIC_BASE_URL = API_BASE_URL.replace(/\/api$/, '');
  logger.info('ENV', `Backend URL changed to: ${API_BASE_URL}`);
};

export const CRM_BACKEND_URL =
  process.env.EXPO_PUBLIC_CRM_BACKEND_URL ||
  Constants.expoConfig?.extra?.CRM_BACKEND_URL ||
  'https://crm.pydah.edu.in';

let rawGatewayUrl =
  process.env.EXPO_PUBLIC_GATEWAY_URL ||
  process.env.EXPO_PUBLIC_PPG_BASE_URL ||
  Constants.expoConfig?.extra?.GATEWAY_URL ||
  'https://ppg-backend.pydah.edu.in/api/v1';

export const PPG_GATEWAY_URL = resolveHostForMobile(rawGatewayUrl);

let rawSdkUrl =
  process.env.EXPO_PUBLIC_PPG_SDK_URL ||
  process.env.EXPO_PUBLIC_PPD_SDK_URL ||
  Constants.expoConfig?.extra?.PPG_SDK_URL ||
  Constants.expoConfig?.extra?.PPD_SDK_URL ||
  'https://ppg-backend.pydah.edu.in/sdk/ppg.js';

export const PPG_SDK_URL = resolveHostForMobile(rawSdkUrl);
export const PPD_SDK_URL = PPG_SDK_URL; // Alias for backward compatibility / user preference

// CRT Training Portal base URL (same as web VITE_CRT_APP_URL)
// Direct database connections (FEE_MONGO_URI, CRT_MONGO_URI) reside on the backend.
export const CRT_APP_URL =
  process.env.EXPO_PUBLIC_CRT_APP_URL ||
  Constants.expoConfig?.extra?.CRT_APP_URL ||
  'https://crt.pydah.edu.in';

export const ENV = {
  get appEnv() {
    return appEnv;
  },
  get apiUrl() {
    return API_BASE_URL;
  },
  get staticUrl() {
    return STATIC_BASE_URL;
  },
  crmUrl: CRM_BACKEND_URL,
  ppgUrl: PPG_GATEWAY_URL,
  ppgSdkUrl: PPG_SDK_URL,
  ppdSdkUrl: PPD_SDK_URL,
  crtUrl: CRT_APP_URL,
  isDev: appEnv === 'development',
  isPreview: appEnv === 'preview',
  isProd: appEnv === 'production',
};

logger.info('ENV', `Resolved Target API [${appEnv}] -> ${API_BASE_URL}`);
logger.info('ENV', `Resolved PPG/PPD SDK -> ${PPG_SDK_URL}`);

export default ENV;
