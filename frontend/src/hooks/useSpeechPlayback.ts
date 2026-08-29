import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "../types";
import { synthesizeSpeech } from "../services/api";

const SPEECH_CHUNK_SIZE = 3_800;

export type SpeechPlaybackState = "idle" | "loading" | "playing" | "paused";

export function splitTextForSpeech(text: string, maxLength = SPEECH_CHUNK_SIZE): string[] {
  let remaining = text.trim();
  const chunks: string[] = [];

  while (remaining.length > maxLength) {
    const candidate = remaining.slice(0, maxLength);
    const boundaryPattern = /[.!?…](?:["'»”)]*)\s+|\n{2,}|\s+/g;
    let boundary = 0;
    let match: RegExpExecArray | null;

    while ((match = boundaryPattern.exec(candidate)) !== null) {
      const withoutTrailingWhitespace = match[0].trimEnd().length;
      boundary = match.index + withoutTrailingWhitespace;
    }

    const splitAt = boundary >= Math.floor(maxLength * 0.55) ? boundary : maxLength;
    chunks.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

function isAbortError(caught: unknown): boolean {
  return caught instanceof DOMException && caught.name === "AbortError";
}

export function useSpeechPlayback(text: string, language: Language) {
  const [state, setState] = useState<SpeechPlaybackState>("idle");
  const [error, setError] = useState<string>();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chunksRef = useRef<string[]>([]);
  const urlsRef = useRef<Array<string | undefined>>([]);
  const promisesRef = useRef<Array<Promise<string> | undefined>>([]);
  const requestsRef = useRef(new Map<number, AbortController>());
  const sessionRef = useRef(0);
  const currentIndexRef = useRef(0);
  const shouldPlayRef = useRef(false);

  const abortRequests = useCallback(() => {
    requestsRef.current.forEach((controller) => controller.abort());
    requestsRef.current.clear();
    promisesRef.current = [];
  }, []);

  const reset = useCallback((releaseAudio: boolean, updateState = true) => {
    sessionRef.current += 1;
    shouldPlayRef.current = false;
    abortRequests();

    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.onended = null;
      audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
    }

    currentIndexRef.current = 0;
    if (releaseAudio) {
      urlsRef.current.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      urlsRef.current = [];
      audioRef.current = null;
    }
    if (updateState) {
      setState("idle");
      setError(undefined);
    }
  }, [abortRequests]);

  useEffect(() => {
    reset(true);
    chunksRef.current = splitTextForSpeech(text);
  }, [language, reset, text]);

  useEffect(() => () => reset(true, false), [reset]);

  const getChunkUrl = useCallback(async (index: number, session: number): Promise<string> => {
    const cached = urlsRef.current[index];
    if (cached) return cached;

    const inFlight = promisesRef.current[index];
    if (inFlight) return inFlight;

    const chunk = chunksRef.current[index];
    if (!chunk) throw new Error("Kein Text zum Vorlesen vorhanden.");

    const controller = new AbortController();
    requestsRef.current.set(index, controller);
    const request = synthesizeSpeech(chunk, language, controller.signal)
      .then((blob) => {
        if (session !== sessionRef.current) throw new DOMException("Veraltete Wiedergabe", "AbortError");
        const url = URL.createObjectURL(blob);
        urlsRef.current[index] = url;
        return url;
      })
      .finally(() => {
        if (requestsRef.current.get(index) === controller) requestsRef.current.delete(index);
        if (promisesRef.current[index] === request) promisesRef.current[index] = undefined;
      });
    promisesRef.current[index] = request;
    return request;
  }, [language]);

  const playChunk = useCallback(async (index: number, session: number) => {
    currentIndexRef.current = index;
    if (!urlsRef.current[index]) setState("loading");

    try {
      const url = await getChunkUrl(index, session);
      if (session !== sessionRef.current || !shouldPlayRef.current) return;

      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.onended = () => {
        if (session !== sessionRef.current || !shouldPlayRef.current) return;
        const nextIndex = index + 1;
        if (nextIndex < chunksRef.current.length) {
          void playChunk(nextIndex, session);
        } else {
          shouldPlayRef.current = false;
          currentIndexRef.current = 0;
          setState("idle");
        }
      };
      audio.onerror = () => {
        if (session !== sessionRef.current) return;
        shouldPlayRef.current = false;
        setState("idle");
        setError("Die erzeugte Audiodatei konnte nicht abgespielt werden.");
      };
      audio.src = url;
      audio.currentTime = 0;

      try {
        await audio.play();
        if (session === sessionRef.current) setState("playing");
      } catch (caught) {
        if (session !== sessionRef.current) return;
        if (caught instanceof DOMException && caught.name === "NotAllowedError") {
          shouldPlayRef.current = false;
          setState("paused");
          setError("Audio ist bereit. Klicke zum Starten erneut auf „Vorlesen“.");
          return;
        }
        throw caught;
      }

      const nextIndex = index + 1;
      if (nextIndex < chunksRef.current.length && !urlsRef.current[nextIndex]) {
        void getChunkUrl(nextIndex, session).catch((caught: unknown) => {
          if (!isAbortError(caught)) promisesRef.current[nextIndex] = undefined;
        });
      }
    } catch (caught) {
      if (session !== sessionRef.current || isAbortError(caught)) return;
      shouldPlayRef.current = false;
      setState("idle");
      setError(caught instanceof Error ? caught.message : "Spracherzeugung fehlgeschlagen");
    }
  }, [getChunkUrl]);

  const toggle = useCallback(() => {
    if (!chunksRef.current.length || state === "loading") return;
    setError(undefined);
    const audio = audioRef.current;

    if (state === "playing" && audio) {
      shouldPlayRef.current = false;
      audio.pause();
      setState("paused");
      return;
    }

    if (state === "paused" && audio?.src) {
      shouldPlayRef.current = true;
      void audio.play()
        .then(() => setState("playing"))
        .catch(() => {
          shouldPlayRef.current = false;
          setError("Die Audiowiedergabe konnte nicht fortgesetzt werden.");
        });
      return;
    }

    shouldPlayRef.current = true;
    const session = sessionRef.current;
    void playChunk(0, session);
  }, [playChunk, state]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    shouldPlayRef.current = false;
    abortRequests();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.onended = null;
      audio.onerror = null;
    }
    currentIndexRef.current = 0;
    setState("idle");
    setError(undefined);
  }, [abortRequests]);

  return { state, error, toggle, stop };
}
