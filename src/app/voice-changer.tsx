import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Pressable,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus, RecordingPresets, AudioModule } from 'expo-audio';
import { useAppAudioRecorder } from '../utils/audioRecorder';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../constants/colors';
import { spacing, layout, shadows } from '../constants/spacing';
import { typography } from '../constants/typography';
import { supabase } from '../lib/supabase';
import { safeBack } from '../lib/navigation';
import { useAuth } from '../contexts/AuthContext';
import { elevenLabsService } from '../services/elevenLabs';
import { useGlobalPlaybackSpeed } from '../hooks/useGlobalPlaybackSpeed';
import { useTranslationAudioPlayback } from '../hooks/useTranslationAudioPlayback';

interface VoiceOption {
  id: string;
  key: string;
  name: string;
  accent: string;
}

interface LocalAccentTurn {
  id: string;
  voiceId: string;
  voiceName: string;
  accent: string;
  audioUrl: string;
  sourceText: string;
  createdAt: string;
}

const LOCAL_ACCENT_HISTORY_KEY = 'ysnap.accentChanger.localHistory';

const curatedAccentVoices: VoiceOption[] = [
  { id: '21m00Tcm4TlvDq8ikWAM', key: 'curated-rachel-us', name: 'Rachel', accent: 'American clear' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', key: 'curated-george-uk', name: 'George', accent: 'British mature' },
  { id: 'IKne3meq5aSn9XLyUdCD', key: 'curated-charlie-au', name: 'Charlie', accent: 'Australian' },
  { id: 'onwK4e9ZLuTAKqWW03F9', key: 'curated-daniel-uk', name: 'Daniel', accent: 'British narrator' },
  { id: 'XrExE9yKIg1WjnnlVkGX', key: 'curated-matilda-us', name: 'Matilda', accent: 'American warm' },
  { id: 'EXAVITQu4vr4xnSDxMaL', key: 'curated-sarah-us', name: 'Sarah', accent: 'American soft' },
  { id: 'FGY2WhTYpPnrIDTdsKH5', key: 'curated-laura-us', name: 'Laura', accent: 'American bright' },
  { id: 'TX3LPaxmHKxFdv7VOQHJ', key: 'curated-liam-us', name: 'Liam', accent: 'American young' },
  { id: 'XB0fDUnXU5powFXDhCwa', key: 'curated-charlotte-eu', name: 'Charlotte', accent: 'European English' },
  { id: 'Xb7hH8MSUJpSbSDYk0k2', key: 'curated-alice-uk', name: 'Alice', accent: 'British refined' },
  { id: 'cgSgspJ2msm6clMCkdW9', key: 'curated-jessica-us', name: 'Jessica', accent: 'American expressive' },
  { id: 'cjVigY5qzO86Huf0OWal', key: 'curated-eric-us', name: 'Eric', accent: 'American conversational' },
  { id: 'iP95p4xoKVk53GoZ742B', key: 'curated-chris-us', name: 'Chris', accent: 'American confident' },
  { id: 'nPczCjzI2devNBz1zQrb', key: 'curated-brian-us', name: 'Brian', accent: 'American deep' },
  { id: 'pFZP5JQG7iQjIQuC4Bku', key: 'curated-lily-uk', name: 'Lily', accent: 'British gentle' },
  { id: 'pqHfZKP75CvOlQylNhV4', key: 'curated-bill-us', name: 'Bill', accent: 'American classic' },
  { id: 'SAz9YHcvj6GT2YYXdXww', key: 'curated-river-neutral', name: 'River', accent: 'Neutral English' },
  { id: 'ThT5KcBeYPX3keUQqHPh', key: 'curated-dorothy-uk', name: 'Dorothy', accent: 'British bright' },
  { id: 'VR6AewLTigWG4xSOukaG', key: 'curated-arnold-us', name: 'Arnold', accent: 'American strong' },
  { id: 'bVMeCyTHy58xNoL34h3p', key: 'curated-jeremy-us', name: 'Jeremy', accent: 'American natural' },
  { id: 'flq6f7yk4E4fJM5XTYuZ', key: 'curated-michael-us', name: 'Michael', accent: 'American warm male' },
  { id: 'g5CIjZEefAph4nQFvHAz', key: 'curated-ethan-us', name: 'Ethan', accent: 'American crisp' },
  { id: 'jBpfuIE2acCO8z3wKNLl', key: 'curated-gigi-us', name: 'Gigi', accent: 'American upbeat' },
  { id: 'jsCqWAovK2LkecY7zXl4', key: 'curated-freya-us', name: 'Freya', accent: 'American youthful' },
  { id: 'oWAxZDx7w5VEj9dCyTzz', key: 'curated-grace-us', name: 'Grace', accent: 'American calm' },
  { id: 'pMsXgVXv3BLzUgSXRplE', key: 'curated-serena-us', name: 'Serena', accent: 'American studio' },
  { id: 'piTKgcLEGmPE4e6mEKli', key: 'curated-nicole-us', name: 'Nicole', accent: 'American narrator' },
  { id: 't0jbNlBVZ17f02VDIeMI', key: 'curated-jessie-us', name: 'Jessie', accent: 'American character' },
  { id: 'yoZ06aMxZJJ28mfd3POQ', key: 'curated-sam-us', name: 'Sam', accent: 'American casual' },
];

const createLocalId = () => globalThis.crypto?.randomUUID?.() || `accent-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const readLocalAccentHistory = async (): Promise<LocalAccentTurn[]> => {
  try {
    const raw = Platform.OS === 'web'
      ? window.localStorage.getItem(LOCAL_ACCENT_HISTORY_KEY)
      : await SecureStore.getItemAsync(LOCAL_ACCENT_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item?.audioUrl).slice(0, 30) : [];
  } catch {
    return [];
  }
};

const writeLocalAccentHistory = async (items: LocalAccentTurn[]) => {
  const payload = JSON.stringify(items.slice(0, 30));
  if (Platform.OS === 'web') {
    window.localStorage.setItem(LOCAL_ACCENT_HISTORY_KEY, payload);
    return;
  }
  await SecureStore.setItemAsync(LOCAL_ACCENT_HISTORY_KEY, payload);
};

const openAccentAudioDb = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('ysnap-accent-audio', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('audio');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

const saveWebAudioBlob = async (blob: Blob) => {
  const id = createLocalId();
  const db = await openAccentAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    tx.objectStore('audio').put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return `indexeddb://${id}`;
};

const resolveWebAudioBlob = async (audioUrl: string): Promise<Blob | null> => {
  if (!audioUrl.startsWith('indexeddb://')) return null;
  const id = audioUrl.replace('indexeddb://', '');
  const db = await openAccentAudioDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction('audio', 'readonly');
    const request = tx.objectStore('audio').get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return blob;
};

const deleteWebAudioBlob = async (audioUrl: string) => {
  if (!audioUrl.startsWith('indexeddb://')) return;
  const id = audioUrl.replace('indexeddb://', '');
  const db = await openAccentAudioDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('audio', 'readwrite');
    tx.objectStore('audio').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export default function VoiceChangerScreen() {
  const router = useRouter();
  const { user } = useAuth();

  // Selected Target Voice
  const [selectedVoiceId, setSelectedVoiceId] = useState('CwhRBWXzGAHq8TQ4Fs17');

  // Flow status: 'idle' | 'recording' | 'processing' | 'ready'
  const [flowState, setFlowState] = useState<'idle' | 'recording' | 'processing' | 'ready'>('idle');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [processingSeconds, setProcessingSeconds] = useState(0);
  const [recordedUri, setRecordedUri] = useState<string | null>(null);
  
  // Real voice changer response details
  const [outputAudioUrl, setOutputAudioUrl] = useState<string | null>(null);
  const [sourceTranscript, setSourceTranscript] = useState('');
  const [isRealConnected, setIsRealConnected] = useState(false);
  const [localHistory, setLocalHistory] = useState<LocalAccentTurn[]>([]);

  // Playback Output state
  const [isPlayingOutput, setIsPlayingOutput] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);

  // Volume animation
  const [volumeBar, setVolumeBar] = useState<number[]>([10, 10, 10, 10, 10]);

  // Timers refs
  const recordIntervalRef = useRef<any>(null);
  const volumeIntervalRef = useRef<any>(null);
  const processingStartedAtRef = useRef<number | null>(null);

  // Expo Audio SDK 57 recorder & player hooks
  const recorder = useAppAudioRecorder();
  const player = useAudioPlayer(outputAudioUrl || '');
  const status = useAudioPlayerStatus(player);
  const playbackSpeed = useGlobalPlaybackSpeed();
  const streamingPlayback = useTranslationAudioPlayback();

  // Fetch cloned voice profiles
  const { data: clonedVoices = [] } = useQuery<any[]>({
    queryKey: ['clonedVoices', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('voice_profiles')
        .select('*')
        .eq('user_id', user.id);
      return (data || []) as any[];
    },
    enabled: !!user?.id,
  });

  const { data: systemVoices = [] } = useQuery({
    queryKey: ['elevenLabsVoices'],
    queryFn: () => elevenLabsService.fetchVoices(),
    enabled: !!user?.id,
  });

  const voiceOptions: VoiceOption[] = [
    ...systemVoices.slice(0, 40).map((voice, index) => ({
      id: voice.voice_id,
      key: `system-${voice.voice_id || voice.name || index}-${index}`,
      name: voice.name,
      accent: voice.labels?.accent || voice.category || 'System',
    })),
    ...clonedVoices.map((cv, index) => ({
      id: cv.id,
      key: `cloned-${cv.id || cv.provider_voice_id || cv.display_name || index}-${index}`,
      name: cv.display_name,
      accent: cv.accent_info || 'Cloned'
    })),
    ...curatedAccentVoices,
  ].filter((voice, index, all) => all.findIndex((item) => item.id === voice.id) === index);

  useEffect(() => {
    void loadLocalHistory();
    return () => {
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    player.playbackRate = playbackSpeed;
  }, [player, playbackSpeed]);

  useEffect(() => {
    const isFinished = status.duration > 0 
      ? status.currentTime >= status.duration - 0.2 
      : false;
    if (status.duration > 0) {
      setPlayProgress(Math.min(100, Math.round((status.currentTime / status.duration) * 100)));
    }
    if (isPlayingOutput && !status.playing && (isFinished || isNaN(status.duration) || status.duration === 0)) {
      setIsPlayingOutput(false);
      setPlayProgress(isFinished ? 100 : 0);
    }
  }, [status.playing, status.currentTime, status.duration]);

  const loadLocalHistory = async () => {
    setLocalHistory(await readLocalAccentHistory());
  };

  const persistLocalTurn = async (turn: LocalAccentTurn) => {
    setLocalHistory((prev) => {
      const next = [turn, ...prev.filter((item) => item.id !== turn.id)].slice(0, 30);
      void writeLocalAccentHistory(next);
      return next;
    });
  };

  const removeLocalTurn = async (id: string) => {
    const match = localHistory.find((item) => item.id === id);
    if (Platform.OS === 'web' && match) {
      void deleteWebAudioBlob(match.audioUrl);
    }
    setLocalHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      void writeLocalAccentHistory(next);
      return next;
    });
  };

  const handleToggleRecord = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (!user) {
      Alert.alert(
        'Sign In Required',
        'Sign in to use live voice changer.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In', onPress: () => router.replace('/(auth)/sign-in') }
        ]
      );
      return;
    }

    if (isRecording) {
      // Stop
      setIsRecording(false);
      if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
      if (volumeIntervalRef.current) clearInterval(volumeIntervalRef.current);
      setVolumeBar([10, 10, 10, 10, 10]);
      const completedUri = await recorder.stop();
      setRecordedUri(completedUri || recorder.uri);
      setFlowState('idle');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      // Start
      if (Platform.OS !== 'web') {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Microphone Access', 'Microphone permissions are required for voice changer.');
          return;
        }
      }

      setIsRecording(true);
      setFlowState('recording');
      setRecordingSeconds(0);
      setRecordedUri(null);
      setOutputAudioUrl(null);
      setIsRealConnected(false);

      await recorder.record();

      recordIntervalRef.current = setInterval(async () => {
        setRecordingSeconds(prev => {
          if (prev >= 29) {
            // Auto stop at 30s
            handleStopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);

      volumeIntervalRef.current = setInterval(() => {
        setVolumeBar(Array.from({ length: 5 }, () => Math.floor(Math.random() * 45) + 10));
      }, 100);
    }
  };

  const handleStopRecording = async () => {
    setIsRecording(false);
    if (recordIntervalRef.current) clearInterval(recordIntervalRef.current);
    if (volumeIntervalRef.current) clearInterval(volumeIntervalRef.current);
    setVolumeBar([10, 10, 10, 10, 10]);
    const completedUri = await recorder.stop();
    setRecordedUri(completedUri || recorder.uri);
    setFlowState('idle');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleConvertVoice = async () => {
    if (!recordedUri) return;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setFlowState('processing');
    setProcessingSeconds(0);
    processingStartedAtRef.current = Date.now();
    setIsRealConnected(false);

    try {
      let targetVoiceId = selectedVoiceId;
      const matchingCloned = clonedVoices.find(cv => cv.id === selectedVoiceId);
      if (matchingCloned?.provider_voice_id) {
        targetVoiceId = matchingCloned.provider_voice_id;
      }

      console.log('Morphing audio with target voice ID:', targetVoiceId);

      if (Platform.OS === 'web') {
        try {
          const responsePromise = elevenLabsService.changeVoiceStream(recordedUri, targetVoiceId);
          const playbackPromise = streamingPlayback.playStreamingResponse(responsePromise.then(response => response.clone()));
          const response = await responsePromise;
          const elapsed = processingStartedAtRef.current
            ? Math.max(1, Math.round((Date.now() - processingStartedAtRef.current) / 1000))
            : processingSeconds;
          setSourceTranscript(`Voice conversion started in ${elapsed}s`);
          setIsRealConnected(true);
          setFlowState('ready');
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          void playbackPromise;

          const blob = await response.blob();
          const localUrl = URL.createObjectURL(blob);
          const storedAudioUrl = await saveWebAudioBlob(blob);
          setOutputAudioUrl(localUrl);
          await persistLocalTurn({
            id: createLocalId(),
            voiceId: targetVoiceId,
            voiceName: selectedVoiceName,
            accent: voiceOptions.find((voice) => voice.id === selectedVoiceId)?.accent || 'Accent',
            audioUrl: storedAudioUrl,
            sourceText: `Voice conversion started in ${elapsed}s`,
            createdAt: new Date().toISOString(),
          });
          return;
        } catch (streamErr) {
          console.warn('Streaming voice change failed; retrying with buffered conversion:', streamErr);
          await streamingPlayback.reset();
        }
      }

      const res = await elevenLabsService.changeVoice(recordedUri, targetVoiceId, true);
      if (!res?.url) throw new Error('Voice changer failed: no output url');
      const elapsed = processingStartedAtRef.current
        ? Math.max(1, Math.round((Date.now() - processingStartedAtRef.current) / 1000))
        : processingSeconds;
      setOutputAudioUrl(res.url);
      setSourceTranscript(`${res.sourceText || 'Voice conversion completed'} in ${elapsed}s`);
      setIsRealConnected(true);
      setFlowState('ready');
      let historyAudioUrl = res.url;
      if (Platform.OS === 'web') {
        try {
          const audioBlob = await fetch(res.url).then((response) => response.blob());
          historyAudioUrl = await saveWebAudioBlob(audioBlob);
        } catch (storageErr) {
          console.warn('Could not copy accent audio into local IndexedDB:', storageErr);
        }
      }
      await persistLocalTurn({
        id: createLocalId(),
        voiceId: targetVoiceId,
        voiceName: selectedVoiceName,
        accent: voiceOptions.find((voice) => voice.id === selectedVoiceId)?.accent || 'Accent',
        audioUrl: historyAudioUrl,
        sourceText: `${res.sourceText || 'Voice conversion completed'} in ${elapsed}s`,
        createdAt: new Date().toISOString(),
      });
      if (Platform.OS === 'web') {
        void streamingPlayback.play(res.url);
      } else {
        player.replace({ uri: res.url });
        player.playbackRate = playbackSpeed;
        player.play();
      }
      setIsPlayingOutput(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      console.warn('Voice changer failed:', err);
      const message = String(err?.message || '');
      const friendlyMessage = /tls handshake|eof|network|connection/i.test(message)
        ? 'The voice provider connection dropped. Please tap convert again.'
        : message || 'Error occurred while calling Edge Function.';
      Alert.alert('Voice Changer Failed', friendlyMessage);
      setFlowState('idle');
    }
  };

  useEffect(() => {
    if (flowState !== 'processing') return;
    const interval = setInterval(() => setProcessingSeconds((value) => value + 1), 1000);
    return () => clearInterval(interval);
  }, [flowState]);

  const handlePlayOutput = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (isPlayingOutput) {
      player.pause();
      streamingPlayback.pause();
      setIsPlayingOutput(false);
    } else {
      if (Platform.OS === 'web' && !outputAudioUrl && streamingPlayback.sourceUrl) {
        void streamingPlayback.play();
        setIsPlayingOutput(true);
        return;
      }
      if (outputAudioUrl) {
        if (Platform.OS === 'web') {
          void streamingPlayback.play(outputAudioUrl);
        } else {
          player.replace({ uri: outputAudioUrl });
          player.playbackRate = playbackSpeed;
          player.play();
        }
        setIsPlayingOutput(true);
      }
    }
  };

  const handleReset = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setFlowState('idle');
    setRecordedUri(null);
    setOutputAudioUrl(null);
    setSourceTranscript('');
    setIsRealConnected(false);
    player.pause();
    void streamingPlayback.reset();
    setIsPlayingOutput(false);
  };

  const handleDownloadOutput = async () => {
    if (!outputAudioUrl) return;
    await downloadAudioUrl(outputAudioUrl, `ysnap-accent-${Date.now()}.mp3`);
  };

  const downloadAudioUrl = async (audioUrl: string, filename: string) => {
    try {
      if (Platform.OS === 'web') {
        const storedBlob = await resolveWebAudioBlob(audioUrl);
        const downloadUrl = storedBlob ? URL.createObjectURL(storedBlob) : audioUrl;
        const anchor = document.createElement('a');
        anchor.href = downloadUrl;
        anchor.download = filename;
        anchor.rel = 'noopener';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        if (storedBlob) URL.revokeObjectURL(downloadUrl);
      } else {
        const destination = `${FileSystem.cacheDirectory}${filename}`;
        const downloaded = await FileSystem.downloadAsync(audioUrl, destination);
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(downloaded.uri, { mimeType: 'audio/mpeg', dialogTitle: 'Save transformed voice' });
        } else {
          Alert.alert('Saved', `Audio saved to ${downloaded.uri}`);
        }
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (error) {
      Alert.alert('Download Failed', error instanceof Error ? error.message : 'Could not save the transformed audio.');
    }
  };

  const playHistoryTurn = async (turn: LocalAccentTurn) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    let playableUrl = turn.audioUrl;
    if (Platform.OS === 'web') {
      const storedBlob = await resolveWebAudioBlob(turn.audioUrl);
      if (storedBlob) playableUrl = URL.createObjectURL(storedBlob);
    }
    setOutputAudioUrl(playableUrl);
    setSourceTranscript(turn.sourceText);
    setSelectedVoiceId(turn.voiceId);
    setFlowState('ready');
    if (Platform.OS === 'web') {
      await streamingPlayback.play(playableUrl);
    } else {
      player.replace({ uri: playableUrl });
      player.playbackRate = playbackSpeed;
      player.play();
    }
    setIsPlayingOutput(true);
  };

  const selectedVoiceName = voiceOptions.find(v => v.id === selectedVoiceId)?.name || 'Selected voice';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => safeBack(router)}>
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Speech Voice Changer</Text>
        <View style={styles.spacerBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        {/* Intro description */}
        <View style={styles.introCard}>
          <Text style={styles.introTitle}>Speech-to-Speech conversion</Text>
          <Text style={styles.introText}>
            Record a short voice clip, select a target voice below, and our AI models will re-synthesize your words retaining your pacing and tone, but utilizing the selected voice's physical vocal print.
          </Text>
        </View>



        {/* 1. Voice Selector */}
        {flowState !== 'processing' && flowState !== 'ready' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>SELECT TARGET VOICE MODEL</Text>
            <View style={styles.pickerGrid}>
              {voiceOptions.map(voice => {
                const active = selectedVoiceId === voice.id;
                return (
                  <Pressable
                    key={voice.key}
                    style={[styles.pickerBtn, active && styles.pickerBtnActive]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setSelectedVoiceId(voice.id);
                    }}
                  >
                    <Ionicons 
                      name={active ? "checkmark-circle" : "ellipse-outline"} 
                      size={18} 
                      color={active ? colors.textInverse : colors.textMuted} 
                      style={{ marginBottom: 6 }}
                    />
                    <Text style={[styles.pickerBtnName, active && styles.pickerBtnNameActive]}>
                      {voice.name}
                    </Text>
                    <Text style={[styles.pickerBtnAccent, active && styles.pickerBtnAccentActive]}>
                      {voice.accent}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* 2. Recording panel */}
        {flowState === 'idle' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>RECORD YOUR SPEECH INPUT</Text>
            <View style={styles.recordCard}>
              <Text style={styles.recordText}>
                {recordedUri ? 'Audio recorded successfully! Ready to transform.' : 'Press below to record up to 30 seconds in any supported speech-to-speech language.'}
              </Text>
              
              {recordedUri && (
                <Pressable 
                  style={({ pressed }) => [styles.actionBtnPrimary, pressed && styles.buttonPressed, { backgroundColor: colors.accentPurple }]}
                  onPress={handleConvertVoice}
                >
                  <Text style={styles.actionBtnText}>Convert Voice Print</Text>
                  <Ionicons name="sparkles" size={16} color={colors.textInverse} style={{ marginLeft: 6 }} />
                </Pressable>
              )}

              <Pressable
                style={[styles.micBtn, isRecording && styles.micBtnActive]}
                onPress={handleToggleRecord}
              >
                <Ionicons name={isRecording ? 'stop' : 'mic'} size={32} color={colors.textInverse} />
              </Pressable>
            </View>
          </View>
        )}

        {/* Recording active state */}
        {flowState === 'recording' && (
          <View style={styles.section}>
            <View style={styles.recordCard}>
              <Text style={styles.recordActiveText}>LISTENING AND CAPTURING: {recordingSeconds}s</Text>
              <View style={styles.waveRow}>
                {volumeBar.map((vol, i) => (
                  <View key={i} style={[styles.waveBar, { height: vol, backgroundColor: colors.error }]} />
                ))}
              </View>
              <Pressable style={[styles.micBtn, styles.micBtnActive]} onPress={handleToggleRecord}>
                <Ionicons name="stop" size={32} color={colors.textInverse} />
              </Pressable>
            </View>
          </View>
        )}

        {/* 3. Processing pipeline */}
        {flowState === 'processing' && (
          <View style={styles.processingCard}>
            <ActivityIndicator size="large" color={colors.primary} style={{ marginBottom: 16 }} />
            <Text style={styles.processingTitle}>Re-synthesizing vocal prints...</Text>
            <Text style={styles.processingSub}>Passing source acoustics through our neural converter to output voice model '{selectedVoiceName}'. {processingSeconds}s elapsed.</Text>
          </View>
        )}

        {/* 4. Output speech result player */}
        {flowState === 'ready' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>TRANSFORMED VOCAL OUTPUT</Text>
            <View style={styles.outputCard}>
              <View style={styles.outputHeader}>
                <View style={styles.avatarMini}>
                  <Ionicons name="volume-high" size={20} color={colors.textInverse} />
                </View>
                <View style={styles.outputMeta}>
                  <Text style={styles.outputName}>Converted to {selectedVoiceName}</Text>
                  <Text style={styles.outputDesc}>Speech-to-Speech replication completed</Text>
                </View>
              </View>

              <View style={styles.audioPlayerBox}>
                <Pressable 
                  style={[styles.playBtn, isPlayingOutput && styles.playBtnActive]}
                  onPress={handlePlayOutput}
                >
                  <Ionicons 
                    name={isPlayingOutput ? 'stop' : 'play'} 
                    size={22} 
                    color={isPlayingOutput ? colors.textInverse : colors.primary} 
                  />
                </Pressable>
                
                <View style={styles.progressTimelineBg}>
                  <View style={[styles.progressTimelineFill, { width: `${playProgress}%` }]} />
                </View>
                <Text style={styles.playPercentText}>{playProgress}%</Text>
              </View>

              <View style={styles.transcriptLogCard}>
                <Text style={styles.logLabel}>ORIGINAL SPEECH LOG</Text>
                <Text style={styles.logText}>{sourceTranscript}</Text>
              </View>

              <View style={styles.btnRow}>
                <Pressable style={styles.outlineActionBtn} onPress={handleDownloadOutput}>
                  <Ionicons name="download-outline" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={styles.outlineActionBtnText}>Download</Text>
                </Pressable>
                <Pressable style={styles.outlineActionBtn} onPress={handleReset}>
                  <Ionicons name="refresh" size={16} color={colors.primary} style={{ marginRight: 6 }} />
                  <Text style={styles.outlineActionBtnText}>Try another</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}

        <View style={styles.section}>
          <View style={styles.historyHeader}>
            <Text style={styles.sectionTitle}>LOCAL ACCENT HISTORY</Text>
            <Text style={styles.historyCount}>{localHistory.length} saved</Text>
          </View>
          {localHistory.length === 0 ? (
            <View style={styles.emptyHistoryCard}>
              <Ionicons name="phone-portrait-outline" size={20} color={colors.textMuted} />
              <Text style={styles.emptyHistoryText}>Converted accents will stay on this device for replay and download.</Text>
            </View>
          ) : (
            localHistory.map((turn) => (
              <View key={turn.id} style={styles.historyCard}>
                <View style={styles.historyMeta}>
                  <View style={styles.historyIcon}>
                    <Ionicons name="volume-medium-outline" size={16} color={colors.textInverse} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.historyTitle}>{turn.voiceName}</Text>
                    <Text style={styles.historySubtitle}>
                      {turn.accent} • {new Date(turn.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </Text>
                  </View>
                </View>
                <Text style={styles.historyNote}>{turn.sourceText}</Text>
                <View style={styles.historyActions}>
                  <Pressable style={styles.historyActionBtn} onPress={() => void playHistoryTurn(turn)}>
                    <Ionicons name="play-outline" size={15} color={colors.primary} />
                    <Text style={styles.historyActionText}>Play</Text>
                  </Pressable>
                  <Pressable
                    style={styles.historyActionBtn}
                    onPress={() => void downloadAudioUrl(turn.audioUrl, `ysnap-accent-${turn.voiceName}-${Date.now()}.mp3`)}
                  >
                    <Ionicons name="download-outline" size={15} color={colors.primary} />
                    <Text style={styles.historyActionText}>Download</Text>
                  </Pressable>
                  <Pressable style={styles.historyDeleteBtn} onPress={() => void removeLocalTurn(turn.id)}>
                    <Ionicons name="trash-outline" size={15} color={colors.error} />
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

      </ScrollView>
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
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: layout.touchTarget,
    height: layout.touchTarget,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  headerTitle: {
    ...typography.heading3,
    color: colors.textPrimary,
  },
  spacerBtn: {
    width: layout.touchTarget,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 40,
  },
  introCard: {
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  introTitle: {
    ...typography.bodySemibold,
    color: colors.textPrimary,
    marginBottom: 4,
  },
  introText: {
    ...typography.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: typography.captionMedium.fontFamily,
    fontWeight: typography.captionMedium.fontWeight,
    color: colors.accentPurple,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  pickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  pickerBtn: {
    width: '48%',
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    alignItems: 'center',
    ...shadows.sm,
  },
  pickerBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  pickerBtnName: {
    ...typography.bodyMedium,
    color: colors.textPrimary,
  },
  pickerBtnNameActive: {
    color: colors.textInverse,
  },
  pickerBtnAccent: {
    ...typography.small,
    color: colors.textMuted,
    marginTop: 2,
  },
  pickerBtnAccentActive: {
    color: colors.textSubtle,
  },
  recordCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    ...shadows.sm,
  },
  recordText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  recordActiveText: {
    ...typography.bodySemibold,
    color: colors.error,
    textAlign: 'center',
    marginBottom: 16,
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 20,
    marginBottom: 20,
    ...shadows.md,
  },
  actionBtnText: {
    ...typography.buttonSmall,
    color: colors.textInverse,
  },
  buttonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
  micBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.md,
  },
  micBtnActive: {
    backgroundColor: colors.error,
    transform: [{ scale: 1.1 }],
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    marginBottom: 20,
  },
  waveBar: {
    width: 6,
    marginHorizontal: 3,
    borderRadius: 3,
  },
  processingCard: {
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  processingTitle: {
    ...typography.bodySemibold,
    color: colors.textPrimary,
    marginBottom: 6,
  },
  processingSub: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 16,
  },
  outputCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    padding: 16,
    ...shadows.sm,
  },
  outputHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarMini: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.accentPurple,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  outputMeta: {
    flex: 1,
  },
  outputName: {
    ...typography.bodySemibold,
    color: colors.textPrimary,
  },
  outputDesc: {
    ...typography.caption,
    color: colors.textMuted,
  },
  audioPlayerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 10,
    marginBottom: 16,
  },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginRight: 12,
    ...shadows.sm,
  },
  playBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  progressTimelineBg: {
    flex: 1,
    height: 6,
    backgroundColor: colors.backgroundMuted,
    borderRadius: 3,
    marginRight: 10,
    overflow: 'hidden',
  },
  progressTimelineFill: {
    height: '100%',
    backgroundColor: colors.accentPurple,
    borderRadius: 3,
  },
  playPercentText: {
    ...typography.smallMedium,
    color: colors.textSecondary,
    width: 32,
    textAlign: 'right',
  },
  transcriptLogCard: {
    backgroundColor: colors.backgroundSoft,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  logLabel: {
    ...typography.smallMedium,
    fontSize: 9,
    color: colors.textSubtle,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  logText: {
    ...typography.body,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  btnRow: {
    flexDirection: 'row',
  },
  outlineActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  outlineActionBtnText: {
    ...typography.buttonSmall,
    color: colors.primary,
  },
  historyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  historyCount: {
    ...typography.smallMedium,
    color: colors.textMuted,
    marginBottom: 12,
  },
  emptyHistoryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surfaceSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
  },
  emptyHistoryText: {
    ...typography.caption,
    color: colors.textMuted,
    flex: 1,
    lineHeight: 18,
  },
  historyCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    ...shadows.sm,
  },
  historyMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  historyIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  historyTitle: {
    ...typography.bodySemibold,
    color: colors.textPrimary,
  },
  historySubtitle: {
    ...typography.small,
    color: colors.textMuted,
    marginTop: 2,
  },
  historyNote: {
    ...typography.caption,
    color: colors.textSecondary,
    marginBottom: 12,
  },
  historyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  historyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  historyActionText: {
    ...typography.smallMedium,
    color: colors.primary,
  },
  historyDeleteBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
    backgroundColor: 'rgba(239, 83, 80, 0.1)',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundSoft,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
    marginBottom: 20,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  statusPillText: {
    ...typography.caption,
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
    letterSpacing: 0.5,
  },
});
