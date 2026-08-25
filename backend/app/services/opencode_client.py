import os
import json
import re
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

from app.models.schemas import Issue
from app.prompts.analysis import ANALYSIS_PROMPT
from app.services.text_processor import make_issue


PROJECT_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(PROJECT_ROOT / "backend" / ".env", override=False)


OPENCODE_GO_URL = "https://opencode.ai/zen/go/v1/chat/completions"
OPENCODE_ZEN_URL = "https://opencode.ai/zen/v1/chat/completions"
OPENAI_URL = "https://api.openai.com/v1/chat/completions"


class OpenCodeClient:
    """Chat-completions adapter supporting OpenCode (zen) and OpenAI backends."""

    def __init__(self) -> None:
        self.opencode_api_key = os.getenv("OPENCODE_API_KEY") or os.getenv("OPENCODE_GO_API_KEY")
        self.opencode_api_url = os.getenv("OPENCODE_API_URL", OPENCODE_GO_URL)
        self.openai_api_key = os.getenv("OPENAI_API_KEY") or os.getenv("OPENAI")
        self.openai_api_url = os.getenv("OPENAI_API_URL", OPENAI_URL)
        self.model = os.getenv("OPENCODE_MODEL", "opencode-go/qwen3.7-plus")
        self.timeout = float(os.getenv("OPENCODE_TIMEOUT_SECONDS", "90"))

    def _resolve_endpoint(self, model: str | None) -> tuple[str, str, str]:
        raw = model or self.model
        if raw.startswith("openai/"):
            return self.openai_api_url, self.openai_api_key or "", raw.removeprefix("openai/")
        if raw.startswith("opencode/"):
            return OPENCODE_ZEN_URL, self.opencode_api_key or "", raw.removeprefix("opencode/")
        return self.opencode_api_url, self.opencode_api_key or "", raw.removeprefix("opencode-go/")

    def _is_configured(self, model: str | None) -> bool:
        raw = model or self.model
        if raw.startswith("openai/"):
            return bool(self.openai_api_key)
        return bool(self.opencode_api_key)

    async def analyze(self, text: str, locale: str, style: str, timeout_seconds: float | None = None) -> list[Issue]:
        if not self._is_configured(self.model):
            return []

        prompt = ANALYSIS_PROMPT.format(text=text, locale=locale, style=style)
        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(self.model)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await client.post(
                url,
                headers={"Authorization": f"Bearer {key}"},
                json={
                    "model": bare_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "Du bist ein schneller deutscher Korrektor. Denke nicht sichtbar. "
                                "Antworte ausschliesslich mit kompaktem JSON im Format {\"issues\": [...]}."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": temperature_for_model(bare_model),
                    "max_tokens": 700,
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return normalize_issues(response.json(), text)
        return []

    async def check_orthography(
        self,
        text: str,
        model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, str]:
        if not self._is_configured(model):
            return text, "Kein LLM konfiguriert; der Text wurde unveraendert zurueckgegeben."

        prompt = (
            "Pruefe die Orthographie. Gebe die korrigierte Fassung zurueck und eine kurze "
            "Erlaeuterung der Korrekturen.\n\n"
            f"Text:\n{text}"
        )
        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(model)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await client.post(
                url,
                headers={"Authorization": f"Bearer {key}"},
                json={
                    "model": bare_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "Du bist ein deutscher Orthografie-Korrektor. Antworte ausschliesslich "
                                "mit JSON im Format {\"corrected_text\":\"...\",\"explanation\":\"...\"}."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": temperature_for_model(bare_model),
                    "max_tokens": 1800,
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return normalize_orthography_response(response.json(), text)


def temperature_for_model(model: str) -> float:
    if model.startswith("kimi-"):
        return 1
    return 0.1


def normalize_issues(payload: dict[str, Any] | list[Any], text: str) -> list[Issue]:
    content = _extract_content(payload)
    parsed = _loads_json(content) if isinstance(content, str) else payload
    raw_issues = parsed.get("issues", parsed) if isinstance(parsed, dict) else parsed
    if not isinstance(raw_issues, list):
        return []

    issues: list[Issue] = []
    for raw in raw_issues:
        if not isinstance(raw, dict):
            continue
        issue = _raw_issue_to_model(raw, text)
        if issue is not None:
            issues.append(issue)
    return sorted(_dedupe_issues(issues), key=lambda issue: (issue.start, issue.end, issue.category))


def normalize_orthography_response(payload: dict[str, Any] | list[Any], fallback_text: str) -> tuple[str, str]:
    content = _extract_content(payload)
    parsed = _loads_json(content) if isinstance(content, str) else content
    if not isinstance(parsed, dict):
        return fallback_text, "Die LLM-Antwort konnte nicht strukturiert ausgewertet werden."

    corrected = (
        parsed.get("corrected_text")
        or parsed.get("correctedText")
        or parsed.get("korrigierte_fassung")
        or parsed.get("Korrigierte Fassung")
        or fallback_text
    )
    explanation = (
        parsed.get("explanation")
        or parsed.get("Erlaeuterung")
        or parsed.get("Erklärung")
        or parsed.get("Kurzbegruendung")
        or "Keine Erlaeuterung erhalten."
    )
    return str(corrected), str(explanation)


def _extract_content(payload: dict[str, Any] | list[Any]) -> Any:
    if isinstance(payload, dict):
        choices = payload.get("choices")
        if isinstance(choices, list) and choices:
            message = choices[0].get("message") if isinstance(choices[0], dict) else None
            if isinstance(message, dict) and isinstance(message.get("content"), str):
                return message["content"]
        return payload
    return payload


def _loads_json(content: str) -> Any:
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", content, flags=re.DOTALL)
        if not match:
            return {}
        try:
            return json.loads(match.group(0))
        except json.JSONDecodeError:
            return {}


def _raw_issue_to_model(raw: dict[str, Any], text: str) -> Issue | None:
    try:
        start = int(raw.get("start", raw.get("start_index", raw.get("Start", 0))))
        end = int(raw.get("end", raw.get("end_index", raw.get("End", start))))
    except (TypeError, ValueError):
        return None

    category = _coerce(raw.get("category") or raw.get("Kategorie"), {
        "rechtschreibung": "Rechtschreibung",
        "orthografie": "Rechtschreibung",
        "grammatik": "Grammatik",
        "zeichensetzung": "Zeichensetzung",
        "interpunktion": "Zeichensetzung",
        "stil": "Stil",
    }, "Stil")
    severity = _coerce(raw.get("severity") or raw.get("Schweregrad"), {
        "fehler": "Fehler",
        "warnung": "Warnung",
        "vorschlag": "Vorschlag",
    }, "Vorschlag")
    suggestions = raw.get("suggestions") or raw.get("Korrekturvorschlaege") or raw.get("Korrekturvorschläge") or []
    if isinstance(suggestions, str):
        suggestions = [suggestions]
    if not isinstance(suggestions, list):
        suggestions = []

    return make_issue(
        text=text,
        start=start,
        end=end,
        category=category,
        severity=severity,
        message=str(raw.get("message") or raw.get("Problem") or "LLM-Hinweis"),
        explanation=str(raw.get("explanation") or raw.get("Erklaerung") or raw.get("Erklärung") or ""),
        suggestions=[str(item) for item in suggestions],
        rationale=str(raw.get("rationale") or raw.get("Begruendung") or raw.get("Begründung") or ""),
    )


def _coerce(value: Any, mapping: dict[str, str], fallback: str) -> str:
    normalized = str(value or "").strip().lower()
    return mapping.get(normalized, fallback)


def _dedupe_issues(issues: list[Issue]) -> list[Issue]:
    seen: set[tuple[int, int, str, str]] = set()
    unique: list[Issue] = []
    for issue in issues:
        key = (issue.start, issue.end, issue.category, issue.message)
        if key in seen:
            continue
        seen.add(key)
        unique.append(issue)
    return unique
