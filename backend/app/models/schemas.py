from enum import Enum
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints


class Language(str, Enum):
    de = "DE"
    en = "EN"
    fr = "FR"
    es = "ES"
    it = "IT"
    pt = "PT"
    nl = "NL"
    pl = "PL"
    ru = "RU"
    uk = "UK"
    tr = "TR"
    sv = "SV"
    da = "DA"
    no = "NO"
    fi = "FI"
    cs = "CS"
    ro = "RO"
    hu = "HU"
    el = "EL"
    ja = "JA"
    zh = "ZH"
    ko = "KO"
    ar = "AR"


class WritingStyle(str, Enum):
    neutral = "Neutral"
    formal = "Formell"
    casual = "Locker"
    academic = "Akademisch"


class AnalysisMode(str, Enum):
    check = "Prüfen"
    edit = "Lektorieren"
    translate = "Übersetzen"


OpenCodeModel = Annotated[str, StringConstraints(
    strip_whitespace=True,
    max_length=200,
    pattern=r"^(openai|opencode-go|opencode)/[A-Za-z0-9][A-Za-z0-9._:/-]*$",
)]


Category = Literal["Rechtschreibung", "Grammatik", "Zeichensetzung", "Stil"]
Severity = Literal["Fehler", "Warnung", "Vorschlag"]


class CheckRequest(BaseModel):
    include_findings: bool = False
    text: str = Field(default="", max_length=50_000)
    source_language: Language = Language.de
    target_language: Language = Language.de
    style: WritingStyle = WritingStyle.neutral
    model: OpenCodeModel = "openai/gpt-6-luna"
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


class CheckFindings(BaseModel):
    source: Literal["KI", "Lokal"]
    hits: dict[str, int]


class CheckResponse(BaseModel):
    learning: CheckFindings | None = None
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


class FollowUpMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4_000)


class FollowUpRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2_000)
    original_text: str = Field(default="", max_length=50_000)
    corrected_text: str = Field(default="", max_length=50_000)
    explanation: str = Field(default="", max_length=8_000)
    comments: list[EditorialComment] = Field(default_factory=list, max_length=8)
    source_language: Language = Language.de
    target_language: Language = Language.de
    style: WritingStyle = WritingStyle.neutral
    model: OpenCodeModel = "openai/gpt-6-luna"
    mode: AnalysisMode = AnalysisMode.check
    history: list[FollowUpMessage] = Field(default_factory=list, max_length=12)


class FollowUpResponse(BaseModel):
    answer: str


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=50_000)
    source_language: Language | Literal["AUTO"] = "AUTO"
    target_language: Language = Language.en
    style: WritingStyle = WritingStyle.neutral
    model: OpenCodeModel = "openai/gpt-6-luna"
    alternatives: bool = True


class TranslateResponse(BaseModel):
    translation: str
    detected_source_language: Language | None = None
    alternatives: list[str] = Field(default_factory=list)
    explanation: str
