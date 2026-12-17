import os
import re
from collections import Counter
from contextlib import contextmanager
from difflib import SequenceMatcher
from pathlib import Path
from uuid import UUID

import psycopg
from fastapi import HTTPException
from psycopg.rows import dict_row

from app.services.text_processor import (
    ENGLISH_REPLACEMENTS,
    GERMAN_REPLACEMENTS,
)

# Learning cards use fixed examples independently of the accepted text history.
VOCAB = {
    "consider": ("berücksichtigen", "take into account"),
    "requirement": ("Voraussetzung", "prerequisite"),
    "however": ("dennoch", "nevertheless"),
    "used": ("sich gewöhnen an", "get used to"),
    "retrospect": ("im Nachhinein", "in retrospect"),
    "anticipate": ("sich freuen auf", "look forward to"),
    "postpone": ("verschieben", "put off"),
    "depend": ("abhängen von", "depend on"),
    "apply": ("sich bewerben um", "apply for"),
    "participate": ("teilnehmen an", "take part in"),
    "decision": ("eine Entscheidung treffen", "make a decision"),
    "sense": ("Sinn ergeben", "make sense"),
    "responsible": ("verantwortlich für", "responsible for"),
    "although": ("obwohl", "although"),
    "therefore": ("deshalb", "therefore"),
    "moreover": ("außerdem", "moreover"),
    "meanwhile": ("inzwischen", "meanwhile"),
    "actually": ("eigentlich", "actually"),
    "eventually": ("schließlich", "eventually"),
    "reliable": ("zuverlässig", "reliable"),
    "improve": ("verbessern", "improve"),
    "achieve": ("erreichen", "achieve"),
    "avoid": ("vermeiden", "avoid"),
    "experience": ("Erfahrung", "experience"),
    "challenge": ("Herausforderung", "challenge"),
    "opportunity": ("Gelegenheit", "opportunity"),
    "advantage": ("Vorteil", "advantage"),
    "disadvantage": ("Nachteil", "disadvantage"),
    "appointment": ("Termin", "appointment"),
    "deadline": ("Frist", "deadline"),
    "proposal": ("Vorschlag", "suggestion"),
    "example": ("zum Beispiel", "for example"),
    "thanks": ("vielen Dank", "thank you very much"),
    "morning": ("Guten Morgen", "good morning"),
    "hello": ("Hallo", "hello"),
    "world": ("Welt", "world"),
    "house": ("Haus", "house"),
    "dog": ("Hund", "dog"),
    "cat": ("Katze", "cat"),
    "book": ("Buch", "book"),
    "aware": ("sich bewusst sein", "be aware of"),
    "cope": ("zurechtkommen mit", "cope with"),
    "agree": ("zustimmen", "agree"),
    "allow": ("erlauben", "allow"),
    "arrange": ("vereinbaren", "arrange"),
    "assume": ("annehmen", "assume"),
    "afford": ("sich leisten", "afford"),
    "cancel": ("absagen", "cancel"),
    "complain": ("sich beschweren", "complain"),
    "compare": ("vergleichen", "compare"),
    "contribute": ("beitragen zu", "contribute to"),
    "convince": ("überzeugen", "convince"),
    "deal": ("umgehen mit", "deal with"),
    "describe": ("beschreiben", "describe"),
    "develop": ("entwickeln", "develop"),
    "discuss": ("besprechen", "discuss"),
    "enable": ("ermöglichen", "enable"),
    "ensure": ("sicherstellen", "ensure"),
    "expect": ("erwarten", "expect"),
    "explain": ("erklären", "explain"),
    "findout": ("herausfinden", "find out"),
    "forget": ("vergessen", "forget"),
    "giveup": ("aufgeben", "give up"),
    "include": ("beinhalten", "include"),
    "involve": ("einbeziehen", "involve"),
    "lookfor": ("suchen nach", "look for"),
    "notice": ("bemerken", "notice"),
    "offer": ("anbieten", "offer"),
    "prepare": ("vorbereiten", "prepare"),
    "prevent": ("verhindern", "prevent"),
    "provide": ("bereitstellen", "provide"),
    "recommend": ("empfehlen", "recommend"),
    "remember": ("sich erinnern", "remember"),
    "remind": ("erinnern an", "remind of"),
    "require": ("erfordern", "require"),
    "solve": ("lösen", "solve"),
    "support": ("unterstützen", "support"),
    "understand": ("verstehen", "understand"),
    "instead": ("stattdessen", "instead"),
    "unless": ("es sei denn", "unless"),
    "despite": ("trotz", "despite"),
    "otherwise": ("andernfalls", "otherwise"),
    "recently": ("kürzlich", "recently"),
    "currently": ("derzeit", "currently"),
    "especially": ("insbesondere", "especially"),
    "perhaps": ("vielleicht", "perhaps"),
    "probably": ("wahrscheinlich", "probably"),
    "unfortunately": ("leider", "unfortunately"),
    "asap": ("so bald wie möglich", "as soon as possible"),
    "regards": ("mit freundlichen Grüßen", "kind regards"),
    "regarding": ("bezüglich", "regarding"),
    "according": ("laut", "according to"),
    "because": ("weil", "because"),
    "difference": ("Unterschied", "difference"),
    "knowledge": ("Wissen", "knowledge"),
    "solution": ("Lösung", "solution"),
    "result": ("Ergebnis", "result"),
    "reason": ("Grund", "reason"),
    "success": ("Erfolg", "success"),
    "available": ("verfügbar", "available"),
    "bench": ("Sitzbank", "bench"),
    "bank": ("Geldinstitut", "bank"),
}
RULES = {}
for lang, mapping in [("DE", GERMAN_REPLACEMENTS), ("EN", ENGLISH_REPLACEMENTS)]:
    for wrong, right in mapping.items():
        RULES[f"{lang}.{wrong.lower()}"] = (wrong, right, "Rechtschreibung")
    example = "Hallo" if lang == "DE" else "Hello"
    RULES[f"{lang}.duplicate"] = (
        "Das das" if lang == "DE" else "The the",
        "Das" if lang == "DE" else "The",
        "Wortwiederholung",
    )
    RULES[f"{lang}.capital"] = (example.lower(), example, "Satzanfang")
    RULES[f"{lang}.comma"] = (example + " ,", example + ",", "Kommasetzung")


# Fixed training examples only. Never use words from the submitted text as keys or examples.
EXAMPLES = {
    "case": ("ein haus", "ein Haus", "i live here", "I live here", "Groß- und Kleinschreibung"),
    "add_comma": (
        "Ich weiß dass …",
        "Ich weiß, dass …",
        "Yes please.",
        "Yes, please.",
        "Fehlendes Komma",
    ),
    "remove_comma": (
        "Der Hund, schläft.",
        "Der Hund schläft.",
        "The dog, sleeps.",
        "The dog sleeps.",
        "Überflüssiges Komma",
    ),
    "punctuation": (
        "Wie geht es dir.",
        "Wie geht es dir?",
        "How are you.",
        "How are you?",
        "Zeichensetzung",
    ),
    "preposition": (
        "Ich gehe Schule.",
        "Ich gehe zur Schule.",
        "I listen music.",
        "I listen to music.",
        "Präposition",
    ),
    "article": ("mit ein Buch", "mit einem Buch", "a apple", "an apple", "Artikel"),
    "verb": ("Wir ist hier.", "Wir sind hier.", "They is here.", "They are here.", "Verbform"),
    "spelling": ("Geänderte Wortform", "", "Geänderte Wortform", "", "Schreibweise oder Beugung"),
    "join": (
        "Zusammen- oder Getrenntschreibung",
        "",
        "Zusammen- oder Getrenntschreibung",
        "",
        "Schreibweise",
    ),
    "spacing": ("Hallo  Welt", "Hallo Welt", "Hello  world", "Hello world", "Leerzeichen"),
}
for suffix, (de, corrected_de, en, corrected_en, category) in EXAMPLES.items():
    RULES[f"DE.{suffix}"] = (de, corrected_de, category)
    RULES[f"EN.{suffix}"] = (en, corrected_en, category)

RULES.update(
    {
        "DE.weis": ("weis", "weiß", "Schreibweise von „weiß“"),
        "DE.dass": ("Ich weiß, das er kommt.", "Ich weiß, dass er kommt.", "das oder dass"),
        "DE.das": ("Dass Buch", "Das Buch", "das oder dass"),
        "DE.seit": ("Seid gestern", "Seit gestern", "seit oder seid"),
        "DE.seid": ("Ihr seit", "Ihr seid", "seit oder seid"),
        "DE.ss": ("Straße und Fluß", "Straße und Fluss", "ss oder ß"),
        "EN.their": ("there car", "their car", "their oder there"),
        "EN.there": ("over their", "over there", "their oder there"),
    }
)
ARTICLES = {
    "DE": set("der die das den dem des ein eine einen einem einer eines".split()),
    "EN": {"a", "an", "the"},
}
VERBS = {
    "DE": set(
        "bin bist ist sind seid war waren hat habe hast haben hatte hatten wird werde werden wirst".split()
    ),
    "EN": set("am is are was were be has have had do does did".split()),
}
PREPOSITIONS = {
    "DE": set(
        "in im ins auf an am ans um von vom mit aus nach bei zu zur zum für vor über unter durch ohne gegen seit".split()
    ),
    "EN": set("in into at on to from for by of with without about under over".split()),
}
CONFUSIONS = {
    "DE": {("das", "dass"), ("dass", "das"), ("seit", "seid"), ("seid", "seit")},
    "EN": {("their", "there"), ("there", "their")},
}


@contextmanager
def database():
    url = os.getenv("DATABASE_URL")
    if not url:
        raise HTTPException(503, "PostgreSQL ist nicht eingerichtet.")
    try:
        with psycopg.connect(
            url,
            connect_timeout=2,
            row_factory=dict_row,
            options=(
                psycopg.conninfo.conninfo_to_dict(url).get("options", "")
                + " -c statement_timeout=4000 -c timezone=Europe/Berlin"
            ),
        ) as db:
            if not db.execute("""SELECT 1 FROM pg_attribute
                    WHERE attrelid=to_regclass('checks') AND attname='errors' AND NOT attisdropped""").fetchone():
                db.execute("SELECT pg_advisory_xact_lock(86188620)")
                if not db.execute("SELECT to_regclass('learning_settings') AS tbl").fetchone()["tbl"]:
                    db.execute(Path(__file__).with_suffix(".sql").read_text())
                db.execute(Path(__file__).with_name("accepted_text.sql").read_text())
            yield db
    except psycopg.Error as error:
        raise HTTPException(503, "Lerndatenbank nicht erreichbar. Bitte erneut versuchen.") from error


def guard(db, area: str, generation: UUID, require_enabled=True):
    row = db.execute("SELECT * FROM learning_settings WHERE area=%s FOR SHARE", (area,)).fetchone()
    if row["generation"] != generation or (require_enabled and not row["enabled"]):
        raise HTTPException(409, "Einstellungen geändert. Bitte database erneut öffnen.")


def word_change(lang, before, after, sentence_start):
    old, new = before.lower(), after.lower()
    if old == new:
        return "capital" if sentence_start and after[0].isupper() else "case"
    known = RULES.get(f"{lang}.{old}")
    if known and known[0].lower() == old and known[1].lower() == new:
        return old
    if (old, new) in CONFUSIONS[lang]:
        return new
    if lang == "DE" and old.casefold() == new.casefold():
        return "ss"
    if {old, new} <= ARTICLES[lang]:
        return "article"
    if {old, new} <= PREPOSITIONS[lang]:
        return "preposition"
    if {old, new} <= VERBS[lang]:
        return "verb"
    # Small changes may be either spelling or inflection. Do not infer a specific rule.
    if max(len(old), len(new)) <= 100 and SequenceMatcher(None, old, new).ratio() >= 0.6:
        return "spelling"
    return None


def confirmed_rules(payload, fixed):
    """Compare the two versions in memory, retaining only predefined categories."""
    lang = payload.source_language.value
    text = payload.text
    hits = Counter()
    if lang not in ARTICLES or not fixed.strip() or text == fixed:
        return hits

    def add(suffix, count=1):
        if suffix and count > 0:
            hits[f"{lang}.{suffix}"] += count

    # Compare punctuation separately so a comma beside a corrected word cannot hide it.
    removed_spaces = len(re.findall(r" +,", text)) - len(re.findall(r" +,", fixed))
    removed_commas = max(0, text.count(",") - fixed.count(","))
    add("comma", removed_spaces - removed_commas)
    tokens = r"\w+|[^\w\s]"
    original = re.findall(tokens, text)
    corrected = re.findall(tokens, fixed)
    if original == corrected:
        if (
            not hits
            and text.strip() != fixed.strip()
            and text.splitlines() == [text]
            and fixed.splitlines() == [fixed]
        ):
            add("spacing")
        return hits

    def words(parts):
        return [part for part in parts if part[0].isalpha()]

    def punctuation(parts):
        return [p for p in parts if p in ".!?:;…"]

    for tag, a, b, c, d in SequenceMatcher(None, original, corrected).get_opcodes():
        if tag == "equal":
            continue
        left, right = original[a:b], corrected[c:d]
        commas = right.count(",") - left.count(",")
        add("add_comma" if commas > 0 else "remove_comma", abs(commas))
        if punctuation(left) != punctuation(right):
            add("punctuation")

        old, new = words(left), words(right)
        if not old and not new:
            continue
        phrase = " ".join(old).lower()
        known = RULES.get(f"{lang}.{phrase}")
        if known and known[0].lower() == phrase and known[1].lower() == " ".join(new).lower():
            add(phrase)
            continue
        if len(old) != len(new) and "".join(old).lower() == "".join(new).lower():
            add("join")
            continue
        if not new and old and len(set(w.lower() for w in old)) == 1:
            neighbours = original[max(0, a - 1) : a] + original[b : b + 1]
            if any(w.lower() == old[0].lower() for w in neighbours):
                add("duplicate")
                continue
        if len(old) == 2 and len(new) == 1 and old[0].lower() == old[1].lower() == new[0].lower():
            add("duplicate")
            old = old[:1]
        if len(old) == len(new):
            for i, (before, after) in enumerate(zip(old, new)):
                if before != after:
                    start = i == 0 and (a == 0 or original[a - 1] in ".!?")
                    add(word_change(lang, before, after, start))
        elif len(old) + len(new) == 1:
            token = (old or new)[0].lower()
            if token in ARTICLES[lang]:
                add("article")
            elif token in PREPOSITIONS[lang]:
                add("preposition")
    return hits


def concrete_changes(original: str, corrected: str) -> list[dict]:
    """Record exact replaced spans, including punctuation and whitespace, in original coordinates."""
    if original == corrected:
        return []
    tokens = r"\w+|[^\w\s]|\s+"
    left = re.findall(tokens, original)
    right = re.findall(tokens, corrected)
    offsets = [0]
    for token in left:
        offsets.append(offsets[-1] + len(token))
    return [
        {
            "start": offsets[a],
            "end": offsets[b],
            "original": original[offsets[a] : offsets[b]],
            "correction": "".join(right[c:d]),
        }
        for tag, a, b, c, d in SequenceMatcher(None, left, right).get_opcodes()
        if tag != "equal"
    ]
