import React from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft } from 'lucide-react-native';
import SweetAlert from '../src/components/SweetAlert';
import { FontFamily } from '../src/theme/typography';

const INTERNSHIP_ROLES = [
  'Startup intern – app development',
  'Startup intern – marketing',
  'Research intern – market study',
];

export default function StartupFactoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const showComingSoon = (feature: string) => {
    SweetAlert.info('Coming Soon', `${feature} is coming soon. Stay tuned!`);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ChevronLeft size={22} color="#0B1E36" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Startup Factory</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom, 20) + 28 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Artwork Card */}
        <View style={styles.heroBanner}>
          <Image
            source={require('../assets/startup-factory-spotlight.jpg')}
            style={styles.heroBannerImg}
            resizeMode="cover"
          />
        </View>

        {/* Intro Copy */}
        <Text style={styles.eyebrow}>STARTUP FACTORY · INCUBATION</Text>
        <Text style={styles.heroTitle}>Got an idea?</Text>
        <Text style={styles.heroDesc}>
          The Startup Factory is the campus incubation centre. It supports student and
          alumni startups with mentoring, workspace, investor connects and help with
          company registration.
        </Text>

        {/* Coming Soon Banner (in place of Book a visit & Apply for internship) */}
        <TouchableOpacity
          style={styles.comingSoonBanner}
          onPress={() => showComingSoon('Book a visit & internship applications')}
          activeOpacity={0.85}
        >
          <Text style={styles.comingSoonBannerText}>Coming soon</Text>
        </TouchableOpacity>

        {/* Internship Roles Preview Card */}
        <View style={styles.rolesCard}>
          <View style={styles.rolesHeader}>
            <View style={styles.tealAccentBar} />
            <Text style={styles.rolesTitle}>Apply for internship</Text>
          </View>

          <Text style={styles.rolesSubLabel}>Role</Text>
          <View style={styles.rolesList}>
            {INTERNSHIP_ROLES.map((role) => (
              <TouchableOpacity
                key={role}
                style={styles.rolePill}
                onPress={() => showComingSoon(role)}
                activeOpacity={0.8}
              >
                <Text style={styles.rolePillText}>{role}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F7FB',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  headerTitle: {
    fontSize: 23,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  content: {
    paddingHorizontal: 16,
  },
  heroBanner: {
    height: 204,
    borderRadius: 22,
    marginBottom: 18,
    overflow: 'hidden',
    backgroundColor: '#312E81',
  },
  heroBannerImg: {
    width: '100%',
    height: '100%',
  },
  comingSoonBanner: {
    height: 48,
    borderRadius: 14,
    backgroundColor: '#5EEAD4',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  comingSoonBannerText: {
    fontSize: 14.5,
    fontFamily: FontFamily.bold,
    color: '#042F2E',
    letterSpacing: 0.3,
  },
  heroChartCard: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 4,
  },
  chartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    height: 86,
  },
  bar: {
    width: 18,
    borderRadius: 5,
    backgroundColor: '#14B8A6',
  },
  chartTrendBadge: {
    position: 'absolute',
    top: 10,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFEDD5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 11,
    fontFamily: FontFamily.bold,
    letterSpacing: 0.9,
    color: '#0F766E',
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 26,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
    marginBottom: 8,
  },
  heroDesc: {
    fontSize: 14,
    fontFamily: FontFamily.regular,
    color: '#475569',
    lineHeight: 21,
    marginBottom: 18,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 18,
  },
  mintBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#5EEAD4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mintBtnText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#042F2E',
  },
  navyBtn: {
    flex: 1.15,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#0B1E36',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navyBtnText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: '#FFFFFF',
  },
  rolesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  rolesHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  tealAccentBar: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#13B9A7',
  },
  rolesTitle: {
    fontSize: 16.5,
    fontFamily: FontFamily.bold,
    color: '#0B1E36',
  },
  rolesSubLabel: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: '#475569',
    marginBottom: 10,
  },
  rolesList: {
    gap: 10,
  },
  rolePill: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rolePillText: {
    fontSize: 13,
    fontFamily: FontFamily.semiBold,
    color: '#0B1E36',
  },
});
