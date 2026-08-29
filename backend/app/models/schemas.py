from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class Language(str, Enum):
    de = "DE"
    en = "EN"


class WritingStyle(str, Enum):
    neutral = "Neutral"
    formal = "Formell"
    casual = "Locker"
    academic = "Akademisch"


class AnalysisMode(str, Enum):
    check = "Prüfen"
    edit = "Lektorieren"


class OpenCodeModel(str, Enum):
    glm_52 = "opencode-go/glm-5.2"
    glm_51 = "opencode-go/glm-5.1"
    kimi_k27_code = "opencode-go/kimi-k2.7-code"
    kimi_k26 = "opencode-go/kimi-k2.6"
    mimo_v25 = "opencode-go/mimo-v2.5"
    mimo_v25_pro = "opencode-go/mimo-v2.5-pro"
    minimax_m3 = "opencode-go/minimax-m3"
    minimax_m27 = "opencode-go/minimax-m2.7"
    qwen37_max = "opencode-go/qwen3.7-max"
    qwen37_plus = "opencode-go/qwen3.7-plus"
    qwen36_plus = "opencode-go/qwen3.6-plus"
    deepseek_v4_pro = "opencode-go/deepseek-v4-pro"
    deepseek_v4_flash = "opencode-go/deepseek-v4-flash"
    gpt41_nano = "openai/gpt-4.1-nano"


Category = Literal["Rechtschreibung", "Grammatik", "Zeichensetzung", "Stil"]
Severity = Literal["Fehler", "Warnung", "Vorschlag"]


class CheckRequest(BaseModel):
    text: str = Field(default="", max_length=50_000)
    source_language: Language = Language.de
    target_language: Language = Language.de
    style: WritingStyle = WritingStyle.neutral
    model: OpenCodeModel = OpenCodeModel.qwen37_plus
    mode: AnalysisMode = AnalysisMode.check


class Issue(BaseModel):
    id: str
    start: int
    end: int
    category: Category
    severity: Severity
    message: str
    explanation: str
    suggestions: list[str] = Field(default_factory=list)
    rationale: str


class EditorialComment(BaseModel):
    category: Literal["Ausdruck", "Stil", "Lesbarkeit"]
    title: str
    comment: str
    original: str = ""
    suggestion: str = ""


class CheckResponse(BaseModel):
    corrected_text: str
    explanation: str
    stats: dict[str, int]
    comments: list[EditorialComment] = Field(default_factory=list)


class CorrectRequest(BaseModel):
    text: str = Field(default="", max_length=50_000)
    language: Language = Language.de
    style: WritingStyle = WritingStyle.neutral


class CorrectResponse(BaseModel):
    corrected_text: str
    applied_issue_ids: list[str]


class RephraseRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5_000)
    style: WritingStyle = WritingStyle.neutral
    language: Language = Language.de


class RephraseResponse(BaseModel):
    variants: list[str]


class SynonymResponse(BaseModel):
    word: str
    synonyms: list[str]


class TranscribeResponse(BaseModel):
    text: str


class SpeechRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4_096)
    language: Language = Language.de
