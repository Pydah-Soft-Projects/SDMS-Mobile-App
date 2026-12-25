import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  View,
} from 'react-native';
import AppText from './AppText';
import CampoAuroraBackground from './CampoAuroraBackground';
import { FontFamily } from '../theme/typography';

interface Props {
  isAppReady: boolean;
  fontsReady?: boolean;
  onFinish: () => void;
}

export default function AnimatedSplashScreen({
  isAppReady,
  fontsReady = true,
  onFinish,
}: Props) {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.92)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const exitOpacity = useRef(new Animated.Value(1)).current;
  const [introDone, setIntroDone] = useState(false);

  // Subtle fade + gentle scale-in on mount
  useEffect(() => {
    const intro = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 550,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 600,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(taglineOpacity, {
        toValue: 1,
        duration: 400,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.delay(350),
    ]);

    intro.start(() => setIntroDone(true));
    return () => intro.stop();
  }, [logoOpacity, logoScale, taglineOpacity]);

  // Smooth fade-out once both intro and app initialization complete
  useEffect(() => {
    if (!introDone || !isAppReady) return;
    const exit = Animated.timing(exitOpacity, {
      toValue: 0,
      duration: 380,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    });
    exit.start(() => onFinish());
    return () => exit.stop();
  }, [introDone, isAppReady, exitOpacity, onFinish]);

  return (
    <Animated.View
      style={[styles.container, { opacity: exitOpacity }]}
      pointerEvents="none"
    >
      <CampoAuroraBackground />

      <View style={styles.centerContent}>
        <Animated.View
          style={{
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
          }}
        >
          <Image
            source={require('../../assets/campo-logo-white.png')}
            style={styles.logo}
            resizeMode="contain"
          />
        </Animated.View>

        <Animated.View style={[styles.taglineRow, { opacity: taglineOpacity }]}>
          <View style={styles.taglineDot} />
          <AppText
            key={fontsReady ? 'tagline-ready' : 'tagline-loading'}
            style={styles.taglineText}
          >
            SMART CAMPUS COMPANION
          </AppText>
          <View style={styles.taglineDot} />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0B1E36',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99999,
    elevation: 99999,
  },
  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  logo: {
    width: 220,
    height: 76,
  },
  taglineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  taglineDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#2DD4BF',
  },
  taglineText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    letterSpacing: 2.6,
    color: 'rgba(226, 232, 240, 0.88)',
    textTransform: 'uppercase',
  },
});
