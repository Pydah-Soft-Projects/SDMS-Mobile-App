import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, Clock3, FileText, Upload } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import api from '../config/api';
import SweetAlert from './SweetAlert';

interface StudentAssignmentsViewProps {
  items: any[];
  onRefresh?: () => Promise<void> | void;
}

export default function StudentAssignmentsView({
  items,
  onRefresh,
}: StudentAssignmentsViewProps) {
  const [selectedFile, setSelectedFile] = useState<{
    assignmentId: string;
    uri: string;
    name: string;
    mimeType?: string;
  } | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const chooseFile = async (assignmentId: string) => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;
      setSelectedFile({
        assignmentId,
        uri: result.assets[0].uri,
        name: result.assets[0].name,
        mimeType: result.assets[0].mimeType || undefined,
      });
    } catch (error) {
      console.error('Assignment file picker failed:', error);
      SweetAlert.error('Unable to Select File', 'Please try choosing your assignment file again.');
    }
  };

  const submitAssignment = async (assignment: any) => {
    const assignmentId = String(assignment.id);
    if (!selectedFile || selectedFile.assignmentId !== assignmentId) {
      SweetAlert.warning('File Required', 'Choose a file for this assignment before submitting.');
      return;
    }

    try {
      setSubmittingId(assignmentId);
      const formData = new FormData();
      formData.append('file', {
        uri: selectedFile.uri,
        name: selectedFile.name,
        type: selectedFile.mimeType || 'application/octet-stream',
      } as any);
      await api.post(`/academic-content/${encodeURIComponent(assignmentId)}/submit`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSelectedFile(null);
      SweetAlert.success('Assignment Submitted', 'Your assignment file has been submitted.');
      await onRefresh?.();
    } catch (error: any) {
      console.error('Assignment submission failed:', error);
      SweetAlert.error(
        'Submission Failed',
        error.response?.data?.message || 'Unable to submit this assignment right now.'
      );
    } finally {
      setSubmittingId(null);
    }
  };

  const assignments = Array.isArray(items) ? items : [];

  if (!assignments.length) {
    return (
      <View style={styles.emptyCard}>
        <View style={styles.emptyIcon}>
          <FileText size={24} color="#0F766E" />
        </View>
        <Text style={styles.emptyTitle}>No assignments yet</Text>
        <Text style={styles.emptyText}>
          Assignments published for your class will appear here.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {assignments.map((assignment) => {
        const id = String(assignment.id);
        const submission = assignment.submission;
        const submitted = Boolean(submission?.submitted_at || submission?.file_url);
        const fileSelected = selectedFile?.assignmentId === id;
        const isSubmitting = submittingId === id;
        return (
          <View key={id} style={styles.card}>
            <View style={styles.cardTopRow}>
              <View style={styles.fileIcon}>
                <FileText size={18} color="#4338CA" />
              </View>
              <View style={styles.titleCopy}>
                <Text style={styles.subject} numberOfLines={1}>
                  {assignment.subject_name || 'Course assignment'}
                </Text>
                <Text style={styles.title}>{assignment.title || 'Assignment'}</Text>
              </View>
              <View style={[styles.statusPill, submitted ? styles.submittedPill : styles.pendingPill]}>
                {submitted ? (
                  <CheckCircle2 size={12} color="#047857" />
                ) : (
                  <Clock3 size={12} color="#B45309" />
                )}
                <Text style={[styles.statusText, submitted ? styles.submittedText : styles.pendingText]}>
                  {submitted ? 'Submitted' : 'Pending'}
                </Text>
              </View>
            </View>

            {assignment.description ? (
              <Text style={styles.description}>{assignment.description}</Text>
            ) : null}

            <View style={styles.metaRow}>
              {assignment.due_date ? (
                <Text style={styles.metaText}>
                  Due {new Date(assignment.due_date).toLocaleDateString()}
                </Text>
              ) : (
                <Text style={styles.metaText}>No due date</Text>
              )}
              {assignment.max_marks ? (
                <Text style={styles.metaText}>{assignment.max_marks} marks</Text>
              ) : null}
            </View>

            {submitted ? (
              <Text style={styles.submittedAt}>
                Submitted{submission.submitted_at ? ` on ${new Date(submission.submitted_at).toLocaleDateString()}` : ''}
              </Text>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.chooseButton}
                  onPress={() => chooseFile(id)}
                  activeOpacity={0.8}
                >
                  <Upload size={15} color="#1D274F" />
                  <Text style={styles.chooseButtonText}>
                    {fileSelected ? selectedFile.name : 'Choose assignment file'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.submitButton, (!fileSelected || isSubmitting) && styles.disabledButton]}
                  onPress={() => submitAssignment(assignment)}
                  disabled={!fileSelected || isSubmitting}
                  activeOpacity={0.85}
                >
                  {isSubmitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.submitButtonText}>Upload and submit</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E6FBF6',
  },
  emptyTitle: {
    color: '#172554',
    fontSize: 16,
    fontWeight: '800',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  fileIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2FF',
  },
  titleCopy: {
    flex: 1,
  },
  subject: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  title: {
    color: '#172554',
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  submittedPill: {
    backgroundColor: '#D1FAE5',
  },
  pendingPill: {
    backgroundColor: '#FEF3C7',
  },
  statusText: {
    fontSize: 9,
    fontWeight: '800',
  },
  submittedText: {
    color: '#047857',
  },
  pendingText: {
    color: '#B45309',
  },
  description: {
    color: '#475569',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 12,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 11,
  },
  metaText: {
    color: '#64748B',
    fontSize: 10.5,
  },
  chooseButton: {
    minHeight: 42,
    marginTop: 13,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    borderRadius: 12,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  chooseButtonText: {
    flex: 1,
    color: '#334155',
    fontSize: 11.5,
    fontWeight: '600',
  },
  submitButton: {
    minHeight: 42,
    marginTop: 9,
    borderRadius: 12,
    backgroundColor: '#1D274F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.5,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  submittedAt: {
    color: '#047857',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 13,
  },
});
