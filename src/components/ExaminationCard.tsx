import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Layers,
  BookOpen,
} from 'lucide-react-native';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import AppText from './AppText';

type ExaminationStatusTone = 'open' | 'pending' | 'complete' | 'published' | 'history';

interface ExaminationCardProps {
  title: string;
  subtitle?: string;
  examType: string;
  status: string;
  statusTone: ExaminationStatusTone;
  registrationWindowStatus?: 'OPEN' | 'UPCOMING' | 'CLOSED';
  eligibilityLabel?: string;
  isEligible?: boolean;
  registrationDeadline?: string | null;
  lateFeeDeadline?: string | null;
  semester: string;
  subjectCount: number | string;
  fee: string;
  countdown?: string | null;
  actionLabel: string;
  onAction: () => void;
  actionDisabled?: boolean;
}

export default function ExaminationCard({
  title,
  subtitle,
  examType,
  status,
  statusTone,
  registrationWindowStatus,
  eligibilityLabel,
  isEligible,
  registrationDeadline,
  lateFeeDeadline,
  semester,
  subjectCount,
  fee,
  countdown,
  actionLabel,
  onAction,
  actionDisabled = false,
}: ExaminationCardProps) {
  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <View style={styles.titleWrap}>
          <AppText style={styles.title}>{title}</AppText>
          {subtitle ? <AppText style={styles.subtitle}>{subtitle}</AppText> : null}
        </View>
        {registrationWindowStatus ? (
          <View
            style={[
              styles.windowPill,
              registrationWindowStatus === 'OPEN'
                ? styles.windowOpen
                : styles.windowInactive,
            ]}
          >
            <AppText
              style={[
                styles.windowText,
                registrationWindowStatus === 'OPEN'
                  ? styles.windowOpenText
                  : styles.windowInactiveText,
              ]}
            >
              {registrationWindowStatus}
            </AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.metaRow}>
        {eligibilityLabel ? (
          <View
            style={[
              styles.eligibilityPill,
              isEligible ? styles.eligiblePill : styles.restrictedPill,
            ]}
          >
            {isEligible ? (
              <CheckCircle2 size={13} color="#168F83" />
            ) : (
              <AlertCircle size={13} color="#946200" />
            )}
            <AppText
              style={[
                styles.eligibilityText,
                isEligible ? styles.eligibleText : styles.restrictedText,
              ]}
            >
              {eligibilityLabel}
            </AppText>
          </View>
        ) : null}
        <View style={styles.typePill}>
          <AppText style={styles.typeText}>{examType}</AppText>
        </View>
      </View>

      <View style={[styles.statusRow, styles[`${statusTone}StatusRow`]]}>
        <AppText style={[styles.statusText, styles[`${statusTone}StatusText`]]}>
          {status}
        </AppText>
        {countdown ? (
          <View style={styles.countdownWrap}>
            <CalendarDays size={14} color="#147F74" />
            <AppText style={styles.countdown}>{countdown}</AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.detailsGrid}>
        <Detail
          icon={<CalendarDays size={14} color="#60758A" />}
          label="Registration closes"
          value={registrationDeadline || 'Not announced'}
        />
        <Detail
          icon={<Clock3 size={14} color="#60758A" />}
          label="Late fee starts"
          value={lateFeeDeadline || 'Not applicable'}
          highlightValue={Boolean(lateFeeDeadline)}
        />
        <Detail
          icon={<Layers size={14} color="#60758A" />}
          label="Semester"
          value={semester}
          isSecondRow
        />
        <Detail
          icon={<BookOpen size={14} color="#60758A" />}
          label="Subjects"
          value={String(subjectCount)}
          isSecondRow
        />
      </View>

      <View style={styles.actionRow}>
        <View>
          <AppText style={styles.feeLabel}>Examination fee</AppText>
          <AppText style={styles.fee}>{fee}</AppText>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ disabled: actionDisabled }}
          disabled={actionDisabled}
          onPress={onAction}
          style={[styles.actionButton, actionDisabled ? styles.actionDisabled : undefined]}
          activeOpacity={0.82}
        >
          <AppText style={styles.actionText}>{actionLabel}</AppText>
          <ArrowRight size={16} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Detail({
  icon,
  label,
  value,
  highlightValue = false,
  isSecondRow = false,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  highlightValue?: boolean;
  isSecondRow?: boolean;
}) {
  return (
    <View style={[styles.detail, isSecondRow ? styles.detailSecondRow : undefined]}>
      <View style={styles.detailLabelRow}>
        {icon}
        <AppText style={styles.detailLabel}>{label}</AppText>
      </View>
      <AppText
        style={[
          styles.detailValue,
          highlightValue ? styles.detailWarning : undefined,
        ]}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5EC',
    padding: 12,
    gap: 9,
    shadowColor: '#10243D',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleWrap: {
    flex: 1,
    gap: 3,
  },
  title: {
    color: '#10243D',
    fontSize: 16,
    fontWeight: '800',
    flexShrink: 1,
  },
  subtitle: {
    color: '#718196',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  windowPill: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  windowOpen: { backgroundColor: '#078B66' },
  windowInactive: { backgroundColor: '#EAF0F6' },
  windowText: {
    fontSize: 10,
    fontWeight: '800',
  },
  windowOpenText: { color: '#FFFFFF' },
  windowInactiveText: { color: '#53677B' },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  typePill: {
    backgroundColor: '#E8F8F5',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  typeText: {
    color: '#147F74',
    fontSize: 10,
    fontWeight: '800',
  },
  eligibilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  eligiblePill: { backgroundColor: '#E8F8F5' },
  restrictedPill: { backgroundColor: '#FFF4DF' },
  eligibilityText: {
    fontSize: 10,
    fontWeight: '700',
  },
  eligibleText: { color: '#147F74' },
  restrictedText: { color: '#946200' },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 32,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  openStatusRow: { backgroundColor: '#E2F8F3' },
  pendingStatusRow: { backgroundColor: '#FFF4DF' },
  completeStatusRow: { backgroundColor: '#EAF0F6' },
  publishedStatusRow: { backgroundColor: '#E2F8F3' },
  historyStatusRow: { backgroundColor: '#F0F3F6' },
  countdownWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  openStatusText: { color: '#147F74' },
  pendingStatusText: { color: '#946200' },
  completeStatusText: { color: '#334C66' },
  publishedStatusText: { color: '#147F74' },
  historyStatusText: { color: '#53677B' },
  countdown: {
    color: '#147F74',
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'right',
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  detail: {
    width: '50%',
    paddingRight: 8,
    gap: 4,
  },
  detailSecondRow: {
    borderTopWidth: 1,
    borderTopColor: '#EEF2F5',
    paddingTop: 8,
  },
  detailLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  detailLabel: {
    color: '#718196',
    fontSize: 10,
    fontWeight: '600',
  },
  detailValue: {
    color: '#243B53',
    fontSize: 12,
    fontWeight: '700',
  },
  detailWarning: { color: '#B45309' },
  actionRow: {
    borderTopWidth: 1,
    borderTopColor: '#EEF2F5',
    paddingTop: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  feeLabel: {
    color: '#718196',
    fontSize: 10,
    fontWeight: '600',
  },
  fee: {
    color: '#10243D',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  actionButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#10243D',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  actionDisabled: {
    opacity: 0.45,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
