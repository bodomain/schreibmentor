import logging
from fastapi import APIRouter, UploadFile
from fastapi.responses import JSONResponse

from app.models.schemas import TranscribeResponse
from app.services.transcribe import TranscriptionError, transcribe_audio

router = APIRouter()
logger = logging.getLogger("duden_mentor.transcribe")


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe(file: UploadFile):
    content = await file.read()
    if not content:
        return JSONResponse(status_code=400, content={"detail": "Die Audioaufnahme ist leer."})

    try:
        text = transcribe_audio(
            file.filename or "audio.webm",
            content,
            file.content_type or "audio/webm",
        )
    except TranscriptionError as caught:
        return JSONResponse(status_code=caught.status_code, content={"detail": str(caught)})
    except Exception:
        logger.exception("Transkription fehlgeschlagen")
        return JSONResponse(status_code=502, content={"detail": "Transkription fehlgeschlagen"})

    if text is None:
        return JSONResponse(
            status_code=503,
            content={"detail": "Transkription nicht konfiguriert: OPENAI-Key fehlt"},
        )

    return TranscribeResponse(text=text or "")
