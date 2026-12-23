import React, { useEffect } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  BackHandler,
  Text,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CheckCircle2,
  Clock3,
  Receipt,
  CreditCard,
  Calendar,
  Layers,
  Hash,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  FileText,
  Home,
} from 'lucide-react-native';
import { FontFamily } from '../../src/theme/typography';

export default function PaymentReceiptScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const isCompact = height < 720;
  const isVeryCompact = height < 640;

  const params = useLocalSearchParams<{
    paymentId?: string;
    receiptNumber?: string;
    amount?: string;
    title?: string;
    studentYear?: string;
    status?: string;
    date?: string;
  }>();

  const isSuccess = params.status !== 'FAILED';
  const paymentId = params.paymentId || 'N/A';
  const receiptNumber = params.receiptNumber || (isSuccess ? 'Confirmed' : 'Pending');
  const amount = Number(params.amount) || 0;
  const title = params.title || 'Fee Payment';
  const studentYear = params.studentYear;
  const dateObj = params.date ? new Date(params.date) : new Date();
  const safeDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const dateStr = safeDate.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const formatNumber = (val: number) => {
    return new Intl.NumberFormat('en-IN').format(val);
  };

  const handleReturnToFees = () => {
    router.replace('/(tabs)/fees');
  };

  const handleGoHome = () => {
    router.replace('/(tabs)');
  };

  // Prevent back navigation to the completed payment webview
  useEffect(() => {
    const onBackPress = () => {
      handleReturnToFees();
      return true;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => backHandler.remove();
  }, []);

  const ringOuterSize = isVeryCompact ? 56 : isCompact ? 64 : 76;
  const ringInnerSize = isVeryCompact ? 42 : isCompact ? 48 : 58;
  const statusIconSize = isVeryCompact ? 24 : isCompact ? 28 : 34;
  const rowPaddingV = isVeryCompact ? 5 : isCompact ? 7 : 9;
  const rowIconSize = isVeryCompact ? 22 : 26;

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />

      {/* Dark Navy Hero Header */}
      <LinearGradient
        colors={['#0B1E36', '#0F2B48', '#0D3B46']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.heroBanner,
          {
            paddingTop: Math.max(insets.top, 10) + (isCompact ? 4 : 8),
            paddingBottom: isVeryCompact ? 22 : isCompact ? 26 : 32,
          },
        ]}
      >
        {/* Compact Top Bar */}
        <View style={[styles.topBar, { marginBottom: isVeryCompact ? 8 : isCompact ? 10 : 14 }]}>
          <TouchableOpacity
            style={[styles.backBtn, isCompact && styles.backBtnCompact]}
            onPress={handleReturnToFees}
            activeOpacity={0.8}
            accessibilityLabel="Back to fees"
          >
            <ArrowLeft size={isCompact ? 17 : 19} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Payment Summary</Text>
          <View style={isCompact ? styles.topBarSpacerCompact : styles.topBarSpacer} />
        </View>

        {/* Status Ring */}
        <View
          style={[
            styles.statusRingOuter,
            {
              width: ringOuterSize,
              height: ringOuterSize,
              borderRadius: ringOuterSize / 2,
              marginBottom: isVeryCompact ? 6 : isCompact ? 8 : 12,
            },
            isSuccess ? styles.statusRingOuterSuccess : styles.statusRingOuterPending,
          ]}
        >
          <View
            style={[
              styles.statusRingInner,
              {
                width: ringInnerSize,
                height: ringInnerSize,
                borderRadius: ringInnerSize / 2,
              },
              isSuccess ? styles.statusRingInnerSuccess : styles.statusRingInnerPending,
            ]}
          >
            {isSuccess ? (
              <CheckCircle2 size={statusIconSize} color="#042F2E" strokeWidth={2.4} />
            ) : (
              <Clock3 size={statusIconSize - 2} color="#451A03" strokeWidth={2.4} />
            )}
          </View>
        </View>

        <Text
          style={[
            styles.heroTitle,
            isCompact && { fontSize: 19, marginBottom: 3 },
            isVeryCompact && { fontSize: 18 },
          ]}
        >
          {isSuccess ? 'Payment Successful' : 'Payment Pending'}
        </Text>
        <Text
          style={[
            styles.heroSubtitle,
            isCompact && { fontSize: 11.5, lineHeight: 15, marginBottom: 8 },
          ]}
          numberOfLines={2}
        >
          {isSuccess
            ? 'Your payment is confirmed and recorded in your account.'
            : 'Awaiting gateway confirmation. Balance updates automatically.'}
        </Text>

        <View style={[styles.amountPill, { marginBottom: isVeryCompact ? 6 : isCompact ? 8 : 10 }]}>
          <Text style={[styles.amountCurrency, isCompact && { fontSize: 18 }]}>₹</Text>
          <Text
            style={[
              styles.amountValue,
              isCompact && { fontSize: 30 },
              isVeryCompact && { fontSize: 26 },
            ]}
          >
            {formatNumber(amount)}
          </Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            isCompact && { paddingHorizontal: 10, paddingVertical: 4 },
            isSuccess ? styles.statusBadgeSuccess : styles.statusBadgePending,
          ]}
        >
          <ShieldCheck size={12} color={isSuccess ? '#2DD4BF' : '#FBBF24'} />
          <Text
            style={[
              styles.statusBadgeText,
              isCompact && { fontSize: 10 },
              isSuccess ? styles.statusBadgeTextSuccess : styles.statusBadgeTextPending,
            ]}
            numberOfLines={1}
          >
            {isSuccess
              ? 'Verified by Pydah Payment Gateway'
              : 'Awaiting settlement verification'}
          </Text>
        </View>
      </LinearGradient>

      {/* Main Content Body (fits remaining height with no scrolling) */}
      <View
        style={[
          styles.body,
          {
            marginTop: isVeryCompact ? -14 : -18,
            paddingBottom: Math.max(insets.bottom, 12) + 4,
          },
        ]}
      >
        <View style={styles.topStack}>
          {/* Receipt Details Card */}
          <View style={[styles.card, isCompact && { padding: 13, borderRadius: 18 }]}>
            <View style={[styles.cardHeader, { marginBottom: isCompact ? 8 : 12 }]}>
              <View style={styles.cardTitleGroup}>
                <View style={[styles.accentBar, isCompact && { height: 15 }]} />
                <Text style={[styles.cardTitle, isCompact && { fontSize: 14.5 }]}>
                  Payment receipt
                </Text>
              </View>
              <View
                style={[
                  styles.receiptStatusPill,
                  isSuccess ? styles.receiptStatusSuccess : styles.receiptStatusPending,
                ]}
              >
                <Text
                  style={[
                    styles.receiptStatusText,
                    isSuccess ? styles.receiptStatusTextSuccess : styles.receiptStatusTextPending,
                  ]}
                >
                  {isSuccess ? 'PAID' : 'PENDING'}
                </Text>
              </View>
            </View>

            <View style={[styles.dashedDivider, { marginBottom: isCompact ? 2 : 6 }]} />

            {/* Detail Rows */}
            <View style={[styles.detailRow, { paddingVertical: rowPaddingV }]}>
              <View style={styles.detailLabelWrap}>
                <View style={[styles.rowIconBox, { width: rowIconSize, height: rowIconSize }]}>
                  <Receipt size={13} color="#0D9488" />
                </View>
                <Text style={[styles.detailLabel, isCompact && { fontSize: 12 }]}>Receipt no.</Text>
              </View>
              <View style={styles.receiptTag}>
                <Text style={[styles.receiptTagText, isCompact && { fontSize: 11 }]}>
                  {receiptNumber}
                </Text>
              </View>
            </View>

            <View style={[styles.detailRow, { paddingVertical: rowPaddingV }]}>
              <View style={styles.detailLabelWrap}>
                <View style={[styles.rowIconBox, { width: rowIconSize, height: rowIconSize }]}>
                  <FileText size={13} color="#0D9488" />
                </View>
                <Text style={[styles.detailLabel, isCompact && { fontSize: 12 }]}>Fee head</Text>
              </View>
              <Text style={[styles.detailValue, isCompact && { fontSize: 12 }]} numberOfLines={1}>
                {title}
              </Text>
            </View>

            {studentYear ? (
              <View style={[styles.detailRow, { paddingVertical: rowPaddingV }]}>
                <View style={styles.detailLabelWrap}>
                  <View style={[styles.rowIconBox, { width: rowIconSize, height: rowIconSize }]}>
                    <Layers size={13} color="#0D9488" />
                  </View>
                  <Text style={[styles.detailLabel, isCompact && { fontSize: 12 }]}>
                    Academic year
                  </Text>
                </View>
                <Text style={[styles.detailValue, isCompact && { fontSize: 12 }]}>
                  Year {studentYear}
                </Text>
              </View>
            ) : null}

            <View style={[styles.detailRow, { paddingVertical: rowPaddingV }]}>
              <View style={styles.detailLabelWrap}>
                <View style={[styles.rowIconBox, { width: rowIconSize, height: rowIconSize }]}>
                  <Calendar size={13} color="#0D9488" />
                </View>
                <Text style={[styles.detailLabel, isCompact && { fontSize: 12 }]}>Date & time</Text>
              </View>
              <Text style={[styles.detailValue, isCompact && { fontSize: 12 }]} numberOfLines={1}>
                {dateStr}
              </Text>
            </View>

            <View style={[styles.detailRow, { paddingVertical: rowPaddingV }]}>
              <View style={styles.detailLabelWrap}>
                <View style={[styles.rowIconBox, { width: rowIconSize, height: rowIconSize }]}>
                  <CreditCard size={13} color="#0D9488" />
                </View>
                <Text style={[styles.detailLabel, isCompact && { fontSize: 12 }]}>
                  Payment mode
                </Text>
              </View>
              <Text style={[styles.detailValue, isCompact && { fontSize: 12 }]}>
                Online / UPI (PPG)
              </Text>
            </View>

            <View style={[styles.detailRow, styles.detailRowLast, { paddingVertical: rowPaddingV }]}>
              <View style={styles.detailLabelWrap}>
                <View style={[styles.rowIconBox, { width: rowIconSize, height: rowIconSize }]}>
                  <Hash size={13} color="#0D9488" />
                </View>
                <Text style={[styles.detailLabel, isCompact && { fontSize: 12 }]}>
                  Transaction ID
                </Text>
              </View>
              <Text
                style={[styles.detailValue, styles.monoText, isCompact && { fontSize: 11 }]}
                numberOfLines={1}
              >
                {paymentId}
              </Text>
            </View>
          </View>

          {/* Compact Info Note */}
          <View
            style={[
              styles.infoCard,
              isCompact && { paddingHorizontal: 12, paddingVertical: 8 },
              isSuccess ? styles.infoCardSuccess : styles.infoCardPending,
            ]}
          >
            <Text
              style={[
                styles.infoText,
                isCompact && { fontSize: 11, lineHeight: 15 },
                isSuccess ? styles.infoTextSuccess : styles.infoTextPending,
              ]}
              numberOfLines={2}
            >
              {isSuccess
                ? 'View or download this receipt anytime from Payment History inside Fees.'
                : 'If debited, do not pay again. Status updates once the bank settles.'}
            </Text>
          </View>
        </View>

        {/* Bottom Actions */}
        <View style={[styles.actions, isCompact && { gap: 8 }]}>
          <TouchableOpacity
            style={[styles.primaryBtn, isCompact && { minHeight: 44, borderRadius: 14 }]}
            onPress={handleReturnToFees}
            activeOpacity={0.88}
          >
            <Text style={[styles.primaryBtnText, isCompact && { fontSize: 13.5 }]}>
              Return to Fees
            </Text>
            <ArrowRight size={16} color="#2DD4BF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.secondaryBtn, isCompact && { minHeight: 40, borderRadius: 14 }]}
            onPress={handleGoHome}
            activeOpacity={0.85}
          >
            <Home size={15} color="#0B1E36" />
            <Text style={[styles.secondaryBtnText, isCompact && { fontSize: 12.5 }]}>
              Go to Dashboard
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F2F6FA',
  },
  heroBanner: {
    paddingHorizontal: 18,
    alignItems: 'center',
    borderBottomLeftRadius: 26,
    borderBottomRightRadius: 26,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnCompact: {
    width: 32,
    height: 32,
    borderRadius: 10,
  },
  topBarTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  topBarSpacer: {
    width: 36,
  },
  topBarSpacerCompact: {
    width: 32,
  },
  statusRingOuter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRingOuterSuccess: {
    backgroundColor: 'rgba(45, 212, 191, 0.2)',
  },
  statusRingOuterPending: {
    backgroundColor: 'rgba(251, 191, 36, 0.22)',
  },
  statusRingInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRingInnerSuccess: {
    backgroundColor: '#5EEAD4',
  },
  statusRingInnerPending: {
    backgroundColor: '#FCD34D',
  },
  heroTitle: {
    fontFamily: FontFamily.heading,
    fontSize: 22,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 5,
  },
  heroSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: 'rgba(226, 232, 240, 0.85)',
    textAlign: 'center',
    lineHeight: 17,
    maxWidth: 300,
    marginBottom: 12,
  },
  amountPill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
  },
  amountCurrency: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: '#2DD4BF',
  },
  amountValue: {
    fontFamily: FontFamily.heading,
    fontSize: 34,
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeSuccess: {
    backgroundColor: 'rgba(45, 212, 191, 0.14)',
    borderColor: 'rgba(45, 212, 191, 0.35)',
  },
  statusBadgePending: {
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  statusBadgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
  },
  statusBadgeTextSuccess: {
    color: '#99F6E4',
  },
  statusBadgeTextPending: {
    color: '#FDE68A',
  },
  body: {
    flex: 1,
    paddingHorizontal: 16,
    justifyContent: 'space-between',
  },
  topStack: {
    gap: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  accentBar: {
    width: 4,
    height: 17,
    borderRadius: 2,
    backgroundColor: '#22B8A8',
  },
  cardTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15.5,
    color: '#0F172A',
  },
  receiptStatusPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  receiptStatusSuccess: {
    backgroundColor: '#E6FBF6',
    borderColor: '#99F6E4',
  },
  receiptStatusPending: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  receiptStatusText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    letterSpacing: 0.6,
  },
  receiptStatusTextSuccess: {
    color: '#0F766E',
  },
  receiptStatusTextPending: {
    color: '#B45309',
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderBottomColor: '#CBD5E1',
    borderStyle: 'dashed',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 2,
  },
  detailLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  rowIconBox: {
    borderRadius: 8,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: '#64748B',
  },
  detailValue: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0F172A',
    textAlign: 'right',
    flexShrink: 1,
  },
  monoText: {
    fontSize: 11.5,
    color: '#334155',
  },
  receiptTag: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  receiptTagText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#0F766E',
  },
  infoCard: {
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
  },
  infoCardSuccess: {
    backgroundColor: '#F0FDFA',
    borderColor: '#CCFBF1',
  },
  infoCardPending: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  infoText: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    lineHeight: 16,
  },
  infoTextSuccess: {
    color: '#115E59',
  },
  infoTextPending: {
    color: '#92400E',
  },
  actions: {
    gap: 9,
    paddingTop: 6,
  },
  primaryBtn: {
    backgroundColor: '#0B1E36',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 15,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  secondaryBtn: {
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#DCE6F0',
  },
  secondaryBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13,
    color: '#0B1E36',
  },
});
