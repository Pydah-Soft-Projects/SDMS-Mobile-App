import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { API_BASE_URL, STATIC_BASE_URL } from './env';
import logger from '../utils/logger';
import { reportNetworkStatus } from '../utils/networkStatus';

export const STORAGE_KEYS = {
  TOKEN: 'pydah_auth_token',
  USER: 'pydah_auth_user',
  USER_TYPE: 'pydah_auth_user_type',
};

// Create configured Axios instance
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    ...(Platform.OS !== 'web' ? { 'X-Client-Type': 'mobile' } : {}),
  },
});

// Broadcast listener callback for session expiry
type SessionExpiryListener = () => void;
let onSessionExpiry: SessionExpiryListener | null = null;

export const setSessionExpiryHandler = (handler: SessionExpiryListener) => {
  onSessionExpiry = handler;
};

// Request Interceptor: Attach JWT bearer token
api.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    // Keep baseURL synchronized with any runtime change
    config.baseURL = API_BASE_URL;

    try {
      if (config.headers && Platform.OS !== 'web') {
        config.headers['X-Client-Type'] = 'mobile';
      }
      const token = await AsyncStorage.getItem(STORAGE_KEYS.TOKEN);
      if (token && config.headers) {
        if (!config.headers.Authorization) {
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
    } catch (e) {
      // Ignored
    }

    return config;
  },
  (error) => {
    logger.error('API', 'Request preparation error', error.message);
    return Promise.reject(error);
  }
);

// Response Interceptor: Handle errors and 401 Unauthorized
api.interceptors.response.use(
  (response) => {
    reportNetworkStatus(true);
    return response;
  },
  async (error: AxiosError) => {
    if (axios.isCancel(error)) {
      logger.warn('API', 'Request canceled', error.message);
      return Promise.reject(error);
    }

    if (!error.response) {
      reportNetworkStatus(false);
    } else {
      reportNetworkStatus(true);
    }

    const status = error.response?.status;
    const fullUrl = `${error.config?.baseURL || ''}${error.config?.url || ''}`;
    const errData = error.response?.data as any;
    const errMsg = errData?.message || errData?.error || error.message || 'Network Error';

    logger.apiErr(fullUrl, `HTTP ${status || 'ERR'}: ${errMsg}`, {
      status,
      data: errData,
      networkError: !error.response,
    });

    // Ignore 401 for explicit login attempts
    const isLoginEndpoint =
      fullUrl.includes('/login') ||
      fullUrl.includes('/unified-login') ||
      fullUrl.includes('/otp/verify') ||
      fullUrl.includes('/sso-session');

    // Handle 401 Unauthorized: clear session when token has expired, is invalid, or revoked
    if (status === 401 && !isLoginEndpoint) {
      logger.warn('AUTH', 'Received 401 Unauthorized response', { fullUrl, errMsg });
      const errMsgLower = (errMsg || '').toLowerCase();
      const isSessionInvalid =
        fullUrl.includes('/auth/verify') ||
        errMsgLower.includes('expired') ||
        errMsgLower.includes('invalid') ||
        errMsgLower.includes('token') ||
        errData?.deactivated ||
        errData?.revoked ||
        errData?.message === 'Account deactivated';

      if (isSessionInvalid) {
        logger.warn('AUTH', 'Session invalid or expired - clearing stored credentials');
        try {
          await AsyncStorage.multiRemove([
            STORAGE_KEYS.TOKEN,
            STORAGE_KEYS.USER,
            STORAGE_KEYS.USER_TYPE,
          ]);
          if (onSessionExpiry) {
            onSessionExpiry();
          }
        } catch (e) {
          logger.error('AUTH', 'Error clearing session storage', e);
        }
      }
    }

    return Promise.reject(error);
  }
);

// Helper function to resolve static file/upload URLs
export const getStaticFileUrl = (path?: string | null): string => {
  if (!path) return '';
  if (path.startsWith('data:')) return path;

  // Rewrite localhost / 127.0.0.1 to active host for mobile devices
  if (path.includes('localhost:') || path.includes('127.0.0.1:')) {
    return path.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, STATIC_BASE_URL);
  }

  // Force HTTPS on all hosted Pydah domains to prevent Android cleartext HTTP blocking
  let resolved = path.trim();
  if (resolved.startsWith('http://sdms.pydah.edu.in')) {
    resolved = resolved.replace(/^http:\/\/sdms\.pydah\.edu\.in/i, 'https://sdms.pydah.edu.in');
  } else if (resolved.startsWith('http://crm.pydah.edu.in')) {
    resolved = resolved.replace(/^http:\/\/crm\.pydah\.edu\.in/i, 'https://crm.pydah.edu.in');
  } else if (STATIC_BASE_URL.startsWith('https://') && resolved.startsWith('http://') && resolved.includes('pydah.edu.in')) {
    resolved = resolved.replace(/^http:/i, 'https:');
  }

  if (resolved.startsWith('http://') || resolved.startsWith('https://')) return resolved;

  // Handle direct API paths like /api/announcements/1/image
  if (resolved.startsWith('/api/') || resolved.startsWith('api/')) {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${STATIC_BASE_URL}${cleanPath}`;
  }

  const cleanPath = resolved.startsWith('/') ? resolved.substring(1) : resolved;
  if (cleanPath.startsWith('uploads/')) {
    return `${STATIC_BASE_URL}/${cleanPath}`;
  }
  return `${STATIC_BASE_URL}/uploads/${cleanPath}`;
};

export default api;
