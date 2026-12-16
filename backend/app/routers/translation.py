import logging
import os

from fastapi import APIRouter, HTTPException

from app.models.schemas import Language, TranslateRequest, TranslateResponse
from app.services.language_utils import detect_language
from app.services.opencode_client import LLMProviderError, OpenCodeClient

router = APIRouter()
client = OpenCodeClient()
logger = logging.getLogger("duden_mentor.translation")
SUPPORTED_TRANSLATION_LANGUAGES = {Language.de, Language.en}
UNSUPPORTED_LANGUAGE_DETAIL = "Übersetzungen sind nur zwischen Deutsch und Englisch möglich (DE ↔ EN)."


@router.post("/translate", response_model=TranslateResponse)
async def translate_text(payload: TranslateRequest) -> TranslateResponse:
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Der Text ist leer.")
    if payload.target_language not in SUPPORTED_TRANSLATION_LANGUAGES:
        raise HTTPException(status_code=400, detail=UNSUPPORTED_LANGUAGE_DETAIL)

    target = payload.target_language.value
    source_value = payload.source_language
    if isinstance(source_value, Language):
        if source_value not in SUPPORTED_TRANSLATION_LANGUAGES:
            raise HTTPException(status_code=400, detail=UNSUPPORTED_LANGUAGE_DETAIL)
        source = source_value.value
        detected = source
    else:
        detected_language = detect_language(payload.text)
        if detected_language not in SUPPORTED_TRANSLATION_LANGUAGES:
            raise HTTPException(status_code=400, detail=UNSUPPORTED_LANGUAGE_DETAIL)
        source = detected_language.value
        detected = source

    if source == target:
        return TranslateResponse(
            translation=payload.text,
            detected_source_language=Language(source),
            alternatives=[],
            explanation="Ausgangs- und Zielsprache sind identisch. Der Text wurde nicht verändert.",
        )

    timeout = float(os.getenv("OPENCODE_TRANSLATE_TIMEOUT_SECONDS", "60"))
    try:
        logger.warning(
            "OpenCode translation start model=%s source=%s target=%s text_length=%s",
            payload.model,
            source,
            target,
            len(payload.text),
        )
        translation, alternatives, detected_source, explanation = await client.translate(
            payload.text,
            source_language=source,
            target_language=target,
            style=payload.style.value,
            alternatives=payload.alternatives,
            model=payload.model,
            timeout_seconds=timeout,
        )
        if detected_source is None:
            detected_source = detected.value if detected else None
        logger.warning("OpenCode translation done length=%s", len(translation))
    except HTTPException:
        raise
    except LLMProviderError as caught:
        logger.exception("OpenCode translation failed")
        raise HTTPException(status_code=502, detail=str(caught)) from caught
    except RuntimeError as caught:
        logger.exception("OpenCode translation unavailable")
        raise HTTPException(
            status_code=502,
            detail=str(caught) or "Die Übersetzung ist derzeit nicht verfügbar.",
        ) from caught
    except Exception as caught:
        logger.exception("OpenCode translation failed unexpectedly")
        raise HTTPException(
            status_code=502,
            detail="Die Übersetzung ist fehlgeschlagen. Bitte erneut versuchen.",
        ) from caught

    return TranslateResponse(
        translation=translation,
        detected_source_language=detected_source,
        alternatives=alternatives,
        explanation=explanation,
    )
