import logging
from typing import Literal

from langdetect import detect, DetectorFactory
from langdetect.lang_detect_exception import LangDetectException

from app.services.opencode_client import OpenCodeClient, completion_parameters, extract_message_text

DetectorFactory.seed = 0

logger = logging.getLogger("duden_mentor.language_utils")

Language = Literal["DE", "EN"]


def detect_language(text: str) -> Language | None:
    """Detect if text is German or English. Returns None if uncertain or other language."""
    if not text or len(text.strip()) < 10:
        return None
    try:
        lang = detect(text)
        if lang == "de":
            return "DE"
        if lang == "en":
            return "EN"
    except LangDetectException:
        pass
    return None


async def translate_text(
    client: OpenCodeClient,
    text: str,
    target_language: Language,
    model: str | None = None,
    timeout_seconds: float | None = None,
) -> str:
    """Translate text to target language using the LLM."""
    if not client._is_configured(model):
        return text

    prompt = f"Übersetze den folgenden Text ins {'Deutsche' if target_language == 'DE' else 'Englische'}. Bewahre den ursprünglichen Tonfall und die Bedeutung:\n\n{text}"

    timeout = timeout_seconds if timeout_seconds is not None else client.timeout
    url, key, bare_model = client._resolve_endpoint(model)
    try:
        import httpx
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as http_client:
            response = await client._post(
                http_client,
                url,
                headers=client._headers(key, url),
                json={
                    "model": bare_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                f"Du bist ein professioneller Übersetzer für {'deutsche' if target_language == 'DE' else 'englische'} Texte. "
                                "Übersetze präzise und natürlich. Antworte nur mit dem übersetzten Text, ohne Erklärungen."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    **completion_parameters(model or client.model, 2000, 0.1),
                },
            )
            response.raise_for_status()
            data = response.json()
            content = extract_message_text(data)
            return content.strip() if content else text
    except Exception as e:
        logger.warning("Translation failed: %s", e)
        return text
