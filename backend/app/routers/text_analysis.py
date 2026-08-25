import logging
import os

from fastapi import APIRouter, Query

from app.models.schemas import CheckRequest, CheckResponse, RephraseRequest, RephraseResponse, SynonymResponse
from app.services.opencode_client import OpenCodeClient
from app.services.text_processor import (
    analyze_text,
    corrected_text,
    rephrase_variants,
    synonyms_for,
    text_stats,
)

router = APIRouter()
client = OpenCodeClient()
logger = logging.getLogger("duden_mentor.text_analysis")


@router.post("/check", response_model=CheckResponse)
async def check_text(payload: CheckRequest) -> CheckResponse:
    try:
        logger.warning("OpenCode orthography request start model=%s text_length=%s", payload.model.value, len(payload.text))
        fixed, explanation = await client.check_orthography(
            payload.text,
            model=payload.model.value,
            timeout_seconds=float(os.getenv("OPENCODE_CHECK_TIMEOUT_SECONDS", "60")),
        )
        logger.warning("OpenCode orthography request done corrected_length=%s", len(fixed))
    except Exception:
        logger.exception("OpenCode orthography request failed; returning local correction")
        issues = analyze_text(payload.text, payload.locale, payload.style)
        fixed, applied = corrected_text(payload.text, issues)
        explanation = (
            "Der LLM-Aufruf ist fehlgeschlagen. Lokal wurden eindeutige Orthografiefehler korrigiert."
            if applied
            else "Der LLM-Aufruf ist fehlgeschlagen. Lokal wurden keine eindeutigen Korrekturen gefunden."
        )

    return CheckResponse(
        corrected_text=fixed,
        explanation=explanation,
        stats=text_stats(payload.text),
    )


@router.post("/rephrase", response_model=RephraseResponse)
def rephrase(payload: RephraseRequest) -> RephraseResponse:
    return RephraseResponse(variants=rephrase_variants(payload.text, payload.style))


@router.get("/synonyms", response_model=SynonymResponse)
def synonyms(word: str = Query(..., min_length=1, max_length=80)) -> SynonymResponse:
    return SynonymResponse(word=word, synonyms=synonyms_for(word))
