from __future__ import annotations

import hashlib
import html
import re

from app.models.schemas import Issue, Locale, WritingStyle


COMMON_REPLACEMENTS = {
    "das daß": "das dass",
    "Standart": "Standard",
    "Packet": "Paket",
    "Pruefung": "Prüfung",
    "Pruefen": "Prüfen",
    "pruefen": "prüfen",
    "prueft": "prüft",
    "geprueft": "geprüft",
    "fuer": "für",
    "ueber": "über",
    "koennen": "können",
    "muessen": "müssen",
    "moeglich": "möglich",
    "haeufig": "häufig",
    "saetze": "sätze",
    "woerter": "wörter",
    "gruesse": "grüße",
    "groesse": "größe",
    "Vorschlaege": "Vorschläge",
    "vorschlaege": "vorschläge",
    "nähmlich": "nämlich",
    "nämlichh": "nämlich",
    "wiederspiegeln": "widerspiegeln",
    "vorraus": "voraus",
    "einzigste": "einzige",
    "desweiteren": "des Weiteren",
    "im vorraus": "im Voraus",
}

SYNONYMS = {
    "gut": ["solide", "ueberzeugend", "gelungen", "stark"],
    "schlecht": ["mangelhaft", "schwach", "unzureichend"],
    "wichtig": ["bedeutsam", "zentral", "entscheidend"],
    "schnell": ["zuegig", "rasch", "effizient"],
    "machen": ["erledigen", "umsetzen", "ausfuehren"],
    "sagen": ["erklaeren", "ausfuehren", "betonen"],
    "text": ["Beitrag", "Abschnitt", "Manuskript"],
}

FILLER_WORDS = {
    "eigentlich",
    "irgendwie",
    "quasi",
    "sozusagen",
    "halt",
    "wirklich",
    "sehr",
    "ziemlich",
}

CATEGORY_PREFIX = {
    "Rechtschreibung": "sp",
    "Grammatik": "gr",
    "Zeichensetzung": "pu",
    "Stil": "st",
}


def issue_id(start: int, end: int, category: str, message: str) -> str:
    raw = f"{start}:{end}:{category}:{message}".encode("utf-8")
    return f"{CATEGORY_PREFIX.get(category, 'is')}-{hashlib.sha1(raw).hexdigest()[:8]}"


def make_issue(
    text: str,
    start: int,
    end: int,
    category: str,
    severity: str,
    message: str,
    explanation: str,
    suggestions: list[str],
    rationale: str,
) -> Issue:
    start = max(0, min(start, len(text)))
    end = max(start, min(end, len(text)))
    return Issue(
        id=issue_id(start, end, category, message),
        start=start,
        end=end,
        category=category,  # type: ignore[arg-type]
        severity=severity,  # type: ignore[arg-type]
        message=message,
        explanation=explanation,
        suggestions=suggestions,
        rationale=rationale,
    )


def analyze_text(text: str, locale: Locale, style: WritingStyle) -> list[Issue]:
    issues: list[Issue] = []

    for wrong, right in COMMON_REPLACEMENTS.items():
        for match in re.finditer(re.escape(wrong), text, flags=re.IGNORECASE):
            suggestion = _match_case(match.group(0), right)
            issues.append(
                make_issue(
                    text,
                    match.start(),
                    match.end(),
                    "Rechtschreibung",
                    "Fehler",
                    f"Moegliche Schreibweise: {suggestion}",
                    f"'{match.group(0)}' ist haeufig eine fehlerhafte oder veraltete Schreibweise.",
                    [suggestion],
                    "Die vorgeschlagene Form entspricht der gaengigen deutschen Standardschreibung.",
                )
            )

    for match in re.finditer(r"\b(\w+)(\s+\1\b)+", text, flags=re.IGNORECASE):
        word = match.group(1)
        issues.append(
            make_issue(
                text,
                match.start(),
                match.end(),
                "Grammatik",
                "Fehler",
                "Doppeltes Wort",
                "Direkt wiederholte Woerter wirken wie ein Tippfehler.",
                [word],
                "Eine einzelne Nennung reicht grammatisch aus.",
            )
        )

    for match in re.finditer(r"(^|[.!?]\s+)([a-zäöüß])", text):
        prefix = match.group(1)
        start = match.start(2)
        original = match.group(2)
        issues.append(
            make_issue(
                text,
                start,
                start + 1,
                "Grammatik",
                "Fehler",
                "Satzanfang klein geschrieben",
                "Am Satzanfang wird im Deutschen grossgeschrieben.",
                [original.upper()],
                "Der erste Buchstabe eines Satzes muss gross sein.",
            )
        )

    for match in re.finditer(
        r"\b(der|die|das|ein|eine|einen|einem|einer|dem|den)\s+([a-zäöüß]{4,})\b",
        text,
        flags=re.IGNORECASE,
    ):
        word_start = match.start(2)
        word = match.group(2)
        has_known_spelling_fix = any(word.lower() == wrong.lower() for wrong in COMMON_REPLACEMENTS)
        if word in FILLER_WORDS or has_known_spelling_fix:
            continue
        issues.append(
            make_issue(
                text,
                word_start,
                word_start + len(word),
                "Grammatik",
                "Warnung",
                "Moegliches Nomen klein geschrieben",
                f"'{word}' steht nach einem Artikel und koennte ein Nomen sein.",
                [word[:1].upper() + word[1:]],
                "Nomen werden im Deutschen grossgeschrieben.",
            )
        )

    for match in re.finditer(r"\b[A-Za-zÄÖÜäöüß]+ ,", text):
        issues.append(
            make_issue(
                text,
                match.end() - 2,
                match.end(),
                "Zeichensetzung",
                "Fehler",
                "Leerzeichen vor Komma",
                "Im Deutschen steht vor einem Komma kein Leerzeichen.",
                [","],
                "Das Komma schliesst direkt an das vorherige Wort an.",
            )
        )

    for match in re.finditer(r"\b(" + "|".join(map(re.escape, FILLER_WORDS)) + r")\b", text, re.IGNORECASE):
        issues.append(
            make_issue(
                text,
                match.start(),
                match.end(),
                "Stil",
                "Vorschlag",
                "Fuellwort pruefen",
                f"'{match.group(0)}' kann den Satz abschwaechen.",
                [""],
                "Knappe Formulierungen lesen sich meist praeziser.",
            )
        )

    for sentence_start, sentence in _sentences(text):
        words = re.findall(r"\w+", sentence)
        if len(words) > 28:
            issues.append(
                make_issue(
                    text,
                    sentence_start,
                    sentence_start + len(sentence),
                    "Stil",
                    "Warnung",
                    "Sehr langer Satz",
                    "Lange Saetze erschweren die Lesbarkeit.",
                    [_shorten_sentence(sentence, style)],
                    "Eine kuerzere Struktur hilft Leserinnen und Lesern, den Kern schneller zu erfassen.",
                )
            )

    if locale == Locale.ch:
        for match in re.finditer("ß", text):
            issues.append(
                make_issue(
                    text,
                    match.start(),
                    match.end(),
                    "Rechtschreibung",
                    "Fehler",
                    "Schweizer Rechtschreibung",
                    "In der Schweizer Standardschreibung wird 'ss' statt 'ß' verwendet.",
                    ["ss"],
                    "Die CH-Variante ersetzt das Eszett durch Doppel-s.",
                )
            )

    return sorted(_dedupe(issues), key=lambda issue: (issue.start, issue.end, issue.category))


def corrected_text(text: str, issues: list[Issue]) -> tuple[str, list[str]]:
    selected: list[Issue] = []
    occupied: list[range] = []
    candidates = sorted(
        (
            issue
            for issue in issues
            if issue.severity == "Fehler" and issue.suggestions and issue.suggestions[0] != ""
        ),
        key=lambda item: (item.start, -(item.end - item.start)),
    )

    for issue in candidates:
        current = range(issue.start, issue.end)
        if any(max(current.start, used.start) < min(current.stop, used.stop) for used in occupied):
            continue
        selected.append(issue)
        occupied.append(current)

    applied: list[str] = []
    result = text
    for issue in sorted(selected, key=lambda item: item.start, reverse=True):
        suggestion = issue.suggestions[0]
        result = result[: issue.start] + suggestion + result[issue.end :]
        applied.append(issue.id)
    return result, list(reversed(applied))


def readability_score(text: str) -> int:
    words = re.findall(r"\w+", text)
    sentences = max(1, len(re.findall(r"[.!?]", text)) or 1)
    long_words = len([word for word in words if len(word) > 12])
    average_sentence = len(words) / sentences if words else 0
    score = 100 - int(average_sentence * 1.7) - long_words * 2
    return max(0, min(100, score))


def text_stats(text: str) -> dict[str, int]:
    return {
        "characters": len(text),
        "words": len(re.findall(r"\w+", text)),
        "sentences": len(re.findall(r"[^.!?]+[.!?]?", text.strip())) if text.strip() else 0,
    }


def rephrase_variants(text: str, style: WritingStyle) -> list[str]:
    compact = re.sub(r"\s+", " ", text).strip()
    if style == WritingStyle.formal:
        return [
            f"{compact}",
            f"Hiermit wird festgehalten: {compact[0].lower() + compact[1:] if len(compact) > 1 else compact}",
            _replace_words(compact, {"gut": "ueberzeugend", "machen": "umsetzen"}),
        ]
    if style == WritingStyle.casual:
        return [
            _replace_words(compact, {"ueberzeugend": "gut", "umsetzen": "machen"}),
            f"Kurz gesagt: {compact}",
            compact.replace("jedoch", "aber"),
        ]
    if style == WritingStyle.academic:
        return [
            f"Aus fachlicher Perspektive laesst sich festhalten, dass {compact[0].lower() + compact[1:] if len(compact) > 1 else compact}",
            _replace_words(compact, {"wichtig": "zentral", "gut": "belastbar"}),
            compact,
        ]
    return [compact, _replace_words(compact, {"sehr": "", "wirklich": ""}), f"Praeziser formuliert: {compact}"]


def synonyms_for(word: str) -> list[str]:
    return SYNONYMS.get(word.lower(), [])


def _sentences(text: str) -> list[tuple[int, str]]:
    return [(match.start(), match.group(0).strip()) for match in re.finditer(r"[^.!?]+[.!?]?", text)]


def _shorten_sentence(sentence: str, style: WritingStyle) -> str:
    clean = html.unescape(sentence.strip())
    parts = re.split(r",\s+|;\s+", clean, maxsplit=1)
    if len(parts) > 1:
        return f"{parts[0].strip()}. {parts[1].strip()}"
    prefix = "Praeziser: " if style != WritingStyle.academic else "Kuerzer formuliert: "
    return prefix + clean


def _replace_words(text: str, replacements: dict[str, str]) -> str:
    result = text
    for source, target in replacements.items():
        result = re.sub(rf"\b{re.escape(source)}\b", target, result, flags=re.IGNORECASE)
    return re.sub(r"\s{2,}", " ", result).strip()


def _match_case(original: str, replacement: str) -> str:
    if original[:1].isupper():
        return replacement[:1].upper() + replacement[1:]
    return replacement


def _dedupe(issues: list[Issue]) -> list[Issue]:
    seen: set[tuple[int, int, str, str]] = set()
    unique: list[Issue] = []
    for issue in issues:
        key = (issue.start, issue.end, issue.category, issue.message)
        if key in seen:
            continue
        seen.add(key)
        unique.append(issue)
    return unique
