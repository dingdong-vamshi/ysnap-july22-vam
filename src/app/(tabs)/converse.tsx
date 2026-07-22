import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  SafeAreaView,
  ScrollView,
  Alert,
  Switch,
  ActivityIndicator,
  Share,
  Platform,
  Dimensions,
  Modal,
  Clipboard,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';

import { colors, layout, spacing, typography } from '../../constants';
import { DimensionalIcon } from '../../components';
import { AppIcon } from '../../components/ui/AppIcon';
import { supabase, callEdgeFunctionResponse } from '../../lib/supabase';
import { safeBack } from '../../lib/navigation';
import { useAuth } from '../../contexts/AuthContext';
import { useAppAudioRecorder } from '../../utils/audioRecorder';
import { AudioModule } from 'expo-audio';
import { elevenLabsService } from '../../services/elevenLabs';
import { getLanguageByCode, getLanguageName, languages } from '../../constants/languages';
import { useTranslationAudioPlayback } from '../../hooks/useTranslationAudioPlayback';

const { width } = Dimensions.get('window');
const LOCAL_CONVERSE_HISTORY_KEY = 'ysnap.converse.localHistory';

const createTurnId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    const nibble = char === 'x' ? value : (value & 0x3) | 0x8;
    return nibble.toString(16);
  });
};

const isCleanText = (value?: string) => {
  const trimmed = value?.trim();
  return Boolean(
    trimmed &&
    trimmed !== '[Translation Failed]' &&
    !trimmed.startsWith('{') &&
    !trimmed.startsWith('"') &&
    trimmed !== 'translated_text:'
  );
};

const unwrapFunctionPayload = (payload: any) => payload?.data ?? payload;

const cleanTranslatedText = (value?: string) => {
  const trimmed = value?.trim();
  if (!isCleanText(trimmed)) return '';
  return trimmed!
    .replace(/^translation\s*:\s*/i, '')
    .replace(/^translated_text\s*:\s*/i, '')
    .trim();
};

const looksLikePartialTranslation = (source: string, translated: string, target: string) => {
  const cleaned = cleanTranslatedText(translated);
  if (!cleaned) return true;
  if (target.toLowerCase() === 'en' && /[\u0B80-\u0BFF]/.test(source) && cleaned.length < 8) return true;
  if (source.length > 24 && cleaned.length < Math.min(12, source.length * 0.25)) return true;
  return false;
};

const textsUseDifferentScripts = (source: string, translated: string) => {
  const sourceScript = detectLanguageFromText(source).code;
  const translatedScript = detectLanguageFromText(translated).code;
  return sourceScript !== 'und' && translatedScript !== 'und' && sourceScript !== translatedScript;
};

const detectLanguageFromText = (value: string) => {
  const knownByScript: Array<{ pattern: RegExp; code: string; name: string }> = [
    { pattern: /[\u0B80-\u0BFF]/, code: 'ta', name: 'Tamil' },
    { pattern: /[\u0900-\u097F]/, code: 'hi', name: 'Hindi' },
    { pattern: /[\u0C00-\u0C7F]/, code: 'te', name: 'Telugu' },
    { pattern: /[\u0C80-\u0CFF]/, code: 'kn', name: 'Kannada' },
    { pattern: /[\u0D00-\u0D7F]/, code: 'ml', name: 'Malayalam' },
    { pattern: /[\u0980-\u09FF]/, code: 'bn', name: 'Bengali' },
    { pattern: /[\u0A80-\u0AFF]/, code: 'gu', name: 'Gujarati' },
    { pattern: /[\u0A00-\u0A7F]/, code: 'pa', name: 'Punjabi' },
    { pattern: /[\u0600-\u06FF]/, code: 'ar', name: 'Arabic' },
    { pattern: /[\u0590-\u05FF]/, code: 'he', name: 'Hebrew' },
    { pattern: /[\u4E00-\u9FFF]/, code: 'zh', name: 'Chinese' },
    { pattern: /[\u3040-\u309F\u30A0-\u30FF]/, code: 'ja', name: 'Japanese' },
    { pattern: /[\uAC00-\uD7AF]/, code: 'ko', name: 'Korean' },
    { pattern: /[\u0E00-\u0E7F]/, code: 'th', name: 'Thai' },
    { pattern: /[\u0400-\u04FF]/, code: 'ru', name: 'Russian' },
    { pattern: /[\u0370-\u03FF]/, code: 'el', name: 'Greek' },
    { pattern: /[\u0530-\u058F]/, code: 'hy', name: 'Armenian' },
    { pattern: /[\u10A0-\u10FF]/, code: 'ka', name: 'Georgian' },
  ];
  const match = knownByScript.find((item) => item.pattern.test(value));
  if (match) return { code: match.code, name: match.name };
  if (/[\u0B80-\u0BFF]/.test(value)) return { code: 'ta', name: 'Tamil' };
  if (/[\u0900-\u097F]/.test(value)) return { code: 'hi', name: 'Hindi' };
  if (/[\u0C00-\u0C7F]/.test(value)) return { code: 'te', name: 'Telugu' };
  if (/[\u0C80-\u0CFF]/.test(value)) return { code: 'kn', name: 'Kannada' };
  if (/[\u0D00-\u0D7F]/.test(value)) return { code: 'ml', name: 'Malayalam' };
  if (/[\u0980-\u09FF]/.test(value)) return { code: 'bn', name: 'Bengali' };
  if (/[\u0A80-\u0AFF]/.test(value)) return { code: 'gu', name: 'Gujarati' };
  if (/[\u0A00-\u0A7F]/.test(value)) return { code: 'pa', name: 'Punjabi' };
  if (/[\u0600-\u06FF]/.test(value)) return { code: 'ar', name: 'Arabic' };
  if (/[\u4E00-\u9FFF]/.test(value)) return { code: 'zh', name: 'Chinese' };
  if (/[\u3040-\u309F\u30A0-\u30FF]/.test(value)) return { code: 'ja', name: 'Japanese' };
  if (/[\uAC00-\uD7AF]/.test(value)) return { code: 'ko', name: 'Korean' };
  if (/^[\x00-\x7F\s.,!?'"-]+$/.test(value) && /[a-z]/i.test(value)) return { code: 'en', name: 'English' };
  return { code: 'und', name: 'Auto detected' };
};

const normalizeDetectedLanguage = (codeOrName?: string | null, sourceText = '') => {
  const raw = (codeOrName || '').trim();
  if (raw) {
    const lower = raw.toLowerCase();
    const byCode = getLanguageByCode(lower);
    if (byCode) return { code: byCode.code, name: byCode.name };
    const byName = languages.find((language) => language.name.toLowerCase() === lower || language.nativeName.toLowerCase() === lower);
    if (byName) return { code: byName.code, name: byName.name };
    if (!['und', 'unknown', 'detected language', 'auto detected'].includes(lower)) {
      return { code: lower.slice(0, 12), name: raw };
    }
  }
  return detectLanguageFromText(sourceText);
};

const withTimeout = async <T,>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

interface DictationTurn {
  id: string;
  text: string;
  translatedText?: string;
  detectedLanguage: string;
  detectedLanguageName: string;
  targetLanguage: string;
  targetLanguageName: string;
  originalAudioUrl?: string;
  translatedAudioUrl?: string; // TTS playback url of translated text
  createdAt: string;
}

const readLocalTurns = async (): Promise<DictationTurn[]> => {
  try {
    const raw = Platform.OS === 'web'
      ? window.localStorage.getItem(LOCAL_CONVERSE_HISTORY_KEY)
      : await SecureStore.getItemAsync(LOCAL_CONVERSE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((turn) => isCleanText(turn?.text) && (!turn?.translatedText || isCleanText(turn.translatedText)))
          .slice(0, 30)
      : [];
  } catch {
    return [];
  }
};

const translateTextFallback = async (source: string, target: string, textToTranslate: string) => {
  const response = await callEdgeFunctionResponse('translate-text', {
    source,
    target,
    text: textToTranslate,
    persist: false,
  }, { timeoutMs: 8000 });
  const payload = unwrapFunctionPayload(await response.json()) as { translated_text?: string; translation?: string; text?: string };
  return cleanTranslatedText(payload.translated_text || payload.translation || payload.text) || textToTranslate;
};

const writeLocalTurns = async (turnsToStore: DictationTurn[]) => {
  const payload = JSON.stringify(turnsToStore.slice(0, 30));
  try {
    if (Platform.OS === 'web') {
      window.localStorage.setItem(LOCAL_CONVERSE_HISTORY_KEY, payload);
      return;
    }
    await SecureStore.setItemAsync(LOCAL_CONVERSE_HISTORY_KEY, payload);
  } catch (error) {
    console.warn('Failed to save local Converse history:', error);
  }
};

export default function ConverseTab() {
  const router = useRouter();
  const { user } = useAuth();

  // Media players & recorders
  const translationAudio = useTranslationAudioPlayback();
  const recorder = useAppAudioRecorder();

  // App State
  const [text, setText] = useState<string>('');
  const [translatedText, setTranslatedText] = useState<string>('');
  const [detectedLangCode, setDetectedLangCode] = useState<string>('');
  const [detectedLangName, setDetectedLangName] = useState<string>('');
  const [targetLangCode, setTargetLangCode] = useState<string>('en'); // Default target: English

  const [isRecording, setIsRecording] = useState(false);
  const [processingState, setProcessingState] = useState<'idle' | 'recording' | 'transcribing' | 'speaking' | 'error'>('idle');
  const [statusText, setStatusText] = useState('');
  const [processingSeconds, setProcessingSeconds] = useState(0);
  
  // Toggles
  const [vadEnabled, setVadEnabled] = useState(true);
  const [autoPlay, setAutoPlay] = useState(true);

  // History logs
  const [turns, setTurns] = useState<DictationTurn[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showLangPicker, setShowLangPicker] = useState(false);

  // VAD Stopwatch / silence detection emulator for client
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const processingStartedAtRef = useRef<number | null>(null);

  // Sync preferences voice
  const [preferences, setPreferences] = useState<any>(null);

  useEffect(() => {
    void loadHistory();
    if (user) {
      supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', user.id)
        .single()
        .then(({ data }) => {
          if (data) setPreferences(data);
        });
    }
  }, [user]);

  useEffect(() => {
    if (processingState === 'speaking' && translationAudio.state === 'completed') {
      setProcessingState('idle');
      setStatusText('');
    }
  }, [processingState, translationAudio.state]);

  useEffect(() => {
    const isProcessing = processingState === 'transcribing' || processingState === 'speaking';
    if (!isProcessing) {
      processingStartedAtRef.current = null;
      setProcessingSeconds(0);
      return;
    }

    if (!processingStartedAtRef.current) {
      processingStartedAtRef.current = Date.now();
      setProcessingSeconds(0);
    }

    const interval = setInterval(() => {
      const startedAt = processingStartedAtRef.current;
      if (!startedAt) return;
      setProcessingSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    }, 250);

    return () => clearInterval(interval);
  }, [processingState]);

  // Recording timer
  useEffect(() => {
    if (isRecording) {
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => {
        setElapsedSeconds(prev => {
          // Stop recording automatically if it reaches 45 seconds (prevent long runaway audio)
          if (prev >= 45) {
            handleToggleRecording();
            return 45;
          }
          return prev + 1;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording]);

  const loadHistory = async () => {
    setTurns(await readLocalTurns());
  };

  const resolveHistoryAudio = async (pathOrUrl: string | null | undefined): Promise<string | null> => {
    if (!pathOrUrl) return null;
    if (
      pathOrUrl.startsWith('http') ||
      pathOrUrl.startsWith('blob:') ||
      pathOrUrl.startsWith('file:') ||
      pathOrUrl.startsWith('data:')
    ) return pathOrUrl;
    const { data, error } = await supabase.storage.from('media').createSignedUrl(pathOrUrl, 86400);
    if (error) {
      console.error('Failed to resolve audio URL:', error);
      return null;
    }
    return data?.signedUrl || null;
  };

  const saveDictationLocal = async (turn: DictationTurn) => {
    setTurns((prev) => {
      const next = [turn, ...prev.filter((item) => item.id !== turn.id)].slice(0, 30);
      void writeLocalTurns(next);
      return next;
    });
  };

  const updateDictationLocal = async (turnId: string, patch: Partial<DictationTurn>) => {
    setTurns((prev) => {
      const next = prev.map((item) => item.id === turnId ? { ...item, ...patch } : item);
      void writeLocalTurns(next);
      return next;
    });
  };

  const ensureSignedIn = async () => {
    if (user) return true;
    Alert.alert(
      'Sign In Required',
      'Sign in to use conversation translation.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: () => router.replace('/(auth)/sign-in') },
      ],
    );
    return false;
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      await handleStopRecording();
      return;
    }

    if (processingState !== 'idle' && processingState !== 'error') {
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!(await ensureSignedIn())) {
      return;
    }
    translationAudio.unlockOnUserGesture();
    void translationAudio.reset();

    if (Platform.OS !== 'web') {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Denied', 'Microphone recording permission is required.');
        return;
      }
    }

    try {
      setDetectedLangCode('');
      setDetectedLangName('');
      setIsRecording(true);
      setProcessingState('recording');
      setStatusText('Listening...');
      await recorder.record();
    } catch (e: any) {
      console.error(e);
      setIsRecording(false);
      setProcessingState('idle');
    }
  };

  const handleStopRecording = async () => {
    if (!isRecording) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    setIsRecording(false);
    setProcessingState('transcribing');
    setStatusText('Transcribing speech...');
    processingStartedAtRef.current = Date.now();
    setProcessingSeconds(0);

    try {
      const completedUri = await recorder.stop();
      const audioUri = completedUri || recorder.uri;
      if (!audioUri) {
        throw new Error('No recorded audio file found.');
      }
      await processAudio(audioUri);
    } catch (err: any) {
      console.error(err);
      setProcessingState('error');
      setStatusText('Failed to record');
      Alert.alert('Recording Failed', err.message || 'Error occurred while saving audio.');
    }
  };

  const processAudio = async (audioUri: string) => {
    setProcessingState('transcribing');
    setStatusText(`Detecting and translating to ${getLanguageName(targetLangCode)}...`);
    processingStartedAtRef.current = processingStartedAtRef.current ?? Date.now();

    try {
      let result;
      try {
        result = await withTimeout(elevenLabsService.converseTurn(audioUri, targetLangCode), 8500, 'Converse translation');
      } catch (fastErr) {
        console.warn('Fast Converse turn failed; falling back to transcription pipeline:', fastErr);
        setStatusText('Auto-detecting language...');
        const transcript = await withTimeout(elevenLabsService.transcribeAudio(audioUri), 6500, 'Backup transcription');
        if (!transcript.text?.trim()) throw fastErr;
        const localDetected = normalizeDetectedLanguage(transcript.detectedLanguage || transcript.detectedLanguageName, transcript.text);
        const fallbackLangCode = localDetected.code;
        const fallbackLangName = localDetected.name;
        const fallbackTranslated = fallbackLangCode.toLowerCase() === targetLangCode.toLowerCase()
          ? transcript.text
          : await withTimeout(translateTextFallback(fallbackLangCode, targetLangCode, transcript.text), 5000, 'Backup translation');
        result = {
          source_text: transcript.text,
          translated_text: fallbackTranslated,
          detected_language: fallbackLangCode,
          detected_language_name: fallbackLangName,
          target_language: targetLangCode,
          target_language_name: getLanguageName(targetLangCode),
        };
      }

      if (!result.source_text || !result.source_text.trim()) {
        throw new Error('Could not capture speech. Please speak clearly and try again.');
      }

      const inferredLanguage = normalizeDetectedLanguage(result.detected_language || result.detected_language_name, result.source_text);
      const langCode = inferredLanguage.code;
      const langName = inferredLanguage.name;
      let translated = cleanTranslatedText(result.translated_text) || result.source_text;
      const targetCode = targetLangCode.toLowerCase();
      const needsTranslation = langCode.toLowerCase() !== targetCode;
      const sourceStillShowing = translated.trim() === result.source_text.trim();
      const outputStillLooksLikeSourceLanguage = !textsUseDifferentScripts(result.source_text, translated) && needsTranslation;
      if (
        result.source_text &&
        result.source_text.trim() &&
        needsTranslation &&
        (sourceStillShowing || outputStillLooksLikeSourceLanguage || looksLikePartialTranslation(result.source_text, translated, targetLangCode))
      ) {
        setStatusText('Refining translation...');
        translated = await translateTextFallback(langCode || 'auto', targetLangCode, result.source_text);
      }

      setText(result.source_text);
      setDetectedLangCode(langCode);
      setDetectedLangName(langName);
      setTranslatedText(translated);

      // Create new turn object
      const newTurn: DictationTurn = {
        id: createTurnId(),
        text: result.source_text,
        translatedText: translated,
        detectedLanguage: langCode,
        detectedLanguageName: langName,
        targetLanguage: targetLangCode,
        targetLanguageName: getLanguageName(targetLangCode),
        createdAt: new Date().toISOString(),
      };

      await saveDictationLocal(newTurn);

      // 4. Generate voice playback in target language if autoPlay is enabled
      let translatedAudioUrl = '';
      if (autoPlay && translated && translated !== '[Translation Failed]') {
        setProcessingState('speaking');
        setStatusText(`Playing playback voice...`);
        try {
          const voiceId = preferences?.selected_voice_id || '21m00Tcm4TlvDq8ikWAM';
          if (Platform.OS === 'web') {
            const responsePromise = elevenLabsService.generateSpeechStream(translated, voiceId);
            const playbackPromise = translationAudio.playStreamingResponse(responsePromise.then(response => response.clone()));
            const response = await responsePromise;
            void playbackPromise;
            void response.blob().then((blob) => {
              translatedAudioUrl = URL.createObjectURL(blob);
              newTurn.translatedAudioUrl = translatedAudioUrl;
              void updateDictationLocal(newTurn.id, { translatedAudioUrl });
            }).catch((blobErr) => {
              console.warn('Failed to prepare replay audio blob:', blobErr);
            });
          } else {
            const ttsResult = await elevenLabsService.generateSpeech(translated, voiceId, true);
            if (ttsResult && ttsResult.url) {
              translatedAudioUrl = ttsResult.url;
              newTurn.translatedAudioUrl = ttsResult.url;
              await translationAudio.play(ttsResult.url);
            }
          }
        } catch (ttsErr) {
          console.error("TTS playback failed:", ttsErr);
        }
      }

      const elapsed = processingStartedAtRef.current
        ? Math.max(1, Math.round((Date.now() - processingStartedAtRef.current) / 1000))
        : processingSeconds;
      setStatusText(`Ready in ${elapsed}s`);
      setProcessingState('idle');

      void updateDictationLocal(newTurn.id, { originalAudioUrl: audioUri });
    } catch (e: any) {
      console.warn('Converse speech processing unavailable:', e);
      setProcessingState('error');
      setStatusText('Could not capture speech');
      Alert.alert('Try Again', 'I could not hear enough speech. Please record once more, a little closer to the mic.');
    }
  };

  const handleCopyText = async (targetText: string) => {
    if (!targetText) return;
    Clipboard.setString(targetText);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert('Copied', 'Text copied to clipboard.');
  };

  const handleShareText = async () => {
    if (!text) return;
    const shareMessage = translatedText && translatedText !== text 
      ? `Spoken (${detectedLangName}): ${text}\n\nTranslation (${getLanguageName(targetLangCode)}): ${translatedText}`
      : text;
    try {
      await Share.share({
        message: shareMessage,
      });
    } catch (e) {
      console.error("Error sharing text:", e);
    }
  };

  const handlePlayTTS = async (audioText: string, playTarget: boolean) => {
    if (!audioText) return;
    translationAudio.unlockOnUserGesture();
    if (translationAudio.state === 'playing') {
      await translationAudio.toggle();
      return;
    }
    setProcessingState('speaking');
    setStatusText('Generating audio speech...');
    processingStartedAtRef.current = Date.now();
    setProcessingSeconds(0);
    try {
      const voiceId = preferences?.selected_voice_id || '21m00Tcm4TlvDq8ikWAM';
      if (Platform.OS === 'web') {
        await translationAudio.playStreamingResponse(elevenLabsService.generateSpeechStream(audioText, voiceId));
      } else {
        const ttsResult = await elevenLabsService.generateSpeech(audioText, voiceId, true);
        if (ttsResult && ttsResult.url) {
          await translationAudio.play(ttsResult.url);
        }
      }
    } catch (e) {
      console.error("TTS generation error:", e);
      Alert.alert('Playback Failed', 'Could not synthesize voice playback.');
    } finally {
      setProcessingState('idle');
    }
  };

  const handleClearText = () => {
    Haptics.selectionAsync();
    setText('');
    setTranslatedText('');
    setDetectedLangCode('');
    setDetectedLangName('');
    setProcessingState('idle');
    setStatusText('');
  };

  const selectTargetLanguage = (code: string) => {
    Haptics.selectionAsync();
    setTargetLangCode(code);
    setShowLangPicker(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.headerBtn} onPress={() => safeBack(router)}>
          <Ionicons name="arrow-back" size={24} color="#1A1A1C" />
        </Pressable>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Converse</Text>
          <Text style={styles.headerSubtitle}>Auto language voice translation</Text>
        </View>
        <Pressable style={styles.headerBtn} onPress={() => setShowHistory(true)}>
          <Ionicons name="time-outline" size={24} color="#1A1A1C" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.languageBanner}>
          <View style={styles.languageChoice}>
            <Text style={styles.languageChoiceLabel}>FROM</Text>
            <View style={styles.languageChoiceRow}>
              <Text style={styles.langTag}>{detectedLangName || 'Auto detect'}</Text>
            </View>
          </View>
          <View style={styles.swapButton}>
            <Ionicons name="swap-horizontal" size={18} color={colors.accentPurple} />
          </View>
          <Pressable style={styles.languageChoice} onPress={() => setShowLangPicker(true)}>
            <Text style={styles.languageChoiceLabel}>TO</Text>
            <View style={styles.languageChoiceRow}>
              <Text style={[styles.langTag, { color: colors.accentPurple }]}>{getLanguageName(targetLangCode)}</Text>
              <Ionicons name="chevron-down" size={14} color={colors.accentPurple} />
            </View>
          </Pressable>
        </View>

        <Pressable style={({ pressed }) => [styles.converseHero, pressed && styles.pressed]} onPress={handleToggleRecording}>
          <View style={styles.heroCopy}>
            <View style={styles.heroBadge}>
              <AppIcon name="converse" size={14} color={colors.textInverse} />
              <Text style={styles.heroBadgeText}>CONVERSE</Text>
            </View>
            <Text style={styles.heroTitle}>{isRecording ? 'Listening now' : text ? 'Tap to speak again' : 'Tap to converse'}</Text>
            <Text style={styles.heroSubtitle}>
              {processingState === 'transcribing' || processingState === 'speaking'
                ? `${statusText || 'Working'}${processingSeconds > 0 ? ` • ${processingSeconds}s` : ''}`
                : isRecording
                  ? `Recording 00:${elapsedSeconds < 10 ? `0${elapsedSeconds}` : elapsedSeconds}`
                  : 'Auto-detect speech, translate it, and play it back.'}
            </Text>
          </View>
          <View style={[styles.heroMicOrb, (isRecording || processingState === 'transcribing') && styles.heroMicOrbActive]}>
            {processingState === 'transcribing' || processingState === 'speaking' ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Ionicons name={isRecording ? 'square' : 'mic-outline'} size={30} color={colors.primary} />
            )}
          </View>
        </Pressable>

        {(text || translatedText) ? (
          <View style={styles.resultGroup}>
            <View style={styles.homeCard}>
              <View style={styles.homeCardHeader}>
                <DimensionalIcon icon={<AppIcon name="voice" size={18} />} containerSize={38} />
                <View style={styles.homeCardTitleWrap}>
                  <Text style={styles.homeCardTitle}>Transcript</Text>
                  <Text style={styles.homeCardMeta}>{detectedLangName || 'Auto detected'}</Text>
                </View>
                <Pressable style={styles.smallIconButton} onPress={() => handleCopyText(text)}>
                  <Ionicons name="copy-outline" size={16} color={colors.textSecondary} />
                </Pressable>
              </View>
              <Text style={styles.homeCardText}>{text}</Text>
            </View>

            {translatedText && translatedText !== text ? (
              <View style={styles.homeCard}>
                <View style={styles.homeCardHeader}>
                  <DimensionalIcon icon={<AppIcon name="speaker" size={18} />} containerSize={38} />
                  <View style={styles.homeCardTitleWrap}>
                    <Text style={styles.homeCardTitle}>Translation</Text>
                    <Text style={styles.homeCardMeta}>{getLanguageName(targetLangCode)}</Text>
                  </View>
                  <Pressable style={styles.smallIconButton} onPress={() => handlePlayTTS(translatedText, true)}>
                    <Ionicons name={translationAudio.state === 'playing' ? 'pause' : 'play'} size={16} color={colors.textSecondary} />
                  </Pressable>
                  <Pressable style={styles.smallIconButton} onPress={() => handleCopyText(translatedText)}>
                    <Ionicons name="copy-outline" size={16} color={colors.textSecondary} />
                  </Pressable>
                </View>
                <Text style={styles.homeCardText}>{translatedText}</Text>
              </View>
            ) : null}

            <View style={styles.quickActionsRow}>
              <Pressable style={styles.quickAction} onPress={handleShareText}>
                <Ionicons name="share-outline" size={16} color={colors.textPrimary} />
                <Text style={styles.quickActionText}>Share</Text>
              </Pressable>
              <Pressable style={styles.quickAction} onPress={handleClearText}>
                <Ionicons name="trash-outline" size={16} color={colors.error} />
                <Text style={[styles.quickActionText, { color: colors.error }]}>Clear</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.compactControls}>
          {/* Left Settings switches */}
          <View style={styles.micSettings}>
            <View style={styles.toggleRow}>
              <View style={styles.toggleLabelWrap}>
                <Ionicons name="timer-outline" size={14} color="#1A1A1C" />
                <Text style={styles.toggleLabel}>Auto-stop</Text>
              </View>
              <Switch
                value={vadEnabled}
                onValueChange={setVadEnabled}
                thumbColor="#1A1A1C"
                trackColor={{ true: '#1A1A1C', false: 'rgba(0, 0, 0, 0.12)' }}
                style={{ transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
              />
            </View>
            <View style={styles.toggleRow}>
              <View style={styles.toggleLabelWrap}>
                <Ionicons name="volume-high-outline" size={14} color="#1A1A1C" />
                <Text style={styles.toggleLabel}>Playback</Text>
              </View>
              <Switch
                value={autoPlay}
                onValueChange={setAutoPlay}
                thumbColor="#1A1A1C"
                trackColor={{ true: '#1A1A1C', false: 'rgba(0, 0, 0, 0.12)' }}
                style={{ transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }] }}
              />
            </View>
          </View>

          {/* Central Pulsing Microphone Button */}
          <View style={styles.micOrbContainer}>
            {isRecording && (
              <View style={styles.timerWrapper}>
                <Text style={styles.timerText}>
                  00:{elapsedSeconds < 10 ? `0${elapsedSeconds}` : elapsedSeconds}
                </Text>
              </View>
            )}

            <Pressable
              style={[
                styles.micOrb,
                isRecording && styles.micOrbRecording,
                processingState === 'transcribing' && styles.micOrbProcessing
              ]}
              onPress={handleToggleRecording}
            >
              {processingState === 'transcribing' || processingState === 'speaking' ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons 
                  name={isRecording ? "square" : "mic"} 
                  size={32} 
                  color="#FFFFFF" 
                />
              )}
            </Pressable>
            
            <Text style={styles.micStatusLabel}>
              {processingState === 'transcribing' || processingState === 'speaking'
                ? `${processingSeconds}s elapsed`
                : isRecording
                  ? 'TAP TO COMPLETE'
                  : 'TAP TO RECORD'}
            </Text>
          </View>

          {/* Right helper info */}
          <View style={styles.infoCol}>
            <View style={styles.speedPill}>
              <Ionicons name="speedometer-outline" size={14} color="#1A1A1C" />
              <Text style={styles.speedPillText}>1x</Text>
            </View>
          </View>
        </View>

        <View style={styles.inlineHistorySection}>
          <View style={styles.inlineHistoryHeader}>
            <Text style={styles.inlineHistoryTitle}>Recent Translations</Text>
            <Pressable onPress={() => setShowHistory(true)} style={styles.inlineHistoryButton}>
              <Ionicons name="time-outline" size={16} color="#1A1A1C" />
              <Text style={styles.inlineHistoryButtonText}>View All</Text>
            </Pressable>
          </View>

          {turns.length === 0 ? (
            <View style={styles.inlineEmptyHistory}>
              <Text style={styles.emptyHistoryTxt}>No translations logged yet.</Text>
            </View>
          ) : (
            <View style={styles.recentGroup}>
              {turns.slice(0, 5).map((turn, index) => (
                <Pressable key={`inline-${turn.id || index}`} style={[styles.recentRow, index < Math.min(turns.length, 5) - 1 && styles.recentDivider]}>
                  <View style={styles.recentIcon}>
                    <AppIcon name="converse" size={18} />
                  </View>
                  <View style={styles.recentCopy}>
                    <Text style={styles.recentTitle} numberOfLines={1}>{turn.translatedText || turn.text}</Text>
                    <Text style={styles.recentMeta}>{turn.detectedLanguage.toUpperCase()} → {(turn.targetLanguage || targetLangCode).toUpperCase()}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textSubtle} />
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Target Language Picker Modal */}
      <Modal
        visible={showLangPicker}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowLangPicker(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose Target Language</Text>
              <Pressable onPress={() => setShowLangPicker(false)} style={styles.modalCloseBtn}>
                <Ionicons name="close" size={24} color="#1A1A1C" />
              </Pressable>
            </View>
            <ScrollView style={styles.languagesList} showsVerticalScrollIndicator={false}>
              {languages.map((lang) => (
                <Pressable
                  key={lang.code}
                  style={styles.languageItem}
                  onPress={() => selectTargetLanguage(lang.code)}
                >
                  <Text style={styles.languageItemText}>{lang.name}</Text>
                  <Text style={styles.languageItemNative}>{lang.nativeName}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* History Log Sheet Modal */}
      <Modal
        visible={showHistory}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setShowHistory(false)}
      >
        <SafeAreaView style={styles.historyContainer}>
          <View style={styles.historyHeader}>
            <Text style={styles.historyTitle}>Translation History</Text>
            <Pressable onPress={() => setShowHistory(false)} style={styles.closeBtn}>
              <Ionicons name="close" size={24} color="#1A1A1C" />
            </Pressable>
          </View>

          {turns.length === 0 ? (
            <View style={styles.emptyHistory}>
              <Ionicons name="document-text-outline" size={64} color="rgba(0, 0, 0, 0.2)" />
              <Text style={styles.emptyHistoryTxt}>No translations logged yet.</Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.historyList} showsVerticalScrollIndicator={false}>
              {turns.map((turn, index) => (
                <View key={turn.id || index} style={styles.historyCard}>
                  <View style={styles.historyCardHeader}>
                    <View style={styles.langPill}>
                      <Text style={styles.langPillTxt}>
                        {turn.detectedLanguageName} → {turn.targetLanguageName || getLanguageName(turn.targetLanguage)}
                      </Text>
                    </View>
                    <Text style={styles.historyTime}>
                      {new Date(turn.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>

                  <View style={styles.historyTextContainer}>
                    <Text style={styles.historyTextOriginal}>{turn.text}</Text>
                    
                    {turn.translatedText && turn.translatedText !== turn.text ? (
                      <>
                        <View style={styles.historyDivider} />
                        <Text style={styles.historyTextTranslated}>{turn.translatedText}</Text>
                      </>
                    ) : null}
                  </View>

                  <View style={styles.historyActions}>
                    {turn.originalAudioUrl && (
                      <Pressable 
                        style={styles.actionBtn}
                        onPress={async () => {
                          const url = await resolveHistoryAudio(turn.originalAudioUrl);
                          if (url) {
                            await translationAudio.play(url);
                          } else {
                            Alert.alert('Playback Failed', 'No source audio available.');
                          }
                        }}
                      >
                        <Ionicons name="play-outline" size={14} color="#1A1A1C" style={{ marginRight: 4 }} />
                        <Text style={styles.actionTxt}>Voice</Text>
                      </Pressable>
                    )}

                    {turn.translatedAudioUrl && (
                      <Pressable 
                        style={styles.actionBtn}
                        onPress={async () => {
                          const url = await resolveHistoryAudio(turn.translatedAudioUrl);
                          if (url) {
                            await translationAudio.play(url);
                          } else {
                            Alert.alert('Playback Failed', 'No translated audio available.');
                          }
                        }}
                      >
                        <Ionicons name="volume-medium-outline" size={14} color="#1A1A1C" style={{ marginRight: 4 }} />
                        <Text style={[styles.actionTxt, { color: '#1A1A1C' }]}>Synthesis</Text>
                      </Pressable>
                    )}

                    <View style={{ flex: 1 }} />

                    <Pressable 
                      style={styles.actionCircle}
                      onPress={async () => {
                        Clipboard.setString(turn.translatedText || turn.text);
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        Alert.alert('Copied', 'Text copied to clipboard.');
                      }}
                    >
                      <Ionicons name="copy-outline" size={16} color="rgba(0, 0, 0, 0.5)" />
                    </Pressable>

                    <Pressable 
                      style={styles.actionCircle}
                      onPress={async () => {
                        try {
                          await Share.share({ 
                            message: turn.translatedText && turn.translatedText !== turn.text
                              ? `${turn.text} => ${turn.translatedText}`
                              : turn.text
                          });
                        } catch (e) {
                          console.error(e);
                        }
                      }}
                    >
                      <Ionicons name="share-social-outline" size={16} color="rgba(0, 0, 0, 0.5)" />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5E5',
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  headerBtn: {
    padding: 8,
  },
  headerTitleWrap: {
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    color: '#1A1A1C',
    fontWeight: '800',
  },
  headerSubtitle: {
    fontSize: 10,
    color: 'rgba(0, 0, 0, 0.45)',
    fontWeight: '600',
    marginTop: 1,
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: layout.pageMargin,
    paddingBottom: 190,
    width: '100%',
    maxWidth: layout.maxContentWidth,
    alignSelf: 'center',
  },
  languageBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 20,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  languageChoice: {
    flex: 1,
    paddingHorizontal: 6,
  },
  languageChoiceLabel: {
    fontSize: 10,
    fontFamily: typography.captionMedium.fontFamily,
    fontWeight: '800',
    color: colors.textMuted,
    marginBottom: 4,
  },
  languageChoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  langTag: {
    fontSize: 19,
    fontFamily: typography.heading3.fontFamily,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  swapButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f3f4f6',
  },
  converseHero: {
    minHeight: 178,
    borderRadius: 24,
    backgroundColor: colors.primary,
    padding: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xl,
    overflow: 'hidden',
  },
  pressed: {
    transform: [{ scale: 0.99 }],
    backgroundColor: colors.primaryPressed,
  },
  heroCopy: {
    flex: 1,
    paddingRight: spacing.md,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: spacing.md,
  },
  heroBadgeText: {
    ...typography.micro,
    color: 'rgba(255,255,255,0.68)',
  },
  heroTitle: {
    ...typography.heading1,
    color: colors.textInverse,
    marginBottom: spacing.xs,
  },
  heroSubtitle: {
    ...typography.bodySmall,
    color: 'rgba(255,255,255,0.72)',
    maxWidth: 260,
  },
  heroMicOrb: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroMicOrbActive: {
    transform: [{ scale: 1.04 }],
  },
  resultGroup: {
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  homeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderBottomWidth: 3,
    borderBottomColor: '#D4D4D8',
  },
  homeCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  homeCardTitleWrap: {
    flex: 1,
  },
  homeCardTitle: {
    ...typography.label,
    color: colors.textPrimary,
  },
  homeCardMeta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  homeCardText: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    lineHeight: 24,
  },
  smallIconButton: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.backgroundSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickAction: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickActionText: {
    ...typography.label,
    color: colors.textPrimary,
  },
  compactControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.backgroundSoft,
    borderRadius: 18,
    padding: spacing.md,
    marginBottom: spacing.xl,
  },
  visualizerBox: {
    minHeight: 360,
    alignItems: 'stretch',
    backgroundColor: '#000000',
    borderRadius: 24,
    padding: 24,
    marginBottom: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
    borderWidth: 1,
    borderColor: '#000000',
  },
  dictationBoard: {
    flex: 1,
    minHeight: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    padding: spacing.lg,
    marginBottom: spacing.md,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 4,
  },
  boardConfigRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E4E7EC',
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
  },
  boardConfigRowDark: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
    paddingBottom: spacing.sm,
    marginBottom: spacing.sm,
  },
  detectedBadgeDark: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  detectedLabelTxtDark: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  detectedPlaceholderTxtDark: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  toLabelDark: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.62)',
    marginRight: 4,
    fontWeight: '600',
  },
  detectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F4F5',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  detectedLabelTxt: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(0, 0, 0, 0.6)',
  },
  detectedPlaceholderTxt: {
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(0, 0, 0, 0.4)',
  },
  targetLangSelector: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  toLabel: {
    fontSize: 11,
    color: 'rgba(0, 0, 0, 0.4)',
    marginRight: 4,
    fontWeight: '600',
  },
  langSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F4F5',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  langSelectorBtnTxt: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1A1A1C',
  },
  textContainer: {
    flex: 1,
    marginVertical: spacing.xs,
  },
  textScrollContent: {
    flexGrow: 1,
  },
  dualTextContainer: {
    flex: 1,
    gap: 16,
  },
  textBlock: {
    flex: 1,
    backgroundColor: '#FAFAFA',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: spacing.md,
  },
  textBlockDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: spacing.md,
  },
  translationBlock: {
    backgroundColor: '#FFFFFF',
    borderColor: '#D4D4D8',
  },
  textBlockHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  textBlockTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1A1A1C',
  },
  textBlockTitleDark: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  textBlockEyebrow: {
    fontSize: 9,
    fontWeight: '900',
    color: 'rgba(0, 0, 0, 0.35)',
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  textBlockEyebrowDark: {
    fontSize: 9,
    fontWeight: '900',
    color: 'rgba(255, 255, 255, 0.54)',
    marginBottom: 2,
  },
  textBlockActions: {
    flexDirection: 'row',
    gap: 8,
  },
  blockActionCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  dictatedText: {
    fontSize: 20,
    lineHeight: 30,
    color: '#1A1A1C',
    fontWeight: '600',
  },
  dictatedTextDark: {
    fontSize: 20,
    lineHeight: 30,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  divider: {
    height: 0,
    marginVertical: -2,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xl,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: '#1A1A1C',
    marginBottom: 8,
  },
  emptyTitleDark: {
    fontSize: 22,
    fontWeight: '900',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  placeholderText: {
    fontSize: 16,
    lineHeight: 24,
    color: 'rgba(0, 0, 0, 0.48)',
    fontWeight: '500',
    textAlign: 'center',
    maxWidth: 520,
  },
  placeholderTextDark: {
    fontSize: 16,
    lineHeight: 24,
    color: 'rgba(255, 255, 255, 0.64)',
    fontWeight: '500',
    textAlign: 'center',
    maxWidth: 520,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
  },
  loadingText: {
    fontSize: 13,
    color: '#1A1A1C',
    fontWeight: '700',
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.md,
    backgroundColor: '#F4F4F5',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  loadingPillDark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.md,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  loadingTextDark: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  boardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#E4E7EC',
    paddingTop: spacing.md,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  boardActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    borderRadius: 14,
    paddingVertical: 13,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  boardActionTxt: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1A1A1C',
    marginLeft: 6,
  },
  tapToPlayText: {
    fontSize: 12,
    color: '#1A1A1C',
    fontWeight: '600',
    marginTop: 8,
  },
  micControlCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    padding: spacing.lg,
    paddingVertical: 22,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 22,
    elevation: 4,
  },
  micSettings: {
    flex: 1.2,
    justifyContent: 'center',
    gap: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E5E5E5',
  },
  toggleLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  toggleLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(0, 0, 0, 0.7)',
  },
  micOrbContainer: {
    flex: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerWrapper: {
    position: 'absolute',
    top: -24,
    backgroundColor: 'rgba(239, 83, 80, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  timerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EF5350',
    letterSpacing: 0.5,
  },
  micOrb: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#FF4F57',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#EF5350',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.5,
    shadowRadius: 18,
    elevation: 8,
    marginBottom: spacing.xs,
  },
  micOrbRecording: {
    backgroundColor: '#E53935',
    transform: [{ scale: 1.1 }],
    shadowRadius: 16,
  },
  micOrbProcessing: {
    backgroundColor: '#1A1A1C',
    shadowColor: '#000000',
  },
  micStatusLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: 'rgba(0, 0, 0, 0.4)',
    letterSpacing: 1,
    marginTop: 2,
  },
  infoCol: {
    flex: 0.8,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  speedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F4F4F5',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  speedPillText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#1A1A1C',
  },
  inlineHistorySection: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  inlineHistoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  inlineHistoryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1A1A1C',
  },
  inlineHistoryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  inlineHistoryButtonText: {
    fontSize: 12,
    color: '#1A1A1C',
    fontWeight: '700',
  },
  inlineEmptyHistory: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E4E7EC',
    padding: spacing.md,
  },
  recentGroup: {
    backgroundColor: colors.backgroundSoft,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
  },
  recentRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
  },
  recentDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderStrong,
  },
  recentIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentCopy: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  recentTitle: {
    ...typography.label,
    color: colors.textPrimary,
  },
  recentMeta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: spacing.md,
    maxHeight: '75%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E4E7EC',
    paddingBottom: spacing.md,
    marginBottom: spacing.md,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1A1A1C',
  },
  modalCloseBtn: {
    padding: 4,
  },
  languagesList: {
    marginBottom: spacing.xl,
  },
  languageItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E4E7EC',
  },
  languageItemText: {
    fontSize: 15,
    color: '#1A1A1C',
    fontWeight: '600',
  },
  languageItemNative: {
    fontSize: 13,
    color: 'rgba(0, 0, 0, 0.4)',
  },
  historyContainer: {
    flex: 1,
    backgroundColor: '#F8F9FA',
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: '#ECEEF1',
    backgroundColor: '#FFFFFF',
  },
  historyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1A1A1C',
  },
  closeBtn: {
    padding: 6,
  },
  emptyHistory: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  emptyHistoryTxt: {
    fontSize: 15,
    color: 'rgba(0, 0, 0, 0.4)',
    textAlign: 'center',
    marginTop: spacing.md,
  },
  historyList: {
    padding: spacing.md,
    gap: spacing.md,
  },
  historyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: spacing.lg,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
    elevation: 3,
  },
  historyCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  langPill: {
    backgroundColor: '#F4F4F5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  langPillTxt: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1A1A1C',
    textTransform: 'uppercase',
  },
  historyTime: {
    fontSize: 11,
    color: 'rgba(0, 0, 0, 0.4)',
  },
  historyTextContainer: {
    marginBottom: spacing.md,
    gap: 8,
  },
  historyTextOriginal: {
    fontSize: 15,
    lineHeight: 22,
    color: 'rgba(0, 0, 0, 0.6)',
    fontWeight: '400',
  },
  historyTextTranslated: {
    fontSize: 16,
    lineHeight: 24,
    color: '#1A1A1C',
    fontWeight: '500',
  },
  historyDivider: {
    height: 1,
    backgroundColor: '#E4E7EC',
    marginVertical: 2,
  },
  historyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  actionTxt: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1A1A1C',
  },
  actionCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
  },
});
