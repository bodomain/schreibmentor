import logging
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")

OPENAI_SPEECH_URL = "https://api.openai.com/v1/audio/speech"
logger = logging.getLogger("duden_mentor.speech")


class SpeechError(RuntimeError):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


SPEECH_LANGUAGE_NAMES = {
    "DE": "Deutsch",
    "EN": "English",
    "FR": "French",
    "ES": "Spanish",
    "IT": "Italian",
    "PT": "Portuguese",
    "NL": "Dutch",
    "PL": "Polish",
    "RU": "Russian",
    "UK": "Ukrainian",
    "TR": "Turkish",
    "SV": "Swedish",
    "DA": "Danish",
    "NO": "Norwegian",
    "FI": "Finnish",
    "CS": "Czech",
    "RO": "Romanian",
    "HU": "Hungarian",
    "EL": "Greek",
    "JA": "Japanese",
    "ZH": "Chinese",
    "KO": "Korean",
    "AR": "Arabic",
}


def speech_instructions(language: str) -> str:
    if language == "DE":
        return "Lies den Text in klarem, natürlichem Deutsch in ruhigem, neutralem Tempo vor."
    name = SPEECH_LANGUAGE_NAMES.get(language, language)
    return f"Read the text in clear, natural {name} at a calm, neutral pace."


def _timeout_seconds() -> float:
    try:
        return max(1.0, float(os.getenv("OPENAI_TTS_TIMEOUT_SECONDS", "90")))
    except ValueError:
        return 90.0


def synthesize_speech(text: str, language: str) -> bytes | None:
    """Generate an MP3 via OpenAI, or return None when no API key exists."""
    key = os.getenv("OPENAI_API_KEY") or os.getenv("OPENAI")
    if not key:
        return None

    url = os.getenv("OPENAI_TTS_API_URL", OPENAI_SPEECH_URL)
    payload = {
        "model": os.getenv("OPENAI_TTS_MODEL", "gpt-4o-mini-tts"),
        "voice": os.getenv("OPENAI_TTS_VOICE", "marin"),
        "input": text,
        "instructions": speech_instructions(language),
        "response_format": "mp3",
        "speed": 1.0,
    }

    try:
        with httpx.Client(timeout=httpx.Timeout(_timeout_seconds(), connect=10.0)) as client:
            response = client.post(
                url,
                headers={
                    "Authorization": f"Bearer {key}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            response.raise_for_status()
            if not response.content:
                raise SpeechError("Der Sprachdienst hat keine Audiodaten geliefert.")
            return response.content
    except httpx.HTTPStatusError as caught:
        status_code = caught.response.status_code
        logger.warning("Sprachdienst antwortete mit HTTP %s", status_code)
        if status_code == 400:
            raise SpeechError("Der Text konnte nicht in Sprache umgewandelt werden.", 400) from caught
        if status_code in {401, 403}:
            raise SpeechError("Der Sprachdienst ist nicht korrekt autorisiert.", 503) from caught
        if status_code == 429:
            raise SpeechError("Der Sprachdienst ist ausgelastet. Versuche es gleich erneut.", 503) from caught
        raise SpeechError("Der Sprachdienst ist vorübergehend nicht verfügbar.") from caught
    except httpx.TimeoutException as caught:
        logger.warning("Zeitüberschreitung beim Sprachdienst")
        raise SpeechError("Die Spracherzeugung hat zu lange gedauert.", 504) from caught
    except httpx.RequestError as caught:
        logger.warning("Sprachdienst nicht erreichbar: %s", type(caught).__name__)
        raise SpeechError("Der Sprachdienst ist derzeit nicht erreichbar.", 503) from caught
