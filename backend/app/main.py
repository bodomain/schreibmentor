from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers import database, correction, speech, text_analysis, transcribe, translation

app = FastAPI(
    title="Schreibmentor",
    description="KI-gestuetzte Analyse, Korrektur und Uebersetzung von Texten.",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8619", "http://127.0.0.1:8619"],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):86[12][0-9]",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(database.router, prefix="/api", tags=["database"])
app.include_router(text_analysis.router, prefix="/api", tags=["analysis"])
app.include_router(correction.router, prefix="/api", tags=["correction"])
app.include_router(transcribe.router, prefix="/api", tags=["transcribe"])
app.include_router(speech.router, prefix="/api", tags=["speech"])
app.include_router(translation.router, prefix="/api", tags=["translation"])


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
