import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { ArrowRight, Check, Clock3, Hammer, MapPin, X } from 'lucide-react-native';
import MakerSpaceArtwork from './MakerSpaceArtwork';
import api, { getStaticFileUrl } from '../config/api';

interface MakerSpaceProject {
  id: number;
  title: string;
  team: string;
  description: string;
  image_url: string | null;
}

interface StudentMakerSpaceViewProps {
  registerRefreshHandler?: (handler: (() => Promise<void>) | null) => void;
}

interface MakerSpaceContent {
  capabilities: string[];
  visit_days: number[];
  visit_time_slots: string[];
  visit_hours: string;
  visit_location: string;
  upcoming_title: string;
  upcoming_date: string;
  internship_roles: string[];
  internship_availabilities: string[];
}

const DEFAULT_MAKER_SPACE_CONTENT: MakerSpaceContent = {
  capabilities: [
    '3D printing (FDM and resin)',
    'Laser cutting and engraving',
    'Arduino, Raspberry Pi and IoT kits',
    'Electronics bench with soldering stations',
    'Weekend workshops and safety training',
  ],
  visit_days: [1, 2, 3, 4, 5, 6],
  visit_time_slots: ['10:00 AM', '12:00 PM', '3:00 PM', '5:00 PM'],
  visit_hours: 'Mon–Sat · 9:00 AM–7:00 PM',
  visit_location: 'Startup Factory building, Ground floor',
  upcoming_title: 'Robotics workshop',
  upcoming_date: 'Coming soon',
  internship_roles: ['IoT intern', '3D design intern', 'Electronics lab assistant'],
  internship_availabilities: ['5–10 hrs/week', '10–20 hrs/week', 'Full-time in holidays'],
};

const getUpcomingWorkingDays = (count = 4, visitDays = DEFAULT_MAKER_SPACE_CONTENT.visit_days) => {
  const days: Array<{ dateStr: string; label: string; isToday: boolean }> = [];
  if (!Array.isArray(visitDays) || visitDays.length === 0) return days;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  const todayStr = new Date().toDateString();
  let checkedDays = 0;
  while (days.length < count && checkedDays < 366) {
    if (visitDays.includes(cursor.getDay())) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getDate()).padStart(2, '0');
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const label = cursor
        .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
        .replace(',', '');
      days.push({ dateStr, label, isToday: cursor.toDateString() === todayStr });
    }
    cursor.setDate(cursor.getDate() + 1);
    checkedDays += 1;
  }
  return days;
};

const parseVisitTimeSlot = (label: string) => {
  const match = String(label).match(/^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i);
  if (!match) return { label, hour: 0, minute: 0 };
  const meridiem = match[3].toUpperCase();
  const hour = (Number(match[1]) % 12) + (meridiem === 'PM' ? 12 : 0);
  return { label, hour, minute: Number(match[2]) };
};

const isSlotPast = (isToday: boolean | undefined, hour: number, minute: number) => {
  if (!isToday) return false;
  const now = new Date();
  const slotTime = new Date();
  slotTime.setHours(hour, minute, 0, 0);
  return now >= slotTime;
};

const formatVisitDate = (dateStr: string) => {
  const parsed = new Date(`${String(dateStr || '').slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return String(dateStr || '');
  return parsed.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

const getStatusBadgeColors = (status: string) => {
  switch (status.toLowerCase()) {
    case 'confirmed':
    case 'accepted':
      return { backgroundColor: '#E6FBF6', color: '#0F766E' };
    case 'completed':
    case 'shortlisted':
      return { backgroundColor: '#EFF6FF', color: '#1D4ED8' };
    case 'cancelled':
    case 'rejected':
      return { backgroundColor: '#FEF2F2', color: '#B91C1C' };
    case 'pending':
      return { backgroundColor: '#FFFBEB', color: '#B45309' };
    default:
      return { backgroundColor: '#F1F5F9', color: '#475569' };
  }
};

export const StudentMakerSpaceView: React.FC<StudentMakerSpaceViewProps> = ({ registerRefreshHandler }) => {
  const { width } = useWindowDimensions();
  const isNarrow = width < 360;
  const [pageContent, setPageContent] = useState<MakerSpaceContent>(DEFAULT_MAKER_SPACE_CONTENT);
  const [contentError, setContentError] = useState('');
  const upcomingDays = useMemo(
    () => getUpcomingWorkingDays(4, pageContent.visit_days),
    [pageContent.visit_days]
  );
  const visitTimeSlots = useMemo(
    () => pageContent.visit_time_slots.map(parseVisitTimeSlot),
    [pageContent.visit_time_slots]
  );

  const [projects, setProjects] = useState<MakerSpaceProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState('');

  // Active form ('visit' | 'internship')
  const [activeForm, setActiveForm] = useState<'visit' | 'internship' | null>(null);

  // Visit booking form
  const [selectedDay, setSelectedDay] = useState(upcomingDays[0]?.dateStr || '');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [submittingVisit, setSubmittingVisit] = useState(false);
  const [myVisits, setMyVisits] = useState<any[]>([]);

  // Internship application form
  const [internRole, setInternRole] = useState('');
  const [internAvail, setInternAvail] = useState('');
  const [internSkills, setInternSkills] = useState('');
  const [internUrl, setInternUrl] = useState('');
  const [internMotivation, setInternMotivation] = useState('');
  const [submittingIntern, setSubmittingIntern] = useState(false);
  const [myApplications, setMyApplications] = useState<any[]>([]);

  const selectedDayObj = useMemo(
    () => upcomingDays.find((d) => d.dateStr === selectedDay) || upcomingDays[0],
    [upcomingDays, selectedDay]
  );

  const loadContent = useCallback(async () => {
    try {
      setContentError('');
      const response = await api.get('/maker-space/content');
      const content = response.data?.data;
      if (!response.data?.success || !content || !Array.isArray(content.capabilities)) {
        throw new Error(response.data?.message || 'Invalid Maker Space page content response');
      }
      setPageContent({ ...DEFAULT_MAKER_SPACE_CONTENT, ...content });
    } catch (error: any) {
      console.error('Failed to load Maker Space page content:', error);
      setContentError(error?.response?.data?.message || 'Maker Space information could not be loaded.');
    }
  }, []);

  const loadProjects = useCallback(async () => {
    try {
      setProjectsLoading(true);
      setProjectsError('');
      const response = await api.get('/maker-space/projects');
      if (!response.data?.success || !Array.isArray(response.data.data)) {
        throw new Error(response.data?.message || 'Invalid Maker Space projects response');
      }
      setProjects(response.data.data);
    } catch (error) {
      console.error('Failed to load Maker Space projects:', error);
      setProjectsError('Projects could not be loaded. Please try again later.');
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  const loadMySubmissions = useCallback(async () => {
    try {
      const [visitsRes, appsRes] = await Promise.all([
        api.get('/maker-space/visits/my').catch(() => ({ data: { data: [] } })),
        api.get('/maker-space/internships/my').catch(() => ({ data: { data: [] } })),
      ]);
      setMyVisits(Array.isArray(visitsRes.data?.data) ? visitsRes.data.data : []);
      setMyApplications(Array.isArray(appsRes.data?.data) ? appsRes.data.data : []);
    } catch {}
  }, []);

  const refreshMakerSpace = useCallback(async () => {
    await Promise.all([loadContent(), loadProjects(), loadMySubmissions()]);
  }, [loadContent, loadProjects, loadMySubmissions]);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  useEffect(() => {
    loadProjects();
    loadMySubmissions();
  }, [loadProjects, loadMySubmissions]);

  useEffect(() => {
    registerRefreshHandler?.(refreshMakerSpace);
    return () => registerRefreshHandler?.(null);
  }, [registerRefreshHandler, refreshMakerSpace]);

  useEffect(() => {
    if (!upcomingDays.some((day) => day.dateStr === selectedDay)) {
      setSelectedDay(upcomingDays[0]?.dateStr || '');
      setSelectedSlot('');
    }
  }, [upcomingDays, selectedDay]);

  const handleConfirmVisit = async () => {
    if (!selectedDay || !selectedSlot) {
      Alert.alert('Select a time slot', 'Please choose a day and available time slot.');
      return;
    }
    try {
      setSubmittingVisit(true);
      const res = await api.post('/maker-space/visits', {
        visit_date: selectedDay,
        time_slot: selectedSlot,
      });
      if (res.data?.success) {
        setSelectedSlot('');
        Alert.alert('Request submitted', 'Your Maker Space visit is pending approval.');
        await loadMySubmissions();
      }
    } catch (error: any) {
      Alert.alert('Unable to book', error?.response?.data?.message || 'Please try again.');
    } finally {
      setSubmittingVisit(false);
    }
  };

  const handleSubmitInternship = async () => {
    if (!internRole) {
      Alert.alert('Select a role', 'Please select the internship role you want to apply for.');
      return;
    }
    if (!internAvail) {
      Alert.alert('Select availability', 'Please choose the time you can give.');
      return;
    }
    if (internUrl.trim() && !/^https?:\/\/\S+/i.test(internUrl.trim())) {
      Alert.alert('Invalid link', 'Résumé or portfolio link must start with https://');
      return;
    }
    if (internMotivation.trim().length < 30) {
      Alert.alert('More detail needed', 'Please write at least 30 characters in "Why you?".');
      return;
    }
    try {
      setSubmittingIntern(true);
      const res = await api.post('/maker-space/internships', {
        role: internRole,
        availability: internAvail,
        skills: internSkills.trim(),
        portfolio_url: internUrl.trim(),
        motivation: internMotivation.trim(),
      });
      if (res.data?.success) {
        setInternRole('');
        setInternAvail('');
        setInternSkills('');
        setInternUrl('');
        setInternMotivation('');
        Alert.alert('Application submitted', 'Your internship application has been sent to the Maker Space team.');
        await loadMySubmissions();
      }
    } catch (error: any) {
      Alert.alert('Unable to submit', error?.response?.data?.message || 'Please try again.');
    } finally {
      setSubmittingIntern(false);
    }
  };

  const bookVisit = () => setActiveForm('visit');
  const applyForInternship = () => setActiveForm('internship');

  return (
    <View style={styles.container}>
      <View style={styles.artwork}>
        <MakerSpaceArtwork />
      </View>

      <View style={styles.intro}>
        <Text style={styles.eyebrow}>MAKER SPACE</Text>
        <Text style={styles.title}>Build anything</Text>
        <Text style={styles.description}>
          The Maker Space is the campus workshop where ideas become real things. Any student can walk in, learn the
          machines and build projects for class, contests or fun.
        </Text>
        <View style={[styles.actions, isNarrow && styles.actionsStacked]}>
          <TouchableOpacity style={[styles.actionButton, styles.visitButton]} onPress={bookVisit} activeOpacity={0.85}>
            <Text style={styles.visitButtonText}>Book a visit</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.actionButton, styles.internshipButton]} onPress={applyForInternship} activeOpacity={0.85}>
            <Text style={styles.internshipButtonText}>Apply for internship</Text>
          </TouchableOpacity>
        </View>
      </View>

      {contentError ? (
        <Text style={{ color: '#B45309', fontSize: 12 }} accessibilityRole="alert">
          {contentError}
        </Text>
      ) : null}

      <View style={styles.card}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.accentBar} />
          <Text style={styles.sectionTitle}>Visit</Text>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Timings</Text>
          <View style={styles.detailValue}>
            <Clock3 size={14} color="#0F8D82" />
            <Text style={styles.detailText}>{pageContent.visit_hours}</Text>
          </View>
        </View>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Where</Text>
          <View style={styles.detailValue}>
            <MapPin size={14} color="#0F8D82" />
            <Text style={styles.detailText}>{pageContent.visit_location}</Text>
          </View>
        </View>
      </View>

      {/* Book a visit / Apply for internship forms */}
      {activeForm && (activeForm === 'visit' ? (
        <View style={styles.card}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.accentBar} />
            <Text style={styles.sectionTitle}>Book a visit</Text>
            <TouchableOpacity
              style={styles.closeFormButton}
              onPress={() => setActiveForm(null)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close form"
            >
              <X size={16} color="#64748B" />
            </TouchableOpacity>
          </View>

          <Text style={styles.fieldLabel}>Day</Text>
          <View style={styles.pillWrap}>
            {upcomingDays.map((day) => {
              const active = selectedDay === day.dateStr;
              return (
                <TouchableOpacity
                  key={day.dateStr}
                  style={[styles.pillBtn, active && styles.pillBtnActive]}
                  onPress={() => {
                    setSelectedDay(day.dateStr);
                    setSelectedSlot('');
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.pillText, active && styles.pillTextActive]}>
                    {day.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Time</Text>
          <View style={styles.pillWrap}>
            {visitTimeSlots.map((slot) => {
              const past = isSlotPast(selectedDayObj?.isToday, slot.hour, slot.minute);
              const active = selectedSlot === slot.label && !past;
              return (
                <TouchableOpacity
                  key={slot.label}
                  disabled={past}
                  style={[
                    styles.pillBtn,
                    past && styles.pillBtnDisabled,
                    active && styles.pillBtnActive,
                  ]}
                  onPress={() => setSelectedSlot(slot.label)}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.pillText,
                      past && styles.pillTextDisabled,
                      active && styles.pillTextActive,
                    ]}
                  >
                    {slot.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[
              styles.submitBtn,
              (submittingVisit || !selectedSlot) && styles.submitBtnDisabled,
            ]}
            disabled={submittingVisit || !selectedSlot}
            onPress={handleConfirmVisit}
            activeOpacity={0.85}
          >
            <Text style={styles.submitBtnText}>
              {submittingVisit ? 'Submitting…' : 'Request visit'}
            </Text>
          </TouchableOpacity>

        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.accentBar} />
            <Text style={styles.sectionTitle}>Apply for internship</Text>
            <TouchableOpacity
              style={styles.closeFormButton}
              onPress={() => setActiveForm(null)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Close form"
            >
              <X size={16} color="#64748B" />
            </TouchableOpacity>
          </View>

          <Text style={styles.fieldLabel}>Role</Text>
          <View style={styles.pillWrap}>
            {pageContent.internship_roles.map((role) => {
              const active = internRole === role;
              return (
                <TouchableOpacity
                  key={role}
                  style={[styles.pillBtn, active && styles.pillBtnActive]}
                  onPress={() => setInternRole(role)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.pillText, active && styles.pillTextActive]}>{role}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Time you can give</Text>
          <View style={styles.pillWrap}>
            {pageContent.internship_availabilities.map((avail) => {
              const active = internAvail === avail;
              return (
                <TouchableOpacity
                  key={avail}
                  style={[styles.pillBtn, active && styles.pillBtnActive]}
                  onPress={() => setInternAvail(avail)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.pillText, active && styles.pillTextActive]}>{avail}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Skills and interests (optional)</Text>
          <TextInput
            style={styles.textInput}
            placeholder="e.g. React Native, Figma, soldering"
            placeholderTextColor="#94A3B8"
            value={internSkills}
            onChangeText={setInternSkills}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Résumé or portfolio link (optional)</Text>
          <TextInput
            style={styles.textInput}
            placeholder="https://"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            keyboardType="url"
            value={internUrl}
            onChangeText={setInternUrl}
          />

          <Text style={[styles.fieldLabel, { marginTop: 12 }]}>Why you?</Text>
          <TextInput
            style={[styles.textInput, styles.textArea]}
            placeholder="What would you like to build or learn here?"
            placeholderTextColor="#94A3B8"
            multiline
            textAlignVertical="top"
            value={internMotivation}
            onChangeText={setInternMotivation}
          />
          <Text style={styles.charCounter}>
            {internMotivation.trim().length}/30 characters minimum
          </Text>

          <TouchableOpacity
            style={[styles.submitBtn, submittingIntern && styles.submitBtnDisabled]}
            disabled={submittingIntern}
            onPress={handleSubmitInternship}
            activeOpacity={0.85}
          >
            <Text style={styles.submitBtnText}>
              {submittingIntern ? 'Submitting…' : 'Submit application'}
            </Text>
          </TouchableOpacity>

        </View>
      ))}

      {myVisits.length > 0 && (
        <View style={styles.card}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.accentBar} />
            <Text style={styles.sectionTitle}>Visit bookings</Text>
          </View>
          <View style={styles.historyList}>
            {myVisits.slice(0, 3).map((visit) => {
              const status = String(visit.status || 'pending');
              const statusColors = getStatusBadgeColors(status);
              return (
                <View key={visit.id} style={styles.historyRow}>
                  <Text style={styles.historyText}>
                    {formatVisitDate(visit.visit_date)} · {visit.time_slot}
                  </Text>
                  <View style={[styles.historyBadge, { backgroundColor: statusColors.backgroundColor }]}>
                    <Text style={[styles.historyBadgeText, { color: statusColors.color }]}>
                      {status.toUpperCase()}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {myApplications.length > 0 && (
        <View style={styles.card}>
          <View style={styles.sectionTitleRow}>
            <View style={styles.accentBar} />
            <Text style={styles.sectionTitle}>Internship applications</Text>
          </View>
          <View style={styles.historyList}>
            {myApplications.slice(0, 3).map((application) => {
              const status = String(application.status || 'pending');
              const statusColors = getStatusBadgeColors(status);
              return (
                <View key={application.id} style={styles.historyRow}>
                  <Text style={styles.historyText} numberOfLines={1}>
                    {application.role} · {application.availability}
                  </Text>
                  <View style={[styles.historyBadge, { backgroundColor: statusColors.backgroundColor }]}>
                    <Text style={[styles.historyBadgeText, { color: statusColors.color }]}>
                      {status.toUpperCase()}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.card}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.accentBar} />
          <Text style={styles.sectionTitle}>What you can do here</Text>
        </View>
        <View style={styles.capabilityList}>
          {pageContent.capabilities.map((capability) => (
            <View key={capability} style={styles.capabilityRow}>
              <Check size={15} color="#11A99A" strokeWidth={3} />
              <Text style={styles.capabilityText}>{capability}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.accentBar} />
          <Text style={styles.sectionTitle}>Success stories</Text>
        </View>
        {projectsLoading ? (
          <View style={styles.projectStatus}>
            <ActivityIndicator color="#0F8D82" />
            <Text style={styles.projectStatusText}>Loading projects…</Text>
          </View>
        ) : projectsError ? (
          <View style={styles.projectStatus} accessibilityRole="alert">
            <Text style={styles.projectStatusText}>{projectsError}</Text>
            <TouchableOpacity onPress={loadProjects} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : projects.length === 0 ? (
          <View style={styles.projectStatus}>
            <Text style={styles.projectStatusText}>Projects will appear here once they are added.</Text>
          </View>
        ) : projects.map((project) => (
          <View key={project.id} style={styles.projectCard}>
            {project.image_url ? (
              <Image
                source={{ uri: getStaticFileUrl(project.image_url) }}
                style={styles.projectArtwork}
                resizeMode="cover"
                accessibilityLabel={`${project.title} project`}
              />
            ) : (
              <View style={[styles.projectArtwork, styles.projectArtworkFallback]}>
                <Hammer size={30} color="#0F766E" strokeWidth={1.8} />
              </View>
            )}
            <View style={styles.projectCopy}>
              <Text style={styles.projectTitle}>{project.title}</Text>
              <Text style={styles.projectTeam}>{project.team}</Text>
              <Text style={styles.projectDescription}>{project.description}</Text>
            </View>
          </View>
        ))}
      </View>

      {/* <View style={styles.card}>
        <View style={styles.sectionTitleRow}>
          <View style={styles.accentBar} />
          <Text style={styles.sectionTitle}>Upcoming here</Text>
        </View>
        <View style={styles.upcomingRow}>
          <Text style={styles.upcomingTitle}>{pageContent.upcoming_title}</Text>
          <View style={styles.upcomingAction}>
            <Text style={styles.upcomingDate}>{pageContent.upcoming_date}</Text>
            <ArrowRight size={14} color="#687590" />
          </View>
        </View>
      </View> */}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  artwork: {
    height: 192,
    width: '100%',
    overflow: 'hidden',
    borderRadius: 22,
    backgroundColor: '#0B1E36',
  },
  intro: {
    gap: 6,
  },
  eyebrow: {
    color: '#0F8D82',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.25,
  },
  title: {
    color: '#1E2B50',
    fontSize: 25,
    fontWeight: '800',
    lineHeight: 31,
  },
  description: {
    color: '#596582',
    fontSize: 13,
    lineHeight: 19,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 7,
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  actionButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  visitButton: {
    backgroundColor: '#5EEAD4',
  },
  visitButtonText: {
    color: '#073B3B',
    fontSize: 13,
    fontWeight: '800',
  },
  internshipButton: {
    backgroundColor: '#1D274F',
  },
  internshipButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.035,
    shadowRadius: 8,
    elevation: 1,
  },
  fieldLabel: {
    color: '#0F172A',
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 8,
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillBtn: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DCE6F0',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pillBtnActive: {
    backgroundColor: '#0B1E36',
    borderColor: '#0B1E36',
  },
  pillBtnDisabled: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
  },
  pillText: {
    color: '#1E293B',
    fontSize: 12.5,
    fontWeight: '600',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  pillTextDisabled: {
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  textInput: {
    borderWidth: 1,
    borderColor: '#DCE6F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  textArea: {
    minHeight: 84,
    paddingTop: 10,
  },
  charCounter: {
    marginTop: 5,
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },
  submitBtn: {
    marginTop: 16,
    minHeight: 46,
    borderRadius: 13,
    backgroundColor: '#0B1E36',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.55,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  historyList: {
    marginTop: 12,
    gap: 8,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  historyText: {
    flex: 1,
    fontSize: 12.5,
    color: '#1E293B',
    fontWeight: '500',
  },
  historyBadge: {
    backgroundColor: '#E6FBF6',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  historyBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F766E',
  },
  section: {
    gap: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  closeFormButton: {
    width: 28,
    height: 28,
    marginLeft: 'auto',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  accentBar: {
    width: 4,
    height: 18,
    borderRadius: 3,
    backgroundColor: '#22B8A8',
  },
  sectionTitle: {
    color: '#1E2B50',
    fontSize: 15,
    fontWeight: '700',
  },
  capabilityList: {
    gap: 8,
    marginTop: 9,
  },
  capabilityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  capabilityText: {
    flex: 1,
    color: '#344263',
    fontSize: 12.5,
    lineHeight: 18,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
  },
  detailLabel: {
    width: 60,
    color: '#73809A',
    fontSize: 11,
    lineHeight: 18,
  },
  detailValue: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  detailText: {
    flex: 1,
    color: '#344263',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 18,
  },
  projectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 10,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B1E36',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.035,
    shadowRadius: 8,
    elevation: 1,
  },
  projectArtwork: {
    width: 72,
    height: 72,
    borderRadius: 15,
  },
  projectArtworkFallback: {
    backgroundColor: '#E6FFFB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectStatus: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  projectStatusText: {
    color: '#687590',
    fontSize: 12,
    textAlign: 'center',
  },
  retryText: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '700',
  },
  projectCopy: {
    flex: 1,
  },
  projectTitle: {
    color: '#263456',
    fontSize: 12.5,
    fontWeight: '700',
  },
  projectTeam: {
    color: '#687590',
    fontSize: 10.5,
    marginTop: 2,
  },
  projectDescription: {
    color: '#53617E',
    fontSize: 10.5,
    lineHeight: 15,
    marginTop: 3,
  },
  upcomingRow: {
    minHeight: 42,
    marginTop: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5EAF1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  upcomingTitle: {
    color: '#344263',
    fontSize: 12.5,
    fontWeight: '600',
  },
  upcomingAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  upcomingDate: {
    color: '#687590',
    fontSize: 10.5,
  },
});

export default StudentMakerSpaceView;
