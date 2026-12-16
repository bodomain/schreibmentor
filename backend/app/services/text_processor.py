from __future__ import annotations

import hashlib
import html
import re

from app.models.schemas import EditorialComment, Issue, Language, WritingStyle


GERMAN_REPLACEMENTS = {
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

ENGLISH_REPLACEMENTS = {
    "recieve": "receive",
    "definately": "definitely",
    "seperate": "separate",
    "accomodate": "accommodate",
    "occured": "occurred",
    "alot": "a lot",
    "wich": "which",
    "teh": "the",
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

GERMAN_FILLER_WORDS = {
    "eigentlich",
    "irgendwie",
    "quasi",
    "sozusagen",
    "halt",
    "wirklich",
    "sehr",
    "ziemlich",
}

ENGLISH_FILLER_WORDS = {
    "actually",
    "basically",
    "just",
    "really",
    "very",
    "somewhat",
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


def analyze_text(text: str, language: Language, style: WritingStyle) -> list[Issue]:
    issues: list[Issue] = []
    if language == Language.en:
        replacements = ENGLISH_REPLACEMENTS
        filler_words = ENGLISH_FILLER_WORDS
    elif language == Language.de:
        replacements = GERMAN_REPLACEMENTS
        filler_words = GERMAN_FILLER_WORDS
    else:
        replacements = {}
        filler_words = set()

    for wrong, right in replacements.items():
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
                    "Die vorgeschlagene Form entspricht der Standardschreibung der gewählten Sprache.",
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

    if language == Language.de:
        for match in re.finditer(
            r"\b(der|die|das|ein|eine|einen|einem|einer|dem|den)\s+([a-zäöüß]{4,})\b",
            text,
            flags=re.IGNORECASE,
        ):
            word_start = match.start(2)
            word = match.group(2)
            has_known_spelling_fix = any(word.lower() == wrong.lower() for wrong in replacements)
            if word in filler_words or has_known_spelling_fix:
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

    if filler_words:
        for match in re.finditer(r"\b(" + "|".join(map(re.escape, filler_words)) + r")\b", text, re.IGNORECASE):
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
                    [_shorten_sentence(sentence, style, language)],
                    "Eine kuerzere Struktur hilft Leserinnen und Lesern, den Kern schneller zu erfassen.",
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


def editorial_review(
    text: str,
    language: Language,
    style: WritingStyle,
) -> tuple[str, str, list[EditorialComment]]:
    """Provide a conservative local fallback when no editorial LLM is available."""
    revised = text
    comments: list[EditorialComment] = []

    intensifier_pattern = (
        r"\bvery\s+very\b" if language == Language.en
        else r"\bsehr\s+sehr\b" if language == Language.de
        else None
    )
    intensifier_replacement = "especially" if language == Language.en else "besonders"
    repeated_intensifier = re.compile(intensifier_pattern, flags=re.IGNORECASE) if intensifier_pattern else None
    if repeated_intensifier and (match := repeated_intensifier.search(revised)):
        replacement = _match_case(match.group(0), intensifier_replacement)
        comments.append(
            EditorialComment(
                category="Ausdruck",
                title="Verstärkung präzisieren",
                comment="Die direkte Wiederholung wirkt mündlich und schwächt die Aussage.",
                original=match.group(0),
                suggestion=replacement,
            )
        )
        revised = repeated_intensifier.sub(replacement, revised)
        if language == Language.en:
            revised = re.sub(r"\ba\s+especially\b", "an especially", revised, flags=re.IGNORECASE)

    if language == Language.en:
        removable_fillers = ("actually", "basically", "somewhat")
    elif language == Language.de:
        removable_fillers = ("eigentlich", "quasi", "sozusagen")
    else:
        removable_fillers = ()
    for filler in removable_fillers:
        pattern = re.compile(rf"\b{re.escape(filler)}\b\s*", flags=re.IGNORECASE)
        if match := pattern.search(revised):
            comments.append(
                EditorialComment(
                    category="Stil",
                    title="Füllwort streichen",
                    comment=f"„{match.group(0).strip()}“ relativiert die Aussage, ohne zusätzliche Information zu liefern.",
                    original=match.group(0).strip(),
                    suggestion="Wort streichen",
                )
            )
            revised = pattern.sub("", revised)

    revised = re.sub(r"\s+([,.;:!?])", r"\1", revised)
    revised = re.sub(r" {2,}", " ", revised)
    local_issues = analyze_text(revised, language, style)
    revised, applied = corrected_text(revised, local_issues)

    for _, sentence in _sentences(revised):
        if len(re.findall(r"\w+", sentence)) <= 28:
            continue
        comments.append(
            EditorialComment(
                category="Lesbarkeit",
                title="Satz entlasten",
                comment="Der Satz bündelt viele Informationen. Zwei kürzere Sätze erleichtern das Erfassen.",
                original=sentence,
                suggestion=_shorten_sentence(sentence, style, language),
            )
        )
        break

    changes = len(comments) + len(applied)
    if changes:
        explanation = (
            "Die Fassung wurde sprachlich gestrafft und auf eindeutige Fehler geprüft. "
            "Die Kommentare markieren die wichtigsten Entscheidungen des lokalen Lektorats."
        )
    else:
        explanation = (
            "Das lokale Lektorat hat keine eindeutigen Verbesserungen gefunden. "
            "Mit einem konfigurierten LLM erhältst du eine weitergehende stilistische Analyse."
        )
    return revised, explanation, comments[:6]


def rephrase_variants(text: str, style: WritingStyle, language: Language) -> list[str]:
    compact = re.sub(r"\s+", " ", text).strip()
    if language == Language.en:
        if style == WritingStyle.formal:
            return [compact, f"It should be noted that {compact[:1].lower() + compact[1:]}", compact.replace("get", "receive")]
        if style == WritingStyle.casual:
            return [compact.replace("however", "but"), f"In short: {compact}", compact]
        if style == WritingStyle.academic:
            return [f"From an analytical perspective, {compact[:1].lower() + compact[1:]}", compact.replace("important", "significant"), compact]
        return [compact, _replace_words(compact, {"very": "", "really": ""}), f"More precisely: {compact}"]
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


def _shorten_sentence(sentence: str, style: WritingStyle, language: Language) -> str:
    clean = html.unescape(sentence.strip())
    parts = re.split(r",\s+|;\s+", clean, maxsplit=1)
    if len(parts) > 1:
        return f"{parts[0].strip()}. {parts[1].strip()}"
    if language == Language.de:
        prefix = "Praeziser: " if style != WritingStyle.academic else "Kuerzer formuliert: "
    else:
        prefix = "More precisely: " if style != WritingStyle.academic else "In concise terms: "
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
