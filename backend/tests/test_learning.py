"""Use an isolated schema in a PostgreSQL test database when TEST_DATABASE_URL is set."""

import os
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.conninfo import make_conninfo

from app.main import app
from app.models.schemas import CheckRequest
from app.routers import text_analysis
from app.services.learning import confirmed_rules, concrete_changes, database

BASE = "/api/database"


def test_rules_require_matching_correction():
    request = CheckRequest(text="Der Standart ist der Standart.")
    assert confirmed_rules(request, "Der Standard ist der Standard.") == {"DE.standart": 2}
    assert not confirmed_rules(request, "Eine freie Neuformulierung.")
    assert not confirmed_rules(request, request.text)
    assert confirmed_rules(
        CheckRequest(text="I recieve it.", source_language="EN"), "I receive it."
    ) == {"EN.recieve": 1}


def test_offline_check(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://127.0.0.1:1/unreachable")
    client = TestClient(app)
    assert client.get(BASE + "/settings").status_code == 503
    with patch.object(
        text_analysis.client, "check_orthography", AsyncMock(return_value=("Standard", "OK"))
    ):
        data = client.post(
            "/api/check",
            json=dict(
                text="Standart", draft_id=str(uuid4()), check_id=str(uuid4()), generation=str(uuid4())
            ),
        ).json()
    assert data["corrected_text"] == "Standard"
    assert data["learning"] is None


@pytest.fixture
def client(monkeypatch):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not set")
    schema = "test_" + uuid4().hex
    with psycopg.connect(url, autocommit=True) as db:
        db.execute(f"CREATE SCHEMA {schema}")
        monkeypatch.setenv("DATABASE_URL", make_conninfo(url, options=f"-c search_path={schema}"))
        try:
            yield TestClient(app)
        finally:
            db.execute(f"DROP SCHEMA {schema} CASCADE")


def enable(client, area):
    setting = client.get(BASE + "/settings").json()["settings"][area]
    assert not setting["enabled"]
    return client.patch(BASE + "/settings", json={**setting, "enabled": True}).json()[area]["generation"]


def test_writing(client):
    token = enable(client, "writing")
    draft = str(uuid4())

    with patch.object(text_analysis.client, "check_orthography", AsyncMock(side_effect=RuntimeError)):
        result = client.post(
            "/api/check",
            json=dict(
                text="Standart",
                include_findings=True,
                generation=token,
                draft_id=draft,
                check_id=str(uuid4()),
            ),
        ).json()
    assert client.get(BASE + "/events").json()["entries"] == []

    def accept(_):
        return client.post(
            BASE + "/checks",
            json=dict(
                **result["learning"],
                original_text="Standart",
                corrected_text=result["corrected_text"],
                explanation=result["explanation"],
                id=str(uuid4()),
                draft_id=draft,
                generation=token,
                language="DE",
                word_count=1,
            ),
        ).json()["saved"]

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(accept, range(2))) == [False, True]
    summary = BASE + "/summary?scope=DE&days=0"
    info = client.get(summary).json()
    assert info["total"] == info["words"] == info["items"][0]["hits"] == 1
    key = info["items"][0]["key"]
    row = client.get(BASE + "/findings", params={"key": key}).json()[0]
    assert row["source"] == "Lokal"
    for excluded in [True, False]:
        assert client.patch(
            BASE + "/findings",
            json=dict(check_id=row["check_id"], key=key, generation=token, excluded=excluded),
        ).is_success
        assert client.get(summary).json()["items"][0]["hits"] == int(not excluded)


def test_translation_and_erase(client):
    token = enable(client, "translation")
    request = dict(
        id=str(uuid4()),
        direction="EN-DE",
        generation=token,
        word_count=1,
        key="however",
        original_text="nevertheless",
        corrected_text="dennoch",
        explanation="Adverb",
    )
    for trigger in ["manual", "copy", "alternative", "bookmark"]:
        assert (
            client.post(BASE + "/translations", json=dict(request, trigger=trigger)).status_code == 422
        )
    assert client.get(BASE + "/events").json()["entries"] == []
    for expected in [True, False]:
        assert (
            client.post(
                BASE + "/translations", json=dict(request, trigger="accept", bookmarks=["however"])
            ).json()["saved"]
            is expected
        )
    assert (
        client.post(
            BASE + "/translations", json=dict(request, trigger="accept", key="free text")
        ).status_code
        == 422
    )
    assert client.get(BASE + "/summary?scope=DE-EN").json()["total"] == 0
    summary = BASE + "/summary?scope=EN-DE"
    data = client.get(summary).json()
    assert data["total"] == data["items"][0]["hits"] == 1
    url = BASE + "/texts/translation/" + request["id"]
    assert client.get(url).json() == {
        "original_text": "nevertheless",
        "corrected_text": "dennoch",
        "explanation": "Adverb",
    }
    assert data["items"][0]["prompt"] == "nevertheless"
    assert data["items"][0]["status"] == "saved"
    review = dict(id=str(uuid4()), scope="EN-DE", generation=token, key="however", known=True)
    for _ in range(2):
        assert client.post(BASE + "/reviews", json=review).is_success
    item = client.get(summary).json()["items"][0]
    assert not item["due"] and item["attempts"] == 1
    paused = client.patch(
        BASE + "/settings", json=dict(area="translation", enabled=False, generation=token)
    ).json()
    assert client.post(BASE + "/translations", json=dict(request, trigger="accept")).status_code == 409
    assert client.delete(BASE, params={k: v["generation"] for k, v in paused.items()}).is_success
    assert client.get(url).status_code == 404
    assert client.get(summary).json() == dict(total=0, words=0, items=[])
    assert client.post(BASE + "/reviews", json=review).status_code == 409


def test_browse(client):
    writing = enable(client, "writing")
    translation = enable(client, "translation")
    with patch.object(
        text_analysis.client, "check_orthography", AsyncMock(return_value=("Standard", "OK"))
    ):
        result = client.post("/api/check", json=dict(text="Standart", include_findings=True)).json()
    client.post(
        BASE + "/checks",
        json=dict(
            **result["learning"],
            original_text="Standart",
            corrected_text=result["corrected_text"],
            explanation=result["explanation"],
            id=str(uuid4()),
            generation=writing,
            draft_id=str(uuid4()),
            language="DE",
            word_count=1,
        ),
    ).raise_for_status()
    for key in ["however", None]:
        client.post(
            BASE + "/translations",
            json=dict(
                id=str(uuid4()),
                direction="EN-DE",
                generation=translation,
                word_count=1,
                key=key,
                trigger="accept",
                original_text="Hallo",
                corrected_text="Hello",
                explanation="Gruß",
            ),
        ).raise_for_status()
    client.post(
        BASE + "/reviews",
        json=dict(id=str(uuid4()), scope="EN-DE", generation=translation, key="however", known=False),
    ).raise_for_status()

    def browse(**params):
        response = client.get(BASE + "/events", params=params)
        response.raise_for_status()
        return response.json()

    first = browse(limit=2)
    assert first["more"]
    last = first["entries"][-1]
    second = browse(limit=2, before=last["created_at"], before_id=last["id"], before_kind=last["kind"])
    assert not second["more"]
    assert len({r["id"] for r in first["entries"] + second["entries"]}) == 4
    assert len(browse(q="DENNOCH")["entries"]) == 2
    assert browse(q="Standard", kind="writing")["entries"][0]["items"][0]["hits"] == 1
    assert browse(scope="DE-EN")["entries"] == []
    assert browse(q="unbekannt")["entries"] == []
    assert browse(kind="review")["entries"][0]["known"] is False
    assert browse(kind="translation")["entries"][0]["items"] == []
    assert client.get(BASE + "/events?before_kind=writing").status_code == 422


@pytest.mark.parametrize(
    "before,after,language,hits",
    [
        (
            "ich weis das du kommst",
            "Ich weiß, dass du kommst.",
            "DE",
            {"DE.capital": 1, "DE.weis": 1, "DE.add_comma": 1, "DE.dass": 1, "DE.punctuation": 1},
        ),
        (
            "Der Standart , das haus.",
            "Der Standard, das Haus.",
            "DE",
            {"DE.standart": 1, "DE.comma": 1, "DE.case": 1},
        ),
        (
            "Wir ist mit ein Hund hier.",
            "Wir sind mit einem Hund hier.",
            "DE",
            {"DE.verb": 1, "DE.article": 1},
        ),
        ("Das ist ein Test Text.", "Das ist ein Testtext.", "DE", {"DE.join": 1}),
        ("Ich bin bin müde.", "Ich bin müde.", "DE", {"DE.duplicate": 1}),
        (
            "I recieve a apple",
            "I receive an apple.",
            "EN",
            {"EN.recieve": 1, "EN.article": 1, "EN.punctuation": 1},
        ),
        ("They is happy, today.", "They are happy today.", "EN", {"EN.verb": 1, "EN.remove_comma": 1}),
        ("Die Karrotte ist frisch.", "Die Karotte ist frisch.", "DE", {"DE.spelling": 1}),
        ("Ein richtiger Satz.", "Ein richtiger Satz.", "DE", {}),
    ],
)
def test_adjacent_corrections(before, after, language, hits):
    assert confirmed_rules(CheckRequest(text=before, source_language=language), after) == hits


def test_ai_corrections_survive_accept_and_history(client):
    token = enable(client, "writing")
    with patch.object(
        text_analysis.client,
        "check_orthography",
        AsyncMock(return_value=("Ich glaube, dass Lea kommt.", "Komma und dass.")),
    ):
        result = client.post(
            "/api/check", json=dict(text="Ich glaube das Lea kommt.", include_findings=True)
        ).json()
    assert client.get(BASE + "/events").json()["entries"] == []
    client.post(
        BASE + "/checks",
        json=dict(
            **result["learning"],
            original_text="Ich glaube das Lea kommt.",
            corrected_text=result["corrected_text"],
            explanation=result["explanation"],
            id=str(uuid4()),
            generation=token,
            draft_id=str(uuid4()),
            language="DE",
            word_count=5,
        ),
    ).raise_for_status()
    entry = client.get(BASE + "/events").json()["entries"][0]
    assert {i["category"] for i in entry["items"]} == {"Fehlendes Komma", "das oder dass"}
    assert "Lea" not in str(entry)
    assert entry["has_text"]
    details = client.get(BASE + "/texts/writing/" + entry["id"]).json()
    assert details["original_text"] == "Ich glaube das Lea kommt."
    assert details["corrected_text"] == "Ich glaube, dass Lea kommt."
    assert details["explanation"] == "Komma und dass."
    assert [change["correction"] for change in details["errors"]] == [",", "dass"]
    assert client.get(BASE + "/tables/checks?q=Lea").json()["total"] == 1
    assert sum(i["hits"] for i in client.get(BASE + "/summary?scope=DE").json()["items"]) == 2


def test_table_browser(client):
    token = enable(client, "translation")
    for count in (12, 4, 8):
        client.post(
            BASE + "/translations",
            json=dict(
                id=str(uuid4()),
                generation=token,
                direction="DE-EN",
                trigger="accept",
                original_text="Hallo",
                corrected_text="Hello",
                explanation="Gruß",
                word_count=count,
                key="however",
            ),
        ).raise_for_status()
    path = BASE + "/tables/"
    for name in (
        "checks",
        "findings",
        "translation_items",
        "reviews",
        "learning_settings",
        "vocabulary_preferences",
    ):
        assert client.get(path + name).json()["columns"]
    url = path + "translation_requests"
    page = client.get(url, params=dict(sort="word_count", order="desc", limit=2)).json()
    assert page["columns"] == [
        "id",
        "original_text",
        "corrected_text",
        "explanation",
        "direction",
        "trigger_type",
        "created_at",
        "word_count",
    ]
    assert page["total"] == 3
    assert [r["word_count"] for r in page["rows"]] == [12, 8]
    assert client.get(url + "?sort=word_count&offset=2").json()["rows"][0]["word_count"] == 12
    request_id = page["rows"][0]["id"]
    assert client.get(path + "translation_items?q=" + request_id).json()["rows"] == [
        {"request_id": request_id, "key": "however"}
    ]
    assert client.get(url + "?q=de-en").json()["total"] == 3
    assert client.get(path + "pg_catalog").status_code == 404
    assert client.get(url + "?sort=invalid").status_code == 422


def test_old_data_migrates(client):
    with database() as db:
        db.execute(
            "INSERT INTO checks(id,draft_id,language,word_count,source) VALUES (gen_random_uuid(),gen_random_uuid(),'DE',4,'KI')"
        )
        db.execute(
            "ALTER TABLE checks DROP COLUMN original_text, DROP COLUMN corrected_text, DROP COLUMN explanation, DROP COLUMN errors"
        )
        db.execute(
            "ALTER TABLE translation_requests DROP COLUMN original_text, DROP COLUMN corrected_text, DROP COLUMN explanation"
        )
    row = client.get(BASE + "/tables/checks").json()["rows"][0]
    assert row["word_count"] == 4 and row["original_text"] is None and row["errors"] is None
    assert client.get(BASE + "/texts/writing/" + row["id"]).status_code == 404
    assert client.get(BASE + "/tables/translation_requests").is_success


def test_concrete_changes_preserve_whitespace_and_unicode():
    source = "Äpfel 🍏  und und Birnen!\nDas stimt."
    target = "Äpfel 🍏 und Birnen!\nDas stimmt."
    assert concrete_changes(source, source) == []
    rebuilt = source
    for change in reversed(concrete_changes(source, target)):
        start, end = change["start"], change["end"]
        assert source[start:end] == change["original"]
        rebuilt = rebuilt[:start] + change["correction"] + rebuilt[end:]
    assert rebuilt == target
