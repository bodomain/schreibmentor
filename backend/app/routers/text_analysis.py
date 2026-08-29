import logging
import os

from fastapi import APIRouter, Query

from app.models.schemas import AnalysisMode, CheckRequest, CheckResponse, RephraseRequest, RephraseResponse, SynonymResponse
from app.services.opencode_client import OpenCodeClient
from app.services.text_processor import (
    analyze_text,
    corrected_text,
    editorial_review,
    rephrase_variants,
    synonyms_for,
    text_stats,
)

router = APIRouter()
client = OpenCodeClient()
logger = logging.getLogger("duden_mentor.text_analysis")


@router.post("/check", response_model=CheckResponse)
async def check_text(payload: CheckRequest) -> CheckResponse:
    comments = []
    try:
        logger.warning(
            "OpenCode text request start mode=%s model=%s text_length=%s",
            payload.mode.value,
            payload.model.value,
            len(payload.text),
        )
        timeout = float(os.getenv("OPENCODE_CHECK_TIMEOUT_SECONDS", "60"))
        if payload.mode == AnalysisMode.edit:
            fixed, explanation, comments = await client.proofread(
                payload.text,
                language=payload.source_language.value,
                target_language=payload.target_language.value,
                style=payload.style.value,
                model=payload.model.value,
                timeout_seconds=timeout,
            )
        else:
            fixed, explanation = await client.check_orthography(
                payload.text,
                language=payload.source_language.value,
                target_language=payload.target_language.value,
                style=payload.style.value,
                model=payload.model.value,
                timeout_seconds=timeout,
            )
        logger.warning("OpenCode text request done mode=%s corrected_length=%s", payload.mode.value, len(fixed))

    except Exception:
        logger.exception("OpenCode text request failed; returning local result mode=%s", payload.mode.value)
        if payload.mode == AnalysisMode.edit:
            fixed, explanation, comments = editorial_review(payload.text, payload.source_language, payload.style)
        else:
            issues = analyze_text(payload.text, payload.source_language, payload.style)
            fixed, applied = corrected_text(payload.text, issues)
            explanation = (
                "Der LLM-Aufruf ist fehlgeschlagen. Lokal wurden eindeutige Orthografiefehler korrigiert."
                if applied
                else "Der LLM-Aufruf ist fehlgeschlagen. Lokal wurden keine eindeutigen Korrekturen gefunden."
            )
        if payload.source_language != payload.target_language:
            explanation += " Die Übersetzung war ohne verfügbares Sprachmodell nicht möglich."

    return CheckResponse(
        corrected_text=fixed,
        explanation=explanation,
        stats=text_stats(payload.text),
        comments=comments,
    )


@router.post("/rephrase", response_model=RephraseResponse)
def rephrase(payload: RephraseRequest) -> RephraseResponse:
    return RephraseResponse(variants=rephrase_variants(payload.text, payload.style, payload.language))


@router.get("/synonyms", response_model=SynonymResponse)
def synonyms(word: str = Query(..., min_length=1, max_length=80)) -> SynonymResponse:
    return SynonymResponse(word=word, synonyms=synonyms_for(word))
