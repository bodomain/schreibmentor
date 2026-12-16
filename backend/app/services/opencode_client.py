import os
import json
import re
import uuid
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv

from app.models.schemas import EditorialComment, Issue, Language
from app.prompts.analysis import (
    ANALYSIS_PROMPT,
    editorial_prompt,
    followup_context,
    orthography_prompt,
    translation_prompt,
)
from app.services.text_processor import make_issue


PROJECT_ROOT = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(PROJECT_ROOT / "backend" / ".env", override=False)


OPENCODE_GO_URL = "https://opencode.ai/inference/go/openai/v1/chat/completions"
OPENCODE_ZEN_URL = "https://opencode.ai/inference/openai/v1/chat/completions"
OPENAI_URL = "https://api.openai.com/v1/chat/completions"


class LLMProviderError(RuntimeError):
    """A provider failure that is safe to display to the user."""


def current_opencode_url(url: str) -> str:
    for old, new in [
        ("https://opencode.ai/zen/go/v1/", "https://opencode.ai/inference/go"),
        ("https://opencode.ai/zen/v1/", "https://opencode.ai/inference"),
        ("https://opencode.ai/inference/go/v1/", "https://opencode.ai/inference/go"),
        ("https://opencode.ai/inference/v1/", "https://opencode.ai/inference"),
    ]:
        if url.startswith(old):
            path = url.removeprefix(old)
            namespace = "anthropic" if path == "messages" else "openai"
            return f"{new}/{namespace}/v1/{path}"
    return url


def opencode_model_url(url: str, model: str) -> str:
    # Explicit custom gateways keep their configured protocol and full URL.
    suffix = "/openai/v1/chat/completions"
    if not url.startswith("https://opencode.ai/inference/") or not url.endswith(suffix):
        return url
    base = url.removesuffix(suffix)
    if model.startswith(("qwen", "claude-")) or (model.startswith("minimax-") and model != "minimax-m3.1-flash"):
        return base + "/anthropic/v1/messages"
    if model.startswith(("gpt-", "grok-", "muse-")):
        return base + "/openai/v1/responses"
    return url


class OpenCodeClient:
    """OpenCode inference and OpenAI adapter for text completion workflows."""

    def __init__(self) -> None:
        self.opencode_api_key = os.getenv("OPENCODE_API_KEY") or os.getenv("OPENCODE_GO_API_KEY")
        self.opencode_go_api_key = os.getenv("OPENCODE_GO_API_KEY") or os.getenv("OPENCODE_API_KEY")
        self.opencode_api_url = current_opencode_url(os.getenv("OPENCODE_API_URL") or OPENCODE_GO_URL)
        self.opencode_zen_api_url = current_opencode_url(os.getenv("OPENCODE_ZEN_API_URL") or OPENCODE_ZEN_URL)
        self.openai_api_key = os.getenv("OPENAI_API_KEY") or os.getenv("OPENAI")
        self.openai_api_url = os.getenv("OPENAI_API_URL", OPENAI_URL)
        self.model = os.getenv("OPENCODE_MODEL", "opencode-go/qwen3.7-plus")
        self.timeout = float(os.getenv("OPENCODE_TIMEOUT_SECONDS", "90"))
        # OpenCode Go requires a stable session ID so requests can be routed and
        # prompt caching can work. Keep one per client instance, overridable via env.
        self.session_id = os.getenv("OPENCODE_SESSION_ID") or f"schreibmentor-{uuid.uuid4().hex[:12]}"
        self.user_agent = os.getenv("OPENCODE_USER_AGENT", "schreibmentor/0.1")

    def _headers(self, key: str, url: str) -> dict[str, str]:
        """Build request headers, adding the OpenCode session header where required."""
        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": self.user_agent,
        }
        if "opencode.ai" in url:
            headers["x-opencode-session"] = self.session_id
        if url.endswith("/messages"):
            headers["anthropic-version"] = "2023-06-01"
        return headers

    def _resolve_endpoint(self, model: str | None) -> tuple[str, str, str]:
        raw = model or self.model
        if raw.startswith("openai/"):
            return self.openai_api_url, self.openai_api_key or "", raw.removeprefix("openai/")
        if raw.startswith("opencode/"):
            bare = raw.removeprefix("opencode/")
            return opencode_model_url(self.opencode_zen_api_url, bare), self.opencode_api_key or "", bare
        bare = raw.removeprefix("opencode-go/")
        return opencode_model_url(self.opencode_api_url, bare), self.opencode_go_api_key or "", bare

    def _is_configured(self, model: str | None) -> bool:
        raw = model or self.model
        if raw.startswith("openai/"):
            return bool(self.openai_api_key)
        if not raw.startswith("opencode/"):
            return bool(self.opencode_go_api_key)
        return bool(self.opencode_api_key)

    async def _post(
        self, client: httpx.AsyncClient, url: str, *, headers: dict[str, str], json: dict[str, Any],
    ) -> httpx.Response:
        payload = protocol_request(url, json)
        provider = "OpenCode Go" if "/go/" in url else "OpenCode" if "opencode.ai" in url else "OpenAI"
        try:
            response = await client.post(url, headers=headers, json=payload)
        except httpx.ConnectTimeout as error:
            raise LLMProviderError(
                f"Die Verbindung zu {provider} konnte nicht rechtzeitig aufgebaut werden. Bitte Netzwerk und DNS-Einstellungen prüfen."
            ) from error
        except httpx.ConnectError as error:
            raise LLMProviderError(
                f"{provider} ist derzeit nicht erreichbar. Bitte die Netzwerkverbindung und DNS-Einstellungen prüfen."
            ) from error
        except httpx.ReadTimeout as error:
            raise LLMProviderError(
                f"Die Antwort von {provider} hat zu lange gedauert. Bitte erneut versuchen oder einen kürzeren Text verwenden."
            ) from error
        if response.is_error:
            try:
                error = response.json().get("error", {})
                code = error.get("code") if isinstance(error, dict) else None
            except (ValueError, AttributeError):
                code = None
            if code == "api_key_expired":
                message = f"Der API-Schlüssel für {provider} ist abgelaufen. Bitte einen neuen Schlüssel im Backend hinterlegen."
            elif response.status_code == 401:
                message = f"{provider} hat den API-Schlüssel abgelehnt. Bitte den hinterlegten Schlüssel prüfen."
            elif response.status_code == 404:
                message = f"Das gewählte Modell oder der Endpoint ist bei {provider} nicht verfügbar."
            elif response.status_code == 429:
                message = f"Das Anfragelimit oder Guthaben bei {provider} ist ausgeschöpft."
            else:
                message = f"{provider} hat die Anfrage abgelehnt (HTTP {response.status_code})."
            raise LLMProviderError(message)
        return response

    async def analyze(self, text: str, language: str, style: str, timeout_seconds: float | None = None) -> list[Issue]:
        if not self._is_configured(self.model):
            return []

        prompt = ANALYSIS_PROMPT.format(text=text, language=language, style=style)
        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(self.model)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await self._post(
                client,
                url,
                headers=self._headers(key, url),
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
                    **completion_parameters(self.model, 700, temperature_for_model(bare_model)),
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
        language: str = "DE",
        target_language: str | None = None,
        style: str = "Neutral",
    ) -> tuple[str, str]:
        if not self._is_configured(model):
            raise RuntimeError("Kein LLM für die Orthografieprüfung konfiguriert.")

        resolved_target = target_language or language
        prompt = orthography_prompt(
            text=text,
            source_language=language,
            target_language=resolved_target,
            style=style,
        )
        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(model)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await self._post(
                client,
                url,
                headers=self._headers(key, url),
                json={
                    "model": bare_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                f"Du korrigierst einen Text von {language} nach {resolved_target}. "
                                "Bei unterschiedlichen Sprachen lieferst du eine korrigierte, natürliche Übersetzung. "
                                "Antworte ausschließlich mit JSON im Format "
                                "{\"corrected_text\":\"...\",\"explanation\":\"...\"}."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    **completion_parameters(model or self.model, 1800, temperature_for_model(bare_model)),
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return normalize_orthography_response(response.json(), text)

    async def proofread(
        self,
        text: str,
        language: str,
        target_language: str | None,
        style: str,
        model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, str, list[EditorialComment]]:
        if not self._is_configured(model):
            raise RuntimeError("Kein LLM für das Lektorat konfiguriert.")

        resolved_target = target_language or language
        prompt = editorial_prompt(
            text=text,
            source_language=language,
            target_language=resolved_target,
            style=style,
        )
        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(model)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await self._post(
                client,
                url,
                headers=self._headers(key, url),
                json={
                    "model": bare_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                f"Du lektorierst einen Text von {language} nach {resolved_target}. "
                                "Bei unterschiedlichen Sprachen lieferst du eine lektorierte, natürliche Übersetzung. "
                                "Bewahre Inhalt und Fakten, verbessere aber Ausdruck, Stil und Lesbarkeit. "
                                "Antworte ausschließlich mit JSON im vorgegebenen Format."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    **completion_parameters(model or self.model, 3200, temperature_for_editorial_model(bare_model)),
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return normalize_editorial_response(response.json(), text)

    async def translate(
        self,
        text: str,
        *,
        source_language: str,
        target_language: str,
        style: str = "Neutral",
        alternatives: bool = True,
        model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> tuple[str, list[str], str | None, str]:
        if not self._is_configured(model):
            raise RuntimeError("Kein Sprachmodell für die Übersetzung konfiguriert.")

        prompt = translation_prompt(
            text=text,
            source_language=source_language,
            target_language=target_language,
            style=style,
            alternatives=alternatives,
        )
        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(model)
        token_limit = max(1800, min(8000, int(len(text) * 2.2) + 800))
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await self._post(
                client,
                url,
                headers=self._headers(key, url),
                json={
                    "model": bare_model,
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                f"Du bist ein professioneller Übersetzer von {source_language} nach {target_language}. "
                                "Übersetze vollständig, präzise und natürlich. Behalte Formatierung und Struktur bei. "
                                "Antworte ausschließlich mit validem JSON im vorgegebenen Format."
                            ),
                        },
                        {"role": "user", "content": prompt},
                    ],
                    **completion_parameters(model or self.model, token_limit, temperature_for_translation_model(bare_model)),
                    "response_format": {"type": "json_object"},
                },
            )
            response.raise_for_status()
            return normalize_translation_response(
                response.json(),
                fallback_text=text,
                source_language=source_language,
                target_language=target_language,
            )

    async def answer_followup(
        self,
        *,
        question: str,
        original_text: str,
        corrected_text: str,
        explanation: str,
        comments: list[dict[str, str]],
        source_language: str,
        target_language: str,
        style: str,
        mode: str,
        history: list[dict[str, str]],
        model: str | None = None,
        timeout_seconds: float | None = None,
    ) -> str:
        if not self._is_configured(model):
            raise RuntimeError("Kein Sprachmodell für Rückfragen konfiguriert.")

        context = followup_context(
            original_text=original_text,
            corrected_text=corrected_text,
            explanation=explanation,
            comments=comments,
            source_language=source_language,
            target_language=target_language,
            style=style,
            mode=mode,
        )
        messages: list[dict[str, str]] = [
            {
                "role": "system",
                "content": (
                    "Du bist der Schreibassistent, der diesen Text gerade geprüft, lektoriert oder übersetzt hat. "
                    "Beantworte Rückfragen knapp, konkret und auf Deutsch. "
                    "Nenne die relevante Stelle und die Regel oder den stilistischen Grund. "
                    "Erfinde keine Fakten und keine Korrekturen, die nicht aus dem Text folgen. "
                    "Wenn etwas nicht aus dem Kontext hervorgeht, sage das in einem Satz. "
                    "Antworte in normalem Text, nicht als JSON."
                ),
            },
            {"role": "user", "content": context},
        ]
        for item in history[-8:]:
            role = item.get("role")
            content = str(item.get("content") or "").strip()
            if role in {"user", "assistant"} and content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": question.strip()})

        timeout = timeout_seconds if timeout_seconds is not None else self.timeout
        url, key, bare_model = self._resolve_endpoint(model)
        async with httpx.AsyncClient(timeout=httpx.Timeout(timeout, connect=5)) as client:
            response = await self._post(
                client,
                url,
                headers=self._headers(key, url),
                json={
                    "model": bare_model,
                    "messages": messages,
                    **completion_parameters(model or self.model, 900, temperature_for_model(bare_model)),
                },
            )
            response.raise_for_status()
            answer = extract_message_text(response.json())
        if not answer:
            raise RuntimeError("Die Antwort des Sprachmodells war leer.")
        return answer


def protocol_request(url: str, payload: dict[str, Any]) -> dict[str, Any]:
    if url.endswith("/messages"):
        return {
            "model": payload["model"],
            "system": "\n".join(item["content"] for item in payload["messages"] if item["role"] == "system"),
            "messages": [item for item in payload["messages"] if item["role"] != "system"],
            "max_tokens": payload.get("max_tokens", payload.get("max_completion_tokens", 1800)),
            "temperature": payload.get("temperature", 0.1),
        }
    if url.endswith("/responses"):
        result: dict[str, Any] = {
            "model": payload["model"],
            "input": payload["messages"],
            "max_output_tokens": payload.get("max_tokens", payload.get("max_completion_tokens", 1800)),
            "store": False,
        }
        if "response_format" in payload:
            result["text"] = {"format": payload["response_format"]}
        if "temperature" in payload:
            result["temperature"] = payload["temperature"]
        if payload["model"] in {"gpt-6-luna", "gpt-5.6-luna"}:
            result["reasoning"] = {"effort": "none"}
        return result
    return payload


def completion_parameters(model: str, token_limit: int, temperature: float) -> dict[str, Any]:
    if model == "openai/gpt-6-luna":
        # Keep correction requests fast and allow temperature with this model.
        return {
            "max_completion_tokens": token_limit,
            "reasoning_effort": "none",
            "temperature": temperature,
        }
    if model.startswith("openai/"):
        # Other OpenAI models keep their own sampling and reasoning defaults.
        return {"max_completion_tokens": token_limit}
    return {"max_tokens": token_limit, "temperature": temperature}


def temperature_for_model(model: str) -> float:
    if model.startswith("kimi-"):
        return 1
    return 0.1


def temperature_for_editorial_model(model: str) -> float:
    if model.startswith("kimi-"):
        return 1
    return 0.25


def temperature_for_translation_model(model: str) -> float:
    if model.startswith("kimi-"):
        return 1
    return 0.2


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


def normalize_editorial_response(
    payload: dict[str, Any] | list[Any],
    fallback_text: str,
) -> tuple[str, str, list[EditorialComment]]:
    content = _extract_content(payload)
    parsed = _loads_json(content) if isinstance(content, str) else content
    if not isinstance(parsed, dict):
        return fallback_text, "Die LLM-Antwort konnte nicht strukturiert ausgewertet werden.", []

    corrected, explanation = normalize_orthography_response(parsed, fallback_text)
    raw_comments = parsed.get("comments") or parsed.get("Kommentare") or parsed.get("suggestions") or []
    if not isinstance(raw_comments, list):
        raw_comments = []

    comments: list[EditorialComment] = []
    for raw in raw_comments[:6]:
        if not isinstance(raw, dict):
            continue
        category = _coerce(
            raw.get("category") or raw.get("Kategorie"),
            {"ausdruck": "Ausdruck", "stil": "Stil", "lesbarkeit": "Lesbarkeit"},
            "Stil",
        )
        comments.append(
            EditorialComment(
                category=category,  # type: ignore[arg-type]
                title=str(raw.get("title") or raw.get("Titel") or "Formulierung schärfen"),
                comment=str(raw.get("comment") or raw.get("Kommentar") or raw.get("explanation") or ""),
                original=str(raw.get("original") or raw.get("Original") or ""),
                suggestion=str(raw.get("suggestion") or raw.get("Vorschlag") or ""),
            )
        )
    return corrected, explanation, comments


LANGUAGE_ALIASES = {
    "de": "DE", "deu": "DE", "german": "DE", "deutsch": "DE",
    "en": "EN", "eng": "EN", "english": "EN", "englisch": "EN",
    "fr": "FR", "fra": "FR", "french": "FR", "französisch": "FR",
    "es": "ES", "spa": "ES", "spanish": "ES", "spanisch": "ES",
    "it": "IT", "ita": "IT", "italian": "IT", "italienisch": "IT",
    "pt": "PT", "por": "PT", "portuguese": "PT", "portugiesisch": "PT",
    "nl": "NL", "nld": "NL", "dutch": "NL", "niederländisch": "NL",
    "pl": "PL", "pol": "PL", "polish": "PL", "polnisch": "PL",
    "ru": "RU", "rus": "RU", "russian": "RU", "russisch": "RU",
    "uk": "UK", "ukr": "UK", "ukrainian": "UK", "ukrainisch": "UK",
    "tr": "TR", "tur": "TR", "turkish": "TR", "türkisch": "TR",
    "sv": "SV", "swe": "SV", "swedish": "SV", "schwedisch": "SV",
    "da": "DA", "dan": "DA", "danish": "DA", "dänisch": "DA",
    "no": "NO", "nor": "NO", "norwegian": "NO", "norwegisch": "NO",
    "fi": "FI", "fin": "FI", "finnish": "FI", "finnisch": "FI",
    "cs": "CS", "ces": "CS", "czech": "CS", "tschechisch": "CS",
    "ro": "RO", "ron": "RO", "romanian": "RO", "rumänisch": "RO",
    "hu": "HU", "hun": "HU", "hungarian": "HU", "ungarisch": "HU",
    "el": "EL", "ell": "EL", "greek": "EL", "griechisch": "EL",
    "ja": "JA", "jpn": "JA", "japanese": "JA", "japanisch": "JA",
    "zh": "ZH", "zho": "ZH", "chinese": "ZH", "chinesisch": "ZH",
    "ko": "KO", "kor": "KO", "korean": "KO", "koreanisch": "KO",
    "ar": "AR", "ara": "AR", "arabic": "AR", "arabisch": "AR",
}


def normalize_language_code(value: Any) -> str | None:
    if value is None:
        return None
    normalized = str(value).strip().lower().replace("_", "-")
    if not normalized:
        return None
    if normalized in LANGUAGE_ALIASES:
        return LANGUAGE_ALIASES[normalized]
    base = normalized.split("-", 1)[0]
    if base in LANGUAGE_ALIASES:
        return LANGUAGE_ALIASES[base]
    for language in Language:
        if language.value.lower() == normalized:
            return language.value
    return None


def normalize_translation_response(
    payload: dict[str, Any] | list[Any],
    *,
    fallback_text: str,
    source_language: str,
    target_language: str,
) -> tuple[str, list[str], str | None, str]:
    content = _extract_content(payload)
    detected_source = None if source_language == "AUTO" else normalize_language_code(source_language)
    if source_language == "AUTO":
        detected_source = None

    parsed: Any = content
    if isinstance(content, str):
        parsed = _loads_json(content)
        if not isinstance(parsed, dict) or not parsed:
            stripped = content.strip()
            if stripped and not stripped.startswith(("{", "[")):
                return stripped, [], detected_source, "Übersetzung abgeschlossen."
            parsed = {}

    if not isinstance(parsed, dict):
        return fallback_text, [], detected_source, "Die Übersetzungsantwort konnte nicht strukturiert ausgewertet werden."

    translation = (
        parsed.get("translation")
        or parsed.get("translated_text")
        or parsed.get("translatedText")
        or parsed.get("übersetzung")
        or parsed.get("Übersetzung")
        or parsed.get("text")
    )
    if not isinstance(translation, str) or not translation.strip():
        translation = fallback_text
    translation = translation.strip()

    raw_alternatives = (
        parsed.get("alternatives")
        or parsed.get("alternative_translations")
        or parsed.get("Alternativen")
        or []
    )
    if isinstance(raw_alternatives, str):
        raw_alternatives = [raw_alternatives]
    alternatives: list[str] = []
    if isinstance(raw_alternatives, list):
        for item in raw_alternatives:
            if not isinstance(item, str):
                continue
            candidate = item.strip()
            if not candidate or candidate == translation or candidate in alternatives:
                continue
            alternatives.append(candidate)
            if len(alternatives) >= 2:
                break

    if source_language == "AUTO":
        detected_source = normalize_language_code(
            parsed.get("detected_source_language")
            or parsed.get("detected_language")
            or parsed.get("source_language")
            or parsed.get("erkannte_sprache")
        )
        if detected_source is None:
            try:
                from app.services.language_utils import detect_language

                detected_source = detect_language(fallback_text)
            except Exception:
                detected_source = None

    explanation = (
        parsed.get("explanation")
        or parsed.get("Erklärung")
        or parsed.get("Erlaeuterung")
        or "Übersetzung abgeschlossen."
    )
    return translation, alternatives, detected_source, str(explanation).strip() or "Übersetzung abgeschlossen."


def extract_message_text(payload: dict[str, Any] | list[Any]) -> str:
    content = _extract_content(payload)
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(item["text"])
        return "\n".join(part.strip() for part in parts if part.strip())
    return ""


def _extract_content(payload: dict[str, Any] | list[Any]) -> Any:
    if isinstance(payload, dict):
        choices = payload.get("choices")
        if isinstance(choices, list) and choices:
            message = choices[0].get("message") if isinstance(choices[0], dict) else None
            if isinstance(message, dict):
                if isinstance(message.get("content"), str):
                    return message["content"]
                if isinstance(message.get("content"), list):
                    return _text_parts(message["content"])
        if isinstance(payload.get("content"), list):
            return _text_parts(payload["content"])
        if isinstance(payload.get("output"), list):
            if payload.get("status") == "incomplete":
                raise LLMProviderError("Die Modellantwort wurde vorzeitig beendet. Bitte einen kürzeren Text versuchen.")
            return "\n".join(
                _text_parts(item.get("content", []))
                for item in payload["output"] if isinstance(item, dict) and item.get("type") == "message"
            )
        return payload
    return payload


def _text_parts(parts: list[Any]) -> str:
    return "\n".join(
        part["text"] for part in parts
        if isinstance(part, dict) and part.get("type") in {"text", "output_text"} and isinstance(part.get("text"), str)
    )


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
