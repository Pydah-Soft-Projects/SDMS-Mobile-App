import React, { useEffect, useId, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

interface CampoAuroraBackgroundProps {
  style?: any;
}

/**
 * Softly blurred, animated deep-navy aurora background using SVG RadialGradients
 * inside native-driver Animated.Views (smooth 60fps Gaussian-like blur on iOS & Android).
 */
export default function CampoAuroraBackground({ style }: CampoAuroraBackgroundProps) {
  const uid = useId().replace(/[:]/g, '');
  const tealId = `aurora-teal-${uid}`;
  const emeraldId = `aurora-emerald-${uid}`;
  const indigoId = `aurora-indigo-${uid}`;

  const tealDriftX = useRef(new Animated.Value(0)).current;
  const tealDriftY = useRef(new Animated.Value(0)).current;
  const indigoDriftX = useRef(new Animated.Value(0)).current;
  const indigoDriftY = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.88)).current;

  useEffect(() => {
    const loop = Animated.parallel([
      Animated.loop(
        Animated.sequence([
          Animated.timing(tealDriftX, {
            toValue: 28,
            duration: 5200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(tealDriftX, {
            toValue: -20,
            duration: 5800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(tealDriftX, {
            toValue: 0,
            duration: 4600,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(tealDriftY, {
            toValue: 20,
            duration: 6000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(tealDriftY, {
            toValue: -16,
            duration: 5200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(tealDriftY, {
            toValue: 0,
            duration: 4800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(indigoDriftX, {
            toValue: -30,
            duration: 6200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(indigoDriftX, {
            toValue: 22,
            duration: 5600,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(indigoDriftX, {
            toValue: 0,
            duration: 5000,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(indigoDriftY, {
            toValue: -22,
            duration: 5400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(indigoDriftY, {
            toValue: 18,
            duration: 6400,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(indigoDriftY, {
            toValue: 0,
            duration: 5200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(glowPulse, {
            toValue: 1,
            duration: 4200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(glowPulse, {
            toValue: 0.78,
            duration: 4200,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ])
      ),
    ]);

    loop.start();
    return () => loop.stop();
  }, [tealDriftX, tealDriftY, indigoDriftX, indigoDriftY, glowPulse]);

  return (
    <View style={[StyleSheet.absoluteFillObject, styles.root, style]} pointerEvents="none">
      {/* Base deep navy-to-indigo gradient */}
      <LinearGradient
        colors={['#0F3D46', '#102446', '#1D2258', '#0B1E36']}
        locations={[0, 0.36, 0.72, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Blurred top-left drifting teal aura */}
      <Animated.View
        style={[
          styles.orbTealLeft,
          {
            opacity: glowPulse,
            transform: [
              { translateX: tealDriftX },
              { translateY: tealDriftY },
              { scale: glowPulse },
            ],
          },
        ]}
      >
        <Svg width={420} height={420}>
          <Defs>
            <RadialGradient id={tealId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#14B8A6" stopOpacity="0.62" />
              <Stop offset="35%" stopColor="#0D9488" stopOpacity="0.34" />
              <Stop offset="70%" stopColor="#0F766E" stopOpacity="0.1" />
              <Stop offset="100%" stopColor="#0B1E36" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={210} cy={210} r={210} fill={`url(#${tealId})`} />
        </Svg>
      </Animated.View>

      {/* Blurred top-right soft emerald sheen */}
      <Animated.View
        style={[
          styles.orbTealRight,
          {
            opacity: glowPulse,
            transform: [
              { translateX: Animated.multiply(tealDriftX, -0.7) },
              { translateY: Animated.multiply(tealDriftY, 0.8) },
            ],
          },
        ]}
      >
        <Svg width={360} height={360}>
          <Defs>
            <RadialGradient id={emeraldId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#2DD4BF" stopOpacity="0.48" />
              <Stop offset="40%" stopColor="#14B8A6" stopOpacity="0.22" />
              <Stop offset="75%" stopColor="#0D9488" stopOpacity="0.06" />
              <Stop offset="100%" stopColor="#0B1E36" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={180} cy={180} r={180} fill={`url(#${emeraldId})`} />
        </Svg>
      </Animated.View>

      {/* Blurred bottom-right drifting indigo/violet glow */}
      <Animated.View
        style={[
          styles.orbIndigo,
          {
            opacity: glowPulse,
            transform: [
              { translateX: indigoDriftX },
              { translateY: indigoDriftY },
              { scale: glowPulse },
            ],
          },
        ]}
      >
        <Svg width={460} height={460}>
          <Defs>
            <RadialGradient id={indigoId} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#6366F1" stopOpacity="0.68" />
              <Stop offset="35%" stopColor="#4F46E5" stopOpacity="0.4" />
              <Stop offset="70%" stopColor="#3730A3" stopOpacity="0.14" />
              <Stop offset="100%" stopColor="#0B1E36" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={230} cy={230} r={230} fill={`url(#${indigoId})`} />
        </Svg>
      </Animated.View>

      {/* Soft translucent veil to blend the aurora orbs seamlessly */}
      <LinearGradient
        colors={['rgba(11,30,54,0.14)', 'rgba(11,30,54,0.08)', 'rgba(11,30,54,0.34)']}
        style={StyleSheet.absoluteFillObject}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: '#0B1E36',
    overflow: 'hidden',
  },
  orbTealLeft: {
    position: 'absolute',
    top: -150,
    left: -130,
    width: 420,
    height: 420,
  },
  orbTealRight: {
    position: 'absolute',
    top: -120,
    right: -130,
    width: 360,
    height: 360,
  },
  orbIndigo: {
    position: 'absolute',
    bottom: -170,
    right: -90,
    width: 460,
    height: 460,
  },
});
