import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse, Response

from app.models.schemas import SpeechRequest
from app.services.speech import SpeechError, synthesize_speech

router = APIRouter()
logger = logging.getLogger("duden_mentor.speech")


@router.post("/speech")
def create_speech(request: SpeechRequest):
    text = request.text.strip()
    if not text:
        return JSONResponse(status_code=400, content={"detail": "Der vorzulesende Text ist leer."})

    try:
        audio = synthesize_speech(text, request.language.value)
    except SpeechError as caught:
        return JSONResponse(status_code=caught.status_code, content={"detail": str(caught)})
    except Exception:
        logger.exception("Spracherzeugung fehlgeschlagen")
        return JSONResponse(status_code=502, content={"detail": "Spracherzeugung fehlgeschlagen"})

    if audio is None:
        return JSONResponse(
            status_code=503,
            content={"detail": "Spracherzeugung nicht konfiguriert: OPENAI-Key fehlt"},
        )

    return Response(
        content=audio,
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )
