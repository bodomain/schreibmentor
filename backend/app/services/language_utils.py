import logging

from langdetect import detect, DetectorFactory
from langdetect.lang_detect_exception import LangDetectException

from app.models.schemas import Language
from app.services.opencode_client import OpenCodeClient

DetectorFactory.seed = 0

logger = logging.getLogger("duden_mentor.language_utils")

LANGDETECT_TO_LANGUAGE = {
    "de": "DE",
    "en": "EN",
    "fr": "FR",
    "es": "ES",
    "it": "IT",
    "pt": "PT",
    "nl": "NL",
    "pl": "PL",
    "ru": "RU",
    "uk": "UK",
    "tr": "TR",
    "sv": "SV",
    "da": "DA",
    "no": "NO",
    "fi": "FI",
    "cs": "CS",
    "ro": "RO",
    "hu": "HU",
    "el": "EL",
    "ja": "JA",
    "zh-cn": "ZH",
    "zh-tw": "ZH",
    "ko": "KO",
    "ar": "AR",
}


def detect_language(text: str) -> Language | None:
    """Detect the source language of a text. Returns None if uncertain."""
    if not text or len(text.strip()) < 4:
        return None
    try:
        code = detect(text)
    except LangDetectException:
        return None
    mapped = LANGDETECT_TO_LANGUAGE.get(code.lower())
    if not mapped:
        return None
    try:
        return Language(mapped)
    except ValueError:
        return None


async def translate_text(
    client: OpenCodeClient,
    text: str,
    target_language: Language | str,
    source_language: Language | str = "AUTO",
    style: str = "Neutral",
    model: str | None = None,
    timeout_seconds: float | None = None,
) -> str:
    """Translate text via the configured LLM, returning the original as a safe fallback."""
    if not client._is_configured(model):
        return text

    source_value = source_language.value if isinstance(source_language, Language) else source_language
    target_value = target_language.value if isinstance(target_language, Language) else target_language
    try:
        translation, _, _, _ = await client.translate(
            text=text,
            source_language=source_value,
            target_language=target_value,
            style=style,
            model=model,
            timeout_seconds=timeout_seconds,
        )
        return translation
    except Exception as error:
        logger.warning("Translation failed: %s", error)
        return text
