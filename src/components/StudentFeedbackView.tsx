import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  TextInput,
  Alert,
  Platform,
  Dimensions,
  KeyboardAvoidingView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Star,
  CheckCircle2,
  ArrowRight,
  AlertCircle,
  X,
  Check,
  Lock,
  RotateCw,
} from 'lucide-react-native';
import api from '../config/api';
import { FeedbackSkeleton, QuestionFormSkeleton } from './SkeletonLoader';
import SweetAlert from './SweetAlert';

/* ── Helper: Format Title Case ─────────────────────────────────────── */
const toTitleCase = (str?: string) => {
  if (!str) return '';
  if (str.length <= 4 && str === str.toUpperCase()) return str;

  const smallWords = new Set(['and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'a', 'an', 'the', 'by', '&']);
  return str
    .toLowerCase()
    .split(' ')
    .map((word, idx) => {
      if (!word) return '';
      if (idx !== 0 && smallWords.has(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
};

/* ── Rating descriptions ───────────────────────────────────────────── */
const RATING_DESCRIPTIONS: { [key: number]: string } = {
  1: 'Poor — Needs significant improvement',
  2: 'Fair — Room for improvement',
  3: 'Good — Meets expectations',
  4: 'Very Good — Exceeds expectations',
  5: 'Excellent — Outstanding instruction',
};

/* ── Dynamic Field Type Resolver (Never drops fields or assumes hardcoded formats) ── */
type QuestionKind = 'rating' | 'boolean' | 'choice' | 'checkbox' | 'long_text' | 'short_text';

const getQuestionFieldKind = (q: any): QuestionKind => {
  const rawType = String(
    q.questionType ||
    q.question_type ||
    q.type ||
    q.fieldType ||
    q.field_type ||
    ''
  )
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  const text = String(q.questionText || q.question_text || q.label || '').trim().toLowerCase();
  const options = Array.isArray(q.options) ? q.options : [];

  // 1. Rating scale detection
  if (
    rawType.includes('rating') ||
    rawType.includes('scale') ||
    rawType.includes('star') ||
    (rawType === 'number' && Number(q.maxValue || q.max_value || 5) <= 10) ||
    ((text.includes('rate') || text.includes('rating') || text.includes('score')) && options.length === 0 && !rawType.includes('text'))
  ) {
    return 'rating';
  }

  // 2. Boolean / Yes-No detection
  if (
    rawType === 'yes_no' ||
    rawType === 'yesno' ||
    rawType === 'boolean' ||
    rawType === 'bool' ||
    (options.length === 2 && options.some((o: any) => /^yes$/i.test(String(o).trim())) && options.some((o: any) => /^no$/i.test(String(o).trim())))
  ) {
    return 'boolean';
  }

  // 3. Multi-Select / Checkbox
  if (
    rawType.includes('checkbox') ||
    rawType.includes('multi_select') ||
    rawType.includes('multiselect') ||
    rawType.includes('multiple_select')
  ) {
    return 'checkbox';
  }

  // 4. Single-Select / Radio / Dropdown / Option choices
  if (
    rawType === 'radio' ||
    rawType === 'multiple_choice' ||
    rawType === 'select' ||
    rawType === 'dropdown' ||
    rawType === 'single_select' ||
    rawType === 'choice' ||
    (options.length > 0 && !rawType.includes('text'))
  ) {
    return 'choice';
  }

  // 5. Long Text / Textarea / Essay / Paragraph / Open-Ended / Remarks / Comments / Suggestions
  if (
    rawType.includes('textarea') ||
    rawType.includes('text_area') ||
    rawType.includes('long') ||
    rawType.includes('paragraph') ||
    rawType.includes('open_ended') ||
    rawType.includes('open_text') ||
    rawType.includes('essay') ||
    rawType.includes('remark') ||
    rawType.includes('comment') ||
    rawType.includes('suggestion') ||
    rawType.includes('feedback') ||
    /\b(remarks?|suggestions?|comments?|describe|explain|feedback|elaborate|opinion|reasons?|why)\b/i.test(text)
  ) {
    return 'long_text';
  }

  // 6. Short Text / Text Input / Single Line
  // Dynamic fallback ensures an input box is ALWAYS rendered for typing!
  return 'short_text';
};

const formatDate = (iso?: string) => {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return String(iso);
  }
};

interface StudentFeedbackViewProps {
  data?: any;
  student?: any;
  onRefresh?: () => void;
}

export const StudentFeedbackView: React.FC<StudentFeedbackViewProps> = ({
  data: initialData,
  student: initialStudent,
  onRefresh,
}) => {
  const initialPubs = Array.isArray(initialData) ? initialData : [];
  const [loading, setLoading] = useState(!Array.isArray(initialData));
  const [publications, setPublications] = useState<any[]>(initialPubs);
  const [studentInfo, setStudentInfo] = useState<any>(initialStudent || null);
  const [selectedPubId, setSelectedPubId] = useState<number | null>(
    initialPubs.length > 0 ? initialPubs[0].id : null
  );
  const [submittedMap, setSubmittedMap] = useState<{ [key: string]: boolean }>({});

  // Question Form Modal
  const [modalPub, setModalPub] = useState<any | null>(null);
  const [modalSubject, setModalSubject] = useState<any | null>(null);
  const [formQuestions, setFormQuestions] = useState<any[]>([]);
  const [formLoading, setFormLoading] = useState(false);
  const [responses, setResponses] = useState<{ [key: string]: any }>({});
  const [submitting, setSubmitting] = useState(false);

  // Load and sync publications
  const loadPublications = useCallback(async () => {
    try {
      const res = await api.get('/student-feedback/publications');
      if (res.data?.success) {
        const pubs = res.data.data || [];
        setPublications(pubs);
        if (res.data.student) setStudentInfo(res.data.student);

        // Build submitted map from server response + AsyncStorage
        const subMap: { [key: string]: boolean } = {};
        for (const pub of pubs) {
          (pub.submittedSubjects || []).forEach((subjName: string) => {
            const key = `${pub.id}_${String(subjName).trim().toLowerCase()}`;
            subMap[key] = true;
          });

          // Check AsyncStorage local tokens
          for (const subj of pub.mappedStaffSubjects || []) {
            const key = `${pub.id}_${String(subj.subjectName).trim().toLowerCase()}`;
            try {
              const localVal = await AsyncStorage.getItem(`fb_sub_${pub.id}_${String(subj.subjectName).trim().toLowerCase()}`);
              if (localVal) subMap[key] = true;
            } catch {
              // ignore storage lookup error
            }
          }
        }
        setSubmittedMap(subMap);

        const currentPubs = pubs.filter((pub: any) => pub.status !== 'closed');
        if (currentPubs.length > 0) {
          setSelectedPubId((prev) => (
            prev && currentPubs.some((p: any) => p.id === prev) ? prev : currentPubs[0].id
          ));
        }
      }
    } catch (e: any) {
      console.warn('Feedback publications load error:', e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPublications();
  }, [loadPublications]);

  const currentPublications = useMemo(
    () => publications.filter((pub) => pub.status !== 'closed'),
    [publications]
  );
  const pastPublications = useMemo(
    () => publications.filter((pub) => pub.status === 'closed'),
    [publications]
  );
  const activePub = useMemo(
    () => currentPublications.find((pub) => pub.id === selectedPubId) || currentPublications[0] || null,
    [currentPublications, selectedPubId]
  );

  const isSubmitted = useCallback(
    (pub: any, subject: any) => {
      if (!pub || !subject?.subjectName) return false;
      const key = `${pub.id}_${String(subject.subjectName).trim().toLowerCase()}`;
      return !!submittedMap[key];
    },
    [submittedMap]
  );

  const activeSubjects = useMemo(() => {
    if (!activePub?.mappedStaffSubjects) return [];
    return activePub.mappedStaffSubjects;
  }, [activePub]);

  const stats = useMemo(() => {
    const total = activeSubjects.length;
    const completed = activeSubjects.filter((s: any) => isSubmitted(activePub, s)).length;
    const pending = total - completed;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, pending, rate };
  }, [activeSubjects, activePub, isSubmitted]);

  // Open Feedback Form Modal
  const handleOpenForm = async (subject: any) => {
    if (!activePub) return;
    if (activePub.status === 'scheduled') {
      SweetAlert.info(
        'Survey Not Open Yet',
        `This feedback session opens on ${formatDate(activePub.startDate)}.`
      );
      return;
    }
    if (isSubmitted(activePub, subject)) {
      SweetAlert.info('Feedback Submitted', 'You have already submitted feedback for this subject.');
      return;
    }

    setModalPub(activePub);
    setModalSubject(subject);
    setResponses({});
    setFormLoading(true);

    const formId = activePub.formId || activePub.form_id || (activePub.form && (activePub.form.id || activePub.form.form_id));

    try {
      const res = await api.get(`/student-feedback/forms/${formId}`);
      if (res.data?.success) {
        const rawQuestions =
          res.data.data?.questions ||
          res.data.data?.formFields ||
          res.data.data?.form_fields ||
          res.data.questions ||
          (Array.isArray(res.data.data) ? res.data.data : []);

        const parsedQuestions = (Array.isArray(rawQuestions) ? rawQuestions : []).map((q: any, idx: number) => {
          const id = q.id !== undefined && q.id !== null ? String(q.id) : (q._id !== undefined && q._id !== null ? String(q._id) : `q_${idx}`);
          const questionText = String(q.questionText || q.question_text || q.label || q.title || q.text || '').trim();
          const rawType = String(q.questionType || q.question_type || q.type || q.fieldType || q.field_type || '').trim();
          const isRequired = Boolean(q.isRequired || q.is_required || q.required);

          let options: string[] = [];
          const rawOpts = q.options ?? q.options_json ?? q.choices;
          if (Array.isArray(rawOpts)) {
            options = rawOpts.map((o) => (typeof o === 'object' && o !== null ? (o.label || o.value || o.text || String(o)) : String(o)));
          } else if (typeof rawOpts === 'string' && rawOpts.trim()) {
            try {
              const parsed = JSON.parse(rawOpts);
              if (Array.isArray(parsed)) {
                options = parsed.map((o) => (typeof o === 'object' && o !== null ? (o.label || o.value || o.text || String(o)) : String(o)));
              } else {
                options = rawOpts.split(',').map((s) => s.trim()).filter(Boolean);
              }
            } catch {
              options = rawOpts.split(',').map((s) => s.trim()).filter(Boolean);
            }
          }

          return {
            ...q,
            id,
            questionText,
            questionType: rawType,
            isRequired,
            options,
            minValue: q.minValue ?? q.min_value ?? 1,
            maxValue: q.maxValue ?? q.max_value ?? 5,
            placeholder: q.placeholder || '',
          };
        });

        setFormQuestions(parsedQuestions);
      } else {
        SweetAlert.warning('Notice', 'Could not load the feedback form questions.');
        setModalPub(null);
      }
    } catch (err: any) {
      SweetAlert.error('Error', err.response?.data?.message || 'Failed to load feedback form questions.');
      setModalPub(null);
    } finally {
      setFormLoading(false);
    }
  };

  const handleCloseModal = () => {
    setModalPub(null);
    setModalSubject(null);
    setFormQuestions([]);
    setResponses({});
  };

  // Submit Feedback Form
  const handleSubmitFeedback = async () => {
    if (!modalPub || !modalSubject) return;

    // Check required questions
    const missing = formQuestions.filter((q, qIdx) => {
      const qId = q.id !== undefined && q.id !== null ? String(q.id) : `q_${qIdx}`;
      const isReq = Boolean(q.isRequired || q.is_required || q.required);
      if (!isReq) return false;
      const resp = responses[qId] ?? responses[q.id];
      return resp === undefined || resp === null || resp === '' || (Array.isArray(resp) && resp.length === 0);
    });

    if (missing.length > 0) {
      SweetAlert.warning(
        'Required Questions',
        `Please complete all mandatory questions before submitting (${missing.length} unanswered).`
      );
      return;
    }

    // Build payload with standardized shortcut fields
    const answersPayload: { [key: string]: any } = {};
    Object.keys(responses).forEach((k) => {
      answersPayload[k] = responses[k];
    });
    formQuestions.forEach((q, qIdx) => {
      const qId = q.id !== undefined && q.id !== null ? String(q.id) : `q_${qIdx}`;
      const text = String(q.questionText || q.question_text || q.label || '').toLowerCase();
      const val = responses[qId] ?? responses[q.id];
      if (val === undefined || val === null) return;
      answersPayload[qId] = val;
      if (text.includes('units covered') || text.includes('unit')) answersPayload['unitsCovered'] = String(val);
      if (text.includes('rate') || text.includes('rating')) answersPayload['facultyRating'] = Number(val);
      if (text.includes('unit status') || text.includes('status')) answersPayload['unitStatus'] = String(val);
    });

    try {
      setSubmitting(true);
      const res = await api.post(`/student-feedback/publications/${modalPub.id}/submit`, {
        subjectName: modalSubject.subjectName,
        facultyName: modalSubject.facultyName,
        sectionName: modalSubject.sectionName || studentInfo?.section,
        answers: answersPayload,
      });

      if (res.data?.success) {
        const subKey = `${modalPub.id}_${String(modalSubject.subjectName).trim().toLowerCase()}`;
        try {
          await AsyncStorage.setItem(`fb_sub_${subKey}`, res.data.token || 'submitted');
        } catch {
          // ignore
        }
        setSubmittedMap((prev) => ({ ...prev, [subKey]: true }));
        SweetAlert.success('Feedback Submitted!', 'Thank you! Your feedback has been recorded anonymously.');
        handleCloseModal();
        if (onRefresh) onRefresh();
      } else {
        SweetAlert.error('Submission Error', res.data?.message || 'Failed to submit feedback.');
      }
    } catch (err: any) {
      SweetAlert.error('Submission Failed', err.response?.data?.message || 'Unable to submit feedback right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <FeedbackSkeleton />;
  }

  if (!publications.length) {
    return (
      <View style={styles.container}>
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconCircle}>
            <CheckCircle2 size={30} color="#10B981" />
          </View>
          <Text style={styles.emptyTitle}>No Active Feedback Surveys</Text>
          <Text style={styles.emptySubtitle}>
            There are currently no active faculty evaluation surveys published for your class or section.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {currentPublications.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sessionPickerScroll}
        >
          {currentPublications.map((pub) => {
            const isSelected = pub.id === selectedPubId;
            return (
              <TouchableOpacity
                key={pub.id}
                style={[styles.sessionPill, isSelected && styles.sessionPillActive]}
                onPress={() => setSelectedPubId(pub.id)}
                activeOpacity={0.8}
              >
                <Text style={[styles.sessionPillText, isSelected && styles.sessionPillTextActive]}>
                  {pub.title || 'Feedback Session'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {activePub && (
        <View style={styles.summaryCard}>
          <View style={styles.summaryMetaRow}>
            <Text style={styles.summarySemester}>
              {activePub.semester ? `Semester ${activePub.semester}` : activePub.academicYear || 'Current semester'}
            </Text>
            <View style={styles.summaryDeadlinePill}>
              <Text style={styles.summaryDeadlineText}>
                {activePub.status === 'scheduled' ? 'OPENS SOON' : `CLOSES ${formatDate(activePub.endDate).toUpperCase()}`}
              </Text>
            </View>
          </View>
          <Text style={styles.summaryTitle}>{activePub.title || 'Faculty feedback'}</Text>
          <View style={styles.summaryProgressTrack}>
            <View style={[styles.summaryProgressFill, { width: `${stats.rate}%` }]} />
          </View>
          <Text style={styles.summaryProgressText}>
            {stats.completed} of {stats.total} subjects done
          </Text>
        </View>
      )}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionAccent} />
          <Text style={styles.sectionTitle}>Subjects</Text>
          <Text style={styles.sectionHint}>Tap to start</Text>
        </View>
        {activePub && activeSubjects.length > 0 ? (
          <View>
            {activeSubjects.map((subject: any, index: number) => {
              const submitted = isSubmitted(activePub, subject);
              return (
                <View
                  key={`${subject.subjectName}-${subject.facultyName || index}`}
                  style={[styles.subjectRow, index === activeSubjects.length - 1 && styles.subjectRowLast]}
                >
                  <View style={styles.subjectCopy}>
                    <Text style={styles.subjectName} numberOfLines={1}>{toTitleCase(subject.subjectName)}</Text>
                    <Text style={styles.subjectFaculty} numberOfLines={1}>
                      {toTitleCase(subject.facultyName) || 'Faculty'}
                    </Text>
                  </View>
                  {submitted ? (
                    <View style={styles.subjectDonePill}>
                      <Text style={styles.subjectDoneText}>DONE ✓</Text>
                    </View>
                  ) : activePub.status === 'scheduled' ? (
                    <View style={styles.subjectDonePill}>
                      <Text style={styles.subjectDoneText}>OPENS SOON</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.subjectActionButton}
                      onPress={() => handleOpenForm(subject)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.subjectActionText}>Give feedback</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        ) : (
          <View style={styles.sectionEmpty}>
            <Text style={styles.sectionEmptyText}>
              {activePub ? 'No subjects are assigned to this feedback round.' : 'No feedback is open right now.'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionAccent} />
          <Text style={styles.sectionTitle}>Past rounds</Text>
        </View>
        {pastPublications.length > 0 ? pastPublications.map((pub, index) => {
          const total = (pub.mappedStaffSubjects || []).length;
          const completed = (pub.submittedSubjects || []).length;
          return (
            <View
              key={pub.id}
              style={[styles.pastRoundRow, index === pastPublications.length - 1 && styles.pastRoundRowLast]}
            >
              <View style={styles.pastRoundCopy}>
                <Text style={styles.pastRoundTitle}>{pub.title || 'Faculty feedback'}</Text>
                <Text style={styles.pastRoundMeta}>
                  {pub.semester ? `Semester ${pub.semester}` : pub.academicYear || 'Previous semester'}
                  {pub.endDate ? ` · Closed ${formatDate(pub.endDate)}` : ''}
                </Text>
              </View>
              <Text style={styles.pastRoundCount}>{completed} of {total} subjects</Text>
            </View>
          );
        }) : (
          <View style={styles.sectionEmpty}>
            <Text style={styles.sectionEmptyText}>Completed feedback rounds will appear here.</Text>
          </View>
        )}
      </View>

      {/* ── QUESTIONNAIRE SURVEY MODAL ── */}
      <Modal
        visible={!!modalPub && !!modalSubject}
        animationType="slide"
        transparent={true}
        onRequestClose={handleCloseModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, { maxHeight: Dimensions.get('window').height * 0.92 }]}>
            {/* Modal Handle Pill */}
            <View style={styles.modalHandlePill} />

            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.modalSubjectCode}>{modalSubject?.subjectCode || 'COURSE EVALUATION'}</Text>
                <Text style={styles.modalSubjectTitle} numberOfLines={1}>
                  {toTitleCase(modalSubject?.subjectName)}
                </Text>
                <Text style={styles.modalFacultyName} numberOfLines={1}>
                  Instructor: {toTitleCase(modalSubject?.facultyName)}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={handleCloseModal}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <X size={18} color="#475569" />
              </TouchableOpacity>
            </View>

            {/* Questions Form Content */}
            {formLoading ? (
              <QuestionFormSkeleton />
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={true}
                contentContainerStyle={styles.questionsScrollContent}
                overScrollMode="never"
              >
                {formQuestions.map((q: any, qIdx: number) => {
                  const qId = q.id !== undefined && q.id !== null ? String(q.id) : `q_${qIdx}`;
                  const qText = q.questionText || q.question_text || q.label || `Question ${qIdx + 1}`;
                  const isRequired = Boolean(q.isRequired || q.is_required || q.required);
                  const fieldKind = getQuestionFieldKind(q);
                  const currentVal = responses[qId] ?? responses[q.id];
                  const options: string[] = Array.isArray(q.options) && q.options.length > 0 ? q.options : ['1', '2', '3', '4', '5'];

                  return (
                    <View key={qId} style={styles.questionCard}>
                      {/* Question Index Badge */}
                      <View style={styles.questionMetaRow}>
                        <Text style={styles.questionIndexText}>
                          Question {qIdx + 1} of {formQuestions.length}
                        </Text>
                        {isRequired && (
                          <View style={styles.requiredPill}>
                            <Text style={styles.requiredPillText}>REQUIRED</Text>
                          </View>
                        )}
                      </View>

                      {/* Question Text */}
                      <Text style={styles.questionText}>{qText}</Text>

                      {/* 1. Star Rating (1 to 5) */}
                      {fieldKind === 'rating' && (
                        <View style={styles.starRatingContainer}>
                          <View style={styles.starsRow}>
                            {[1, 2, 3, 4, 5].map((star) => {
                              const isFilled = (Number(currentVal) || 0) >= star;
                              return (
                                <TouchableOpacity
                                  key={star}
                                  style={styles.starTouch}
                                  onPress={() => setResponses((prev) => ({ ...prev, [qId]: star }))}
                                  activeOpacity={0.7}
                                >
                                  <Star
                                    size={32}
                                    color={isFilled ? '#EAB308' : '#CBD5E1'}
                                    fill={isFilled ? '#EAB308' : 'none'}
                                  />
                                </TouchableOpacity>
                              );
                            })}
                            {currentVal ? (
                              <View style={styles.scoreBadge}>
                                <Text style={styles.scoreBadgeText}>{currentVal} / 5</Text>
                              </View>
                            ) : null}
                          </View>

                          {currentVal ? (
                            <Text style={styles.ratingDescText}>
                              {RATING_DESCRIPTIONS[Number(currentVal)] || `Score ${currentVal} of 5`}
                            </Text>
                          ) : (
                            <Text style={styles.ratingHintText}>Tap a star to rate</Text>
                          )}
                        </View>
                      )}

                      {/* 2. Multiple Choice / Radio / Dropdown Options */}
                      {fieldKind === 'choice' && (
                        <View style={styles.optionsWrap}>
                          {options.map((opt: string, oIdx: number) => {
                            const isSelected = String(currentVal) === String(opt);
                            const isUnits = qText.toLowerCase().includes('unit');
                            const label = isUnits && !isNaN(Number(opt)) ? `Unit ${opt}` : opt;

                            return (
                              <TouchableOpacity
                                key={oIdx}
                                style={[styles.optionPill, isSelected && styles.optionPillActive]}
                                onPress={() => setResponses((prev) => ({ ...prev, [qId]: opt }))}
                                activeOpacity={0.8}
                              >
                                {isSelected && <Check size={13} color="#FFFFFF" style={{ marginRight: 4 }} />}
                                <Text
                                  style={[
                                    styles.optionPillText,
                                    isSelected && styles.optionPillTextActive,
                                  ]}
                                >
                                  {label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}

                      {/* 3. Checkbox / Multi-Select */}
                      {fieldKind === 'checkbox' && (
                        <View style={styles.optionsWrap}>
                          {options.map((opt: string, oIdx: number) => {
                            const selectedList: string[] = Array.isArray(currentVal) ? currentVal : [];
                            const isSelected = selectedList.includes(String(opt));

                            return (
                              <TouchableOpacity
                                key={oIdx}
                                style={[styles.checkboxPill, isSelected && styles.checkboxPillActive]}
                                onPress={() => {
                                  const updated = isSelected
                                    ? selectedList.filter((s) => s !== String(opt))
                                    : [...selectedList, String(opt)];
                                  setResponses((prev) => ({ ...prev, [qId]: updated }));
                                }}
                                activeOpacity={0.8}
                              >
                                <View style={[styles.checkboxIndicator, isSelected && styles.checkboxIndicatorActive]}>
                                  {isSelected && <Check size={11} color="#FFFFFF" />}
                                </View>
                                <Text
                                  style={[
                                    styles.checkboxPillText,
                                    isSelected && styles.checkboxPillTextActive,
                                  ]}
                                >
                                  {opt}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}

                      {/* 4. Yes / No */}
                      {fieldKind === 'boolean' && (
                        <View style={styles.yesNoRow}>
                          {['Yes', 'No'].map((choice) => {
                            const isSelected = String(currentVal) === choice;
                            return (
                              <TouchableOpacity
                                key={choice}
                                style={[styles.yesNoBtn, isSelected && styles.yesNoBtnActive]}
                                onPress={() => setResponses((prev) => ({ ...prev, [qId]: choice }))}
                                activeOpacity={0.8}
                              >
                                {isSelected && <Check size={14} color="#FFFFFF" style={{ marginRight: 6 }} />}
                                <Text
                                  style={[
                                    styles.yesNoBtnText,
                                    isSelected && styles.yesNoBtnTextActive,
                                  ]}
                                >
                                  {choice}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                      )}

                      {/* 5. Long Text / Textarea Remarks */}
                      {fieldKind === 'long_text' && (
                        <TextInput
                          style={styles.longTextInput}
                          placeholder={q.placeholder || "Enter your detailed response, feedback, or comments..."}
                          placeholderTextColor="#94A3B8"
                          multiline
                          numberOfLines={4}
                          value={typeof currentVal === 'string' ? currentVal : ''}
                          onChangeText={(txt) => setResponses((prev) => ({ ...prev, [qId]: txt }))}
                        />
                      )}

                      {/* 6. Short Text / Text Input */}
                      {fieldKind === 'short_text' && (
                        <TextInput
                          style={styles.shortTextInput}
                          placeholder={q.placeholder || "Enter your response..."}
                          placeholderTextColor="#94A3B8"
                          value={typeof currentVal === 'string' ? currentVal : (currentVal !== undefined && currentVal !== null ? String(currentVal) : '')}
                          onChangeText={(txt) => setResponses((prev) => ({ ...prev, [qId]: txt }))}
                          returnKeyType="done"
                        />
                      )}
                    </View>
                  );
                })}

                {/* Privacy Assurance Banner */}
                <View style={styles.privacyNoteBox}>
                  <AlertCircle size={14} color="#0B1E36" />
                  <Text style={styles.privacyNoteText}>
                    Your submission is 100% anonymous. Feedback is aggregated securely without revealing student identity to faculty.
                  </Text>
                </View>
              </ScrollView>
            )}

            {/* Modal Bottom Actions */}
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={handleCloseModal}
                disabled={submitting}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSubmitFeedback}
                disabled={submitting || formLoading}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.submitBtnText}>Submit Evaluation</Text>
                    <ArrowRight size={15} color="#FFFFFF" />
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  heroCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#071D49',
    minHeight: 154,
    marginBottom: 14,
    position: 'relative',
    justifyContent: 'center',
    shadowColor: '#0F766E',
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
    color: '#CCFBF1',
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
  centerContainer: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  emptyContainer: {
    padding: 36,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySubtitle: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  summaryCard: {
    backgroundColor: '#1D274F',
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
  },
  summaryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  summarySemester: {
    color: '#C7D2FE',
    fontSize: 11,
    fontWeight: '500',
  },
  summaryDeadlinePill: {
    backgroundColor: '#34416C',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  summaryDeadlineText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  summaryTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 10,
  },
  summaryProgressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#465271',
    overflow: 'hidden',
    marginBottom: 8,
  },
  summaryProgressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#50D9C3',
  },
  summaryProgressText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 14,
  },
  sectionHeader: {
    minHeight: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  sectionAccent: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: '#18B8A6',
  },
  sectionTitle: {
    flex: 1,
    color: '#1E2B50',
    fontSize: 15,
    fontWeight: '700',
  },
  sectionHint: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '500',
  },
  subjectRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5EAF1',
  },
  subjectRowLast: {
    borderBottomWidth: 0,
  },
  subjectCopy: {
    flex: 1,
  },
  subjectName: {
    color: '#172554',
    fontSize: 12.5,
    fontWeight: '700',
  },
  subjectFaculty: {
    color: '#64748B',
    fontSize: 10.5,
    marginTop: 2,
  },
  subjectActionButton: {
    minHeight: 38,
    justifyContent: 'center',
    backgroundColor: '#1D274F',
    borderRadius: 13,
    paddingHorizontal: 12,
  },
  subjectActionText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
  },
  subjectDonePill: {
    backgroundColor: '#E6FBF6',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  subjectDoneText: {
    color: '#0F766E',
    fontSize: 9,
    fontWeight: '800',
  },
  pastRoundRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5EAF1',
  },
  pastRoundRowLast: {
    borderBottomWidth: 0,
  },
  pastRoundCopy: {
    flex: 1,
  },
  pastRoundTitle: {
    color: '#172554',
    fontSize: 12,
    fontWeight: '700',
  },
  pastRoundMeta: {
    color: '#64748B',
    fontSize: 10,
    marginTop: 2,
  },
  pastRoundCount: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '700',
  },
  sectionEmpty: {
    paddingVertical: 16,
  },
  sectionEmptyText: {
    color: '#64748B',
    fontSize: 11,
    textAlign: 'center',
  },
  // Session Picker Row
  sessionPickerScroll: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  sessionPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  sessionPillActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  sessionPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  sessionPillTextActive: {
    color: '#FFFFFF',
  },
  // Active Session Header Card
  sessionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 12,
  },
  sessionMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sessionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  sessionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 22,
  },
  deadlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  deadlineText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },
  activeStatusPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  activeStatusText: {
    color: '#059669',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  progressContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
  progressValue: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  progressBarTrack: {
    height: 7,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#0F766E',
    borderRadius: 4,
  },
  // Segmented Buttons (All | Pending | Completed)
  segmentedContainer: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentBtnTextActive: {
    color: '#0F766E',
    fontWeight: '700',
  },
  // Search Bar
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12.5,
    color: '#0F172A',
    paddingVertical: 0,
  },
  // Cards List
  cardsList: {
    gap: 10,
  },
  courseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  codeTagsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeBadge: {
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  codeBadgeText: {
    color: '#1D4ED8',
    fontSize: 10.5,
    fontWeight: '700',
  },
  secBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  secBadgeText: {
    color: '#475569',
    fontSize: 10.5,
    fontWeight: '700',
  },
  submittedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  submittedBadgeText: {
    color: '#15803D',
    fontSize: 10.5,
    fontWeight: '700',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pendingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#D97706',
  },
  pendingBadgeText: {
    color: '#B45309',
    fontSize: 10.5,
    fontWeight: '700',
  },
  courseTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 21,
    marginBottom: 10,
  },
  facultyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0B1E36',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  facultyRoleText: {
    fontSize: 9.5,
    color: '#64748B',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  facultyNameText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
    marginTop: 1,
  },
  completedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingVertical: 10,
    borderRadius: 10,
  },
  completedBtnText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  giveFeedbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0B1E36',
    paddingVertical: 11,
    borderRadius: 10,
  },
  giveFeedbackBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  emptyFiltered: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyFilteredTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
    marginTop: 4,
  },
  emptyFilteredText: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
  },
  // Questionnaire Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 20,
  },
  modalHandlePill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalSubjectCode: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0B1E36',
    letterSpacing: 0.5,
  },
  modalSubjectTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  modalFacultyName: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 1,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalLoading: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  modalLoadingText: {
    fontSize: 13,
    color: '#64748B',
  },
  questionsScrollContent: {
    paddingVertical: 14,
    gap: 14,
  },
  questionCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  questionMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  questionIndexText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  requiredPill: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  requiredPillText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#B91C1C',
    letterSpacing: 0.5,
  },
  questionText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 19,
    marginBottom: 12,
  },
  // Stars Rating
  starRatingContainer: {
    gap: 8,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  starTouch: {
    padding: 3,
  },
  scoreBadge: {
    marginLeft: 8,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  scoreBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
  },
  ratingDescText: {
    fontSize: 12,
    color: '#334155',
    fontWeight: '600',
  },
  ratingHintText: {
    fontSize: 11.5,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  // Options Wrap (Units)
  optionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  optionPillActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  optionPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  optionPillTextActive: {
    color: '#FFFFFF',
  },
  // Yes / No Row
  yesNoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  yesNoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 10,
    borderRadius: 10,
  },
  yesNoBtnActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  yesNoBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  yesNoBtnTextActive: {
    color: '#FFFFFF',
  },
  // Text Input
  textInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 10,
    fontSize: 12.5,
    color: '#0F172A',
    minHeight: 70,
    textAlignVertical: 'top',
  },
  shortTextInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    minHeight: 46,
  },
  longTextInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    color: '#0F172A',
    minHeight: 90,
    textAlignVertical: 'top',
  },
  checkboxPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    marginRight: 8,
    marginBottom: 8,
    gap: 8,
  },
  checkboxPillActive: {
    borderColor: '#0B1E36',
    backgroundColor: '#F0FDFA',
  },
  checkboxPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
  },
  checkboxPillTextActive: {
    color: '#0B1E36',
    fontWeight: '700',
  },
  checkboxIndicator: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxIndicatorActive: {
    borderColor: '#0B1E36',
    backgroundColor: '#0B1E36',
  },
  privacyNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDFA',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#CCFBF1',
  },
  privacyNoteText: {
    flex: 1,
    fontSize: 11,
    color: '#0B1E36',
    lineHeight: 16,
    fontWeight: '500',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  submitBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#0B1E36',
  },
  submitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});

export default StudentFeedbackView;
