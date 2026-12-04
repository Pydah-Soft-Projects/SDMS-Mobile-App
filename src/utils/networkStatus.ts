import { useEffect, useState, useCallback } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { API_BASE_URL } from '../config/env';

type Listener = (isOffline: boolean) => void;

let currentIsOffline = false;
const listeners = new Set<Listener>();
let checkInFlight: Promise<boolean> | null = null;

const notifyListeners = () => {
  listeners.forEach((fn) => {
    try {
      fn(currentIsOffline);
    } catch {
      // ignore listener errors
    }
  });
};

export const getIsOffline = () => currentIsOffline;

export const reportNetworkStatus = (online: boolean) => {
  const nextOffline = !online;
  if (nextOffline !== currentIsOffline) {
    currentIsOffline = nextOffline;
    notifyListeners();
  }
};

export const checkInternetConnection = async (): Promise<boolean> => {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false) {
    reportNetworkStatus(false);
    return false;
  }

  if (checkInFlight) return checkInFlight;

  checkInFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      // Probe lightweight 204 endpoint first, fallback to API base URL
      const probeUrl = Platform.OS === 'web' ? API_BASE_URL : 'https://clients3.google.com/generate_204';
      await fetch(probeUrl, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      });
      reportNetworkStatus(true);
      return true;
    } catch {
      // Fallback check to backend base URL in case Google 204 is blocked on campus Wi-Fi
      try {
        const controller2 = new AbortController();
        const timer2 = setTimeout(() => controller2.abort(), 3500);
        try {
          await fetch(API_BASE_URL, {
            method: 'HEAD',
            cache: 'no-store',
            signal: controller2.signal,
          });
          reportNetworkStatus(true);
          return true;
        } finally {
          clearTimeout(timer2);
        }
      } catch {
        reportNetworkStatus(false);
        return false;
      }
    } finally {
      clearTimeout(timer);
      checkInFlight = null;
    }
  })();

  return checkInFlight;
};

export const useNetworkStatus = () => {
  const [isOffline, setIsOffline] = useState<boolean>(currentIsOffline);

  useEffect(() => {
    const handler: Listener = (offline) => setIsOffline(offline);
    listeners.add(handler);
    checkInternetConnection();

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        checkInternetConnection();
      }
    });

    return () => {
      listeners.delete(handler);
      sub.remove();
    };
  }, []);

  // While offline, re-check every 6 seconds so UI recovers automatically when internet returns
  useEffect(() => {
    if (!isOffline) return;
    const interval = setInterval(() => {
      checkInternetConnection();
    }, 6000);
    return () => clearInterval(interval);
  }, [isOffline]);

  const retry = useCallback(() => checkInternetConnection(), []);

  return { isOffline, retry };
};
