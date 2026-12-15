import { useEffect, useState } from 'react';
import { LANGUAGE_OPTIONS, LanguageCode } from '../types';

export const SPEECH_LOCALE_MAP: Record<LanguageCode, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  mr: 'mr-IN',
};

export interface VoiceQueueItem {
  itemId?: string;
  text: string;
}

interface VoiceState {
  supported: boolean;
  loadingId: string | null;
  speakingId: string | null;
  activeItemId: string | null;
  activeLabel: string;
  slowPace: boolean;
  autoRead: boolean;
  prescribedLanguage: LanguageCode;
  lastError: string | null;
}

const STORAGE_LANG_KEY = 'cyberx_prescribed_lang';

function getInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem(STORAGE_LANG_KEY) as LanguageCode | null;
  if (saved && LANGUAGE_OPTIONS.some((l) => l.code === saved)) {
    return saved;
  }
  return 'en';
}

let state: VoiceState = {
  supported: typeof window !== 'undefined' && (typeof Audio !== 'undefined' || 'speechSynthesis' in window),
  loadingId: null,
  speakingId: null,
  activeItemId: null,
  activeLabel: '',
  slowPace: true,
  autoRead: true,
  prescribedLanguage: getInitialLanguage(),
  lastError: null,
};

const listeners = new Set<() => void>();
const ttsAudioCache = new Map<string, string>();
let activeAudioEl: HTMLAudioElement | null = null;
let sessionToken = 0;

function emit() {
  for (const fn of listeners) fn();
}

function setState(patch: Partial<VoiceState>) {
  state = { ...state, ...patch };
  emit();
}

function getCacheKey(text: string, lang: LanguageCode, slowPace: boolean): string {
  return `${lang}:${slowPace ? 'slow' : 'norm'}:${text.trim()}`;
}

async function fetchTtsDataUrl(
  text: string,
  lang: LanguageCode,
  slowPace: boolean,
): Promise<string> {
  const key = getCacheKey(text, lang, slowPace);
  const cached = ttsAudioCache.get(key);
  if (cached) return cached;

  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: text.trim(), language: lang, slowPace }),
  });
  const data = await res.json();
  if (!res.ok || !data?.audioBase64) {
    throw new Error(data?.error || 'Voice synthesis failed.');
  }

  const mime = data.mimeType || 'audio/wav';
  const dataUrl = `data:${mime};base64,${data.audioBase64}`;

  if (ttsAudioCache.size >= 40) {
    const oldest = ttsAudioCache.keys().next().value;
    if (oldest) ttsAudioCache.delete(oldest);
  }
  ttsAudioCache.set(key, dataUrl);
  return dataUrl;
}

function speakBrowserFallback(
  text: string,
  lang: LanguageCode,
  slowPace: boolean,
  onDone: () => void,
) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone();
    return;
  }
  const locale = SPEECH_LOCALE_MAP[lang] || 'en-IN';
  const prefix = locale.split('-')[0].toLowerCase();
  const voices = window.speechSynthesis.getVoices();
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(`${prefix}-`)) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(prefix));

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = matchedVoice?.lang || locale;
  if (matchedVoice) utterance.voice = matchedVoice;
  utterance.rate = slowPace ? 0.84 : 1.0;
  utterance.volume = 1.0;
  utterance.onend = onDone;
  utterance.onerror = onDone;
  window.speechSynthesis.speak(utterance);
}

export function stopVoiceAssistant() {
  sessionToken += 1;
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl.onended = null;
    activeAudioEl.onerror = null;
    activeAudioEl.src = '';
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  setState({ loadingId: null, speakingId: null, activeItemId: null, activeLabel: '' });
}

export function setPrescribedLanguage(lang: LanguageCode) {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_LANG_KEY, lang);
  }
  setState({ prescribedLanguage: lang });
}

export function setVoiceSlowPace(slowPace: boolean) {
  setState({ slowPace });
}

export function setVoiceAutoRead(autoRead: boolean) {
  setState({ autoRead });
}

export function speakQueue(
  queueId: string,
  items: VoiceQueueItem[],
  lang: LanguageCode = state.prescribedLanguage,
  label = 'Reading messages aloud',
): boolean {
  if (typeof window === 'undefined') return false;

  if (state.speakingId === queueId || state.loadingId === queueId) {
    stopVoiceAssistant();
    return false;
  }

  const validItems = items
    .map((item) => ({
      itemId: item.itemId || null,
      text: (item.text || '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((item) => item.text.length >= 2);

  if (validItems.length === 0) return false;

  sessionToken += 1;
  const myToken = sessionToken;

  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl = null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }

  const slow = state.slowPace;
  let idx = 0;

  const playNext = async () => {
    if (myToken !== sessionToken) return;
    if (idx >= validItems.length) {
      setState({ loadingId: null, speakingId: null, activeItemId: null, activeLabel: '' });
      return;
    }

    const currentItem = validItems[idx];
    const nextItem = validItems[idx + 1];
    idx += 1;

    setState({
      loadingId: queueId,
      speakingId: null,
      activeItemId: currentItem.itemId,
      activeLabel: label,
      lastError: null,
    });

    try {
      const audioSrc = await fetchTtsDataUrl(currentItem.text, lang, slow);
      if (myToken !== sessionToken) return;

      // Prefetch next item in background while current item plays
      if (nextItem) {
        fetchTtsDataUrl(nextItem.text, lang, slow).catch(() => {});
      }

      const audio = new Audio(audioSrc);
      audio.volume = 1.0;
      activeAudioEl = audio;

      setState({
        loadingId: null,
        speakingId: queueId,
        activeItemId: currentItem.itemId,
        activeLabel: label,
      });

      audio.onended = () => {
        if (myToken !== sessionToken) return;
        activeAudioEl = null;
        playNext();
      };
      audio.onerror = () => {
        if (myToken !== sessionToken) return;
        activeAudioEl = null;
        playNext();
      };

      await audio.play();
    } catch (err) {
      if (myToken !== sessionToken) return;
      const errMsg = err instanceof Error ? err.message : 'TTS playback error';
      setState({
        loadingId: null,
        speakingId: queueId,
        activeItemId: currentItem.itemId,
        activeLabel: label,
        lastError: errMsg,
      });
      // Offline / fallback to browser speechSynthesis
      speakBrowserFallback(currentItem.text, lang, slow, () => {
        if (myToken !== sessionToken) return;
        playNext();
      });
    }
  };

  void playNext();
  return true;
}

export function speakMessage(
  id: string,
  text: string,
  lang: LanguageCode = state.prescribedLanguage,
  label = 'Reading message aloud',
): boolean {
  return speakQueue(id, [{ itemId: id, text }], lang, label);
}

export function useVoiceAssistant() {
  const [snapshot, setSnapshot] = useState<VoiceState>(state);

  useEffect(() => {
    const sync = () => setSnapshot({ ...state });
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return {
    ...snapshot,
    speak: speakMessage,
    speakQueue,
    stop: stopVoiceAssistant,
    setSlowPace: setVoiceSlowPace,
    setAutoRead: setVoiceAutoRead,
    setPrescribedLanguage,
  };
}
