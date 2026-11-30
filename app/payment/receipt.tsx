import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  BackHandler,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CheckCircle2,
  AlertCircle,
  Receipt,
  CreditCard,
  Calendar,
  Layers,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react-native';

export default function PaymentReceiptScreen() {
  const router = useRouter();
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
  const receiptNumber = params.receiptNumber || 'Confirmed';
  const amount = Number(params.amount) || 0;
  const title = params.title || 'Fee Payment';
  const studentYear = params.studentYear;
  const dateStr = params.date
    ? new Date(params.date).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : new Date().toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

  const formatNumber = (val: number) => {
    return new Intl.NumberFormat('en-IN').format(val);
  };

  const handleReturnToFees = () => {
    router.replace('/(tabs)/fees');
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

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Status Card */}
        <View style={styles.heroCard}>
          <View style={[styles.iconCircle, isSuccess ? styles.iconSuccess : styles.iconWarning]}>
            {isSuccess ? (
              <CheckCircle2 size={44} color="#059669" />
            ) : (
              <AlertCircle size={44} color="#D97706" />
            )}
          </View>

          <Text style={styles.heroTitle}>
            {isSuccess ? 'Payment Successful!' : 'Payment Pending Verification'}
          </Text>
          <Text style={styles.heroSubtitle}>
            {isSuccess
              ? 'Your fee payment has been confirmed and officially recorded in SDMS.'
              : 'Payment was initiated. Your records will update once settlement settles.'}
          </Text>

          <View style={styles.amountContainer}>
            <Text style={styles.currencySymbol}>₹</Text>
            <Text style={styles.amountValue}>{formatNumber(amount)}</Text>
          </View>

          <View style={styles.verifiedBadge}>
            <ShieldCheck size={14} color="#059669" />
            <Text style={styles.verifiedText}>Verified by Pydah Payment Gateway</Text>
          </View>
        </View>

        {/* Receipt Details Card */}
        <View style={styles.detailsCard}>
          <View style={styles.cardHeader}>
            <Receipt size={18} color="#1E3A8A" />
            <Text style={styles.cardHeaderTitle}>Payment Receipt Details</Text>
          </View>

          <View style={styles.divider} />

          <View style={styles.row}>
            <Text style={styles.label}>Official Receipt #</Text>
            <View style={styles.receiptTag}>
              <Text style={styles.receiptTagText}>{receiptNumber}</Text>
            </View>
          </View>

          <View style={styles.row}>
            <Text style={styles.label}>Fee Head / Purpose</Text>
            <Text style={styles.value} numberOfLines={2}>
              {title}
            </Text>
          </View>

          {studentYear ? (
            <View style={styles.row}>
              <Text style={styles.label}>Academic Year</Text>
              <Text style={styles.value}>Year {studentYear}</Text>
            </View>
          ) : null}

          <View style={styles.row}>
            <Text style={styles.label}>Payment Date & Time</Text>
            <Text style={styles.value}>{dateStr}</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.label}>Payment Mode</Text>
            <Text style={styles.value}>Online / UPI (PPG)</Text>
          </View>

          <View style={styles.row}>
            <Text style={styles.label}>Transaction ID</Text>
            <Text style={[styles.value, styles.monoText]} numberOfLines={1}>
              {paymentId}
            </Text>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionsContainer}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleReturnToFees}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>Return to Fee Management</Text>
            <ArrowRight size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconSuccess: {
    backgroundColor: '#DCFCE7',
  },
  iconWarning: {
    backgroundColor: '#FEF3C7',
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  heroSubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  amountContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 3,
    marginBottom: 12,
  },
  currencySymbol: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  amountValue: {
    fontSize: 34,
    fontWeight: '800',
    color: '#0F172A',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  cardHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  label: {
    fontSize: 13,
    color: '#64748B',
    flex: 1,
  },
  value: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'right',
    flex: 1,
  },
  monoText: {
    fontSize: 12,
    color: '#334155',
  },
  receiptTag: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  receiptTagText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E3A8A',
  },
  actionsContainer: {
    gap: 12,
  },
  primaryBtn: {
    backgroundColor: '#1E3A8A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
