import logging
import os

from fastapi import APIRouter, HTTPException, Query

from starlette.concurrency import run_in_threadpool

from app.services.learning import confirmed_rules
from app.models.schemas import (
    AnalysisMode,
    CheckFindings,
    CheckRequest,
    CheckResponse,
    FollowUpRequest,
    FollowUpResponse,
    RephraseRequest,
    RephraseResponse,
    SynonymResponse,
)
from app.services.opencode_client import LLMProviderError, OpenCodeClient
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
    source = "KI"
    try:
        logger.warning(
            "OpenCode text request start mode=%s model=%s text_length=%s",
            payload.mode.value,
            payload.model,
            len(payload.text),
        )
        timeout = float(os.getenv("OPENCODE_CHECK_TIMEOUT_SECONDS", "60"))
        if payload.mode == AnalysisMode.edit:
            fixed, explanation, comments = await client.proofread(
                payload.text,
                language=payload.source_language.value,
                target_language=payload.target_language.value,
                style=payload.style.value,
                model=payload.model,
                timeout_seconds=timeout,
            )
        else:
            fixed, explanation = await client.check_orthography(
                payload.text,
                language=payload.source_language.value,
                target_language=payload.target_language.value,
                style=payload.style.value,
                model=payload.model,
                timeout_seconds=timeout,
            )
        logger.warning("OpenCode text request done mode=%s corrected_length=%s", payload.mode.value, len(fixed))

    except Exception as caught:
        source = "Lokal"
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
        if isinstance(caught, LLMProviderError):
            explanation = f"{caught} {explanation}"

    stats = text_stats(payload.text)
    learning = None
    if (payload.mode == AnalysisMode.check and payload.source_language == payload.target_language
            and payload.source_language.value in ("DE", "EN") and payload.text.strip()
            and payload.include_findings):
        learning = CheckFindings(source=source, hits=await run_in_threadpool(confirmed_rules, payload, fixed))
    return CheckResponse(
        learning=learning,
        corrected_text=fixed,
        explanation=explanation,
        stats=stats,
        comments=comments,
    )


@router.post("/followup", response_model=FollowUpResponse)
async def follow_up(payload: FollowUpRequest) -> FollowUpResponse:
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Die Rückfrage ist leer.")

    try:
        logger.warning(
            "OpenCode follow-up start model=%s mode=%s history=%s",
            payload.model,
            payload.mode.value,
            len(payload.history),
        )
        answer = await client.answer_followup(
            question=question,
            original_text=payload.original_text,
            corrected_text=payload.corrected_text,
            explanation=payload.explanation,
            comments=[comment.model_dump() for comment in payload.comments],
            source_language=payload.source_language.value,
            target_language=payload.target_language.value,
            style=payload.style.value,
            mode=payload.mode.value,
            history=[message.model_dump() for message in payload.history],
            model=payload.model,
            timeout_seconds=float(os.getenv("OPENCODE_TIMEOUT_SECONDS", "90")),
        )
        logger.warning("OpenCode follow-up done answer_length=%s", len(answer))
    except HTTPException:
        raise
    except Exception as caught:
        logger.exception("OpenCode follow-up failed")
        detail = str(caught).strip() or "Die Rückfrage konnte nicht beantwortet werden."
        if not isinstance(caught, RuntimeError):
            detail = "Die Rückfrage konnte nicht beantwortet werden."
        raise HTTPException(status_code=502, detail=detail) from caught

    return FollowUpResponse(answer=answer)


@router.post("/rephrase", response_model=RephraseResponse)
def rephrase(payload: RephraseRequest) -> RephraseResponse:
    return RephraseResponse(variants=rephrase_variants(payload.text, payload.style, payload.language))


@router.get("/synonyms", response_model=SynonymResponse)
def synonyms(word: str = Query(..., min_length=1, max_length=80)) -> SynonymResponse:
    return SynonymResponse(word=word, synonyms=synonyms_for(word))
