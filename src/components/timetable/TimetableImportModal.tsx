import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ModalSafeContainer } from '../common/SafeArea';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import {
  TimetableImportOutcome,
  timetableImportService,
} from '../../services/timetableImport';
import { useTimetableStore } from '../../store/useTimetableStore';
import {
  TimetableClassDraft,
  TimetableClassSeries,
  validateTimetableDraft,
} from '../../utils/timetableParser';
import {
  getDeviceTimezone,
  getLocalDateString,
  shiftDateString,
} from '../../utils/timezone';
import { isValidDateStr, normalizeHHMM } from '../../utils/taskEditing';

interface TimetableImportModalProps {
  visible: boolean;
  onClose: () => void;
}

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const TimetableImportModal: React.FC<TimetableImportModalProps> = ({
  visible,
  onClose,
}) => {
  const { theme, isDark } = useTheme();
  const timeZone = getDeviceTimezone();
  const todayStr = getLocalDateString(new Date(), timeZone);
  const defaultEndStr = shiftDateString(todayStr, 112);

  const classes = useTimetableStore((s) => s.classes);
  const saveDraftSeries = useTimetableStore((s) => s.saveDraftSeries);
  const skipOccurrenceDate = useTimetableStore((s) => s.skipOccurrenceDate);
  const editClassSeries = useTimetableStore((s) => s.editClassSeries);
  const deleteClass = useTimetableStore((s) => s.deleteClass);
  const deleteSeries = useTimetableStore((s) => s.deleteSeries);

  const [activeTab, setActiveTab] = useState<'import' | 'saved'>('import');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusBlocked, setStatusBlocked] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [usedAi, setUsedAi] = useState<boolean | null>(null);
  const [drafts, setDrafts] = useState<TimetableClassDraft[]>([]);
  const [semesterStart, setSemesterStart] = useState(todayStr);
  const [semesterEnd, setSemesterEnd] = useState(defaultEndStr);
  const [replaceExisting, setReplaceExisting] = useState(false);

  const [editingSeriesId, setEditingSeriesId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState('09:00');
  const [editEnd, setEditEnd] = useState('10:00');
  const [editLocation, setEditLocation] = useState('');

  const seriesGroups = useMemo(() => {
    const groups = new Map<string, TimetableClassSeries[]>();
    for (const c of classes) {
      const list = groups.get(c.seriesId) || [];
      list.push(c);
      groups.set(c.seriesId, list);
    }
    return Array.from(groups.entries());
  }, [classes]);

  const handleImportOutcome = (outcome: TimetableImportOutcome) => {
    setStatusBlocked(false);
    if (outcome.status !== 'success') {
      if (outcome.status === 'canceled') return;
      if (outcome.status === 'blocked') {
        setStatusBlocked(true);
      }
      setStatusMessage(outcome.message);
      return;
    }

    setUsedAi(outcome.usedAi);
    setWarnings(outcome.warnings);
    setDrafts(outcome.classes.map(validateTimetableDraft));
    setStatusMessage(
      outcome.usedAi
        ? `Extracted ${outcome.classes.length} classes from ${outcome.fileName}. Review & edit before saving.`
        : `Parsed ${outcome.classes.length} classes locally (offline, 0 AI credits) from ${outcome.fileName}.`
    );
  };

  const runPicker = async (fn: () => Promise<TimetableImportOutcome>) => {
    setIsParsing(true);
    setStatusMessage(null);
    setStatusBlocked(false);
    try {
      const outcome = await fn();
      handleImportOutcome(outcome);
    } finally {
      setIsParsing(false);
    }
  };

  const updateDraft = (id: string, patch: Partial<TimetableClassDraft>) => {
    setDrafts((prev) =>
      prev.map((d) => (d.id === id ? validateTimetableDraft({ ...d, ...patch, confidence: 1 }) : d))
    );
  };

  const addEmptyDraft = () => {
    setDrafts((prev) => [
      ...prev,
      validateTimetableDraft({
        id: `manual-${Date.now()}-${prev.length}`,
        title: 'New Class',
        dayOfWeek: 1,
        startTime: '09:00',
        endTime: '10:00',
        confidence: 1,
      }),
    ]);
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const handleConfirmSave = async () => {
    if (drafts.length === 0) {
      setStatusMessage('Add or import at least one class before saving.');
      return;
    }
    if (!isValidDateStr(semesterStart) || !isValidDateStr(semesterEnd) || semesterEnd < semesterStart) {
      setStatusMessage('Enter valid Semester Start and Semester End dates (YYYY-MM-DD, end >= start).');
      return;
    }

    const validated = drafts.map((d) =>
      validateTimetableDraft({
        ...d,
        title: d.title.trim() || 'Class',
        startTime: normalizeHHMM(d.startTime) || d.startTime,
        endTime: normalizeHHMM(d.endTime) || d.endTime,
      })
    );
    const badRow = validated.find(
      (d) => d.issue && (d.issue.includes('End time') || d.issue.includes('Invalid time'))
    );
    if (badRow) {
      setDrafts(validated);
      setStatusMessage(`Fix time error on "${badRow.title}": ${badRow.issue}`);
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);
    try {
      await saveDraftSeries(validated, {
        semesterStart,
        semesterEnd,
        timeZone,
        replaceExisting,
      });
      setDrafts([]);
      setWarnings([]);
      setActiveTab('saved');
      setStatusMessage(
        `Saved ${validated.length} recurring classes as locked weekly blocks (${semesterStart} to ${semesterEnd}).`
      );
    } catch (err: any) {
      setStatusMessage(err?.message || 'Failed to save timetable classes.');
    } finally {
      setIsSaving(false);
    }
  };

  const beginEditSaved = (cls: TimetableClassSeries) => {
    setEditingSeriesId(cls.id);
    setEditTitle(cls.title);
    setEditStart(cls.startTime);
    setEditEnd(cls.endTime);
    setEditLocation(cls.location || '');
  };

  const commitEditSaved = async (cls: TimetableClassSeries) => {
    const startNorm = normalizeHHMM(editStart);
    const endNorm = normalizeHHMM(editEnd);
    if (!startNorm || !endNorm || endNorm <= startNorm) {
      Alert.alert('Invalid Time', 'Start and End must be valid HH:MM (24h) and End must be after Start.');
      return;
    }
    await editClassSeries(cls.id, {
      title: editTitle.trim() || cls.title,
      startTime: startNorm,
      endTime: endNorm,
      location: editLocation.trim() || undefined,
    });
    setEditingSeriesId(null);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <ModalSafeContainer backgroundColor={theme.background}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <View>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Timetable Import
            </Text>
            <Text style={[styles.subtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              Weekly classes lock on your schedule · {timeZone}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close timetable import"
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
          >
            <Text style={[styles.closeBtnText, { color: theme.text }]}>✕</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[
              styles.tabPill,
              {
                backgroundColor: activeTab === 'import' ? theme.text : theme.primarySurface,
                borderColor: theme.border,
              },
            ]}
            onPress={() => setActiveTab('import')}
          >
            <Text
              style={[
                styles.tabPillText,
                {
                  color: activeTab === 'import' ? theme.background : theme.text,
                  fontFamily: FONTS.urbanistSemiBold,
                },
              ]}
            >
              Import Schedule
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.tabPill,
              {
                backgroundColor: activeTab === 'saved' ? theme.text : theme.primarySurface,
                borderColor: theme.border,
              },
            ]}
            onPress={() => setActiveTab('saved')}
          >
            <Text
              style={[
                styles.tabPillText,
                {
                  color: activeTab === 'saved' ? theme.background : theme.text,
                  fontFamily: FONTS.urbanistSemiBold,
                },
              ]}
            >
              Saved Classes ({classes.length})
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {statusMessage && (
            <View
              style={[
                styles.banner,
                {
                  backgroundColor: theme.primarySurface,
                  borderColor: statusBlocked ? '#EF4444' : theme.primaryOlive,
                },
              ]}
            >
              <Text style={[styles.bannerText, { color: theme.text, fontFamily: FONTS.urbanistRegular }]}>
                {statusMessage}
              </Text>
              {statusBlocked && (
                <TouchableOpacity
                  style={[styles.settingsBtn, { backgroundColor: theme.primaryOlive }]}
                  onPress={timetableImportService.openAppSettings}
                >
                  <Text style={[styles.settingsBtnText, { color: theme.background }]}>Open Settings</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {activeTab === 'import' ? (
            <>
              <View style={[styles.privacyBox, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}>
                <Text style={[styles.privacyTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Zero-retention processing · Max 8 MB
                </Text>
                <Text style={[styles.privacyText, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  Photos and PDFs are processed strictly in-memory by Gemini AI to extract weekly blocks and are never stored server-side. Clean .xlsx/.csv sheets parse locally offline.
                </Text>
              </View>

              <View style={styles.pickerGrid}>
                <TouchableOpacity
                  disabled={isParsing}
                  style={[styles.pickerBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                  onPress={() => runPicker(() => timetableImportService.importFromImage('gallery'))}
                >
                  <Text style={styles.pickerEmoji}>🖼️</Text>
                  <Text style={[styles.pickerLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Pick Image
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isParsing}
                  style={[styles.pickerBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                  onPress={() => runPicker(() => timetableImportService.importFromImage('camera'))}
                >
                  <Text style={styles.pickerEmoji}>📷</Text>
                  <Text style={[styles.pickerLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Camera Photo
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isParsing}
                  style={[styles.pickerBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                  onPress={() => runPicker(() => timetableImportService.importFromPdf())}
                >
                  <Text style={styles.pickerEmoji}>📄</Text>
                  <Text style={[styles.pickerLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Import PDF
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isParsing}
                  style={[styles.pickerBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                  onPress={() => runPicker(() => timetableImportService.importFromSpreadsheet())}
                >
                  <Text style={styles.pickerEmoji}>📊</Text>
                  <Text style={[styles.pickerLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Excel / CSV
                  </Text>
                </TouchableOpacity>
              </View>

              {isParsing && (
                <View style={styles.loadingRow}>
                  <ActivityIndicator color={theme.primaryOlive} />
                  <Text style={[styles.loadingText, { color: theme.secondaryText }]}>
                    Parsing timetable...
                  </Text>
                </View>
              )}

              {warnings.length > 0 && (
                <View style={[styles.warnBox, { borderColor: '#F59E0B', backgroundColor: isDark ? '#3B2F12' : '#FFFBEB' }]}>
                  {warnings.map((w, i) => (
                    <Text key={i} style={[styles.warnText, { color: isDark ? '#FDE68A' : '#92400E' }]}>
                      • {w}
                    </Text>
                  ))}
                </View>
              )}

              <View style={styles.reviewHeaderRow}>
                <Text style={[styles.sectionTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Review Classes ({drafts.length}) {usedAi === false ? '· Offline' : ''}
                </Text>
                <TouchableOpacity onPress={addEmptyDraft}>
                  <Text style={[styles.addRowLink, { color: theme.primaryOlive, fontFamily: FONTS.urbanistSemiBold }]}>
                    + Add Class
                  </Text>
                </TouchableOpacity>
              </View>

              {drafts.length > 0 && (
                <>
                  <View style={[styles.windowCard, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
                    <View style={styles.dateRow}>
                      <View style={styles.dateField}>
                        <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>Semester Start</Text>
                        <TextInput
                          value={semesterStart}
                          onChangeText={setSemesterStart}
                          placeholder="YYYY-MM-DD"
                          placeholderTextColor={theme.secondaryText}
                          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                        />
                      </View>
                      <View style={styles.dateField}>
                        <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>Semester End</Text>
                        <TextInput
                          value={semesterEnd}
                          onChangeText={setSemesterEnd}
                          placeholder="YYYY-MM-DD"
                          placeholderTextColor={theme.secondaryText}
                          style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                        />
                      </View>
                    </View>

                    <TouchableOpacity
                      style={styles.toggleRow}
                      onPress={() => setReplaceExisting((v) => !v)}
                    >
                      <Text style={[styles.toggleLabel, { color: theme.text }]}>
                        {replaceExisting ? '☑' : '☐'} Replace existing saved timetable classes
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {drafts.map((draft) => {
                    const hasIssue = Boolean(draft.issue) || draft.confidence < 0.65;
                    return (
                      <View
                        key={draft.id}
                        style={[
                          styles.draftCard,
                          {
                            backgroundColor: theme.primarySurface,
                            borderColor: hasIssue ? '#F59E0B' : theme.border,
                          },
                        ]}
                      >
                        <View style={styles.draftTopRow}>
                          <TextInput
                            value={draft.title}
                            onChangeText={(t) => updateDraft(draft.id, { title: t })}
                            placeholder="Class name"
                            placeholderTextColor={theme.secondaryText}
                            style={[
                              styles.draftTitleInput,
                              { color: theme.text, borderColor: theme.border, fontFamily: FONTS.urbanistSemiBold },
                            ]}
                          />
                          <TouchableOpacity onPress={() => removeDraft(draft.id)} style={styles.deleteMiniBtn}>
                            <Text style={styles.deleteMiniText}>Remove</Text>
                          </TouchableOpacity>
                        </View>

                        {hasIssue && (
                          <Text style={styles.issueText}>
                            ⚠ {draft.issue || `Low confidence (${Math.round(draft.confidence * 100)}%) — verify`}
                          </Text>
                        )}

                        <View style={styles.daysRow}>
                          {DAY_LABELS.map((label, dow) => {
                            const selected = draft.dayOfWeek === dow;
                            return (
                              <TouchableOpacity
                                key={label}
                                onPress={() => updateDraft(draft.id, { dayOfWeek: dow })}
                                style={[
                                  styles.dayChip,
                                  {
                                    backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                                    borderColor: theme.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.dayChipText,
                                    { color: selected ? theme.background : theme.text },
                                  ]}
                                >
                                  {label}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        <View style={styles.dateRow}>
                          <View style={styles.dateField}>
                            <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>Start (24h)</Text>
                            <TextInput
                              value={draft.startTime}
                              onChangeText={(v) => updateDraft(draft.id, { startTime: v })}
                              placeholder="09:00"
                              placeholderTextColor={theme.secondaryText}
                              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                            />
                          </View>
                          <View style={styles.dateField}>
                            <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>End (24h)</Text>
                            <TextInput
                              value={draft.endTime}
                              onChangeText={(v) => updateDraft(draft.id, { endTime: v })}
                              placeholder="10:15"
                              placeholderTextColor={theme.secondaryText}
                              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                            />
                          </View>
                        </View>

                        <View style={styles.dateRow}>
                          <View style={styles.dateField}>
                            <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>Room / Location</Text>
                            <TextInput
                              value={draft.location || ''}
                              onChangeText={(v) => updateDraft(draft.id, { location: v })}
                              placeholder="Optional"
                              placeholderTextColor={theme.secondaryText}
                              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                            />
                          </View>
                          <View style={styles.dateField}>
                            <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>Instructor</Text>
                            <TextInput
                              value={draft.instructor || ''}
                              onChangeText={(v) => updateDraft(draft.id, { instructor: v })}
                              placeholder="Optional"
                              placeholderTextColor={theme.secondaryText}
                              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                            />
                          </View>
                        </View>
                      </View>
                    );
                  })}

                  <TouchableOpacity
                    disabled={isSaving}
                    style={[styles.savePrimaryBtn, { backgroundColor: theme.primaryOlive }]}
                    onPress={handleConfirmSave}
                  >
                    {isSaving ? (
                      <ActivityIndicator color={theme.background} />
                    ) : (
                      <Text style={[styles.savePrimaryText, { color: theme.background, fontFamily: FONTS.urbanistBold }]}>
                        Confirm & Lock {drafts.length} Weekly Classes
                      </Text>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </>
          ) : (
            <>
              {classes.length === 0 ? (
                <View style={[styles.privacyBox, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
                  <Text style={[styles.privacyTitle, { color: theme.text }]}>No saved timetable classes</Text>
                  <Text style={[styles.privacyText, { color: theme.secondaryText }]}>
                    Import an image, PDF, Excel (.xlsx), or CSV file on the Import tab, or add classes manually.
                  </Text>
                </View>
              ) : (
                seriesGroups.map(([seriesId, groupClasses]) => (
                  <View key={seriesId} style={styles.seriesSection}>
                    <View style={styles.seriesHeaderRow}>
                      <Text style={[styles.seriesHeaderText, { color: theme.secondaryText }]}>
                        Imported Series ({groupClasses.length}) · {groupClasses[0]?.semesterStart} → {groupClasses[0]?.semesterEnd}
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert('Delete Entire Series', `Remove all ${groupClasses.length} classes in this import?`, [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Delete Series',
                              style: 'destructive',
                              onPress: () => {
                                void deleteSeries(seriesId);
                              },
                            },
                          ]);
                        }}
                      >
                        <Text style={styles.deleteMiniText}>Delete Series</Text>
                      </TouchableOpacity>
                    </View>

                    {groupClasses.map((cls) => {
                      const isEditing = editingSeriesId === cls.id;
                      return (
                        <View
                          key={cls.id}
                          style={[styles.draftCard, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                        >
                          {isEditing ? (
                            <>
                              <TextInput
                                value={editTitle}
                                onChangeText={setEditTitle}
                                style={[styles.input, { color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
                              />
                              <View style={styles.dateRow}>
                                <TextInput
                                  value={editStart}
                                  onChangeText={setEditStart}
                                  placeholder="09:00"
                                  style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border }]}
                                />
                                <TextInput
                                  value={editEnd}
                                  onChangeText={setEditEnd}
                                  placeholder="10:00"
                                  style={[styles.input, { flex: 1, color: theme.text, borderColor: theme.border }]}
                                />
                              </View>
                              <TextInput
                                value={editLocation}
                                onChangeText={setEditLocation}
                                placeholder="Location"
                                placeholderTextColor={theme.secondaryText}
                                style={[styles.input, { color: theme.text, borderColor: theme.border, marginTop: 8 }]}
                              />
                              <View style={[styles.savedActionsRow, { marginTop: 10 }]}>
                                <TouchableOpacity
                                  style={[styles.miniPillBtn, { backgroundColor: theme.primaryOlive }]}
                                  onPress={() => { void commitEditSaved(cls); }}
                                >
                                  <Text style={{ color: theme.background, fontWeight: '600', fontSize: 12 }}>Save</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={[styles.miniPillBtn, { borderColor: theme.border, borderWidth: 1 }]}
                                  onPress={() => setEditingSeriesId(null)}
                                >
                                  <Text style={{ color: theme.text, fontSize: 12 }}>Cancel</Text>
                                </TouchableOpacity>
                              </View>
                            </>
                          ) : (
                            <>
                              <Text style={[styles.savedTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                                {cls.title}
                              </Text>
                              <Text style={[styles.savedMeta, { color: theme.secondaryText }]}>
                                {DAY_LABELS[cls.dayOfWeek] || 'Day'} · {cls.startTime}–{cls.endTime}
                                {cls.location ? ` · ${cls.location}` : ''}
                              </Text>
                              {cls.skippedDates.length > 0 && (
                                <Text style={[styles.savedMeta, { color: '#F59E0B', marginTop: 2 }]}>
                                  Skipped dates: {cls.skippedDates.join(', ')}
                                </Text>
                              )}

                              <View style={styles.savedActionsRow}>
                                <TouchableOpacity
                                  style={[styles.miniPillBtn, { borderColor: theme.border, borderWidth: 1 }]}
                                  onPress={() => beginEditSaved(cls)}
                                >
                                  <Text style={{ color: theme.text, fontSize: 12 }}>Edit Series</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={[styles.miniPillBtn, { borderColor: theme.border, borderWidth: 1 }]}
                                  onPress={() => {
                                    void skipOccurrenceDate(cls.id, todayStr);
                                    setStatusMessage(`Skipped "${cls.title}" on ${todayStr}.`);
                                  }}
                                >
                                  <Text style={{ color: theme.text, fontSize: 12 }}>Skip Today</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={[styles.miniPillBtn, { borderColor: '#EF4444', borderWidth: 1 }]}
                                  onPress={() => { void deleteClass(cls.id); }}
                                >
                                  <Text style={{ color: '#EF4444', fontSize: 12 }}>Delete</Text>
                                </TouchableOpacity>
                              </View>
                            </>
                          )}
                        </View>
                      );
                    })}
                  </View>
                ))
              )}
            </>
          )}
        </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeContainer>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 22 },
  subtitle: { fontSize: 12.5, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { fontSize: 16, fontWeight: '600' },
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  tabPillText: { fontSize: 13 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    paddingBottom: 60,
  },
  banner: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  bannerText: { fontSize: 13, lineHeight: 18 },
  settingsBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  settingsBtnText: { fontSize: 12.5, fontWeight: '700' },
  privacyBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  privacyTitle: { fontSize: 13.5, marginBottom: 4 },
  privacyText: { fontSize: 12, lineHeight: 17 },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  pickerBtn: {
    width: '48%',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerEmoji: { fontSize: 24, marginBottom: 6 },
  pickerLabel: { fontSize: 13.5 },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  loadingText: { fontSize: 13 },
  warnBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  warnText: { fontSize: 12, lineHeight: 17 },
  reviewHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16 },
  addRowLink: { fontSize: 13.5 },
  windowCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  dateField: { flex: 1 },
  fieldLabel: { fontSize: 11.5, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  toggleRow: { paddingTop: 4 },
  toggleLabel: { fontSize: 13 },
  draftCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  draftTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  draftTitleInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  deleteMiniBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  deleteMiniText: { color: '#EF4444', fontSize: 12, fontWeight: '600' },
  issueText: { color: '#D97706', fontSize: 12, marginBottom: 8 },
  daysRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  dayChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  dayChipText: { fontSize: 11.5, fontWeight: '600' },
  savePrimaryBtn: {
    borderRadius: 20,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 6,
  },
  savePrimaryText: { fontSize: 15 },
  seriesSection: { marginBottom: 18 },
  seriesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  seriesHeaderText: { fontSize: 12, fontWeight: '600' },
  savedTitle: { fontSize: 15, marginBottom: 3 },
  savedMeta: { fontSize: 12.5 },
  savedActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  miniPillBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
});
