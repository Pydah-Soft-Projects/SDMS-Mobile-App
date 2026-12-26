import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  Linking,
  Alert,
  Platform,
  Dimensions,
  useWindowDimensions,
  ScrollView,
  Image,
  Text,
  Animated,
  Easing,
  AppState,
  Share,
} from 'react-native';
import { useRouter } from 'expo-router';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bus,
  MapPin,
  Navigation,
  Clock,
  Phone,
  ShieldCheck,
  AlertCircle,
  Calendar,
  ChevronRight,
  Search,
  X,
  ExternalLink,
  Compass,
  RotateCw,
  CheckCircle2,
  Building2,
  Flag,
  User,
  Radio,
  Crosshair,
  ArrowRight,
  ArrowLeft,
  ArrowDown,
  Check,
  Share2,
} from 'lucide-react-native';
import api from '../config/api';
import notificationService from '../services/notificationService';
import SweetAlert from './SweetAlert';
import { TransportSkeleton } from './SkeletonLoader';
import { useParentTranslation } from '../utils/parentTranslations';

const RNWebView = WebView as any;
const SHOW_TRANSPORT_PASS_DETAILS: boolean = false;

/* ── Scheduled Commencement & Terminus Timing Constants ─────────────── */
const MORNING_ORIGIN_START_TIME = '07:00 AM';
const MORNING_CAMPUS_END_TIME = '08:15 AM';
const EVENING_CAMPUS_START_TIME = '04:30 PM';
const EVENING_ORIGIN_END_TIME = '05:45 PM';

/* ── Helper: Add minutes to time string ("07:00 AM") ────────────────── */
const addMinutesToTimeStr = (baseTimeStr: string, minutesToAdd: number): string => {
  try {
    const parts = baseTimeStr.split(' ');
    const [hStr, mStr] = parts[0].split(':');
    let h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    const isPM = parts[1] === 'PM';
    if (isPM && h < 12) h += 12;
    if (!isPM && h === 12) h = 0;

    const totalMinutes = h * 60 + m + Math.round(minutesToAdd);
    const resH = Math.floor(totalMinutes / 60) % 24;
    const resM = totalMinutes % 60;
    const resAmpm = resH >= 12 ? 'PM' : 'AM';
    const formattedH = resH % 12 || 12;
    const formattedM = resM < 10 ? `0${resM}` : resM;
    return `${formattedH}:${formattedM} ${resAmpm}`;
  } catch {
    return baseTimeStr;
  }
};

/* ── Helper: Haversine distance in KM ────────────────────────────────── */
const calculateDistanceKm = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

/* ── Helper: Compass Heading Direction ───────────────────────────────── */
const getCompassDirection = (deg?: number | null): string => {
  if (deg == null || isNaN(deg) || deg < 0) return '';
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return directions[index];
};

const projectOntoPolyRange = (
  pt: [number, number],
  poly: Array<[number, number]>,
  minSegIdx = 0,
  maxSegIdx: number | null = null
) => {
  if (!Array.isArray(poly) || poly.length < 2) return null;
  const start = Math.max(0, minSegIdx);
  const end = maxSegIdx != null ? Math.min(poly.length - 2, maxSegIdx) : poly.length - 2;
  let best: { segIdx: number; t: number; point: [number, number]; distKm: number } | null = null;
  for (let i = start; i <= end; i++) {
    const p1 = poly[i];
    const p2 = poly[i + 1];
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const lenSq = dx * dx + dy * dy;
    let t = lenSq > 0 ? ((pt[0] - p1[0]) * dx + (pt[1] - p1[1]) * dy) / lenSq : 0;
    t = Math.max(0, Math.min(1, t));
    const proj: [number, number] = [p1[0] + t * dx, p1[1] + t * dy];
    const distKm = calculateDistanceKm(pt[0], pt[1], proj[0], proj[1]);
    if (!best || distKm < best.distKm) {
      best = { segIdx: i, t, point: proj, distKm };
    }
  }
  return best;
};

const computeBusRouteProgress = (
  stages: any[],
  liveLocation: any,
  isMoving = true,
  routePolyline: Array<[number, number]> | null = null
) => {
  if (!Array.isArray(stages) || stages.length === 0) {
    return {
      hasGps: false,
      atStageIndex: null as number | null,
      inTransitAfterIdx: null as number | null,
      reachedIdx: -1,
      progressPct: 0,
      statusText: '',
    };
  }
  const busLat = Number(liveLocation?.latitude);
  const busLng = Number(liveLocation?.longitude);
  if (!Number.isFinite(busLat) || !Number.isFinite(busLng) || (busLat === 0 && busLng === 0)) {
    return {
      hasGps: false,
      atStageIndex: null as number | null,
      inTransitAfterIdx: null as number | null,
      reachedIdx: -1,
      progressPct: 0,
      statusText: '',
    };
  }

  let nearestIdx = 0;
  let nearestDist = Infinity;
  const dists = stages.map((s, idx) => {
    const d = calculateDistanceKm(busLat, busLng, Number(s.latitude), Number(s.longitude));
    if (d < nearestDist) {
      nearestDist = d;
      nearestIdx = idx;
    }
    return d;
  });

  // Bus parked at the starting stage / campus before trip begins
  if (!isMoving && nearestIdx === 0 && nearestDist <= 2.5) {
    return {
      hasGps: true,
      atStageIndex: nearestDist <= 0.15 ? 0 : (null as number | null),
      inTransitAfterIdx: null as number | null,
      reachedIdx: -1,
      progressPct: 0,
      statusText: `At ${stages[0].stageName} · Not started`,
    };
  }

  if (nearestDist <= 0.25) {
    return {
      hasGps: true,
      atStageIndex: nearestIdx,
      inTransitAfterIdx: null as number | null,
      reachedIdx: nearestIdx,
      progressPct: stages.length > 1 ? (nearestIdx / (stages.length - 1)) * 100 : 100,
      statusText: `At ${stages[nearestIdx].stageName}`,
    };
  }

  if (stages.length === 1) {
    return {
      hasGps: true,
      atStageIndex: 0,
      inTransitAfterIdx: null as number | null,
      reachedIdx: isMoving ? 0 : -1,
      progressPct: isMoving ? 100 : 0,
      statusText: `Near ${stages[0].stageName}`,
    };
  }

  // Score every segment by perpendicular distance to segment line (favoring interior 0.01 < t < 0.99 over clamped endpoints)
  let bestSegIdx = 0;
  let bestScore = Infinity;
  let bestT = 0;
  let bestDetour = Infinity;
  let bestSegLenKm = 0;
  for (let i = 0; i < stages.length - 1; i++) {
    const aLat = Number(stages[i].latitude);
    const aLng = Number(stages[i].longitude);
    const bLat = Number(stages[i + 1].latitude);
    const bLng = Number(stages[i + 1].longitude);
    const abLat = bLat - aLat;
    const abLng = bLng - aLng;
    const abLenSq = abLat * abLat + abLng * abLng;
    const t =
      abLenSq > 1e-12
        ? Math.max(0, Math.min(1, ((busLat - aLat) * abLat + (busLng - aLng) * abLng) / abLenSq))
        : 0;
    const projLat = aLat + t * abLat;
    const projLng = aLng + t * abLng;
    const perpDistKm = calculateDistanceKm(busLat, busLng, projLat, projLng);
    const segLen = calculateDistanceKm(aLat, aLng, bLat, bLng);
    const detour = dists[i] + dists[i + 1] - segLen;
    const score = perpDistKm + (t <= 0.01 || t >= 0.99 ? 0.5 : 0);
    if (score < bestScore - 1e-4 || (Math.abs(score - bestScore) <= 1e-4 && i > bestSegIdx)) {
      bestScore = score;
      bestSegIdx = i;
      bestT = t;
      bestDetour = detour;
      bestSegLenKm = segLen;
    }
  }

  if (!isMoving && nearestDist > 2.5 && bestDetour > 2.5) {
    return {
      hasGps: true,
      atStageIndex: null as number | null,
      inTransitAfterIdx: null as number | null,
      reachedIdx: -1,
      progressPct: 0,
      statusText: 'Waiting to start route',
    };
  }

  // Prefer road-snapped polyline arc-length progress when available and consistent with direct segment length
  if (Array.isArray(routePolyline) && routePolyline.length >= 2) {
    const cumDists = [0];
    for (let i = 0; i < routePolyline.length - 1; i++) {
      cumDists.push(
        cumDists[i] +
          calculateDistanceKm(
            routePolyline[i][0],
            routePolyline[i][1],
            routePolyline[i + 1][0],
            routePolyline[i + 1][1]
          )
      );
    }
    const stageProjList: Array<{ segIdx: number; cum: number }> = [];
    let searchMinIdx = 0;
    for (let k = 0; k < stages.length; k++) {
      const sp = projectOntoPolyRange(
        [Number(stages[k].latitude), Number(stages[k].longitude)],
        routePolyline,
        searchMinIdx
      );
      if (sp) {
        const segKm = calculateDistanceKm(
          routePolyline[sp.segIdx][0],
          routePolyline[sp.segIdx][1],
          routePolyline[sp.segIdx + 1][0],
          routePolyline[sp.segIdx + 1][1]
        );
        const cum = cumDists[sp.segIdx] + sp.t * segKm;
        stageProjList.push({ segIdx: sp.segIdx, cum });
        searchMinIdx = sp.segIdx;
      } else {
        const prev = stageProjList[stageProjList.length - 1] || { segIdx: 0, cum: 0 };
        stageProjList.push(prev);
      }
    }
    const segStart = stageProjList[bestSegIdx];
    const segEnd = stageProjList[bestSegIdx + 1];
    const polySpanKm = segStart && segEnd ? segEnd.cum - segStart.cum : 0;
    if (polySpanKm > 0.01 && (bestSegLenKm <= 0.1 || polySpanKm <= bestSegLenKm * 2.5)) {
      const localProj = projectOntoPolyRange(
        [busLat, busLng],
        routePolyline,
        segStart.segIdx,
        Math.max(segStart.segIdx, segEnd.segIdx)
      );
      if (localProj && localProj.distKm <= 2.5) {
        const segKm = calculateDistanceKm(
          routePolyline[localProj.segIdx][0],
          routePolyline[localProj.segIdx][1],
          routePolyline[localProj.segIdx + 1][0],
          routePolyline[localProj.segIdx + 1][1]
        );
        const busCum = cumDists[localProj.segIdx] + localProj.t * segKm;
        const polyT = Math.max(0, Math.min(1, (busCum - segStart.cum) / polySpanKm));
        const polyPct = Math.max(
          0,
          Math.min(100, ((bestSegIdx + polyT) / (stages.length - 1)) * 100)
        );
        return {
          hasGps: true,
          atStageIndex: null as number | null,
          inTransitAfterIdx: bestSegIdx,
          reachedIdx: bestSegIdx,
          progressPct: polyPct,
          segProgressPct: Math.max(0, Math.min(100, polyT * 100)),
          statusText: `Between ${stages[bestSegIdx].stageName} → ${stages[bestSegIdx + 1].stageName}`,
        };
      }
    }
  }

  const progressPct = Math.max(0, Math.min(100, ((bestSegIdx + bestT) / (stages.length - 1)) * 100));

  return {
    hasGps: true,
    atStageIndex: null as number | null,
    inTransitAfterIdx: bestSegIdx,
    reachedIdx: bestSegIdx,
    progressPct,
    segProgressPct: Math.max(0, Math.min(100, bestT * 100)),
    statusText: `Between ${stages[bestSegIdx].stageName} → ${stages[bestSegIdx + 1].stageName}`,
  };
};

const computeRouteDistanceKm = (
  stages: any[],
  busLat: number,
  busLng: number,
  reachedIdx: number,
  targetIdx: number
) => {
  if (!Array.isArray(stages) || targetIdx < 0 || targetIdx >= stages.length) return 0;
  const startIdx = Math.max(0, reachedIdx + 1);
  if (targetIdx < startIdx) return 0;

  const firstStage = stages[startIdx];
  let totalKm = calculateDistanceKm(
    busLat,
    busLng,
    Number(firstStage.latitude),
    Number(firstStage.longitude)
  );
  const expectedIncreasing =
    Number(stages[stages.length - 1]?.distanceFromStart || 0) >=
    Number(stages[0]?.distanceFromStart || 0);

  for (let k = startIdx; k < targetIdx; k++) {
    const sA = stages[k];
    const sB = stages[k + 1];
    const dA = Number(sA?.distanceFromStart);
    const dB = Number(sB?.distanceFromStart);
    const validOrder = expectedIncreasing ? dB > dA : dB < dA;
    if (Number.isFinite(dA) && Number.isFinite(dB) && validOrder && (dA > 0 || dB > 0)) {
      totalKm += Math.abs(dB - dA);
    } else {
      totalKm +=
        calculateDistanceKm(
          Number(sA.latitude),
          Number(sA.longitude),
          Number(sB.latitude),
          Number(sB.longitude)
        ) * 1.2;
    }
  }
  return totalKm;
};

/* ── Props ──────────────────────────────────────────────────────────── */
interface StudentTransportViewProps {
  data: any;
  student?: any;
  onRefresh?: () => void;
  onMapTouchChange?: (touching: boolean) => void;
}

export const StudentTransportView: React.FC<StudentTransportViewProps> = ({
  data: initialData,
  student,
  onRefresh: parentRefresh,
  onMapTouchChange,
}) => {
  const router = useRouter();
  const { pt } = useParentTranslation();
  const admissionNo = student?.admission_number || student?.pin_no || '';
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isCompactScreen = screenWidth < 380;

  // Data & Telemetry States
  const [transportData, setTransportData] = useState<any>(initialData || null);
  const [liveBusData, setLiveBusData] = useState<any>(initialData?.liveLocation || null);
  const [loading, setLoading] = useState<boolean>(!initialData);
  const [lastPingTime, setLastPingTime] = useState<string>('Just now');
  const [showFullRouteModal, setShowFullRouteModal] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isRefreshingGps, setIsRefreshingGps] = useState<boolean>(false);

  // Opens directly with the 'bus' option active by default
  const insets = useSafeAreaInsets();
  const [heroCardHeight, setHeroCardHeight] = useState(190);
  const [mapFocusMode, setMapFocusMode] = useState<'bus' | 'stop' | 'campus' | 'fit'>('bus');
  const [isManualMapMove, setIsManualMapMove] = useState(false);
  const [animatedBusCoords, setAnimatedBusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [roadGeometry, setRoadGeometry] = useState<Array<[number, number]> | null>(null);
  const [isEveningTrip, setIsEveningTrip] = useState(() => new Date().getHours() >= 14);

  useEffect(() => {
    const timer = setInterval(() => {
      setIsEveningTrip(new Date().getHours() >= 14);
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const pollIntervalRef = useRef<any>(null);
  const webViewRef = useRef<any>(null);
  const mapFocusModeRef = useRef<'bus' | 'stop' | 'campus' | 'fit'>('bus');
  const isManualMapMoveRef = useRef<boolean>(false);
  const initialBusPosRef = useRef<{ lat: number; lng: number } | null>(null);

  // Dynamic responsive map height filling remaining screen below top header + hero card
  const responsiveMapHeight = useMemo(() => {
    const topBarAndGaps = 104;
    const available = screenHeight - insets.top - insets.bottom - heroCardHeight - topBarAndGaps;
    return Math.max(320, Math.round(available));
  }, [screenHeight, insets.top, insets.bottom, heroCardHeight]);

  // Sync initialData when parent updates
  useEffect(() => {
    if (initialData) {
      setTransportData(initialData);
      if (initialData.liveLocation) {
        setLiveBusData(initialData.liveLocation);
      }
    }
  }, [initialData]);

  // Fetch transport details from backend
  const fetchTransportDetails = useCallback(async () => {
    try {
      setLoading(true);
      const query = admissionNo ? `?admission_number=${encodeURIComponent(admissionNo)}` : '';
      const res = await api.get(`/transport/my-details${query}`);
      if (res.data && res.data.success) {
        setTransportData(res.data);
        if (res.data.liveLocation) {
          setLiveBusData(res.data.liveLocation);
        }
      }
    } catch (err: any) {
      console.warn('Failed to fetch transport details:', err?.message);
    } finally {
      setLoading(false);
    }
  }, [admissionNo]);

  // Initial load if no data passed
  useEffect(() => {
    if (!initialData) {
      fetchTransportDetails();
    }
  }, [initialData, fetchTransportDetails]);

  // Resolve active pass
  const activePass = transportData?.activePass || (transportData?.hasActivePass ? transportData?.route : null);
  const hasActivePass = Boolean(transportData?.hasActivePass && activePass);
  const busIdentifier = activePass?.busId || activePass?.routeId || activePass?.busDetails?.busNumber;

  // Poll GPS telemetry periodically every 10 seconds
  const fetchLiveGps = useCallback(async () => {
    if (!hasActivePass || !busIdentifier) return;
    try {
      setIsRefreshingGps(true);
      const cleanKey = encodeURIComponent(String(busIdentifier).trim());
      const res = await api.get(`/transport/gps/live-location/${cleanKey}`);
      if (res.data && res.data.success && res.data.data) {
        setLiveBusData(res.data.data);
        setLastPingTime('Just now');

        // Dynamically animate bus marker in WebView along route path without reloading map
        const loc = res.data.data.location;
        if (loc?.latitude && loc?.longitude && webViewRef.current) {
          const lat = Number(loc.latitude);
          const lng = Number(loc.longitude);
          const spd = Number(loc.speed || 0);
          const statusStr = String(loc.status || '').trim();
          const mov = statusStr.toLowerCase() === 'moving' || spd > 0;
          const hdg = Number(loc.heading || 0);
          const follow = mapFocusModeRef.current === 'bus' && !isManualMapMoveRef.current;
          const forceSnap = forceSnapNextRef.current;
          if (forceSnap) forceSnapNextRef.current = false;
          webViewRef.current.injectJavaScript(`
            if (typeof window.updateBusPosition === 'function') {
              window.updateBusPosition(${lat}, ${lng}, ${spd}, ${mov}, ${hdg}, ${follow}, ${forceSnap});
            }
            true;
          `);
        }
      }
    } catch {
      // Keep last known telemetry silently
    } finally {
      setIsRefreshingGps(false);
    }
  }, [hasActivePass, busIdentifier]);

  const forceSnapNextRef = useRef(false);

  // Skip replay animation when app returns from background: snap immediately to latest GPS point
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        forceSnapNextRef.current = true;
        fetchLiveGps();
      }
    });
    return () => sub.remove();
  }, [fetchLiveGps]);

  // 3-second polling interval (matching web) for smooth live vehicle tracking
  useEffect(() => {
    if (!hasActivePass || !busIdentifier) return;

    fetchLiveGps();
    pollIntervalRef.current = setInterval(() => {
      fetchLiveGps();
    }, 3000);

    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [hasActivePass, busIdentifier, fetchLiveGps]);

  // 10-second ping timer counter ticker
  useEffect(() => {
    const timer = setInterval(() => {
      setLastPingTime((prev) => {
        if (prev === 'Just now') return '10s ago';
        const match = prev.match(/(\d+)s/);
        if (match) {
          const secs = parseInt(match[1], 10) + 10;
          return `${secs}s ago`;
        }
        return 'Just now';
      });
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  // Live GPS Telemetry calculations
  const liveSpeed =
    liveBusData?.location?.speed != null ? Number(liveBusData.location.speed) : 0;
  const isMoving =
    liveBusData?.location?.status === 'Moving' || liveSpeed > 0;
  const ignitionActive = Boolean(liveBusData?.location?.ignition);
  const busHeading = liveBusData?.location?.heading || 0;

  // All route stages (include campus destination when route.stages stops before campus)
  const allRouteStages: any[] = useMemo(() => {
    if (!activePass?.routeDetails?.stages || !Array.isArray(activePass.routeDetails.stages)) {
      return [];
    }
    const stages = activePass.routeDetails.stages.filter(
      (s: any) => s.latitude && s.longitude
    );
    const dest = activePass?.routeDetails?.destination;
    const destLat = Number(dest?.latitude);
    const destLng = Number(dest?.longitude);
    if (
      stages.length > 0 &&
      Number.isFinite(destLat) &&
      Number.isFinite(destLng) &&
      destLat !== 0
    ) {
      const hasCampus = stages.some(
        (s: any) =>
          s.isCampusDestination ||
          (s.stageName && s.stageName.toUpperCase().includes('PYDAH')) ||
          calculateDistanceKm(Number(s.latitude), Number(s.longitude), destLat, destLng) <= 0.35
      );
      if (!hasCampus) {
        return [
          ...stages,
          {
            _id: 'campus_destination',
            stageName: dest.name || 'Pydah College Campus',
            latitude: destLat,
            longitude: destLng,
            isCampusDestination: true,
            distanceFromStart: activePass?.routeDetails?.totalDistance || null,
            distanceToDestination: 0,
          },
        ];
      }
    }
    return stages;
  }, [activePass]);

  // Total route distance in KM
  const totalRouteDistanceKm = useMemo(() => {
    if (activePass?.routeDetails?.totalDistance) {
      return Number(activePass.routeDetails.totalDistance);
    }
    if (allRouteStages.length > 0) {
      const last = allRouteStages[allRouteStages.length - 1];
      if (last?.distanceFromStart) {
        return Number(last.distanceFromStart);
      }
    }
    return 30;
  }, [activePass, allRouteStages]);

  // Stage Timing Calculator
  const getStageMetrics = useCallback(
    (stage: any) => {
      const distFromStart = Number(stage.distanceFromStart) || 0;
      const distToCampus =
        stage.distanceToDestination != null
          ? Number(stage.distanceToDestination)
          : Math.max(0, totalRouteDistanceKm - distFromStart);

      const morningTravelMins = Math.round((distFromStart / 35) * 60);
      const morningScheduledTime = addMinutesToTimeStr(
        MORNING_ORIGIN_START_TIME,
        morningTravelMins
      );
      const morningTravelTimeStr =
        morningTravelMins >= 60
          ? `${Math.floor(morningTravelMins / 60)}h ${morningTravelMins % 60}m`
          : `${morningTravelMins}m`;

      const eveningTravelMins = Math.round((distToCampus / 35) * 60);
      const eveningScheduledTime = addMinutesToTimeStr(
        EVENING_CAMPUS_START_TIME,
        eveningTravelMins
      );
      const eveningTravelTimeStr =
        eveningTravelMins >= 60
          ? `${Math.floor(eveningTravelMins / 60)}h ${eveningTravelMins % 60}m`
          : `${eveningTravelMins}m`;

      return {
        morningScheduledTime,
        morningTravelTimeStr,
        eveningScheduledTime,
        eveningTravelTimeStr,
        distFromStart: distFromStart.toFixed(1),
        distToCampus: distToCampus.toFixed(1),
      };
    },
    [totalRouteDistanceKm]
  );

  // Student's stage object
  const studentStage = useMemo(() => {
    if (activePass?.stopDetails && (activePass.stopDetails.latitude || activePass.stopDetails.stageName)) {
      return activePass.stopDetails;
    }
    if (activePass?.stopName && allRouteStages.length > 0) {
      const target = String(activePass.stopName).trim().toLowerCase();
      const found = allRouteStages.find(
        (s) => s.stageName && String(s.stageName).trim().toLowerCase() === target
      );
      if (found) return found;
    }
    return null;
  }, [activePass, allRouteStages]);

  // Ordered stages for active trip direction (Morning: Origin -> Campus, Evening >= 2 PM: Campus -> Origin)
  const orderedRouteStages: any[] = useMemo(
    () => (isEveningTrip ? [...allRouteStages].reverse() : allRouteStages),
    [allRouteStages, isEveningTrip]
  );

  // Student's stage index (1-based on active trip direction)
  const studentStageIndex = useMemo(() => {
    if (!activePass?.stopName || !orderedRouteStages.length) return null;
    const target = String(activePass.stopName).trim().toLowerCase();
    const idx = orderedRouteStages.findIndex(
      (s) => s.stageName && String(s.stageName).trim().toLowerCase() === target
    );
    return idx !== -1 ? idx + 1 : null;
  }, [activePass, orderedRouteStages]);

  const timelineCols = 5;

  const orderedPolyline = useMemo(
    () =>
      roadGeometry && roadGeometry.length > 1
        ? isEveningTrip
          ? [...roadGeometry].reverse()
          : roadGeometry
        : null,
    [roadGeometry, isEveningTrip]
  );

  const busRouteProgress = useMemo(
    () =>
      computeBusRouteProgress(
        orderedRouteStages,
        animatedBusCoords
          ? { latitude: animatedBusCoords.lat, longitude: animatedBusCoords.lng }
          : liveBusData?.location,
        isMoving,
        orderedPolyline
      ),
    [orderedRouteStages, animatedBusCoords, liveBusData, isMoving, orderedPolyline]
  );

  // Smoothly animated horizontal & vertical progress bar values (0..100, no pulsing)
  const progressAnim = useRef(new Animated.Value(0)).current;
  const segProgressAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pct = busRouteProgress.hasGps
      ? Math.max(0, Math.min(100, (busRouteProgress as any).progressPct || 0))
      : 0;
    const segPct = busRouteProgress.hasGps
      ? Math.max(0, Math.min(100, (busRouteProgress as any).segProgressPct || 0))
      : 0;
    Animated.timing(progressAnim, {
      toValue: pct,
      duration: 500,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
    Animated.timing(segProgressAnim, {
      toValue: segPct,
      duration: 500,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
  }, [
    busRouteProgress.hasGps,
    (busRouteProgress as any).progressPct,
    (busRouteProgress as any).segProgressPct,
    progressAnim,
    segProgressAnim,
  ]);

  const serpentineRows = useMemo(() => {
    if (!allRouteStages.length) return [];
    const baseCols = timelineCols;
    const total = allRouteStages.length;
    const mergeLastSingle = total > baseCols && total % baseCols === 1;
    const rowCount = mergeLastSingle ? Math.floor(total / baseCols) : Math.ceil(total / baseCols);
    const rows: Array<{
      rowIndex: number;
      rowCols: number;
      isReversed: boolean;
      slots: Array<{ stage: any; index: number } | null>;
      turnSegStartIdx: number;
    }> = [];
    let cursor = 0;
    for (let r = 0; r < rowCount; r++) {
      const isLastMerged = mergeLastSingle && r === rowCount - 1;
      const rowCols = isLastMerged ? baseCols + 1 : baseCols;
      const count = isLastMerged ? baseCols + 1 : Math.min(baseCols, total - cursor);
      const slice = allRouteStages.slice(cursor, cursor + count).map((stage, offset) => ({
        stage,
        index: cursor + offset,
      }));
      const isReversed = r % 2 === 1;
      const slots: Array<{ stage: any; index: number } | null> = Array(rowCols).fill(null);
      slice.forEach((entry, offset) => {
        slots[isReversed ? rowCols - 1 - offset : offset] = entry;
      });
      rows.push({
        rowIndex: r,
        rowCols,
        isReversed,
        slots,
        turnSegStartIdx: cursor + count - 1,
      });
      cursor += count;
    }
    return rows;
  }, [allRouteStages, timelineCols]);

  // Coordinates
  const stopCoords = useMemo(() => {
    if (studentStage?.latitude && studentStage?.longitude) {
      return {
        lat: Number(studentStage.latitude),
        lng: Number(studentStage.longitude),
      };
    }
    return null;
  }, [studentStage]);

  const busCoords = useMemo(() => {
    if (liveBusData?.location?.latitude && liveBusData?.location?.longitude) {
      return {
        lat: Number(liveBusData.location.latitude),
        lng: Number(liveBusData.location.longitude),
      };
    }
    return null;
  }, [liveBusData]);

  const campusCoords = useMemo(() => {
    if (activePass?.routeDetails?.destination?.latitude && activePass?.routeDetails?.destination?.longitude) {
      return {
        lat: Number(activePass.routeDetails.destination.latitude),
        lng: Number(activePass.routeDetails.destination.longitude),
      };
    }
    const campusStage = allRouteStages.find(
      (s) => s.isCampusDestination || (s.stageName && s.stageName.toUpperCase().includes('PYDAH'))
    );
    if (campusStage?.latitude && campusStage?.longitude) {
      return {
        lat: Number(campusStage.latitude),
        lng: Number(campusStage.longitude),
      };
    }
    return { lat: 16.839036, lng: 82.225011 }; // Pydah College default
  }, [activePass, allRouteStages]);

  const originCoords = useMemo(() => {
    if (allRouteStages.length > 0 && allRouteStages[0]?.latitude && allRouteStages[0]?.longitude) {
      return {
        lat: Number(allRouteStages[0].latitude),
        lng: Number(allRouteStages[0].longitude),
      };
    }
    return null;
  }, [allRouteStages]);

  // Distance from Live Bus to Student Boarding Stop (along route stages)
  const distanceBusToStop = useMemo(() => {
    const activePos = animatedBusCoords || busCoords;
    if (!activePos || !stopCoords) return null;
    if (studentStageIndex != null && orderedRouteStages.length > 0) {
      const targetIdx = studentStageIndex - 1;
      if (busRouteProgress.hasGps && busRouteProgress.reachedIdx >= targetIdx) {
        return '0.0';
      }
      return computeRouteDistanceKm(
        orderedRouteStages,
        activePos.lat,
        activePos.lng,
        busRouteProgress.reachedIdx,
        targetIdx
      ).toFixed(1);
    }
    return (
      calculateDistanceKm(activePos.lat, activePos.lng, stopCoords.lat, stopCoords.lng) * 1.2
    ).toFixed(1);
  }, [animatedBusCoords, busCoords, stopCoords, studentStageIndex, orderedRouteStages, busRouteProgress]);

  // Live ETA to Student Boarding Stop
  const etaToStop = useMemo(() => {
    if (!distanceBusToStop) return null;
    if (studentStageIndex != null && busRouteProgress.hasGps) {
      const targetIdx = studentStageIndex - 1;
      if (busRouteProgress.atStageIndex === targetIdx) {
        return { minutes: 0, formattedTime: 'Arrived', etaClock: '' };
      }
      if (busRouteProgress.reachedIdx >= targetIdx) {
        return { minutes: 0, formattedTime: 'Already left', etaClock: '' };
      }
    }
    const dist = parseFloat(distanceBusToStop);
    if (isNaN(dist)) return null;

    const effectiveSpeed = liveSpeed >= 5 ? liveSpeed : 30;
    const minutes = Math.max(1, Math.round((dist / effectiveSpeed) * 60));

    const arrivalDate = new Date(Date.now() + minutes * 60000);
    const hours = arrivalDate.getHours();
    const mins = arrivalDate.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const formattedHours = hours % 12 || 12;
    const formattedMins = mins < 10 ? `0${mins}` : mins;
    const etaClock = `${formattedHours}:${formattedMins} ${ampm}`;

    return {
      minutes,
      formattedTime:
        minutes >= 60
          ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
          : `${minutes} min`,
      etaClock,
    };
  }, [distanceBusToStop, liveSpeed, studentStageIndex, busRouteProgress]);

  // Notify student when the bus leaves the stop immediately before their boarding stop
  useEffect(() => {
    if (!hasActivePass || !busRouteProgress.hasGps || studentStageIndex == null) return;
    const targetIdx = studentStageIndex - 1;
    const prevStopIdx = targetIdx - 1;
    if (prevStopIdx < 0 || prevStopIdx >= orderedRouteStages.length) return;
    if (busRouteProgress.inTransitAfterIdx === prevStopIdx) {
      const label =
        activePass?.routeName ||
        (activePass?.routeId ? `Route ${activePass.routeId}` : 'Your bus');
      const prevStopName = orderedRouteStages[prevStopIdx]?.stageName || 'the previous stop';
      const stop = activePass?.stopName || studentStage?.stageName || 'your stop';
      notificationService
        .triggerBusLeftPrevStopAlert({
          busLabel: label,
          prevStopName,
          stopName: stop,
        })
        .catch(() => {});
    }
  }, [hasActivePass, busRouteProgress.hasGps, busRouteProgress.inTransitAfterIdx, studentStageIndex, orderedRouteStages, activePass, studentStage]);

  // Notify student when the bus is 5 minutes or less from their boarding stop
  useEffect(() => {
    if (!hasActivePass || !busRouteProgress.hasGps || !etaToStop) return;
    if (etaToStop.formattedTime === 'Already left' || etaToStop.formattedTime === 'Arrived') return;
    if (etaToStop.minutes <= 5) {
      const label =
        activePass?.routeName ||
        (activePass?.routeId ? `Route ${activePass.routeId}` : 'Your bus');
      const stop = activePass?.stopName || studentStage?.stageName || 'your stop';
      notificationService
        .triggerBusArrivalAlert({
          busLabel: label,
          stopName: stop,
          minutes: etaToStop.minutes,
        })
        .catch(() => {});
    }
  }, [hasActivePass, busRouteProgress.hasGps, etaToStop, activePass, studentStage]);

  // Map Focus Control helper
  const handleMapFocus = (focus: 'bus' | 'stop' | 'campus' | 'fit') => {
    setMapFocusMode(focus);
    mapFocusModeRef.current = focus;
    if (focus === 'bus') {
      setIsManualMapMove(false);
      isManualMapMoveRef.current = false;
    }
    if (!webViewRef.current) return;

    if (focus === 'bus' && busCoords) {
      webViewRef.current.injectJavaScript(`
        if (window.recenterOnBus) {
          window.recenterOnBus(${busCoords.lat}, ${busCoords.lng});
        } else if (window.map) {
          window.map.flyTo([${busCoords.lat}, ${busCoords.lng}], 16, { animate: true });
        }
        true;
      `);
    } else if (focus === 'stop' && stopCoords) {
      webViewRef.current.injectJavaScript(`
        if (window.map) {
          window.map.flyTo([${stopCoords.lat}, ${stopCoords.lng}], 15, { animate: true });
          if (window.stopMarker) window.stopMarker.openPopup();
        }
        true;
      `);
    } else if (focus === 'campus' && campusCoords) {
      webViewRef.current.injectJavaScript(`
        if (window.map) {
          window.map.flyTo([${campusCoords.lat}, ${campusCoords.lng}], 15, { animate: true });
          if (window.campusMarker) window.campusMarker.openPopup();
        }
        true;
      `);
    } else {
      webViewRef.current.injectJavaScript(`
        if (window.fitAllBounds) {
          window.fitAllBounds();
        }
        true;
      `);
    }
  };

  // Capture initial bus coordinates once so WebView never reloads on live GPS updates
  if (busCoords && !initialBusPosRef.current) {
    initialBusPosRef.current = busCoords;
  }

  // HTML content for Leaflet map inside WebView - Opens immediately at live bus or route stop/campus
  const leafletMapHtml = useMemo(() => {
    const startBus = initialBusPosRef.current || busCoords || stopCoords || originCoords || campusCoords;
    if (
      !startBus ||
      !Number.isFinite(Number(startBus.lat)) ||
      !Number.isFinite(Number(startBus.lng))
    ) {
      return '';
    }
    const busLat = Number(startBus.lat);
    const busLng = Number(startBus.lng);
    const stopLat = stopCoords ? stopCoords.lat : busLat;
    const stopLng = stopCoords ? stopCoords.lng : busLng;
    const campusLat = campusCoords.lat;
    const campusLng = campusCoords.lng;
    const originLat = originCoords ? originCoords.lat : stopLat;
    const originLng = originCoords ? originCoords.lng : stopLng;

    const routePoints = orderedRouteStages
      .filter((s) => s?.latitude != null && s?.longitude != null && !isNaN(Number(s.latitude)) && !isNaN(Number(s.longitude)))
      .map((s) => [Number(s.latitude), Number(s.longitude)]);

    const stopName = activePass?.stopName || studentStage?.stageName || 'Boarding Stop';
    const campusName = activePass?.routeDetails?.destination?.name || 'Pydah College Campus';
    const originName = allRouteStages[0]?.stageName || 'Route Origin';

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="referrer" content="no-referrer" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" crossorigin="" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin=""></script>
        <script>
          if (typeof L === 'undefined') {
            document.write('<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" />');
            document.write('<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"><\\/script>');
          }
        </script>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          html, body, #map { width: 100%; height: 100%; background: #f8fafc; touch-action: none; overscroll-behavior: none; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
          .leaflet-map-pane, .leaflet-tile-pane, .leaflet-marker-icon { will-change: transform; transform: translateZ(0); backface-visibility: hidden; }
          .clean-leaflet-marker { background: transparent !important; border: none !important; }
          .leaflet-popup-content-wrapper { border-radius: 12px; box-shadow: 0 4px 14px rgba(0,0,0,0.15); border: 1px solid #e2e8f0; padding: 4px; }
          .leaflet-popup-content { margin: 8px 10px; font-size: 12px; line-height: 1.4; color: #0f172a; }
          @keyframes ping {
            0% { transform: scale(1); opacity: 0.8; }
            100% { transform: scale(2.2); opacity: 0; }
          }
          @keyframes pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.5; transform: scale(1.1); }
          }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          window.onerror = function(msg, src, line) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map_error', msg: String(msg), line: line }));
            }
          };
          var stagePoints = ${JSON.stringify(routePoints)};
          var routePoints = stagePoints.slice();
          var currentBusPos = [${busLat}, ${busLng}];
          var currentMoving = ${isMoving};
          var currentHeading = ${busHeading};
          var animFrameId = null;
          var autoFollowBus = true;
          var isProgrammaticMove = false;

          var map = L.map('map', {
            zoomControl: false,
            attributionControl: false,
            preferCanvas: true,
            inertia: true,
            inertiaDeceleration: 2400,
            inertiaMaxSpeed: 1500,
            zoomAnimation: true,
            fadeAnimation: false
          }).setView([${busLat}, ${busLng}], 16);

          var mapEl = document.getElementById('map');
          if (mapEl && window.ReactNativeWebView) {
            mapEl.addEventListener('touchstart', function() {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map_touch', active: true }));
            }, { passive: true });
            mapEl.addEventListener('touchend', function() {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map_touch', active: false }));
            }, { passive: true });
            mapEl.addEventListener('touchcancel', function() {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'map_touch', active: false }));
            }, { passive: true });
          }

          map.on('dragstart', function() {
            if (!isProgrammaticMove) {
              autoFollowBus = false;
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'manual_map_move' }));
              }
            }
          });

          window.recenterOnBus = function(lat, lng) {
            autoFollowBus = true;
            isProgrammaticMove = true;
            map.flyTo([lat, lng], 16, { animate: true, duration: 0.45 });
            setTimeout(function() { isProgrammaticMove = false; }, 500);
          };

          // OpenStreetMap Standard tiles (same as web Transport.jsx)
          window.osmTileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            keepBuffer: 2,
            updateWhenIdle: true,
            updateWhenZooming: false
          }).addTo(map);
          var tileFallbackAdded = false;
          window.osmTileLayer.on('tileerror', function() {
            if (!tileFallbackAdded) {
              tileFallbackAdded = true;
              L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
                maxZoom: 18,
                keepBuffer: 2,
                updateWhenIdle: true,
                updateWhenZooming: false
              }).addTo(map);
            }
          });

          // Load road-snapped path silently for smooth bus animation (without drawing a route line)
          if (stagePoints.length >= 2) {
            (async function loadRoadGeometry() {
              try {
                var chunkSize = 20;
                var roadCoords = [];
                for (var start = 0; start < stagePoints.length - 1; start += (chunkSize - 1)) {
                  var slice = stagePoints.slice(start, start + chunkSize);
                  if (slice.length < 2) break;
                  var coordStr = slice.map(function(p) { return p[1] + ',' + p[0]; }).join(';');
                  var url = 'https://router.project-osrm.org/route/v1/driving/' + coordStr + '?overview=full&geometries=geojson';
                  var resp = await fetch(url);
                  if (!resp.ok) throw new Error('OSRM status ' + resp.status);
                  var json = await resp.json();
                  if (json && json.routes && json.routes[0] && json.routes[0].geometry && json.routes[0].geometry.coordinates) {
                    var latLngs = json.routes[0].geometry.coordinates.map(function(c) { return [c[1], c[0]]; });
                    if (roadCoords.length > 0 && latLngs.length > 0) {
                      latLngs.shift();
                    }
                    roadCoords = roadCoords.concat(latLngs);
                  } else {
                    throw new Error('No OSRM route');
                  }
                }
                if (roadCoords.length >= 2) {
                  routePoints = roadCoords;
                  hasRoadGeometry = true;
                  if (window.ReactNativeWebView) {
                    window.ReactNativeWebView.postMessage(
                      JSON.stringify({ type: 'road_geom', coords: roadCoords })
                    );
                  }
                  var p0 = projectOntoRoute(currentBusPos);
                  if (p0 && p0.dist < 250 && window.busMarker && !animFrameId) {
                    currentBusPos = p0.point;
                    window.busMarker.setLatLng(p0.point);
                    if (followBusMode && autoFollowBus) {
                      isProgrammaticMove = true;
                      map.setView(p0.point, map.getZoom(), { animate: false });
                      isProgrammaticMove = false;
                    }
                  }
                }
              } catch (e) {
                // Keep stagePoints fallback silently if routing is unavailable
              }
            })();
          }

          // 1. Campus Geofence Circle
          L.circle([${campusLat}, ${campusLng}], {
            color: '#7C3AED',
            fillColor: '#8B5CF6',
            fillOpacity: 0.15,
            radius: 200,
            weight: 2,
            dashArray: '4, 4'
          }).addTo(map);

          // 2. Campus Gate Marker
          var campusIcon = L.divIcon({
            className: 'clean-leaflet-marker',
            html: '<div style="width:34px;height:34px;border-radius:17px;background:#7C3AED;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(124,58,237,0.4);border:2.5px solid #fff;font-size:15px;">🎓</div>',
            iconSize: [34, 34],
            iconAnchor: [17, 17]
          });
          window.campusMarker = L.marker([${campusLat}, ${campusLng}], { icon: campusIcon }).addTo(map)
            .bindPopup('<b>🏁 Destination</b><br>${campusName}');

          // 3. Origin Marker
          var originIcon = L.divIcon({
            className: 'clean-leaflet-marker',
            html: '<div style="width:30px;height:30px;border-radius:15px;background:#0284C7;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 8px rgba(2,132,199,0.3);border:2px solid #fff;font-size:13px;">🚩</div>',
            iconSize: [30, 30],
            iconAnchor: [15, 15]
          });
          window.originMarker = L.marker([${originLat}, ${originLng}], { icon: originIcon }).addTo(map)
            .bindPopup('<b>🚩 Route Origin</b><br>${originName}');

          // 4. Student Boarding Stop Marker (Pulsing Emerald Beacon)
          var stopIcon = L.divIcon({
            className: 'clean-leaflet-marker',
            html: '<div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;">' +
                  '<div style="position:absolute;inset:0;border-radius:50%;background:#10B981;opacity:0.35;animation:pulse 2s infinite;"></div>' +
                  '<div style="position:relative;width:32px;height:32px;border-radius:16px;background:#059669;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(5,150,105,0.45);border:2.5px solid #fff;font-size:15px;">📍</div>' +
                  '</div>',
            iconSize: [42, 42],
            iconAnchor: [21, 21]
          });
          window.stopMarker = L.marker([${stopLat}, ${stopLng}], { icon: stopIcon }).addTo(map)
            .bindPopup('<b>📍 Your Boarding Stop</b><br>${stopName}');

          // 5. Live GPS Bus Marker (Radar Waves + Heading Indicator)
          function createBusIcon(heading, isMoving) {
            return L.divIcon({
              className: 'clean-leaflet-marker',
              html: '<div style="position:relative;width:50px;height:50px;display:flex;align-items:center;justify-content:center;">' +
                    (isMoving ? '<div style="position:absolute;inset:0;border-radius:50%;background:#10B981;opacity:0.35;animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>' : '') +
                    '<div style="position:relative;width:36px;height:36px;border-radius:18px;background:' + (isMoving ? '#059669' : '#2563EB') + ';color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,0.3);border:2.5px solid #fff;font-size:17px;">🚌</div>' +
                    '</div>',
              iconSize: [50, 50],
              iconAnchor: [25, 25]
            });
          }

          window.busMarker = L.marker(currentBusPos, {
            icon: createBusIcon(currentHeading, currentMoving),
            zIndexOffset: 1000
          }).addTo(map);

          // Geo helpers for path-following & speed-based interpolation
          function haversineMeters(a, b) {
            var R = 6371000;
            var dLat = (b[0] - a[0]) * Math.PI / 180;
            var dLng = (b[1] - a[1]) * Math.PI / 180;
            var sin1 = Math.sin(dLat / 2);
            var sin2 = Math.sin(dLng / 2);
            var h = sin1 * sin1 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * sin2 * sin2;
            return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
          }

          function calcBearing(a, b) {
            var lat1 = a[0] * Math.PI / 180;
            var lat2 = b[0] * Math.PI / 180;
            var dLng = (b[1] - a[1]) * Math.PI / 180;
            var y = Math.sin(dLng) * Math.cos(lat2);
            var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
            var brng = Math.atan2(y, x) * 180 / Math.PI;
            return (brng + 360) % 360;
          }

          function projectOntoRoute(pt) {
            if (routePoints.length < 2) return null;
            var best = null;
            for (var i = 0; i < routePoints.length - 1; i++) {
              var p1 = routePoints[i];
              var p2 = routePoints[i + 1];
              var dx = p2[0] - p1[0];
              var dy = p2[1] - p1[1];
              var lenSq = dx * dx + dy * dy;
              var t = lenSq > 0 ? ((pt[0] - p1[0]) * dx + (pt[1] - p1[1]) * dy) / lenSq : 0;
              t = Math.max(0, Math.min(1, t));
              var proj = [p1[0] + t * dx, p1[1] + t * dy];
              var dist = haversineMeters(pt, proj);
              if (!best || dist < best.dist) {
                best = { segIdx: i, t: t, point: proj, dist: dist };
              }
            }
            return best;
          }

          function buildPathWaypoints(fromPos, toPos) {
            var directDist = haversineMeters(fromPos, toPos);
            if (hasRoadGeometry && routePoints.length >= 2) {
              var fromProj = projectOntoRoute(fromPos);
              var toProj = projectOntoRoute(toPos);
              if (
                fromProj &&
                toProj &&
                fromProj.dist < 80 &&
                toProj.dist < 80 &&
                Math.abs(toProj.segIdx - fromProj.segIdx) <= 25
              ) {
                var waypoints = [fromProj.point];
                if (toProj.segIdx > fromProj.segIdx) {
                  for (var k = fromProj.segIdx + 1; k <= toProj.segIdx; k++) {
                    waypoints.push(routePoints[k]);
                  }
                } else if (toProj.segIdx < fromProj.segIdx) {
                  for (var k = fromProj.segIdx; k >= toProj.segIdx + 1; k--) {
                    waypoints.push(routePoints[k]);
                  }
                }
                waypoints.push(toProj.point);
                var pathDist = 0;
                for (var w = 0; w < waypoints.length - 1; w++) {
                  pathDist += haversineMeters(waypoints[w], waypoints[w + 1]);
                }
                // Reject looping polyline detours that exceed the real GPS travel distance
                if (pathDist <= Math.max(directDist * 2.0, directDist + 80)) {
                  return { waypoints: waypoints, snappedToRoad: true, targetSnapped: toProj.point };
                }
              }
            }
            return { waypoints: [fromPos, toPos], snappedToRoad: false, targetSnapped: toPos };
          }

          function setArrowHeading(deg) {
            if (!window.busMarker) return;
            var el = window.busMarker.getElement();
            if (!el) return;
            var arrow = el.querySelector('.bus-heading-arrow');
            if (arrow) {
              arrow.style.transform = 'rotate(' + Math.round(deg) + 'deg)';
              arrow.style.display = (deg > 0 || currentMoving) ? 'flex' : 'none';
            }
          }

          // Bounds fitter
          window.fitAllBounds = function() {
            var allPoints = routePoints.length >= 2
              ? routePoints.concat([currentBusPos, [${stopLat}, ${stopLng}], [${campusLat}, ${campusLng}]])
              : [currentBusPos, [${stopLat}, ${stopLng}], [${campusLat}, ${campusLng}], [${originLat}, ${originLng}]];
            var bounds = L.latLngBounds(allPoints);
            map.fitBounds(bounds, { padding: [35, 35], maxZoom: 16 });
          };

          // On map open, directly focus and zoom on the LIVE BUS
          setTimeout(function() {
            if (window.busMarker) {
              map.setView(currentBusPos, 16, { animate: true });
            }
          }, 350);

          function lerpAngle(fromDeg, toDeg, t) {
            var diff = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
            return (fromDeg + diff * t + 360) % 360;
          }

          function advanceAlongRoute(curPos, metersToAdvance) {
            if (!curPos || !routePoints || routePoints.length < 2 || metersToAdvance <= 0) return null;
            var proj = projectOntoRoute(curPos);
            if (!proj || proj.dist > 600) return null;
            var remMeters = metersToAdvance;
            var prev = proj.point;
            for (var i = proj.segIdx + 1; i < routePoints.length; i++) {
              var next = routePoints[i];
              var segDist = haversineMeters(prev, next);
              if (segDist >= remMeters) {
                var t = segDist > 0 ? remMeters / segDist : 0;
                return [prev[0] + (next[0] - prev[0]) * t, prev[1] + (next[1] - prev[1]) * t];
              }
              remMeters -= segDist;
              prev = next;
            }
            return routePoints[routePoints.length - 1];
          }

          var lastGpsTime = performance.now();
          var lastPanTime = 0;
          var hasRoadGeometry = false;
          var followBusMode = true;
          var routeReqSeq = 0;

          // Snap initial marker to nearest road on startup (within 80m)
          fetch('https://router.project-osrm.org/nearest/v1/driving/' + currentBusPos[1] + ',' + currentBusPos[0] + '?number=1')
            .then(function(r) { return r.ok ? r.json() : null; })
            .then(function(data) {
              var loc = data && data.waypoints && data.waypoints[0] && data.waypoints[0].location;
              if (Array.isArray(loc) && loc.length === 2 && window.busMarker && !animFrameId) {
                var candidate = [loc[1], loc[0]];
                if (haversineMeters(currentBusPos, candidate) <= 80) {
                  currentBusPos = candidate;
                  window.busMarker.setLatLng(candidate);
                  if (window.ReactNativeWebView) {
                    window.ReactNativeWebView.postMessage(
                      JSON.stringify({ type: 'anim_pos', lat: candidate[0], lng: candidate[1] })
                    );
                  }
                  if (followBusMode && autoFollowBus) {
                    isProgrammaticMove = true;
                    map.setView(candidate, map.getZoom(), { animate: false });
                    isProgrammaticMove = false;
                  }
                }
              }
            })
            .catch(function() {});

          // Smooth speed-based animation strictly snapped to real roads
          window.updateBusPosition = function(lat, lng, speed, moving, heading, followBus, forceSnap) {
            if (!window.busMarker) return;
            followBusMode = !!followBus;
            var nowTs = performance.now();
            var pollDelta = Math.max(2000, Math.min(8000, nowTs - lastGpsTime || 3000));
            lastGpsTime = nowTs;

            var targetPos = [lat, lng];
            var stateChanged = (moving !== currentMoving);
            currentMoving = moving;

            if (stateChanged) {
              window.busMarker.setIcon(createBusIcon(heading || currentHeading, moving));
            }

            if (animFrameId) {
              cancelAnimationFrame(animFrameId);
              animFrameId = null;
            }

            var speedMps = speed > 0 ? Math.max(1.5, (speed * 0.5 * 1000) / 3600) : 4;
            var mySeq = ++routeReqSeq;

            function startRoadAnim(waypoints, resolvedTarget) {
              if (mySeq !== routeReqSeq || !window.busMarker) return;

              var segDists = [];
              var totalDist = 0;
              for (var i = 0; i < waypoints.length - 1; i++) {
                var d = haversineMeters(waypoints[i], waypoints[i + 1]);
                segDists.push(d);
                totalDist += d;
              }

              if (forceSnap || totalDist < 1.5 || totalDist > 350) {
                currentBusPos = resolvedTarget;
                currentHeading = heading || currentHeading;
                window.busMarker.setLatLng(resolvedTarget);
                if (window.ReactNativeWebView) {
                  window.ReactNativeWebView.postMessage(
                    JSON.stringify({ type: 'anim_pos', lat: resolvedTarget[0], lng: resolvedTarget[1] })
                  );
                }
                if (followBus && autoFollowBus) {
                  isProgrammaticMove = true;
                  map.setView(resolvedTarget, map.getZoom(), { animate: false });
                  isProgrammaticMove = false;
                }
                return;
              }

              // Half-speed duration (never shorter than pollDelta) so bus never stops waiting for next GPS point
              var speedDuration = (totalDist / speedMps) * 1000;
              var durationMs = Math.max(pollDelta * 1.15, Math.min(18000, speedDuration));
              var startTime = performance.now();
              var lastPostTime = 0;
              var lastPanTime = 0;

              function pointAtDistance(targetDist) {
                var acc = 0;
                var segIdx = 0;
                while (segIdx < segDists.length - 1 && acc + segDists[segIdx] < targetDist) {
                  acc += segDists[segIdx];
                  segIdx++;
                }
                var segLen = segDists[segIdx] || 1;
                var segT = Math.max(0, Math.min(1, (targetDist - acc) / segLen));
                var pA = waypoints[segIdx];
                var pB = waypoints[segIdx + 1];
                return {
                  pos: [pA[0] + (pB[0] - pA[0]) * segT, pA[1] + (pB[1] - pA[1]) * segT],
                  pA: pA,
                  pB: pB
                };
              }

              function step(now) {
                if (mySeq !== routeReqSeq) return;
                var elapsed = now - startTime;
                var tGlobal = Math.min(1, elapsed / durationMs);
                var sample = pointAtDistance(tGlobal * totalDist);
                currentBusPos = sample.pos;

                var targetBearing = (heading && heading > 0) ? heading : calcBearing(sample.pA, sample.pB);
                var smoothBearing = lerpAngle(currentHeading, targetBearing, 0.25);
                currentHeading = smoothBearing;

                window.busMarker.setLatLng(currentBusPos);

                if (window.ReactNativeWebView && (now - lastPostTime >= 350 || tGlobal >= 1)) {
                  lastPostTime = now;
                  window.ReactNativeWebView.postMessage(
                    JSON.stringify({ type: 'anim_pos', lat: currentBusPos[0], lng: currentBusPos[1] })
                  );
                }

                // Rock-steady, shake-free camera follow: keep map still and glide smoothly only when bus drifts > 85px from center
                if (followBus && autoFollowBus && (now - lastPanTime >= 1500)) {
                  var mapSize = map.getSize();
                  var busPx = map.latLngToContainerPoint(currentBusPos);
                  var dx = busPx.x - mapSize.x / 2;
                  var dy = busPx.y - mapSize.y / 2;
                  if (Math.hypot(dx, dy) > 85) {
                    lastPanTime = now;
                    isProgrammaticMove = true;
                    map.panTo(currentBusPos, { animate: true, duration: 0.9, easeLinearity: 0.25, noMoveStart: true });
                    setTimeout(function() { isProgrammaticMove = false; }, 950);
                  }
                }

                if (tGlobal < 1) {
                  animFrameId = requestAnimationFrame(step);
                } else {
                  animFrameId = null;
                }
              }

              animFrameId = requestAnimationFrame(step);
            }

            var built = buildPathWaypoints(currentBusPos, targetPos);
            if (built.snappedToRoad) {
              startRoadAnim(built.waypoints, built.targetSnapped);
            } else {
              var directDist = haversineMeters(currentBusPos, targetPos);
              if (directDist < 1.5) {
                fetch('https://router.project-osrm.org/nearest/v1/driving/' + targetPos[1] + ',' + targetPos[0] + '?number=1')
                  .then(function(r) { return r.ok ? r.json() : null; })
                  .then(function(data) {
                    var loc = data && data.waypoints && data.waypoints[0] && data.waypoints[0].location;
                    var candidate = (Array.isArray(loc) && loc.length === 2) ? [loc[1], loc[0]] : targetPos;
                    var snapped = haversineMeters(targetPos, candidate) <= 80 ? candidate : targetPos;
                    startRoadAnim([snapped], snapped);
                  })
                  .catch(function() { startRoadAnim([targetPos], targetPos); });
              } else {
                fetch('https://router.project-osrm.org/route/v1/driving/' + currentBusPos[1] + ',' + currentBusPos[0] + ';' + targetPos[1] + ',' + targetPos[0] + '?overview=full&geometries=geojson')
                  .then(function(r) { return r.ok ? r.json() : null; })
                  .then(function(data) {
                    var coords = data && data.routes && data.routes[0] && data.routes[0].geometry && data.routes[0].geometry.coordinates;
                    if (Array.isArray(coords) && coords.length >= 2) {
                      var roadPts = coords.map(function(c) { return [c[1], c[0]]; });
                      var roadDist = 0;
                      for (var rIdx = 0; rIdx < roadPts.length - 1; rIdx++) {
                        roadDist += haversineMeters(roadPts[rIdx], roadPts[rIdx + 1]);
                      }
                      var endSnapDist = haversineMeters(targetPos, roadPts[roadPts.length - 1]);
                      if (roadDist <= Math.max(directDist * 2.2, directDist + 120) && endSnapDist <= 80) {
                        startRoadAnim(roadPts, roadPts[roadPts.length - 1]);
                        return;
                      }
                    }
                    startRoadAnim([currentBusPos, targetPos], targetPos);
                  })
                  .catch(function() { startRoadAnim([currentBusPos, targetPos], targetPos); });
              }
            }
          };
        </script>
      </body>
      </html>
    `;
  }, [
    stopCoords?.lat,
    stopCoords?.lng,
    campusCoords.lat,
    campusCoords.lng,
    originCoords?.lat,
    originCoords?.lng,
    allRouteStages.length,
    activePass?.routeId,
    activePass?.stopName,
  ]);

  // Open Phone call
  const handleCallDriver = (phone?: string) => {
    if (!phone) {
      SweetAlert.warning(pt('Phone Unavailable'), pt('Driver contact number is not registered.'));
      return;
    }
    Linking.openURL(`tel:${phone}`).catch(() => {
      SweetAlert.warning(pt('Unable to Call'), pt('Your device does not support telephone dialing.'));
    });
  };

  const handleShareTripStatus = async () => {
    const routeLabel = activePass?.routeName || activePass?.routeId || pt('College bus route');
    const stopLabel = activePass?.stopName || activePass?.boardingStop || '';
    const status = busRouteProgress?.statusText || pt('Live location is not currently available');
    try {
      await Share.share({
        message: [
          `${pt('Bus status')}: ${status}`,
          `${pt('Route')}: ${routeLabel}`,
          stopLabel ? `${pt('Boarding stop')}: ${stopLabel}` : '',
        ].filter(Boolean).join('\n'),
      });
    } catch (error) {
      console.error('Failed to share transport status:', error);
      SweetAlert.error(pt('Unable to Share'), pt('Please try sharing the bus status again.'));
    }
  };

  const handleReportTransportIssue = () => {
    router.push('/student-module/my-tickets' as any);
  };

  // Open Google Maps navigation to a stop
  const handleOpenNavigation = (lat?: number, lng?: number, label?: string) => {
    if (!lat || !lng) {
      SweetAlert.warning(pt('Coordinates Unavailable'), pt('GPS coordinates for this stop are not specified.'));
      return;
    }
    const url = Platform.select({
      ios: `maps:0,0?q=${label || 'Stop'}@${lat},${lng}`,
      android: `geo:0,0?q=${lat},${lng}(${encodeURIComponent(label || 'Stop')})`,
      default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    });
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
    });
  };

  // Filtered stages for the full schedule modal
  const filteredStages = useMemo(() => {
    if (!searchQuery.trim()) return allRouteStages;
    const q = searchQuery.toLowerCase().trim();
    return allRouteStages.filter((s) => (s.stageName || '').toLowerCase().includes(q));
  }, [allRouteStages, searchQuery]);

  // Past Requests List
  const requestsList = transportData?.requests || [];

  // Loading skeleton state (No spinning loaders)
  if (loading && !transportData) {
    return <TransportSkeleton />;
  }

  // ═════════════════════════════════════════════════════════════════════════
  // VIEW: NO ACTIVE PASS (Matches Web Empty State)
  // ═════════════════════════════════════════════════════════════════════════
  if (!hasActivePass) {
    return (
      <View style={styles.container}>
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <Bus size={36} color="#059669" />
          </View>
          <Text style={styles.emptyTitle}>{pt('No Active Transport Pass')}</Text>
          <Text style={styles.emptySub}>
            {pt('No active transport pass or bus allocation found for admission #')}{admissionNo || '—'}.
          </Text>

          {/* Need Transport Card */}
          <View style={styles.noticeCard}>
            <View style={styles.noticeHeader}>
              <AlertCircle size={18} color="#D97706" />
              <Text style={styles.noticeTitle}>{pt('Need Transport Facility?')}</Text>
            </View>
            <Text style={styles.noticeBody}>
              {pt('If you recently enrolled for college bus transport or submitted an application, please contact the campus Transport Office to have your pass verified and activated.')}
            </Text>
          </View>

          {/* Transport Coordinator Info Card */}
          <View style={styles.supportCard}>
            <View style={styles.supportRow}>
              <Building2 size={18} color="#2563EB" />
              <View style={styles.supportCol}>
                <Text style={styles.supportLabel}>{pt('Transport Cell Location')}</Text>
                <Text style={styles.supportVal}>{pt('Room 104, Ground Floor, Admin Block')}</Text>
              </View>
            </View>
            <View style={styles.supportDivider} />
            <View style={styles.supportRow}>
              <Clock size={18} color="#2563EB" />
              <View style={styles.supportCol}>
                <Text style={styles.supportLabel}>{pt('Helpdesk Timings')}</Text>
                <Text style={styles.supportVal}>{pt('09:00 AM – 05:00 PM (Monday – Saturday)')}</Text>
              </View>
            </View>
          </View>

          {/* Requests History if available */}
          {requestsList.length > 0 && (
            <View style={styles.requestsCard}>
              <Text style={styles.requestsTitle}>{pt('Your Transport Applications')}</Text>
              {requestsList.map((req: any, idx: number) => (
                <View key={req.requestId || req.mongoId || idx} style={styles.requestItem}>
                  <View style={styles.requestItemLeft}>
                    <Text style={styles.requestRouteName}>
                      {req.routeName || `${pt('Route')} #${req.routeId || idx + 1}`}
                    </Text>
                    <Text style={styles.requestStage}>
                      {pt('Stop')}: {req.stopName || pt('Designated Stop')}
                    </Text>
                    {req.createdAt && (
                      <Text style={styles.requestDate}>
                        {pt('Applied')}: {new Date(req.createdAt).toLocaleDateString()}
                      </Text>
                    )}
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      req.status?.toLowerCase() === 'approved'
                        ? styles.statusApproved
                        : req.status?.toLowerCase() === 'rejected'
                        ? styles.statusRejected
                        : styles.statusPending,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        req.status?.toLowerCase() === 'approved'
                          ? styles.statusTextApproved
                          : req.status?.toLowerCase() === 'rejected'
                          ? styles.statusTextRejected
                          : styles.statusTextPending,
                      ]}
                    >
                      {req.status ? pt(req.status.toUpperCase()) : pt('PENDING')}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          )}

        </View>
      </View>
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  // VIEW: ACTIVE PASS DASHBOARD (WITH LIVE TRACKING MAP)
  // ═════════════════════════════════════════════════════════════════════════
  const driverName =
    activePass.busDetails?.driverName || activePass.driverName || pt('Designated Driver');
  const driverPhone =
    activePass.busDetails?.driverPhone || activePass.driverPhone || '';
  const attendantName = activePass.busDetails?.attendantName;
  const busPlateNumber =
    activePass.busId ||
    liveBusData?.busNumber ||
    activePass.busDetails?.busNumber ||
    pt('Assigned Bus');

  const routeDisplayName =
    activePass.routeName ||
    activePass.routeDetails?.routeName ||
    (activePass.routeId ? `Route ${activePass.routeId}` : 'Assigned Route');
  const stopDisplayName = activePass.stopName || studentStage?.stageName || 'Designated Stop';
  const originDisplayName =
    activePass.routeDetails?.startPoint || allRouteStages[0]?.stageName || 'Route Origin';
  const destinationDisplayName =
    activePass.routeDetails?.destination?.name || 'Pydah College Campus';

  const totalStages = orderedRouteStages.length;
  const crossedCount = busRouteProgress.hasGps
    ? Math.max(0, Math.min(totalStages, busRouteProgress.reachedIdx + 1))
    : 0;
  const nextStageIdx = busRouteProgress.hasGps
    ? Math.min(totalStages - 1, Math.max(0, busRouteProgress.reachedIdx + 1))
    : 0;
  const nextStageName =
    totalStages > 0 && busRouteProgress.reachedIdx < totalStages - 1
      ? orderedRouteStages[nextStageIdx]?.stageName
      : null;

  // Vehicle status tag (Moving / Idle / Stopped / Offline) from live GPS API
  const rawApiStatus = String(liveBusData?.location?.status || '').trim();
  const vehicleStatus = !busRouteProgress.hasGps
    ? {
        label: pt('Offline'),
        dotColor: '#64748B',
        bgColor: 'rgba(100,116,139,0.2)',
        borderColor: 'rgba(148,163,184,0.4)',
        textColor: '#CBD5E1',
        mapBgColor: 'rgba(248,250,252,0.95)',
        mapBorderColor: '#CBD5E1',
        mapTextColor: '#475569',
      }
    : isMoving
    ? {
        label: liveSpeed > 0 ? `${pt('Moving')} · ${Math.round(liveSpeed)} km/h` : pt('Moving'),
        dotColor: '#10B981',
        bgColor: 'rgba(16,185,129,0.2)',
        borderColor: 'rgba(16,185,129,0.45)',
        textColor: '#6EE7B7',
        mapBgColor: 'rgba(236,253,245,0.95)',
        mapBorderColor: '#A7F3D0',
        mapTextColor: '#047857',
      }
    : rawApiStatus.toLowerCase() === 'idle' || ignitionActive
    ? {
        label: pt('Idle'),
        dotColor: '#F59E0B',
        bgColor: 'rgba(245,158,11,0.2)',
        borderColor: 'rgba(245,158,11,0.45)',
        textColor: '#FCD34D',
        mapBgColor: 'rgba(255,251,235,0.95)',
        mapBorderColor: '#FDE68A',
        mapTextColor: '#B45309',
      }
    : {
        label: rawApiStatus ? pt(rawApiStatus) : pt('Stopped'),
        dotColor: '#EF4444',
        bgColor: 'rgba(239,68,68,0.2)',
        borderColor: 'rgba(248,113,113,0.45)',
        textColor: '#FCA5A5',
        mapBgColor: 'rgba(254,242,242,0.95)',
        mapBorderColor: '#FECACA',
        mapTextColor: '#B91C1C',
      };

  return (
    <View style={styles.container}>
      {/* ── 1. LIVE MAP CARD (TOP, FILLS REMAINING VIEWPORT) ── */}
      <View style={styles.liveMapCard}>
        <View
          style={[styles.mapWrapper, { height: responsiveMapHeight || 220 }]}
          onTouchStart={() => onMapTouchChange?.(true)}
          onTouchEnd={() => onMapTouchChange?.(false)}
          onTouchCancel={() => onMapTouchChange?.(false)}
        >
          {leafletMapHtml ? (
            <RNWebView
              ref={webViewRef}
              originWhitelist={['*']}
              source={{ html: leafletMapHtml, baseUrl: 'https://sdms.pydah.edu.in' }}
              style={styles.webViewMap}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              cacheEnabled={true}
              mixedContentMode="always"
              scrollEnabled={false}
              nestedScrollEnabled={true}
              onMessage={(event: any) => {
                try {
                  const payload = JSON.parse(event?.nativeEvent?.data || '{}');
                  if (payload.type === 'map_error') {
                    console.warn('Leaflet map JS error:', payload.msg, 'line:', payload.line);
                  } else if (payload.type === 'manual_map_move') {
                    isManualMapMoveRef.current = true;
                    setIsManualMapMove(true);
                  } else if (payload.type === 'map_touch') {
                    onMapTouchChange?.(Boolean(payload.active));
                  } else if (payload.type === 'anim_pos' && payload.lat != null && payload.lng != null) {
                    setAnimatedBusCoords({ lat: Number(payload.lat), lng: Number(payload.lng) });
                  } else if (payload.type === 'road_geom' && Array.isArray(payload.coords)) {
                    setRoadGeometry(payload.coords);
                  }
                } catch {}
              }}
              onLoadEnd={() => {
                if (busCoords && webViewRef.current) {
                  const follow = mapFocusModeRef.current === 'bus' && !isManualMapMoveRef.current;
                  webViewRef.current.injectJavaScript(`
                    if (typeof window.updateBusPosition === 'function') {
                      window.updateBusPosition(${busCoords.lat}, ${busCoords.lng}, ${liveSpeed}, ${isMoving}, ${busHeading}, ${follow});
                    }
                    true;
                  `);
                }
              }}
              onError={(syntheticEvent: any) => {
                const { nativeEvent } = syntheticEvent;
                console.warn('WebView map error: ', nativeEvent);
              }}
            />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC', gap: 8 }}>
              <ActivityIndicator size="small" color="#0D9488" />
              <Text style={{ fontSize: 12, fontWeight: '600', color: '#475569' }}>
                {pt('Locating live bus…')}
              </Text>
            </View>
          )}
          {/* Responsive Top Overlay Row: Status Tag + Focus Pills */}
          <View style={styles.mapTopOverlayRow} pointerEvents="box-none">
            <View
              style={[
                styles.mapVehicleStatusTag,
                {
                  backgroundColor: vehicleStatus.mapBgColor,
                  borderColor: vehicleStatus.mapBorderColor,
                },
              ]}
            >
              <View style={[styles.mapVehicleStatusDot, { backgroundColor: vehicleStatus.dotColor }]} />
              <Text style={[styles.mapVehicleStatusText, { color: vehicleStatus.mapTextColor }]} numberOfLines={1}>
                {vehicleStatus.label}
              </Text>
            </View>
            <View style={styles.liveMapOverlayPills}>
              <TouchableOpacity
                style={[styles.mapPillBtn, mapFocusMode === 'bus' && styles.liveMapPillActive]}
                onPress={() => handleMapFocus('bus')}
                activeOpacity={0.8}
              >
                <Bus size={11} color={mapFocusMode === 'bus' ? '#FFFFFF' : '#0B1E36'} />
                <Text style={[styles.mapPillText, mapFocusMode === 'bus' && styles.mapPillTextActive]}>
                  {pt('Bus')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapPillBtn, mapFocusMode === 'stop' && styles.liveMapPillActive]}
                onPress={() => handleMapFocus('stop')}
                activeOpacity={0.8}
              >
                <MapPin size={11} color={mapFocusMode === 'stop' ? '#FFFFFF' : '#0F766E'} />
                <Text style={[styles.mapPillText, mapFocusMode === 'stop' && styles.mapPillTextActive]}>
                  {pt('Stop')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapPillBtn, mapFocusMode === 'fit' && styles.liveMapPillActive]}
                onPress={() => handleMapFocus('fit')}
                activeOpacity={0.8}
              >
                <Crosshair size={11} color={mapFocusMode === 'fit' ? '#FFFFFF' : '#475569'} />
                <Text style={[styles.mapPillText, mapFocusMode === 'fit' && styles.mapPillTextActive]}>
                  {pt('Fit')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          {/* Floating Recenter Button when user manually pans or switches focus */}
          {(isManualMapMove || mapFocusMode !== 'bus') && (
            <TouchableOpacity
              style={styles.mapRecenterBtn}
              onPress={() => handleMapFocus('bus')}
              activeOpacity={0.85}
            >
              <Crosshair size={13} color="#2DD4BF" />
              <Text style={styles.mapRecenterBtnText}>{pt('Recenter')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* ── 2. DARK NAVY LIVE BUS HERO CARD ── */}
      <View
        style={styles.liveHeroCard}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && Math.abs(h - heroCardHeight) > 2) {
            setHeroCardHeight(h);
          }
        }}
      >
        <View style={styles.liveHeroTopRow}>
          <View style={styles.liveStatusPill}>
            <View style={[styles.liveDot, !busRouteProgress.hasGps && { backgroundColor: '#F59E0B' }]} />
            <Text style={styles.liveHeroEyebrow} numberOfLines={1}>
              {busRouteProgress.hasGps ? pt('LIVE') : pt('TRACKING')} · {routeDisplayName}
            </Text>
          </View>
          <Text style={styles.livePlateText} numberOfLines={1}>
            {busPlateNumber}
          </Text>
        </View>

        <Text style={styles.liveReachesLabel} numberOfLines={1}>
          {etaToStop?.formattedTime === 'Already left'
            ? `${pt('Your stage')} · ${stopDisplayName}`
            : etaToStop?.formattedTime === 'Arrived'
            ? `${pt('Arrived at your stage')} · ${stopDisplayName}`
            : `${pt('Reaches your stage')} · ${stopDisplayName}`}
        </Text>

        <View style={styles.liveEtaRow}>
          <Text style={styles.liveEtaBig}>
            {etaToStop?.formattedTime
              ? pt(etaToStop.formattedTime)
              : busRouteProgress.hasGps
              ? pt('On Route')
              : pt('Waiting GPS')}
          </Text>
          <View
            style={[
              styles.heroVehicleStatusTag,
              {
                backgroundColor: vehicleStatus.bgColor,
                borderColor: vehicleStatus.borderColor,
              },
            ]}
          >
            <View style={[styles.heroVehicleStatusDot, { backgroundColor: vehicleStatus.dotColor }]} />
            <Text style={[styles.heroVehicleStatusText, { color: vehicleStatus.textColor }]} numberOfLines={1}>
              {vehicleStatus.label}
            </Text>
          </View>
        </View>

        {/* Horizontal Route Stage Progress Line (Synced with Map Animation) */}
        {totalStages > 0 && (
          <View style={styles.liveTrackWrap}>
            <View style={styles.liveTrackBgLine} />
            {busRouteProgress.hasGps && (
              <Animated.View
                style={[
                  styles.liveTrackFillLine,
                  {
                    width: progressAnim.interpolate({
                      inputRange: [0, 100],
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              />
            )}
            {(() => {
              const indices =
                totalStages <= 20
                  ? orderedRouteStages.map((_: any, i: number) => i)
                  : Array.from(
                      new Set([
                        ...Array.from({ length: 16 }, (_, i) =>
                          Math.round((i / 15) * (totalStages - 1))
                        ),
                        ...(studentStageIndex != null ? [studentStageIndex - 1] : []),
                      ])
                    ).sort((a, b) => a - b);
              return indices.map((stageIdx: number) => {
                const dotPct = totalStages > 1 ? (stageIdx / (totalStages - 1)) * 100 : 0;
                const progressPct = (busRouteProgress as any).progressPct || 0;
                const isPassed =
                  busRouteProgress.hasGps &&
                  (progressPct >= dotPct - 0.5 || busRouteProgress.reachedIdx >= stageIdx);
                const isStudentStop =
                  studentStageIndex != null && stageIdx + 1 === studentStageIndex;

                return (
                  <View
                    key={`prog_${stageIdx}`}
                    style={[styles.liveTrackDotAnchor, { left: `${dotPct}%` }]}
                  >
                    {isStudentStop && !isPassed ? (
                      <View style={styles.liveTrackStudentRing} />
                    ) : isPassed ? (
                      <View style={styles.liveTrackPassedDot} />
                    ) : (
                      <View style={styles.liveTrackPendingDot} />
                    )}
                  </View>
                );
              });
            })()}
            {busRouteProgress.hasGps && (
              <Animated.View
                style={[
                  styles.liveTrackBusNodeMoving,
                  {
                    left: progressAnim.interpolate({
                      inputRange: [0, 100],
                      outputRange: ['0%', '100%'],
                    }),
                  },
                ]}
              >
                <Bus size={13} color="#0B1E36" />
              </Animated.View>
            )}
          </View>
        )}

        <Text style={styles.liveCrossedText} numberOfLines={1}>
          {busRouteProgress.hasGps
            ? `${pt('Crossed')} ${crossedCount} ${pt('of')} ${totalStages} ${pt('stages')}${
                nextStageName ? ` · ${pt('next')}: ${nextStageName}` : ''
              }`
            : busRouteProgress.statusText || `${totalStages} ${pt('stages on this route')}`}
        </Text>
      </View>

      {/* ── 3. ROUTE STAGES VERTICAL TIMELINE CARD ── */}
      <View style={styles.liveStagesCard}>
        <View style={styles.liveStagesHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.liveStagesAccent} />
            <Text style={styles.liveStagesTitle}>{pt('Route stages')}</Text>
          </View>
          <TouchableOpacity onPress={() => setShowFullRouteModal(true)} activeOpacity={0.75}>
            <Text style={styles.liveStagesLink}>{pt('Full schedule')} ›</Text>
          </TouchableOpacity>
        </View>

        <View style={{ marginTop: 6 }}>
          {orderedRouteStages.map((stage: any, index: number) => {
            const isLast = index === orderedRouteStages.length - 1;
            const isStudentStop = studentStageIndex != null && index + 1 === studentStageIndex;
            const isBusHere =
              busRouteProgress.hasGps && busRouteProgress.atStageIndex === index;
            const isPassed =
              busRouteProgress.hasGps && busRouteProgress.reachedIdx >= index && !isBusHere;
            const activeBusPos = animatedBusCoords || busCoords;
            const stageLat = Number(stage.latitude);
            const stageLng = Number(stage.longitude);
            let statusTime = '';
            if (isPassed) {
              statusTime = index === 0 ? pt('Left') : pt('Crossed');
            } else if (isBusHere) {
              statusTime = pt('Bus here now');
            } else if (
              busRouteProgress.hasGps &&
              activeBusPos &&
              (busRouteProgress.reachedIdx >= 0 || isMoving) &&
              Number.isFinite(stageLat) &&
              Number.isFinite(stageLng)
            ) {
              const distKm = computeRouteDistanceKm(
                orderedRouteStages,
                activeBusPos.lat,
                activeBusPos.lng,
                busRouteProgress.reachedIdx,
                index
              );
              const effSpeed = liveSpeed >= 5 ? liveSpeed : 30;
              const mins = Math.max(1, Math.round((distKm / effSpeed) * 60));
              const arrDate = new Date(Date.now() + mins * 60000);
              const h = arrDate.getHours();
              const m = arrDate.getMinutes();
              const ampm = h >= 12 ? 'PM' : 'AM';
              const h12 = h % 12 || 12;
              const mStr = m < 10 ? `0${m}` : m;
              statusTime = `${pt('Est.')} ${h12}:${mStr} ${ampm}`;
            } else {
              const rawDist = isEveningTrip
                ? stage.distanceToDestination
                : stage.distanceFromStart;
              statusTime =
                stage.scheduledTime ||
                stage.arrivalTime ||
                (rawDist != null ? `${Number(rawDist).toFixed(1)} km` : '');
            }

            return (
              <TouchableOpacity
                key={stage._id || `stage_${index}`}
                style={styles.liveStageRow}
                activeOpacity={0.75}
                onPress={() => {
                  if (stage.latitude && stage.longitude && webViewRef.current) {
                    webViewRef.current.injectJavaScript(`
                      if (window.map) {
                        window.map.flyTo([${Number(stage.latitude)}, ${Number(stage.longitude)}], 16, { animate: true });
                      }
                      true;
                    `);
                  }
                }}
              >
                <View style={styles.liveStageTimelineCol}>
                  <View
                    style={[
                      styles.liveStageNode,
                      isBusHere
                        ? styles.liveStageNodeBus
                        : isStudentStop
                        ? styles.liveStageNodeStudent
                        : isPassed
                        ? styles.liveStageNodePassed
                        : styles.liveStageNodePending,
                    ]}
                  />
                  {!isLast && (
                    <View style={[styles.liveStageVertLine, { overflow: 'hidden' }]}>
                      <Animated.View
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          right: 0,
                          backgroundColor: '#0D9488',
                          height:
                            busRouteProgress.hasGps &&
                            busRouteProgress.inTransitAfterIdx === index
                              ? segProgressAnim.interpolate({
                                  inputRange: [0, 100],
                                  outputRange: ['0%', '100%'],
                                })
                              : isPassed
                              ? '100%'
                              : '0%',
                        }}
                      />
                    </View>
                  )}
                </View>

                <View style={styles.liveStageInfoCol}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text
                      style={[
                        styles.liveStageName,
                        isStudentStop && { color: '#0F766E', fontWeight: '700' },
                        isBusHere && { color: '#0B1E36', fontWeight: '800' },
                      ]}
                      numberOfLines={2}
                    >
                      {stage.stageName}
                    </Text>
                    {isStudentStop && (
                      <Text style={styles.liveYourStopTag}>{pt('Your boarding stop')}</Text>
                    )}
                  </View>
                  {statusTime ? (
                    <Text
                      style={[
                        styles.liveStageTime,
                        isBusHere && { color: '#0D9488', fontWeight: '700' },
                      ]}
                    >
                      {statusTime}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* ── 4. DRIVER & CREW CONTACT CARD ── */}
      <View style={styles.driverCard}>
        <View style={styles.driverTopRow}>
          <View style={styles.driverLeft}>
            <View style={[styles.driverAvatar, { backgroundColor: '#E6FBF6' }]}>
              <User size={18} color="#0D9488" />
            </View>
            <View style={styles.driverInfoCol}>
              <Text style={styles.driverLabel}>{pt('Vehicle Crew & Driver')}</Text>
              <Text style={styles.driverName} numberOfLines={1}>
                {driverName}
              </Text>
              {attendantName && (
                <Text style={styles.attendantSub} numberOfLines={1}>
                  {pt('Attendant')}: {attendantName}
                </Text>
              )}
            </View>
          </View>

          {driverPhone ? (
            <TouchableOpacity
              style={[styles.callBtn, { backgroundColor: '#0B1E36' }]}
              onPress={() => handleCallDriver(driverPhone)}
              activeOpacity={0.8}
            >
              <Phone size={13} color="#FFFFFF" />
              <Text style={styles.callBtnText}>{pt('Call Driver')}</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.noPhonePill}>
              <Text style={styles.noPhoneText}>{pt('Helpline Active')}</Text>
            </View>
          )}
        </View>
        <View style={styles.driverActions}>
          <TouchableOpacity
            style={styles.driverActionButton}
            onPress={handleShareTripStatus}
            activeOpacity={0.8}
          >
            <Share2 size={14} color="#0F766E" />
            <Text style={styles.driverActionText}>{pt('Share status')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.driverActionButton, styles.driverReportButton]}
            onPress={handleReportTransportIssue}
            activeOpacity={0.8}
          >
            <AlertCircle size={14} color="#B45309" />
            <Text style={[styles.driverActionText, { color: '#B45309' }]}>{pt('Report issue')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ── 6. TRANSPORT PASS DETAILS CARD (BOTTOM) ── */}
      {SHOW_TRANSPORT_PASS_DETAILS && (
        <View style={styles.passCard}>
          <View style={styles.passHeaderRow}>
            <View style={styles.passBadgeGroup}>
              {activePass.routeId ? (
                <View style={styles.routeIdBadge}>
                  <Text style={styles.routeIdText}>{activePass.routeId}</Text>
                </View>
              ) : null}
              <Text style={styles.passTitle} numberOfLines={1}>
                {pt('Transport Pass Details')}
              </Text>
            </View>
            <View style={styles.activePill}>
              <View style={styles.activePillDot} />
              <Text style={styles.activePillText}>{pt('ACTIVE')}</Text>
            </View>
          </View>

          <View style={styles.passDetailsTopRow}>
            <View style={styles.passDetailTopItem}>
              <Text style={styles.passDetailTopLabel} numberOfLines={1}>
                {pt('PASS NO.')}
              </Text>
              <Text style={styles.passDetailTopVal} numberOfLines={1} adjustsFontSizeToFit>
                {activePass.applicationNumber || activePass.requestId || `#${activePass.passNumber || 'PASS-01'}`}
              </Text>
            </View>
            <View style={styles.passDetailTopDivider} />
            <View style={styles.passDetailTopItem}>
              <Text style={styles.passDetailTopLabel} numberOfLines={1} adjustsFontSizeToFit>
                {pt('ACADEMIC YEAR')}
              </Text>
              <Text style={styles.passDetailTopVal} numberOfLines={1} adjustsFontSizeToFit>
                {activePass.academicYear || '2024-2025'}
              </Text>
            </View>
            <View style={styles.passDetailTopDivider} />
            <View style={styles.passDetailTopItem}>
              <Text style={styles.passDetailTopLabel} numberOfLines={1}>
                {pt('ANNUAL FARE')}
              </Text>
              <Text style={styles.passDetailTopVal} numberOfLines={1} adjustsFontSizeToFit>
                {activePass.fare ? `₹${Number(activePass.fare).toLocaleString()}` : pt('Allocated')}
              </Text>
            </View>
          </View>

          <View style={styles.passDetailsTopRow}>
            <View style={styles.passDetailTopItem}>
              <Text style={styles.passDetailTopLabel} numberOfLines={1}>
                {pt('BOARDING STOP')}
              </Text>
              <Text style={styles.passDetailTopVal} numberOfLines={1} adjustsFontSizeToFit>
                {stopDisplayName}
              </Text>
            </View>
            <View style={styles.passDetailTopDivider} />
            <View style={styles.passDetailTopItem}>
              <Text style={styles.passDetailTopLabel} numberOfLines={1}>
                {pt('ASSIGNED BUS')}
              </Text>
              <Text style={styles.passDetailTopVal} numberOfLines={1} adjustsFontSizeToFit>
                {busPlateNumber}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODAL: FULL BUS ROUTE SCHEDULE & STOP FINDER                       */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      <Modal
        visible={showFullRouteModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowFullRouteModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <View style={styles.modalRouteBadge}>
                  <Text style={styles.modalRouteBadgeText}>
                    {activePass.routeId || pt('ROUTE')}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle} numberOfLines={1}>{pt('Complete Route Schedule')}</Text>
                  <Text style={styles.modalSubtitle} numberOfLines={1}>
                    {activePass.routeName || pt('Assigned Bus Corridor')}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => setShowFullRouteModal(false)}
                style={styles.modalCloseBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <X size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Timings Legend */}
            <View style={styles.modalLegend}>
              <Text style={styles.modalLegendText}>
                {pt('Morning Origin')}: <Text style={styles.bold}>{MORNING_ORIGIN_START_TIME}</Text> • {pt('Campus Dispersal')}: <Text style={styles.bold}>{EVENING_CAMPUS_START_TIME}</Text>
              </Text>
            </View>

            {/* Search Input */}
            <View style={styles.searchBox}>
              <Search size={16} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                placeholder={pt('Search stop name...')}
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <X size={15} color="#94A3B8" />
                </TouchableOpacity>
              )}
            </View>

            {/* Stops List */}
            <ScrollView style={styles.modalList} contentContainerStyle={styles.modalListContent}>
              {filteredStages.map((stage: any, idx: number) => {
                const isStudentStop =
                  activePass?.stopName &&
                  stage.stageName?.trim().toLowerCase() ===
                    activePass.stopName.trim().toLowerCase();
                const isOrigin = idx === 0;
                const isCampus =
                  stage.isCampusDestination ||
                  (idx === allRouteStages.length - 1 &&
                    stage.stageName?.toUpperCase().includes('PYDAH'));
                const metrics = getStageMetrics(stage);

                return (
                  <View
                    key={`modal_stage_${idx}`}
                    style={[
                      styles.modalStageItem,
                      isStudentStop && styles.modalStageItemStudent,
                      isCampus && styles.modalStageItemCampus,
                    ]}
                  >
                    <View style={styles.modalStageLeft}>
                      <View
                        style={[
                          styles.modalStageNum,
                          isStudentStop
                            ? styles.modalStageNumStudent
                            : isCampus
                            ? styles.modalStageNumCampus
                            : isOrigin
                            ? styles.modalStageNumOrigin
                            : styles.modalStageNumNormal,
                        ]}
                      >
                        <Text
                          style={[
                            styles.modalStageNumText,
                            (isStudentStop || isCampus || isOrigin) && styles.textWhite,
                          ]}
                        >
                          {isCampus ? '🏁' : isOrigin ? '🚩' : idx + 1}
                        </Text>
                      </View>

                      <View style={styles.modalStageDetails}>
                        <View style={styles.modalStageTitleRow}>
                          <Text
                            style={[
                              styles.modalStageName,
                              isStudentStop && styles.textGreenBold,
                              isCampus && styles.textBlueBold,
                            ]}
                          >
                            {stage.stageName}
                          </Text>
                          {isStudentStop && (
                            <View style={styles.modalMiniBadge}>
                              <Text style={styles.modalMiniBadgeText}>{pt('YOUR STOP')}</Text>
                            </View>
                          )}
                        </View>

                        <View style={styles.modalTimingsGrid}>
                          <View style={styles.modalTimingPill}>
                            <Text style={styles.modalTimingPillText}>
                              🌅 {pt('Pickup')}: <Text style={styles.bold}>~{metrics.morningScheduledTime}</Text>
                            </Text>
                          </View>
                          <View style={styles.modalTimingPill}>
                            <Text style={styles.modalTimingPillText}>
                              🌇 {pt('Drop')}: <Text style={styles.bold}>~{metrics.eveningScheduledTime}</Text>
                            </Text>
                          </View>
                        </View>

                        <Text style={styles.modalDistanceFootnote}>
                          {metrics.distFromStart} {pt('KM from origin')} • {metrics.distToCampus} {pt('KM to campus')}
                        </Text>
                      </View>
                    </View>

                    {/* Google Maps Pin Navigate */}
                    {stage.latitude && stage.longitude ? (
                      <TouchableOpacity
                        style={styles.modalLocateBtn}
                        onPress={() =>
                          handleOpenNavigation(
                            Number(stage.latitude),
                            Number(stage.longitude),
                            stage.stageName
                          )
                        }
                      >
                        <Navigation size={13} color="#2563EB" />
                        <Text style={styles.modalLocateText}>{pt('Navigate')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>

            {/* Modal Footer */}
            <View style={styles.modalFooter}>
              <Text style={styles.modalFooterInfo}>
                {filteredStages.length} {pt('of')} {allRouteStages.length} {pt('stops displayed')}
              </Text>
              <TouchableOpacity
                style={styles.modalCloseFooterBtn}
                onPress={() => setShowFullRouteModal(false)}
              >
                <Text style={styles.modalCloseFooterBtnText}>{pt('Close')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

/* ── RESPONSIVE STYLESHEET ───────────────────────────────────────────── */
const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: 12,
    paddingBottom: 8,
  },
  loadingContainer: {
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },

  /* Empty State Styles */
  emptyContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  noticeCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    width: '100%',
    gap: 6,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  noticeTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#B45309',
  },
  noticeBody: {
    fontSize: 11.5,
    color: '#92400E',
    lineHeight: 16,
  },
  supportCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    width: '100%',
    gap: 10,
  },
  supportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  supportCol: {
    flex: 1,
  },
  supportLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  supportVal: {
    fontSize: 12,
    color: '#1E293B',
    fontWeight: '700',
    marginTop: 1,
  },
  supportDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  requestsCard: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  requestsTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  requestItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  requestItemLeft: {
    flex: 1,
  },
  requestRouteName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  requestStage: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  requestDate: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 1,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusApproved: {
    backgroundColor: '#DCFCE7',
  },
  statusPending: {
    backgroundColor: '#FEF3C7',
  },
  statusRejected: {
    backgroundColor: '#FEE2E2',
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  statusTextApproved: {
    color: '#15803D',
  },
  statusTextPending: {
    color: '#B45309',
  },
  statusTextRejected: {
    color: '#B91C1C',
  },
  reloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginTop: 4,
  },
  reloadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },

  /* ── 0. Top Hero Image Card ──────────────────────────────────────── */
  heroCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#071D49',
    minHeight: 154,
    position: 'relative',
    justifyContent: 'center',
    shadowColor: '#0047BA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
    elevation: 4,
  },
  heroBgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  heroContentOverlay: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    maxWidth: '58%',
    justifyContent: 'center',
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.35)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    marginBottom: 8,
  },
  heroEyebrowText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#DBEAFE',
    letterSpacing: 0.7,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 22,
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  heroSubtitle: {
    fontSize: 11.5,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.88)',
    lineHeight: 16,
    marginTop: 5,
  },

  /* ── 1. Route Stages Serpentine Timeline Card ──────────────────── */
  timelineCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  timelineMetaBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  timelineBusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: '100%',
  },
  timelineBusPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0047BA',
    flexShrink: 1,
  },
  timelineLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timelineLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  timelineLegendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  timelineLegendText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  serpentineWrap: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  serpentineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  serpentineCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  serpentineTrackRow: {
    width: '100%',
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  serpentineLineLeft: {
    position: 'absolute',
    left: 0,
    right: '50%',
    height: 3,
    backgroundColor: '#CBD5E1',
  },
  serpentineLineRight: {
    position: 'absolute',
    left: '50%',
    right: 0,
    height: 3,
    backgroundColor: '#CBD5E1',
  },
  serpentineLinePassed: {
    backgroundColor: '#10B981',
  },
  serpentineEdgeMid: {
    position: 'absolute',
    right: -12,
    zIndex: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serpentineArrowBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  serpentineArrowBadgePassed: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  serpentineLiveBusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#0047BA',
    paddingHorizontal: 5,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    elevation: 3,
  },
  serpentineNode: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    zIndex: 10,
  },
  serpentineNodePending: {
    backgroundColor: '#FFFFFF',
    borderColor: '#94A3B8',
  },
  serpentineNodePassed: {
    backgroundColor: '#10B981',
    borderColor: '#FFFFFF',
  },
  serpentineNodeBus: {
    backgroundColor: '#0047BA',
    borderColor: '#FFFFFF',
    transform: [{ scale: 1.12 }],
  },
  serpentineNodeStudent: {
    backgroundColor: '#F59E0B',
    borderColor: '#FFFFFF',
  },
  serpentineNodeCampus: {
    backgroundColor: '#7C3AED',
    borderColor: '#FFFFFF',
  },
  serpentineNodeNum: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0F172A',
  },
  serpentineStageName: {
    width: '100%',
    fontSize: 8.5,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'center',
    lineHeight: 11,
    marginTop: 4,
  },
  serpentineStageTime: {
    fontSize: 9,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  serpentineTagBus: {
    marginTop: 3,
    backgroundColor: '#0047BA',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  serpentineTagBusText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  serpentineTagStudent: {
    marginTop: 3,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  serpentineTagStudentText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.3,
  },
  serpentineTurnRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  serpentineTurnCell: {
    flex: 1,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  serpentineVertLine: {
    width: 3,
    height: '100%',
    backgroundColor: '#CBD5E1',
  },
  serpentineTurnMid: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ── 1. Minimal Pass Overview Card ───────────────────────────────── */
  passCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  passHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  passBadgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  passHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  passTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 10,
    gap: 4,
  },
  activePillDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
    backgroundColor: '#16A34A',
  },
  activePillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#15803D',
    letterSpacing: 0.5,
  },
  gpsSignalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#DCFCE7',
    gap: 4,
  },
  gpsSignalText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#059669',
  },
  gpsPingDot: {
    fontSize: 9,
    color: '#94A3B8',
  },
  gpsPingTime: {
    fontSize: 10,
    color: '#059669',
    fontWeight: '700',
  },
  routeRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 7,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  routeRibbonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 6,
  },
  routeIdBadge: {
    backgroundColor: '#0047BA',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  routeIdText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  routeNameText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
  },
  schedulePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    gap: 4,
  },
  schedulePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0047BA',
  },
  passDetailsTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  passDetailTopItem: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  passDetailTopDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
  },
  passDetailTopLabel: {
    fontSize: 9,
    color: '#64748B',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  passDetailTopVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  corridorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
    gap: 10,
  },
  corridorPathWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  corridorOriginDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    flexShrink: 0,
  },
  corridorPoint: {
    fontSize: 11.5,
    color: '#475569',
    fontWeight: '600',
    flexShrink: 1,
  },

  /* ── 2. Minimal Two-Column Info Cards ────────────────────────────── */
  statGrid: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  statGridCompact: {
    gap: 8,
  },
  statCardMinimal: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'space-between',
    gap: 6,
  },
  statIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statCardLabel: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
    flex: 1,
  },
  statCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  statCardSub: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  statCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statCardFooter: {
    marginTop: 1,
  },
  busMiniStatusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  busMiniStatusMoving: {
    backgroundColor: '#DCFCE7',
  },
  busMiniStatusStationary: {
    backgroundColor: '#FEF3C7',
  },
  busMiniStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  busMiniTextMoving: {
    color: '#15803D',
  },
  busMiniTextStationary: {
    color: '#B45309',
  },

  /* ── 3. Live Bus Movement Bar ────────────────────────────────────── */
  movementBar: {
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
  },
  movementBarMoving: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  movementBarStationary: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  movementLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 9,
  },
  speedCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  speedCircleMoving: {
    backgroundColor: '#DCFCE7',
    borderColor: '#16A34A',
  },
  speedCircleStationary: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  speedVal: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
    lineHeight: 15,
  },
  speedValMoving: {
    color: '#15803D',
  },
  speedUnit: {
    fontSize: 6.5,
    fontWeight: '700',
    color: '#94A3B8',
    marginTop: -1,
  },
  movementCol: {
    flex: 1,
  },
  motionStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 1,
  },
  motionDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
  },
  motionDotMoving: {
    backgroundColor: '#16A34A',
  },
  motionDotStationary: {
    backgroundColor: '#D97706',
  },
  motionStatusText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  motionTextMoving: {
    color: '#15803D',
  },
  motionTextStationary: {
    color: '#B45309',
  },
  headingBadge: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#2563EB',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 3,
  },
  movementSub: {
    fontSize: 10.5,
    color: '#64748B',
    fontWeight: '500',
  },
  etaCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  etaClock: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  etaClockMoving: {
    color: '#15803D',
  },
  etaClockIdle: {
    color: '#64748B',
  },
  etaDuration: {
    fontSize: 9.5,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 1,
  },

  /* ── 4. Live Tracking Map Card ───────────────────────────────────── */
  mapCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
    width: '100%',
  },
  mapHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    flexWrap: 'wrap',
    gap: 6,
  },
  mapTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mapSectionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  mapLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 5,
    gap: 3.5,
  },
  mapLiveDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: '#10B981',
  },
  mapLiveText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#059669',
    letterSpacing: 0.4,
  },
  mapFocusPills: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 7,
    padding: 2,
    gap: 2,
  },
  mapPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6.5,
    paddingVertical: 3,
    borderRadius: 5,
    gap: 2.5,
  },
  mapPillBtnActive: {
    backgroundColor: '#0F172A',
  },
  mapPillText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#475569',
  },
  mapPillTextActive: {
    color: '#FFFFFF',
  },
  mapWrapper: {
    width: '100%',
    backgroundColor: '#F8FAFC',
  },
  webViewMap: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },

  /* ── 5. Driver & Crew Card ───────────────────────────────────────── */
  driverCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
    width: '100%',
  },
  driverTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  driverActions: {
    flexDirection: 'row',
    gap: 8,
  },
  driverActionButton: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: '#E6FBF6',
  },
  driverReportButton: {
    backgroundColor: '#FEF3C7',
  },
  driverActionText: {
    color: '#0F766E',
    fontSize: 10.5,
    fontWeight: '700',
  },
  driverLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 9,
  },
  driverAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInfoCol: {
    flex: 1,
  },
  driverLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  driverName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 1,
  },
  attendantSub: {
    fontSize: 9.5,
    color: '#64748B',
    marginTop: 1,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16A34A',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    gap: 5,
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.2,
    shadowRadius: 2.5,
    elevation: 2,
  },
  callBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  noPhonePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: '#F1F5F9',
  },
  noPhoneText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },

  /* ── MODAL STYLES ─────────────────────────────────────────────────── */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 32 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  modalRouteBadge: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  modalRouteBadgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  modalTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 10.5,
    color: '#64748B',
    marginTop: 1,
  },
  modalCloseBtn: {
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  modalLegend: {
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  modalLegendText: {
    fontSize: 10.5,
    color: '#64748B',
  },
  bold: {
    fontWeight: '700',
    color: '#0F172A',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    marginHorizontal: 16,
    marginVertical: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    color: '#0F172A',
    padding: 0,
  },
  modalList: {
    maxHeight: Dimensions.get('window').height * 0.52,
    paddingHorizontal: 16,
  },
  modalListContent: {
    paddingBottom: 16,
    gap: 8,
  },
  modalStageItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  modalStageItemStudent: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  modalStageItemCampus: {
    backgroundColor: '#FAF5FF',
    borderColor: '#E9D5FF',
  },
  modalStageLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    gap: 10,
  },
  modalStageNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  modalStageNumNormal: {
    backgroundColor: '#E2E8F0',
  },
  modalStageNumStudent: {
    backgroundColor: '#16A34A',
  },
  modalStageNumOrigin: {
    backgroundColor: '#2563EB',
  },
  modalStageNumCampus: {
    backgroundColor: '#7C3AED',
  },
  modalStageNumText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#475569',
  },
  textWhite: {
    color: '#FFFFFF',
  },
  textGreenBold: {
    color: '#15803D',
    fontWeight: '700',
  },
  textBlueBold: {
    color: '#7C3AED',
    fontWeight: '700',
  },
  modalStageDetails: {
    flex: 1,
  },
  modalStageTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  modalStageName: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalMiniBadge: {
    backgroundColor: '#16A34A',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  modalMiniBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '700',
  },
  modalTimingsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  modalTimingPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modalTimingPillText: {
    fontSize: 9,
    color: '#475569',
  },
  modalDistanceFootnote: {
    fontSize: 9,
    color: '#94A3B8',
    marginTop: 3,
  },
  modalLocateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    gap: 4,
  },
  modalLocateText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2563EB',
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  modalFooterInfo: {
    fontSize: 10.5,
    color: '#64748B',
  },
  modalCloseFooterBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  modalCloseFooterBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },

  // Live Bus Redesigned Layout
  liveHeroCard: {
    backgroundColor: '#0B1E36',
    borderRadius: 22,
    padding: 18,
    marginBottom: 14,
  },
  liveHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  liveStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2DD4BF',
  },
  liveHeroEyebrow: {
    color: '#2DD4BF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  livePlateText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  liveReachesLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    marginBottom: 4,
  },
  liveEtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 16,
  },
  liveEtaBig: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  heroVehicleStatusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  heroVehicleStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  heroVehicleStatusText: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  liveTrackWrap: {
    position: 'relative',
    height: 26,
    justifyContent: 'center',
    marginBottom: 12,
    marginHorizontal: 8,
  },
  liveTrackBgLine: {
    height: 2.5,
    width: '100%',
    backgroundColor: '#334155',
    borderRadius: 2,
  },
  liveTrackFillLine: {
    position: 'absolute',
    left: 0,
    height: 2.5,
    backgroundColor: '#2DD4BF',
    borderRadius: 2,
  },
  liveTrackDotAnchor: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    marginLeft: -6,
  },
  liveTrackBusNodeMoving: {
    position: 'absolute',
    top: 1,
    marginLeft: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(45,212,191,0.35)',
    zIndex: 10,
  },
  liveTrackPassedDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2DD4BF',
  },
  liveTrackPendingDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: '#64748B',
    backgroundColor: '#0B1E36',
  },
  liveTrackStudentRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2.5,
    borderColor: '#F97316',
    backgroundColor: '#0B1E36',
  },
  liveTrackBusNode: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#2DD4BF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(45,212,191,0.35)',
  },
  liveTrackLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#334155',
  },
  liveTrackLinePassed: {
    backgroundColor: '#2DD4BF',
  },
  liveCrossedText: {
    color: '#94A3B8',
    fontSize: 12,
  },
  liveMapCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  mapTopOverlayRow: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mapVehicleStatusTag: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mapVehicleStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  mapVehicleStatusText: {
    fontSize: 10.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  liveMapOverlayPills: {
    flexShrink: 0,
    flexDirection: 'row',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
    padding: 3,
    borderRadius: 12,
  },
  mapRecenterBtn: {
    position: 'absolute',
    bottom: 12,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0B1E36',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  mapRecenterBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  liveMapPillActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  liveStagesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  liveStagesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  liveStagesAccent: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
  },
  liveStagesTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0B1E36',
  },
  liveStagesLink: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#0F766E',
  },
  liveStageRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 48,
  },
  liveStageTimelineCol: {
    width: 24,
    alignItems: 'center',
  },
  liveStageNode: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    marginTop: 4,
  },
  liveStageNodePassed: {
    backgroundColor: '#0B1E36',
  },
  liveStageNodeBus: {
    backgroundColor: '#14B8A6',
    width: 13,
    height: 13,
    borderRadius: 6.5,
    borderWidth: 2,
    borderColor: '#CCFBF1',
  },
  liveStageNodeStudent: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2.5,
    borderColor: '#F97316',
  },
  liveStageNodePending: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#94A3B8',
  },
  liveStageVertLine: {
    flex: 1,
    width: 2,
    backgroundColor: '#CBD5E1',
    marginVertical: 2,
  },
  liveStageVertLinePassed: {
    backgroundColor: '#0B1E36',
  },
  liveStageInfoCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingLeft: 10,
    paddingBottom: 14,
  },
  liveStageName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0B1E36',
    lineHeight: 18,
  },
  liveYourStopTag: {
    fontSize: 11,
    fontWeight: '600',
    color: '#F97316',
    marginTop: 2,
  },
  liveStageTime: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
});

export default StudentTransportView;
