import { DatabaseDialog } from "./components/DatabaseDialog";
import { database, translationEvent, type Profile, type TranslationEvent } from "./services/learning";
import { useRef, useState, useEffect } from "react";
import { ArrowRightLeft, BookOpenText, CircleCheck, Languages, Loader2, SearchCheck } from "lucide-react";
import type {
  AnalysisMode,
  CheckResponse,
  FollowUpContext,
  Language,
  LanguageDirection,
  LanguagePair,
  TextRevision,
  WritingStyle,
} from "./types";
import { languageName } from "./languages";
import { checkText, transcribeAudio, translateText } from "./services/api";
import { TextEditor } from "./components/TextEditor";
import { Toolbar } from "./components/Toolbar";
import { SuggestionPanel } from "./components/SuggestionPanel";
import { LanguagePairSwitch } from "./components/LanguagePairSwitch";
import { useModelSettings } from "./hooks/useModelSettings";

const starterText =
  "Das ist ein sehr sehr wichtiger Text, der eigentlich zeigen soll, wie gut dieser Schreibassistent funktioniert. Im Vorraus prüft er Standart-Fehler und macht Vorschläge.";

const INITIAL_SPLIT = 0.58;
const MIN_SPLIT = 0.48;
const MAX_SPLIT = 0.7;
const MIN_AUDIBLE_RMS = 0.008;

function languagesFor(direction: LanguageDirection): { source: Language; target: Language } {
  const [source, target] = direction.split("-") as [Language, Language];
  return { source, target };
}

function otherLanguage(language: Language): Language {
  return language === "DE" ? "EN" : "DE";
}

function pairFor(source: Language, target: Language): LanguagePair {
  return `${source}-${target}` as LanguagePair;
}

function getStoredAutoTranslate(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const stored = localStorage.getItem("autoTranslate");
    return stored === null ? true : stored === "true";
  } catch {
    return true;
  }
}

const AUDIO_FORMATS = [
  { mimeType: "audio/webm;codecs=opus", extension: "webm" },
  { mimeType: "audio/webm", extension: "webm" },
  { mimeType: "audio/mp4", extension: "mp4" },
  { mimeType: "audio/ogg;codecs=opus", extension: "ogg" },
] as const;

function getRecordingFormat(): { mimeType?: string; extension: string } {
  if (typeof MediaRecorder.isTypeSupported !== "function") {
    return { extension: "webm" };
  }

  return AUDIO_FORMATS.find(({ mimeType }) => MediaRecorder.isTypeSupported(mimeType)) ?? { extension: "webm" };
}

function getAudioExtension(mimeType: string, fallback: string): string {
  const normalized = mimeType.split(";", 1)[0].toLowerCase();
  const match = AUDIO_FORMATS.find(({ mimeType: candidate }) => candidate.split(";", 1)[0] === normalized);
  return match?.extension ?? fallback;
}

function getMicrophoneErrorMessage(caught: unknown): string {
  if (caught instanceof DOMException) {
    if (caught.name === "NotAllowedError" || caught.name === "SecurityError") {
      return "Mikrofonzugriff blockiert. Erlaube den Zugriff in den Browser-Einstellungen und versuche es erneut.";
    }
    if (caught.name === "NotFoundError") {
      return "Kein Mikrofon gefunden. Prüfe, ob ein Aufnahmegerät angeschlossen und aktiviert ist.";
    }
    if (caught.name === "NotReadableError") {
      return "Das Mikrofon wird bereits verwendet oder ist für den Browser nicht verfügbar.";
    }
  }

  return caught instanceof Error ? caught.message : "Mikrofon nicht verfügbar";
}

function getStoredSplit(): number {
  if (typeof window === "undefined") return INITIAL_SPLIT;
  try {
    const stored = localStorage.getItem("splitRatio");
    if (stored) {
      const parsed = parseFloat(stored);
      if (!Number.isNaN(parsed) && parsed >= MIN_SPLIT && parsed <= MAX_SPLIT) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return INITIAL_SPLIT;
}

function getStoredAudioDeviceId(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem("audioInputDeviceId") ?? "";
  } catch {
    return "";
  }
}

async function listAudioInputDevices(): Promise<Array<{ deviceId: string; label: string }>> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "audioinput")
    .map(({ deviceId, label }) => ({ deviceId, label }));
}

function storeSplit(ratio: number) {
  try {
    localStorage.setItem("splitRatio", String(ratio));
  } catch {
    // ignore
  }
}

function computeStats(value: string) {
  const words = value.trim() ? value.trim().split(/\s+/).length : 0;
  const sentences = value.split(/[.!?]+(?:\s|$)/).filter((part) => part.trim().length > 0).length;
  return { characters: value.length, words, sentences };
}

export function App() {
  const [profile, setProfile] = useState<Profile>();
  const [databaseOpen, openDatabase] = useState(false);
  const [event, setEvent] = useState<TranslationEvent>();
  const [pendingCheck, setPendingCheck] = useState<{
    id: string; draft_id: string; generation: string; language: string;
  }>();
  const [bookmarks, setBookmarks] = useState<string[]>([]);

  function clearPending() {
    setPendingCheck(undefined);
    setEvent(undefined);
    setBookmarks([]);
  }
  const draft = useRef("");
  const swapped = useRef("");
  const autoTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    const load = () => { void database<Profile>("/settings").then(setProfile).catch(() => {}); };
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);

  const [text, setText] = useState(starterText);
  const [languageDirection, setLanguageDirection] = useState<LanguageDirection>("DE-DE");
  const [style, setStyle] = useState<WritingStyle>("Neutral");
  const [mode, setMode] = useState<AnalysisMode>("Prüfen");
  const { model, models, storageError, selectModel, saveModel, removeModel } = useModelSettings();
  const [analysis, setAnalysis] = useState<CheckResponse>({
    corrected_text: "",
    explanation: "Noch keine Prüfung gestartet. Schreibe oder füge einen Text ein und klicke auf „Prüfen“.",
    stats: computeStats(starterText),
    comments: [],
  });
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [autoTranslate, setAutoTranslate] = useState<boolean>(getStoredAutoTranslate);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [revision, setRevision] = useState<TextRevision | null>(null);
  const [followUpContext, setFollowUpContext] = useState<FollowUpContext | null>(null);
  const [followUpKey, setFollowUpKey] = useState(0);
  const [error, setError] = useState<string | undefined>();
  const [statusMessage, setStatusMessage] = useState<string | undefined>();
  const [splitRatio, setSplitRatio] = useState<number>(getStoredSplit);
  const [isResizing, setIsResizing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [audioDevices, setAudioDevices] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [selectedAudioDeviceId, setSelectedAudioDeviceId] = useState(getStoredAudioDeviceId);
  const [audioLevel, setAudioLevel] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioMeterFrameRef = useRef<number | null>(null);
  const audioPeakRef = useRef(0);
  const audioMeterAvailableRef = useRef(false);
  const isPreparingAudioDevicesRef = useRef(false);
  const textRef = useRef(text);
  const lastCheckTriggerAt = useRef(0);
  const translationControllerRef = useRef<AbortController | null>(null);
  const translationSequenceRef = useRef(0);
  const { source: sourceLanguage, target: targetLanguage } = languagesFor(languageDirection);
  const activeEvent = event && event.payload.generation === profile?.settings.translation.generation
    && followUpContext?.originalText === text ? event : undefined;

  useEffect(() => {
    textRef.current = text;
  }, [text]);

  useEffect(() => {
    try {
      localStorage.setItem("autoTranslate", String(autoTranslate));
    } catch {
      // The preference still applies for the current session.
    }
  }, [autoTranslate]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      stopAudioMeter();
    };
  }, []);

  useEffect(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    let active = true;

    async function refreshDevices() {
      try {
        const devices = await listAudioInputDevices();
        if (!active) return;
        setAudioDevices(devices);
        setSelectedAudioDeviceId((current) =>
          current && devices.some((device) => device.deviceId === current) ? current : "",
        );
      } catch {
        // Device labels can remain unavailable until microphone permission is granted.
      }
    }

    void refreshDevices();
    navigator.mediaDevices.addEventListener?.("devicechange", refreshDevices);
    return () => {
      active = false;
      navigator.mediaDevices.removeEventListener?.("devicechange", refreshDevices);
    };
  }, []);

  useEffect(() => {
    try {
      if (selectedAudioDeviceId) localStorage.setItem("audioInputDeviceId", selectedAudioDeviceId);
      else localStorage.removeItem("audioInputDeviceId");
    } catch {
      // The selection still works for the current session when storage is unavailable.
    }
  }, [selectedAudioDeviceId]);

  useEffect(() => {
    storeSplit(splitRatio);
  }, [splitRatio]);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => setStatusMessage(undefined), 3200);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  function handleResizeStart(event: React.PointerEvent) {
    event.preventDefault();
    setIsResizing(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  useEffect(() => {
    if (!isResizing) return;
    function onPointerMove(event: PointerEvent) {
      const container = document.querySelector(".workspace") as HTMLElement;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newRatio = (event.clientX - rect.left) / rect.width;
      const clamped = Math.max(MIN_SPLIT, Math.min(MAX_SPLIT, newRatio));
      setSplitRatio(clamped);
    }
    function onPointerUp() {
      setIsResizing(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
    };
  }, [isResizing]);

  function acceptResult() {
    const current = followUpContext?.originalText === text && followUpContext.mode === mode;
    const writing = current && pendingCheck && analysis.learning &&
      pendingCheck.generation === profile?.settings.writing.generation;
    const acceptedText = {
      original_text: text,
      corrected_text: analysis.corrected_text,
      explanation: followUpContext?.explanation ?? "",
    };
    const request = activeEvent && mode === "Übersetzen"
      ? database<{ saved: boolean }>("/translations", "POST", {
          ...activeEvent.payload, ...acceptedText, trigger: "accept", key: activeEvent.exact, bookmarks,
        })
      : writing
        ? database<{ saved: boolean }>("/checks", "POST", {
            ...pendingCheck, ...analysis.learning, ...acceptedText, word_count: analysis.stats.words,
          })
        : undefined;
    commitText(analysis.corrected_text);
    if (request) {
      void request.then(({ saved }) => setStatusMessage(saved
        ? "Übernommen und im Lernprofil gespeichert."
        : "Übernommen. Dieser Eintrag wurde schon gezählt."))
        .catch(() => setStatusMessage("Übernommen. Lerndaten konnten nicht gespeichert werden."));
    }
  }

  function commitText(nextText: string) {
    if (!nextText.trim() || !text.trim() || text === starterText) draft.current = "";
    swapped.current = "";
    clearPending();
    if (mode === "Übersetzen") {
      cancelTranslationRequest();
      setIsChecking(false);
    }
    setUndoStack((stack) => [...stack.slice(-24), text]);
    setRedoStack([]);
    setRevision(null);
    setText(nextText);
  }

  function cancelTranslationRequest() {
    translationControllerRef.current?.abort();
    translationControllerRef.current = null;
    translationSequenceRef.current += 1;
  }

  async function runCheck(nextText = text, options: { auto?: boolean } = {}) {
    if (mode === "Übersetzen") {
      if (!nextText.trim()) return;
      if (!model) {
        if (!options.auto) {
          setError("Füge unter Einstellungen ein Modell hinzu, um Texte zu übersetzen.");
        }
        return;
      }
      cancelTranslationRequest();
      clearPending();
      const controller = new AbortController();
      translationControllerRef.current = controller;
      const sequence = translationSequenceRef.current;
      setIsChecking(true);
      setError(undefined);
      if (!options.auto) setStatusMessage("Übersetzung gestartet …");
      try {
        const payload = await translateText(
          {
            text: nextText,
            sourceLanguage,
            targetLanguage,
            style,
            model,
          },
          controller.signal,
        );
        if (sequence !== translationSequenceRef.current) return;
        setAnalysis({
          corrected_text: payload.translation,
          explanation: payload.explanation || "Übersetzung abgeschlossen.",
          stats: computeStats(nextText),
          comments: [],
        });
        if (profile?.settings.translation.enabled && payload.translation.trim() &&
            (!options.auto || swapped.current !== nextText) && nextText !== starterText) {
          const item = translationEvent(profile, languageDirection, nextText, payload.translation);
          setEvent(item);
        }
        setAlternatives(payload.alternatives);
        setRevision(null);
        setFollowUpContext({
          originalText: nextText,
          correctedText: payload.translation,
          explanation: payload.explanation,
          comments: [],
          sourceLanguage,
          targetLanguage,
          style,
          model,
          mode: "Übersetzen",
        });
        setFollowUpKey((key) => key + 1);
        if (!options.auto) setStatusMessage("Übersetzung abgeschlossen.");
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        if (sequence !== translationSequenceRef.current) return;
        setError(caught instanceof Error ? caught.message : "Unbekannter Fehler");
      } finally {
        if (sequence === translationSequenceRef.current) {
          setIsChecking(false);
          translationControllerRef.current = null;
        }
      }
      return;
    }

    if (isChecking) return;
    if (!model) {
      setError("Füge unter Einstellungen ein Modell hinzu, um Texte zu prüfen.");
      return;
    }
    cancelTranslationRequest();
    clearPending();
    setIsChecking(true);
    setError(undefined);
    setStatusMessage(mode === "Lektorieren" ? "Lektorat gestartet …" : "Prüfung gestartet …");
    try {
      const writing = profile?.settings.writing;
      const collect = writing?.enabled && mode === "Prüfen" && nextText !== starterText;
      const pending = collect ? {
        generation: writing.generation, draft_id: draft.current ||= crypto.randomUUID(),
        id: crypto.randomUUID(), language: sourceLanguage,
      } : undefined;
      const payload = await checkText(nextText, sourceLanguage, targetLanguage, style, model, mode, collect);
      setPendingCheck(payload.learning ? pending : undefined);
      const comments = payload.comments ?? [];
      setAnalysis({ ...payload, comments });
      setAlternatives([]);
      setFollowUpContext({
        originalText: nextText,
        correctedText: payload.corrected_text,
        explanation: payload.explanation,
        comments,
        sourceLanguage,
        targetLanguage,
        style,
        model,
        mode,
      });
      setFollowUpKey((key) => key + 1);
      setRevision(
        payload.corrected_text && payload.corrected_text !== nextText
          ? { original: nextText, corrected: payload.corrected_text }
          : null,
      );
      setStatusMessage(mode === "Lektorieren" ? "Lektorat abgeschlossen." : "Prüfung abgeschlossen.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unbekannter Fehler");
    } finally {
      setIsChecking(false);
    }
  }

  function triggerCheckFromButton() {
    const now = Date.now();
    if (now - lastCheckTriggerAt.current < 500) return;
    lastCheckTriggerAt.current = now;
    window.clearTimeout(autoTimer.current);
    void runCheck();
  }

  useEffect(() => {
    if (mode !== "Übersetzen" || !autoTranslate || !model) return;
    cancelTranslationRequest();
    setIsChecking(false);
    if (!text.trim()) {
      setError(undefined);
      setAlternatives([]);
      setRevision(null);
      setFollowUpContext(null);
      setAnalysis({
        corrected_text: "",
        explanation: "Gib links Text ein oder füge ihn ein. Die Übersetzung erscheint automatisch hier.",
        stats: computeStats(""),
        comments: [],
      });
      return;
    }
    if (sourceLanguage === targetLanguage) return;
    autoTimer.current = window.setTimeout(() => {
      void runCheck(text, { auto: true });
    }, 650);
    return () => window.clearTimeout(autoTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, mode, autoTranslate, model, sourceLanguage, targetLanguage, style]);

  function appendTranscript(current: string, added: string): string {
    const trimmed = added.trim();
    if (!trimmed) return current;
    const separator = current.length > 0 && !/\s$/.test(current) ? " " : "";
    return current + separator + trimmed;
  }

  function stopAudioMeter() {
    if (audioMeterFrameRef.current !== null) {
      window.cancelAnimationFrame(audioMeterFrameRef.current);
      audioMeterFrameRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }
    setAudioLevel(0);
  }

  function startAudioMeter(stream: MediaStream) {
    stopAudioMeter();
    audioPeakRef.current = 0;
    audioMeterAvailableRef.current = false;

    try {
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      audioContextRef.current = context;
      audioMeterAvailableRef.current = true;
      const samples = new Uint8Array(analyser.fftSize);
      let lastUpdate = 0;

      const measure = (time: number) => {
        analyser.getByteTimeDomainData(samples);
        let sumSquares = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / samples.length);
        audioPeakRef.current = Math.max(audioPeakRef.current, rms);
        if (time - lastUpdate >= 80) {
          setAudioLevel(Math.min(1, rms * 12));
          lastUpdate = time;
        }
        audioMeterFrameRef.current = window.requestAnimationFrame(measure);
      };

      audioMeterFrameRef.current = window.requestAnimationFrame(measure);
    } catch {
      audioMeterAvailableRef.current = false;
    }
  }

  async function prepareAudioDevices() {
    if (audioDevices.some((device) => device.label) || isPreparingAudioDevicesRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) return;

    isPreparingAudioDevicesRef.current = true;
    let permissionStream: MediaStream | undefined;
    try {
      permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const devices = await listAudioInputDevices();
      setAudioDevices(devices);
      const activeDeviceId = permissionStream.getAudioTracks()[0]?.getSettings().deviceId;
      setSelectedAudioDeviceId((current) => current || activeDeviceId || "");
    } catch (caught) {
      setError(getMicrophoneErrorMessage(caught));
    } finally {
      permissionStream?.getTracks().forEach((track) => track.stop());
      isPreparingAudioDevicesRef.current = false;
    }
  }

  async function handleDictate() {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    if (isTranscribing) return;

    setError(undefined);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Audioaufnahme wird von diesem Browser oder in dieser Verbindung nicht unterstützt.");
      }

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        ...(selectedAudioDeviceId ? { deviceId: { exact: selectedAudioDeviceId } } : {}),
      };
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      void listAudioInputDevices().then(setAudioDevices).catch(() => undefined);
      const format = getRecordingFormat();
      const recorder = new MediaRecorder(stream, format.mimeType ? { mimeType: format.mimeType } : undefined);
      audioChunksRef.current = [];
      startAudioMeter(stream);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current = null;
        setIsRecording(false);
        const hasAudibleSignal = !audioMeterAvailableRef.current || audioPeakRef.current >= MIN_AUDIBLE_RMS;
        stopAudioMeter();
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size === 0) {
          setError("Es wurden keine Audiodaten aufgenommen. Prüfe das Mikrofon und versuche es erneut.");
          return;
        }
        if (!hasAudibleSignal) {
          setError("Kein Mikrofonsignal erkannt. Wähle das Webcam-Mikrofon aus und prüfe den Pegel während der Aufnahme.");
          return;
        }

        setIsTranscribing(true);
        try {
          const extension = getAudioExtension(blob.type, format.extension);
          const transcript = await transcribeAudio(blob, `recording.${extension}`);
          if (transcript) {
            const base = textRef.current;
            const next = appendTranscript(base, transcript);
            setUndoStack((stack) => [...stack.slice(-24), base]);
            setRedoStack([]);
            setRevision(null);
            setText(next);
            setStatusMessage("Diktat eingefügt.");
          } else {
            setError("Es wurde keine Sprache erkannt. Sprich deutlicher oder nimm etwas länger auf.");
          }
        } catch (caught) {
          setError(caught instanceof Error ? caught.message : "Transkription fehlgeschlagen");
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      const activeMicrophone = stream.getAudioTracks()[0]?.label;
      setStatusMessage(activeMicrophone ? `Aufnahme läuft – ${activeMicrophone}` : "Aufnahme läuft …");
    } catch (caught) {
      setError(getMicrophoneErrorMessage(caught));
    }
  }

  function resetResultFor(nextMode: AnalysisMode, nextDirection: LanguageDirection) {
    const { source, target } = languagesFor(nextDirection);
    cancelTranslationRequest();
    setIsChecking(false);
    clearPending();
    setMode(nextMode);
    setLanguageDirection(nextDirection);
    setAlternatives([]);
    setRevision(null);
    setStatusMessage(undefined);
    setError(undefined);
    setFollowUpContext(null);
    setAnalysis({
      corrected_text: "",
      explanation:
        nextMode === "Übersetzen"
          ? `Der Text wird aus dem ${languageName(source)}en ins ${languageName(target)}e übersetzt.`
          : nextMode === "Lektorieren"
            ? `Noch kein Lektorat gestartet. Wir prüfen Ausdruck, Stil und Lesbarkeit deines Textes.`
            : source === target
              ? "Noch keine Prüfung gestartet. Schreibe oder füge einen Text ein und klicke auf „Prüfen“."
              : `Der ${languageName(source).toLowerCase()}e Ausgangstext wird geprüft und ins ${languageName(target)}e übertragen.`,
      stats: computeStats(text),
      comments: [],
    });
  }

  function changeMode(nextMode: AnalysisMode) {
    if (nextMode === mode) return;
    const nextDirection =
      nextMode === "Übersetzen" && sourceLanguage === targetLanguage
        ? pairFor(sourceLanguage, otherLanguage(sourceLanguage))
        : languageDirection;
    resetResultFor(nextMode, nextDirection);
  }

  function selectLanguagePair(nextDirection: LanguagePair) {
    if (nextDirection === languageDirection) {
      const nextMode: AnalysisMode =
        sourceLanguage === targetLanguage ? (mode === "Übersetzen" ? "Prüfen" : mode) : "Übersetzen";
      if (nextMode === mode) return;
      resetResultFor(nextMode, nextDirection);
      return;
    }
    const { source, target } = languagesFor(nextDirection);
    const nextMode: AnalysisMode =
      source === target ? (mode === "Übersetzen" ? "Prüfen" : mode) : "Übersetzen";
    resetResultFor(nextMode, nextDirection);
  }

  function changeLanguageDirection(nextDirection: LanguageDirection) {
    if (nextDirection === languageDirection) return;
    resetResultFor(mode, nextDirection);
  }

  function changeSourceLanguage(nextLanguage: Language) {
    if (mode === "Übersetzen" && nextLanguage === targetLanguage) {
      const nextTarget = sourceLanguage === nextLanguage ? otherLanguage(nextLanguage) : sourceLanguage;
      changeLanguageDirection(pairFor(nextLanguage, nextTarget));
      return;
    }
    changeLanguageDirection(pairFor(nextLanguage, targetLanguage));
  }

  function changeTargetLanguage(nextLanguage: Language) {
    if (nextLanguage === targetLanguage) return;
    if (mode === "Übersetzen" && nextLanguage === sourceLanguage) {
      changeLanguageDirection(pairFor(targetLanguage, nextLanguage));
      return;
    }
    changeLanguageDirection(pairFor(sourceLanguage, nextLanguage));
  }

  function swapTranslationLanguages() {
    if (mode !== "Übersetzen" || sourceLanguage === targetLanguage) return;
    const previousText = text;
    const previousTranslation = analysis.corrected_text;
    changeLanguageDirection(pairFor(targetLanguage, sourceLanguage));
    if (previousTranslation) {
      commitText(previousTranslation);
      swapped.current = previousTranslation;
      setAnalysis({
        corrected_text: previousText,
        explanation: "Sprachen und Text wurden getauscht.",
        stats: computeStats(previousTranslation),
        comments: [],
      });
      if (model) {
        setFollowUpContext({
          originalText: previousTranslation,
          correctedText: previousText,
          explanation: "Sprachen und Text wurden getauscht.",
          comments: [],
          sourceLanguage: targetLanguage,
          targetLanguage: sourceLanguage,
          style,
          model,
          mode: "Übersetzen",
        });
        setFollowUpKey((key) => key + 1);
      }
    }
  }

  function undo() {
    const previous = undoStack[undoStack.length - 1];
    if (previous === undefined) return;
    setRedoStack((stack) => [...stack, text]);
    setUndoStack((stack) => stack.slice(0, -1));
    clearPending();
    setText(previous);
  }

  function redo() {
    const next = redoStack[redoStack.length - 1];
    if (next === undefined) return;
    setUndoStack((stack) => [...stack, text]);
    setRedoStack((stack) => stack.slice(0, -1));
    clearPending();
    setText(next);
  }

  function exportFile(format: "txt" | "doc") {
    const content =
      format === "txt"
        ? text
        : `<html><head><meta charset="utf-8"></head><body><main>${text
            .split("\n")
            .map((line) => `<p>${escapeHtml(line)}</p>`)
            .join("")}</main></body></html>`;
    const blob = new Blob([content], {
      type: format === "txt" ? "text/plain;charset=utf-8" : "application/msword;charset=utf-8",
    });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = format === "txt" ? "text.txt" : "text.doc";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <main className="appShell">
      {databaseOpen && <DatabaseDialog initialScope={mode === "Übersetzen" ? languageDirection : sourceLanguage}
        onProfile={setProfile} onClose={() => openDatabase(false)} />}
      <Toolbar
        onDatabase={() => openDatabase(true)}
        style={style}
        model={model}
        mode={mode}
        models={models}
        modelStorageError={storageError}
        onModelSave={saveModel}
        onModelRemove={removeModel}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        isChecking={isChecking}
        onStyleChange={setStyle}
        onModelChange={selectModel}
        onCheck={triggerCheckFromButton}
        onCheckPointer={triggerCheckFromButton}
        onUndo={undo}
        onRedo={redo}
        onExport={exportFile}
        onDictate={handleDictate}
        audioDevices={audioDevices}
        selectedAudioDeviceId={selectedAudioDeviceId}
        onAudioDeviceChange={setSelectedAudioDeviceId}
        onAudioDevicesRequest={() => void prepareAudioDevices()}
        audioLevel={audioLevel}
        isRecording={isRecording}
        isTranscribing={isTranscribing}
      />

      {error && <div className="errorBanner" role="alert">{error}</div>}
      {statusMessage && !error && <div className="statusBanner" role="status">{statusMessage}</div>}

      <header className="deskHeader">
        <div className="deskTitle">
          <h1>{mode === "Übersetzen" ? "Übersetzer" : "Textprüfung"}</h1>
        </div>
        <LanguagePairSwitch
          activeDirection={languageDirection}
          mode={mode}
          onSelect={selectLanguagePair}
        />
        <div className="deskActions">
          {mode === "Übersetzen" && (
            <button
              type="button"
              className="swapLanguagesButton"
              onClick={swapTranslationLanguages}
              title="Sprachen und Text tauschen"
              aria-label="Sprachen und Text tauschen"
              disabled={isChecking}
            >
              <ArrowRightLeft size={15} aria-hidden="true" />
              Tauschen
            </button>
          )}
          <div className="modeSwitcher" role="group" aria-label="Analysemodus">
            <button
              type="button"
              className={mode === "Prüfen" ? "modeActive" : undefined}
              aria-pressed={mode === "Prüfen"}
              onClick={() => changeMode("Prüfen")}
            >
              <SearchCheck size={15} aria-hidden="true" />
              Prüfen
            </button>
            <button
              type="button"
              className={mode === "Lektorieren" ? "modeActive modeEditorial" : undefined}
              aria-pressed={mode === "Lektorieren"}
              onClick={() => changeMode("Lektorieren")}
            >
              <BookOpenText size={15} aria-hidden="true" />
              Lektorieren
            </button>
            <button
              type="button"
              className={mode === "Übersetzen" ? "modeActive modeTranslate" : undefined}
              aria-pressed={mode === "Übersetzen"}
              onClick={() => changeMode("Übersetzen")}
            >
              <Languages size={15} aria-hidden="true" />
              Übersetzen
            </button>
          </div>
          <div className={`readinessBadge${isChecking ? " readinessChecking" : ""}`} aria-live="polite">
            {isChecking ? <Loader2 size={16} className="spin" aria-hidden="true" /> : <CircleCheck size={16} aria-hidden="true" />}
            <span>
              <small>{mode === "Übersetzen" ? "Übersetzungsstatus" : "Prüfstatus"}</small>
              {isChecking
                ? mode === "Lektorieren"
                  ? "Lektorat läuft"
                  : mode === "Übersetzen"
                    ? "Übersetzung läuft"
                    : "Prüfung läuft"
                : revision
                  ? mode === "Lektorieren"
                    ? "Text wurde lektoriert"
                    : mode === "Übersetzen"
                      ? "Text wurde übersetzt"
                      : "Text wurde geprüft"
                  : mode === "Lektorieren"
                    ? "Bereit zum Lektorieren"
                    : mode === "Übersetzen"
                      ? "Bereit zur Übersetzung"
                      : "Bereit zur Prüfung"}
            </span>
          </div>
        </div>
      </header>

      <section className="workspace" aria-label="Schreibarbeitsfläche">
        <div onPasteCapture={e => {
          const field = e.target;
          if (field instanceof HTMLTextAreaElement && field.selectionStart === 0 && field.selectionEnd === field.value.length)
            draft.current = "";
        }} className="editorPane" style={{ flex: `${splitRatio} 1 0%` }}>
          <TextEditor
            text={text}
            mode={mode}
            language={sourceLanguage}
            onLanguageChange={changeSourceLanguage}
            onTextChange={commitText}
            onCheck={triggerCheckFromButton}
            onUndo={undo}
            onRedo={redo}
          />
        </div>
        <div
          className="resizeHandle"
          onPointerDown={handleResizeStart}
          aria-label="Bereiche vergrößern/verkleinern"
          role="separator"
          aria-orientation="vertical"
          tabIndex={0}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <line x1="12" y1="4" x2="12" y2="20" />
            <line x1="8" y1="12" x2="16" y2="12" />
          </svg>
        </div>
        <div className="suggestionPane" style={{ flex: `${1 - splitRatio} 1 0%` }}>
          <SuggestionPanel
            explanation={analysis.explanation}
            correctedText={analysis.corrected_text}
            comments={analysis.comments}
            mode={mode}
            targetLanguage={targetLanguage}
            alternatives={alternatives}
            isTranslation={mode === "Übersetzen" || sourceLanguage !== targetLanguage}
            isChecking={isChecking}
            isAutoTranslate={autoTranslate}
            revision={revision}
            stats={computeStats(text)}
            followUpContext={followUpContext}
            followUpKey={followUpKey}
            onUseCorrection={acceptResult}
            onTargetLanguageChange={changeTargetLanguage}
            onAutoTranslateChange={setAutoTranslate}
            bookmarks={activeEvent && profile && activeEvent.matches.length > 0 &&
              <div className="learnBookmarks">{activeEvent.matches.map(key => {
                const [de, en] = profile.catalog[key];
                const selected = bookmarks.includes(key);
                return <button key={key} aria-pressed={selected} onClick={() =>
                  setBookmarks(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])}>
                  {selected ? "✓ Beim Übernehmen merken" : "Beim Übernehmen merken"} · {de} / {en}
                </button>;
              })}</div>}
            onSelectTranslation={(translation) => {
              if (activeEvent && profile) {
                const updated = translationEvent(profile, languageDirection, text, translation);
                setEvent({ ...updated, payload: activeEvent.payload });
                setBookmarks(prev => prev.filter(key => updated.matches.includes(key)));
              }
              setAnalysis((current) => ({ ...current, corrected_text: translation }));
            }}
          />
        </div>
      </section>
    </main>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return map[character];
  });
}
