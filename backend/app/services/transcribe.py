import os
import logging
from dotenv import load_dotenv
from pathlib import Path
import httpx

PROJECT_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")

OPENAI_TRANSCRIBE_URL = "https://api.openai.com/v1/audio/transcriptions"

logger = logging.getLogger("duden_mentor.transcribe")

CONTENT_TYPE_EXTENSIONS = {
    "audio/webm": ".webm",
    "audio/mp4": ".mp4",
    "audio/ogg": ".ogg",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/m4a": ".m4a",
    "audio/x-m4a": ".m4a",
}


class TranscriptionError(RuntimeError):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.status_code = status_code


def normalize_audio_filename(filename: str, content_type: str) -> str:
    """Keep the upload extension consistent with the browser's audio container."""
    normalized_type = content_type.split(";", 1)[0].strip().lower()
    expected_extension = CONTENT_TYPE_EXTENSIONS.get(normalized_type)
    if not expected_extension:
        return filename

    path = Path(filename)
    stem = path.stem or "recording"
    if path.suffix.lower() == expected_extension:
        return filename
    return f"{stem}{expected_extension}"


def transcribe_audio(filename: str, content: bytes, content_type: str) -> str | None:
    """Transcribe audio via OpenAI Whisper.

    Returns the transcript text, an empty string on empty speech, or None when
    no OpenAI key is configured.
    """
    key = os.getenv("OPENAI_API_KEY") or os.getenv("OPENAI")
    if not key:
        return None

    model = os.getenv("WHISPER_MODEL", "whisper-1")
    normalized_filename = normalize_audio_filename(filename, content_type)
    try:
        with httpx.Client(timeout=httpx.Timeout(90.0, connect=10.0)) as client:
            # NOTE: OpenAI rejects language="auto" -> omit the field for auto-detect (DE + EN).
            response = client.post(
                OPENAI_TRANSCRIBE_URL,
                headers={"Authorization": f"Bearer {key}"},
                data={"model": model},
                files={"file": (normalized_filename, content, content_type)},
            )
            response.raise_for_status()
            payload = response.json()
            if not isinstance(payload, dict) or not isinstance(payload.get("text", ""), str):
                raise TranscriptionError("Der Transkriptionsdienst hat eine ungültige Antwort geliefert.")
            return payload.get("text", "")
    except httpx.HTTPStatusError as caught:
        status_code = caught.response.status_code
        logger.warning("Transkriptionsdienst antwortete mit HTTP %s", status_code)
        if status_code == 400:
            raise TranscriptionError(
                "Das Audioformat konnte nicht verarbeitet werden. Nimm das Diktat bitte erneut auf.",
                400,
            ) from caught
        if status_code in {401, 403}:
            raise TranscriptionError("Der Transkriptionsdienst ist nicht korrekt autorisiert.", 503) from caught
        if status_code == 413:
            raise TranscriptionError("Die Audioaufnahme ist zu groß.", 413) from caught
        if status_code == 429:
            raise TranscriptionError("Der Transkriptionsdienst ist ausgelastet. Versuche es gleich erneut.", 503) from caught
        raise TranscriptionError("Der Transkriptionsdienst ist vorübergehend nicht verfügbar.") from caught
    except httpx.RequestError as caught:
        logger.warning("Transkriptionsdienst nicht erreichbar: %s", type(caught).__name__)
        raise TranscriptionError("Der Transkriptionsdienst ist derzeit nicht erreichbar.", 503) from caught
