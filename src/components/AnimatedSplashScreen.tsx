import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Dimensions,
  Animated,
  Easing,
  Platform,
  Image,
} from 'react-native';
import AppText from './AppText';
import { FontFamily } from '../theme/typography';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ICON_SIZE = 180;

interface Props {
  isAppReady: boolean;
  fontsReady?: boolean;
  onFinish: () => void;
}

export default function AnimatedSplashScreen({ isAppReady, fontsReady = true, onFinish }: Props) {
  // Phase 1: Droplet & Ripple
  const dropY = useRef(new Animated.Value(-120)).current;
  const dropOpacity = useRef(new Animated.Value(0)).current;
  const dropScaleY = useRef(new Animated.Value(1)).current;

  const ripple1Scale = useRef(new Animated.Value(0.1)).current;
  const ripple1Opacity = useRef(new Animated.Value(0)).current;
  const ripple2Scale = useRef(new Animated.Value(0.1)).current;
  const ripple2Opacity = useRef(new Animated.Value(0)).current;

  // Splash micro-particles
  const particlesAnim = useRef(new Animated.Value(0)).current;

  // Phase 2: Drawing the C
  // Teal water wave flows from left to right (width: 0 -> ICON_SIZE)
  const tealWaveWidth = useRef(new Animated.Value(0)).current;
  const waveCrestProgress = useRef(new Animated.Value(0)).current;

  // Navy ink arc flows from top-right around clockwise
  const navyInkOpacity = useRef(new Animated.Value(0)).current;
  const navyInkScale = useRef(new Animated.Value(0.92)).current;
  const inkTipProgress = useRef(new Animated.Value(0)).current;

  // Phase 3: Completed Perfect C & Gleam
  const completeIconOpacity = useRef(new Animated.Value(0)).current;
  const gleamTranslate = useRef(new Animated.Value(-ICON_SIZE)).current;
  const cPulseScale = useRef(new Animated.Value(1)).current;

  // Phase 4: Brand Typography & Subtitle
  const brandOpacity = useRef(new Animated.Value(0)).current;
  const brandTranslateY = useRef(new Animated.Value(14)).current;
  const subtitleOpacity = useRef(new Animated.Value(0)).current;

  // Phase 5: Exit Transition
  const exitOpacity = useRef(new Animated.Value(1)).current;
  const exitScale = useRef(new Animated.Value(1)).current;

  const [animationCompleted, setAnimationCompleted] = useState(false);

  useEffect(() => {
    // 1. Water / Ink Droplet Descent (0 - 400ms)
    const dropAnimation = Animated.parallel([
      Animated.timing(dropOpacity, {
        toValue: 1,
        duration: 130,
        useNativeDriver: true,
      }),
      Animated.timing(dropY, {
        toValue: 0,
        duration: 380,
        easing: Easing.bezier(0.4, 0, 0.7, 1),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(dropScaleY, {
          toValue: 1.35,
          duration: 310,
          useNativeDriver: true,
        }),
        Animated.timing(dropScaleY, {
          toValue: 0.25,
          duration: 70,
          useNativeDriver: true,
        }),
      ]),
    ]);

    // 2. Impact ripples and splash burst (380 - 1000ms)
    const rippleAnimation = Animated.parallel([
      Animated.timing(dropOpacity, {
        toValue: 0,
        duration: 60,
        useNativeDriver: true,
      }),
      // Ripple 1: Vibrant Teal Water Wave Ripple
      Animated.sequence([
        Animated.timing(ripple1Opacity, {
          toValue: 0.85,
          duration: 50,
          useNativeDriver: true,
        }),
        Animated.timing(ripple1Opacity, {
          toValue: 0,
          duration: 850,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(ripple1Scale, {
        toValue: 4.8,
        duration: 900,
        easing: Easing.bezier(0.1, 0.7, 0.1, 1),
        useNativeDriver: true,
      }),
      // Ripple 2: Deep Navy Ink Ripple
      Animated.sequence([
        Animated.delay(90),
        Animated.timing(ripple2Opacity, {
          toValue: 0.75,
          duration: 50,
          useNativeDriver: true,
        }),
        Animated.timing(ripple2Opacity, {
          toValue: 0,
          duration: 780,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(ripple2Scale, {
        toValue: 3.6,
        duration: 920,
        delay: 90,
        easing: Easing.bezier(0.1, 0.7, 0.1, 1),
        useNativeDriver: true,
      }),
      // Micro splash droplets burst
      Animated.timing(particlesAnim, {
        toValue: 1,
        duration: 580,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    // 3. Fluid Drawing of the C (500 - 1500ms)
    // Teal water wave surges from left to right across the bottom
    const waterWaveDrawing = Animated.parallel([
      Animated.timing(tealWaveWidth, {
        toValue: ICON_SIZE,
        duration: 950,
        easing: Easing.bezier(0.2, 0, 0.2, 1),
        useNativeDriver: false,
      }),
      Animated.timing(waveCrestProgress, {
        toValue: 1,
        duration: 950,
        easing: Easing.bezier(0.2, 0, 0.2, 1),
        useNativeDriver: false,
      }),
    ]);

    // Navy ink stream sweeps along the top arc
    const navyInkDrawing = Animated.parallel([
      Animated.timing(navyInkOpacity, {
        toValue: 1,
        duration: 920,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(navyInkScale, {
        toValue: 1,
        duration: 980,
        easing: Easing.out(Easing.back(1.15)),
        useNativeDriver: true,
      }),
      Animated.timing(inkTipProgress, {
        toValue: 1,
        duration: 920,
        easing: Easing.bezier(0.16, 1, 0.3, 1),
        useNativeDriver: false,
      }),
    ]);

    // 4. Completed C Crystallization & Gleam (1400 - 2100ms)
    const crystallizationAnimation = Animated.parallel([
      Animated.timing(completeIconOpacity, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }),
      // Light gleam sweeping diagonally across the C
      Animated.timing(gleamTranslate, {
        toValue: ICON_SIZE * 1.5,
        duration: 750,
        delay: 150,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      // Gentle breathing pulse of the C
      Animated.sequence([
        Animated.delay(180),
        Animated.timing(cPulseScale, {
          toValue: 1.04,
          duration: 380,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(cPulseScale, {
          toValue: 1.0,
          duration: 380,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      // Brand text entrance
      Animated.timing(brandOpacity, {
        toValue: 1,
        duration: 600,
        delay: 120,
        useNativeDriver: true,
      }),
      Animated.timing(brandTranslateY, {
        toValue: 0,
        duration: 600,
        delay: 120,
        easing: Easing.out(Easing.back(1.2)),
        useNativeDriver: true,
      }),
      Animated.timing(subtitleOpacity, {
        toValue: 1,
        duration: 520,
        delay: 260,
        useNativeDriver: true,
      }),
    ]);

    // Sequence: Droplet -> Draw C with Water/Ink -> Complete Perfect C -> Hold
    Animated.sequence([
      dropAnimation,
      Animated.parallel([
        rippleAnimation,
        Animated.sequence([
          Animated.delay(60),
          Animated.parallel([
            waterWaveDrawing,
            navyInkDrawing,
          ]),
        ]),
      ]),
      crystallizationAnimation,
      Animated.delay(850), // Hold the completed 100% accurate C
    ]).start(() => {
      setAnimationCompleted(true);
    });
  }, []);

  // When animation has completely finished AND app is ready, exit smoothly
  useEffect(() => {
    if (animationCompleted && isAppReady) {
      Animated.parallel([
        Animated.timing(exitOpacity, {
          toValue: 0,
          duration: 360,
          easing: Easing.bezier(0.4, 0, 0.2, 1),
          useNativeDriver: true,
        }),
        Animated.timing(exitScale, {
          toValue: 1.04,
          duration: 360,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(() => {
        onFinish();
      });
    }
  }, [animationCompleted, isAppReady, onFinish]);

  // Micro splash particle burst trajectories
  const p1X = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -36] });
  const p1Y = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -28] });
  const p2X = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 38] });
  const p2Y = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -24] });
  const p3X = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, -28] });
  const p3Y = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 34] });
  const p4X = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 32] });
  const p4Y = particlesAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 28] });
  const particlesOpacity = particlesAnim.interpolate({
    inputRange: [0, 0.2, 0.8, 1],
    outputRange: [0, 1, 0.7, 0],
  });

  // Glowing water crest position riding along the bottom wave
  const crestLeft = waveCrestProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [ICON_SIZE * 0.15, ICON_SIZE * 0.5, ICON_SIZE * 0.88],
  });
  const crestTop = waveCrestProgress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [ICON_SIZE * 0.74, ICON_SIZE * 0.86, ICON_SIZE * 0.68],
  });
  const crestOpacity = waveCrestProgress.interpolate({
    inputRange: [0, 0.1, 0.85, 1],
    outputRange: [0, 1, 1, 0],
  });

  // Calligraphic ink tip position gliding along the upper navy arc
  const inkTipLeft = inkTipProgress.interpolate({
    inputRange: [0, 0.4, 0.7, 1],
    outputRange: [ICON_SIZE * 0.82, ICON_SIZE * 0.5, ICON_SIZE * 0.16, ICON_SIZE * 0.28],
  });
  const inkTipTop = inkTipProgress.interpolate({
    inputRange: [0, 0.4, 0.7, 1],
    outputRange: [ICON_SIZE * 0.26, ICON_SIZE * 0.1, ICON_SIZE * 0.42, ICON_SIZE * 0.72],
  });
  const inkTipOpacity = inkTipProgress.interpolate({
    inputRange: [0, 0.1, 0.85, 1],
    outputRange: [0, 1, 0.8, 0],
  });

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: exitOpacity,
          transform: [{ scale: exitScale }],
        },
      ]}
      pointerEvents="none"
    >
      {/* Soft Ambient Radial Backlight */}
      <View style={styles.backgroundGlow} />

      {/* Falling Liquid Droplet */}
      <Animated.View
        style={[
          styles.droplet,
          {
            opacity: dropOpacity,
            transform: [
              { translateY: dropY },
              { scaleY: dropScaleY },
            ],
          },
        ]}
      />

      {/* Ripple 1: Vibrant Teal Water Ripple */}
      <Animated.View
        style={[
          styles.ripple,
          styles.rippleTeal,
          {
            opacity: ripple1Opacity,
            transform: [{ scale: ripple1Scale }],
          },
        ]}
      />

      {/* Ripple 2: Deep Navy Ink Ripple */}
      <Animated.View
        style={[
          styles.ripple,
          styles.rippleNavy,
          {
            opacity: ripple2Opacity,
            transform: [{ scale: ripple2Scale }],
          },
        ]}
      />

      {/* Micro Splash Droplets */}
      <Animated.View
        style={[
          styles.particle,
          styles.particleTeal,
          { opacity: particlesOpacity, transform: [{ translateX: p1X }, { translateY: p1Y }] },
        ]}
      />
      <Animated.View
        style={[
          styles.particle,
          styles.particleNavy,
          { opacity: particlesOpacity, transform: [{ translateX: p2X }, { translateY: p2Y }] },
        ]}
      />
      <Animated.View
        style={[
          styles.particle,
          styles.particleTeal,
          { opacity: particlesOpacity, transform: [{ translateX: p3X }, { translateY: p3Y }] },
        ]}
      />
      <Animated.View
        style={[
          styles.particle,
          styles.particleSky,
          { opacity: particlesOpacity, transform: [{ translateX: p4X }, { translateY: p4Y }] },
        ]}
      />

      {/* ── THE EXACT, PERFECT CAMPO "C" STAGE ── */}
      <Animated.View
        style={[
          styles.cStage,
          { transform: [{ scale: cPulseScale }] },
        ]}
      >
        {/* Layer 1: Navy Ink Arc (Authentic Asset campo-c-navy.png) */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.centered,
            {
              opacity: navyInkOpacity,
              transform: [{ scale: navyInkScale }],
            },
          ]}
        >
          <Image
            source={require('../../assets/campo-c-navy.png')}
            style={styles.cLayerImage}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Layer 2: Teal Water Wave (Authentic Asset campo-c-teal.png) drawing across */}
        <Animated.View
          style={[
            styles.tealWaveMaskContainer,
            { width: tealWaveWidth },
          ]}
        >
          <Image
            source={require('../../assets/campo-c-teal.png')}
            style={styles.cLayerImage}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Layer 3: Completed Full Campo "C" (Authentic Asset campo-icon.png) */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.centered,
            { opacity: completeIconOpacity },
          ]}
        >
          <Image
            source={require('../../assets/campo-icon.png')}
            style={styles.cLayerImage}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Dynamic Water Crest leading the wave surge */}
        <Animated.View
          style={[
            styles.waterCrestHead,
            {
              left: crestLeft,
              top: crestTop,
              opacity: crestOpacity,
            },
          ]}
        />

        {/* Dynamic Calligraphic Ink Tip leading the ink flow */}
        <Animated.View
          style={[
            styles.inkTipHead,
            {
              left: inkTipLeft,
              top: inkTipTop,
              opacity: inkTipOpacity,
            },
          ]}
        />

        {/* Light Gleam sweeping across the completed C */}
        <View style={styles.gleamWrapper}>
          <Animated.View
            style={[
              styles.gleamBand,
              { transform: [{ translateX: gleamTranslate }, { rotate: '25deg' }] },
            ]}
          />
        </View>
      </Animated.View>

      {/* ── Brand Typography: Campo ── */}
      <Animated.View
        style={[
          styles.brandBlock,
          {
            opacity: brandOpacity,
            transform: [{ translateY: brandTranslateY }],
          },
        ]}
      >
        <AppText
          key={fontsReady ? 'brand-title-ready' : 'brand-title-loading'}
          style={styles.brandTitle}
        >
          Campo
        </AppText>

        {/* Tagline */}
        <Animated.View style={[styles.taglineWrapper, { opacity: subtitleOpacity }]}>
          <View style={styles.taglineRow}>
            <View style={styles.taglineDot} />
            <AppText
              key={fontsReady ? 'tagline-ready' : 'tagline-loading'}
              style={styles.taglineText}
            >
              SMART CAMPUS COMPANION
            </AppText>
            <View style={styles.taglineDot} />
          </View>
        </Animated.View>
      </Animated.View>

      {/* Bottom Dual-Color Fluid Accent Line */}
      <View style={styles.bottomAccentLine}>
        <View style={styles.bottomAccentTeal} />
        <View style={styles.bottomAccentNavy} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99999,
    elevation: 99999,
  },
  backgroundGlow: {
    position: 'absolute',
    width: SCREEN_WIDTH * 0.9,
    height: SCREEN_WIDTH * 0.9,
    borderRadius: SCREEN_WIDTH * 0.45,
    backgroundColor: '#F0FDFA',
    opacity: 0.8,
  },
  droplet: {
    position: 'absolute',
    width: 14,
    height: 18,
    borderRadius: 7,
    backgroundColor: '#00BBA7',
    top: '44%',
    zIndex: 10,
    shadowColor: '#13B8A6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  ripple: {
    position: 'absolute',
    width: 50,
    height: 50,
    borderRadius: 25,
    top: '43%',
  },
  rippleTeal: {
    borderWidth: 2.5,
    borderColor: '#13B8A6',
  },
  rippleNavy: {
    borderWidth: 2,
    borderColor: '#061B45',
  },
  particle: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
    top: '45%',
  },
  particleTeal: {
    backgroundColor: '#13B8A6',
  },
  particleNavy: {
    backgroundColor: '#061B45',
  },
  particleSky: {
    backgroundColor: '#38BDF8',
  },
  cStage: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cLayerImage: {
    width: ICON_SIZE,
    height: ICON_SIZE,
  },
  tealWaveMaskContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: ICON_SIZE,
    overflow: 'hidden',
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterCrestHead: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#00F5D4',
    shadowColor: '#00F5D4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 8,
    elevation: 4,
    marginLeft: -8,
    marginTop: -8,
  },
  inkTipHead: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#061B45',
    shadowColor: '#061B45',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 4,
    marginLeft: -8,
    marginTop: -8,
  },
  gleamWrapper: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    borderRadius: ICON_SIZE / 2,
  },
  gleamBand: {
    position: 'absolute',
    top: -ICON_SIZE * 0.3,
    bottom: -ICON_SIZE * 0.3,
    width: 35,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  brandBlock: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 24,
    marginTop: 22,
  },
  brandTitle: {
    width: '100%',
    textAlign: 'center',
    fontSize: 34,
    fontFamily: FontFamily.bold,
    color: '#061B45',
    letterSpacing: -0.8,
    paddingHorizontal: 8,
  },
  taglineWrapper: {
    marginTop: 8,
  },
  taglineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  taglineDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#13B8A6',
  },
  taglineText: {
    fontSize: 10.5,
    fontFamily: FontFamily.bold,
    letterSpacing: 2.8,
    color: '#64748B',
    textTransform: 'uppercase',
    paddingHorizontal: 2,
  },
  bottomAccentLine: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    flexDirection: 'row',
  },
  bottomAccentTeal: {
    flex: 1,
    backgroundColor: '#13B8A6',
  },
  bottomAccentNavy: {
    flex: 1,
    backgroundColor: '#061B45',
  },
});
