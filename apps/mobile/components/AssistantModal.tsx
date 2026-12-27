/**
 * SmartAdvisor AI Guide modal for the mobile app.
 *
 * Wired to POST /api/assistant/ask (domain-locked, grounded in live Term 271
 * data) and styled with the shared light/dark theme tokens.
 */

import React, { useRef, useState } from 'react';
import {
  View,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from 'react-native';
import { Text, TextInput } from '@/components/Primitives';
import { Bot, Send, X } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTheme, type ThemeColors } from '@/hooks/useTheme';
import { useAuth } from '@/hooks/useAuth';
import {
  assistantApi,
  catalogApi,
  isZeroCreditLab,
  studentApi,
  ApiError,
} from '@/lib/api';
import { CURRENT_TERM } from '@/constants/api';
import type {
  AssistantAction,
  AssistantHistoryMessage,
  EnrichedSection,
} from '@/types/api';
import { Spacing, Typography, BorderRadius } from '@/components/UI';

const THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
  'CSE 115': 'CSE 115L', 'CSE 215': 'CSE 215L', 'CSE 225': 'CSE 225L',
  'CSE 231': 'CSE 231L', 'CSE 311': 'CSE 311L', 'CSE 331': 'CSE 331L',
  'PHY 107': 'PHY 107L', 'PHY 108': 'PHY 108L', 'CHE 101': 'CHE 101L',
  'BIO 103': 'BIO 103L', 'EEE 141': 'EEE 141L', 'EEE 211': 'EEE 211L',
  'EEE 241': 'EEE 241L', 'EEE 311': 'EEE 311L', 'EEE 342': 'EEE 342L',
  'EEE 362': 'EEE 362L',
};

function getTheoryLabPartner(courseCode: string): string | null {
  const normalized = courseCode.trim().toUpperCase();
  if (THEORY_LAB_PAIRS[normalized]) return THEORY_LAB_PAIRS[normalized];
  const theory = Object.keys(THEORY_LAB_PAIRS).find(
    (key) => THEORY_LAB_PAIRS[key] === normalized
  );
  return theory ?? null;
}

const ROLE_PROMPTS = {
  student: [
    'How does Auto-Advisor work?',
    'How do I request a full seat?',
    'What are NSU lab & 499 credits?',
    'How do I upload my RDS3 PDF?',
  ],
  faculty: [
    'How do I expand section seat capacity?',
    'How do I approve a student seat request?',
    'Which courses can a Department Chair manage?',
    'How do I review advising exceptions?',
  ],
  admin: [
    "How do I reset a student's advising timer?",
    "How do I change a student's credit limit?",
    'How do I assign a Department Chairman role?',
    'How do I edit database records quickly?',
  ],
} as const;

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: AssistantAction[];
}

export function AssistantModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors: c } = useTheme();
  const { session } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const promptRole: keyof typeof ROLE_PROMPTS = session?.role === 'admin'
    ? 'admin'
    : session?.role === 'student'
      ? 'student'
      : 'faculty';
  const roleGreeting = promptRole === 'student'
    ? `Hi${session?.name ? ` ${session.name}` : ''}! I can help with your NSU degree progress, courses, prerequisites, CGPA, credit pacing, Auto-Advisor plans, and seat requests.`
    : promptRole === 'faculty'
      ? "Hello! I can help with your sections, enrollment, room limits, seat requests, and course schedules."
      : "Hello, Admin. I can help with SmartAdvisor health, catalog availability, credit-cap policy, and platform workflows.";
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatEntry[]>([
    { id: 'assistant-welcome', role: 'assistant', content: roleGreeting },
  ]);
  const scrollRef = useRef<ScrollView | null>(null);

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || sending) return;

    setError(null);
    setInput('');
    const history: AssistantHistoryMessage[] = messages
      .filter((entry) => entry.id !== 'assistant-welcome')
      .slice(-6)
      .map((entry) => ({ role: entry.role, content: entry.content }));
    setMessages((previous) => [
      ...previous,
      { id: `user-${Date.now()}`, role: 'user', content: question },
    ]);
    setSending(true);

    try {
      const result = await assistantApi.ask(question, history);
      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: result.answer,
          actions: result.actions,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'The SmartAdvisor Assistant is unavailable right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleAction = async (action: AssistantAction) => {
    if (acting || sending) return;
    if (action.type === 'open_fee_slip') {
      onClose();
      router.navigate('/(tabs)/schedule?slip=1' as never);
      return;
    }
    if (action.type === 'open_transcript') {
      onClose();
      router.navigate('/(tabs)/transcript' as never);
      return;
    }
    if (action.type === 'open_auto_advisor') {
      onClose();
      router.navigate('/(tabs)/schedule' as never);
      return;
    }
    if (action.type !== 'stage_section' || !action.payload) return;
    if (!session?.studentId) {
      setError('Sign in with a student account to stage sections.');
      return;
    }

    setActing(true);
    setError(null);
    try {
      const sectionId = action.payload;
      const dashIndex = sectionId.lastIndexOf('-');
      const compactCode = dashIndex > 0 ? sectionId.slice(0, dashIndex) : sectionId;
      const sectionNo = dashIndex > 0 ? sectionId.slice(dashIndex + 1) : '';
      const searchCode = compactCode.replace(/[^A-Za-z0-9]/g, '');
      const result = await catalogApi.getSections({
        term: CURRENT_TERM,
        search: searchCode,
        page: 1,
        limit: 500,
      });
      let target: EnrichedSection | undefined = result.items.find(
        (section) =>
          section.id === sectionId ||
          (section.sectionNo.trim() === sectionNo &&
            section.courseCode.replace(/\s+/g, '').toUpperCase() === compactCode)
      );
      if (!target && searchCode.length > 3) {
        const byDept = await catalogApi.getSections({
          term: CURRENT_TERM,
          search: searchCode.slice(0, 3),
          page: 1,
          limit: 500,
        });
        target = byDept.items.find(
          (section) =>
            section.id === sectionId ||
            (section.sectionNo.trim() === sectionNo &&
              section.courseCode.replace(/\s+/g, '').toUpperCase() === compactCode)
        );
      }
      if (!target) {
        setError(`Section ${action.payload} is not available in Term 271.`);
        return;
      }

      const targetCode = target.courseCode.trim().toUpperCase();
      const partnerCode = getTheoryLabPartner(targetCode);
      const draft = await studentApi.getDraftPlan();
      const draftEntries = draft.sections ?? [];
      const replaceCodes = new Set<string>([
        targetCode,
        ...(partnerCode ? [partnerCode] : []),
      ]);
      const partnerWasStaged = Boolean(
        partnerCode &&
          draftEntries.some(
            (entry) => entry.courseCode.trim().toUpperCase() === partnerCode
          )
      );
      let partner: EnrichedSection | undefined;
      if (
        partnerCode &&
        (isZeroCreditLab(partnerCode) ||
          isZeroCreditLab(targetCode) ||
          partnerWasStaged)
      ) {
        const partnerResult = await catalogApi.getSections({
          term: CURRENT_TERM,
          search: partnerCode.replace(/[^A-Za-z0-9]/g, ''),
          page: 1,
          limit: 500,
        });
        partner = partnerResult.items.find(
          (section) =>
            section.courseCode.trim().toUpperCase() === partnerCode &&
            section.sectionNo.trim() === target!.sectionNo.trim()
        );
        if (!partner) {
          setError(
            `Section ${target.sectionNo} for ${partnerCode} is required to pair with ${target.courseCode}.`
          );
          return;
        }
      }

      const remainingIds = draft.sectionIds.filter((id) => {
        const entry = draftEntries.find((candidate) => candidate.id === id);
        if (!entry) return true;
        return !replaceCodes.has(entry.courseCode.trim().toUpperCase());
      });
      const nextIds = [
        ...remainingIds,
        target.id,
        ...(partner ? [partner.id] : []),
      ];
      const saved = await studentApi.saveDraftPlan(nextIds);
      queryClient.setQueryData(['draftPlan', session.studentId], saved);
      queryClient.invalidateQueries({ queryKey: ['draftPlan', session.studentId] });
      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: `Staged ${target!.courseCode} Sec ${target!.sectionNo}${
            partner ? ` with paired ${partner.courseCode} Sec ${partner.sectionNo}` : ''
          } in your draft plan.`,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not stage the recommended section.'
      );
    } finally {
      setActing(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <Bot size={18} color={c.nsuTeal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>SmartAdvisor AI</Text>
              <Text style={styles.headerSubtitle}>DOMAIN-LOCKED NSU ADVISING GUIDE</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              accessibilityLabel="Close SmartAdvisor AI Guide"
            >
              <X size={18} color={c.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.messages}
            contentContainerStyle={styles.messagesContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          >
            {messages.map((entry) => (
              <View
                key={entry.id}
                style={[
                  styles.bubbleRow,
                  entry.role === 'user' ? styles.bubbleRowUser : styles.bubbleRowAssistant,
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    entry.role === 'user' ? styles.bubbleUser : styles.bubbleAssistant,
                  ]}
                >
                  <Text
                    style={[
                      styles.bubbleText,
                      entry.role === 'user' ? styles.bubbleTextUser : styles.bubbleTextAssistant,
                    ]}
                  >
                    {entry.content}
                  </Text>
                  {entry.role === 'assistant' && entry.actions && entry.actions.length > 0 && (
                    <View style={styles.actionChips}>
                      {entry.actions.map((action) => (
                        <TouchableOpacity
                          key={`${entry.id}-${action.label}`}
                          disabled={acting || sending}
                          onPress={() => void handleAction(action)}
                          style={styles.actionChip}
                          accessibilityLabel={action.label}
                        >
                          <Text style={styles.actionChipText}>{action.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              </View>
            ))}
            {sending && (
              <View style={[styles.bubbleRow, styles.bubbleRowAssistant]}>
                <View style={[styles.bubble, styles.bubbleAssistant, styles.thinkingBubble]}>
                  <ActivityIndicator size="small" color={c.nsuTeal} />
                  <Text style={[styles.bubbleText, styles.bubbleTextAssistant]}>
                    Checking SmartAdvisor knowledge...
                  </Text>
                </View>
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.chips}>
              {ROLE_PROMPTS[promptRole].map((prompt) => (
                <TouchableOpacity
                  key={prompt}
                  disabled={sending}
                  onPress={() => void ask(prompt)}
                  style={styles.chip}
                  accessibilityLabel={`Ask: ${prompt}`}
                >
                  <Text style={styles.chipText}>{prompt}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {error && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            <View style={styles.inputRow}>
              <TextInput
                value={input}
                onChangeText={setInput}
                placeholder="Ask about courses, credits, seats..."
                placeholderTextColor={c.textMuted}
                style={styles.input}
                editable={!sending}
                returnKeyType="send"
                onSubmitEditing={() => void ask(input)}
              />
              <TouchableOpacity
                onPress={() => void ask(input)}
                disabled={sending || input.trim().length === 0}
                style={[
                  styles.sendButton,
                  (sending || input.trim().length === 0) && styles.sendButtonDisabled,
                ]}
                accessibilityLabel="Send message"
              >
                <Send size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (c: ThemeColors) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: 'rgba(2, 6, 23, 0.6)',
      justifyContent: 'center',
      padding: Spacing.md,
    },
    sheet: {
      backgroundColor: c.cardBackground,
      borderRadius: BorderRadius.lg,
      borderWidth: 1,
      borderColor: c.border,
      overflow: 'hidden',
      maxHeight: '88%',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm,
      backgroundColor: c.nsuNavy,
    },
    headerIcon: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.12)',
    },
    headerTitle: {
      fontFamily: 'PlusJakartaSans_700Bold',
      fontSize: 16,
      fontWeight: '700',
      color: '#F8FAFC',
    },
    headerSubtitle: {
      fontFamily: 'Inter_600SemiBold',
      fontSize: 9,
      fontWeight: '600',
      letterSpacing: 0.5,
      color: '#94A3B8',
      marginTop: 1,
    },
    closeButton: {
      width: 34,
      height: 34,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(255,255,255,0.1)',
    },
    messages: {
      maxHeight: 300,
      backgroundColor: c.background,
    },
    messagesContent: {
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    bubbleRow: {
      flexDirection: 'row',
    },
    bubbleRowUser: {
      justifyContent: 'flex-end',
    },
    bubbleRowAssistant: {
      justifyContent: 'flex-start',
    },
    bubble: {
      maxWidth: '88%',
      borderRadius: BorderRadius.md,
      paddingHorizontal: Spacing.sm + 4,
      paddingVertical: Spacing.sm,
    },
    bubbleUser: {
      backgroundColor: c.nsuTeal,
      borderBottomRightRadius: 4,
    },
    bubbleAssistant: {
      backgroundColor: c.cardBackground,
      borderWidth: 1,
      borderColor: c.border,
      borderBottomLeftRadius: 4,
    },
    bubbleText: {
      ...Typography.small,
      lineHeight: 18,
    },
    bubbleTextUser: {
      color: '#FFFFFF',
    },
    bubbleTextAssistant: {
      color: c.textPrimary,
    },
    thinkingBubble: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    actionChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
      marginTop: Spacing.sm,
    },
    actionChip: {
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: c.nsuTeal + '55',
      backgroundColor: c.nsuTeal + '14',
      paddingHorizontal: Spacing.sm,
      paddingVertical: 4,
    },
    actionChipText: {
      ...Typography.small,
      fontSize: 10,
      fontWeight: '700',
      color: c.nsuTeal,
    },
    footer: {
      borderTopWidth: 1,
      borderTopColor: c.border,
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.md,
      backgroundColor: c.cardBackground,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
      marginBottom: Spacing.sm,
    },
    chip: {
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 5,
    },
    chipText: {
      ...Typography.small,
      fontSize: 10,
      color: c.textSecondary,
      fontWeight: '600',
    },
    errorBox: {
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderColor: c.error,
      backgroundColor: c.errorBg,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 6,
      marginBottom: Spacing.sm,
    },
    errorText: {
      ...Typography.small,
      color: c.error,
    },
    inputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    input: {
      flex: 1,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
      paddingHorizontal: Spacing.sm + 4,
      paddingVertical: Spacing.sm,
      ...Typography.small,
      color: c.textPrimary,
    },
    sendButton: {
      width: 38,
      height: 38,
      borderRadius: BorderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.nsuTeal,
    },
    sendButtonDisabled: {
      opacity: 0.5,
    },
  });
