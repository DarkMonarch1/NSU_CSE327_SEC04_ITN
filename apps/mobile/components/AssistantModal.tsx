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
import { useTheme, type ThemeColors } from '@/hooks/useTheme';
import { useAuth } from '@/hooks/useAuth';
import { assistantApi, ApiError } from '@/lib/api';
import { Spacing, Typography, BorderRadius } from '@/components/UI';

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
    setMessages((previous) => [
      ...previous,
      { id: `user-${Date.now()}`, role: 'user', content: question },
    ]);
    setSending(true);

    try {
      const result = await assistantApi.ask(question);
      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: result.answer,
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
