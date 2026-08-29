from fastapi import APIRouter

from app.models.schemas import CorrectRequest, CorrectResponse
from app.services.text_processor import analyze_text, corrected_text

router = APIRouter()


@router.post("/correct", response_model=CorrectResponse)
def correct(payload: CorrectRequest) -> CorrectResponse:
    # Bulk correction must be fast and deterministic. LLM analysis can be slow,
    # return stylistic suggestions, or time out; the "Alle korrigieren" action
    # should still apply clear local fixes immediately.
    issues = analyze_text(payload.text, payload.language, payload.style)
    fixed, applied = corrected_text(payload.text, issues)
    return CorrectResponse(corrected_text=fixed, applied_issue_ids=applied)
