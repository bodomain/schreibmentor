from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from psycopg import sql
from psycopg.types.json import Jsonb
from pydantic import AwareDatetime, BaseModel, Field

from app.services.learning import RULES, VOCAB, concrete_changes, database, guard

router = APIRouter(prefix="/database")
Area = Literal["writing", "translation"]
Direction = Literal["DE-EN", "EN-DE"]
Scope = Literal["DE", "EN", "DE-EN", "EN-DE"]


def settings(db):
    return {row["area"]: row for row in db.execute("SELECT * FROM learning_settings")}


@router.get("/settings")
def read_settings():
    with database() as db:
        return {"settings": settings(db), "catalog": VOCAB}


class Setting(BaseModel):
    area: Area
    enabled: bool
    generation: UUID


@router.patch("/settings")
def change_setting(data: Setting):
    with database() as db:
        if not db.execute(
            """UPDATE learning_settings SET enabled=%s, generation=gen_random_uuid()
                WHERE area=%s AND generation=%s""",
            (data.enabled, data.area, data.generation),
        ).rowcount:
            raise HTTPException(409, "Einstellungen geändert. Bitte erneut öffnen.")
        return settings(db)


@router.delete("")
def erase(writing: UUID, translation: UUID):
    with database() as db:
        for area, token in [("writing", writing), ("translation", translation)]:
            if not db.execute(
                """UPDATE learning_settings SET enabled=false, generation=gen_random_uuid()
                    WHERE area=%s AND generation=%s""",
                (area, token),
            ).rowcount:
                raise HTTPException(409, "Einstellungen geändert. Bitte erneut öffnen.")
        for table in ("checks", "translation_requests", "vocabulary_preferences", "reviews"):
            db.execute(f"DELETE FROM {table}")
        return settings(db)


class AcceptedText(BaseModel):
    original_text: str = Field(min_length=1, max_length=50_000)
    corrected_text: str = Field(min_length=1, max_length=200_000)
    explanation: str = Field(max_length=100_000)


class AcceptedCheck(AcceptedText):
    id: UUID
    draft_id: UUID
    generation: UUID
    language: Literal["DE", "EN"]
    source: Literal["KI", "Lokal"]
    word_count: int = Field(ge=0, le=50000)
    hits: dict[str, int]


@router.post("/checks")
def accept_check(data: AcceptedCheck):
    if any(
        key not in RULES or not key.startswith(data.language + ".") or not 1 <= count <= 50000
        for key, count in data.hits.items()
    ):
        raise HTTPException(422, "Ungültiges Fehlermuster.")
    with database() as db:
        guard(db, "writing", data.generation)
        row = db.execute(
            """INSERT INTO checks(id,draft_id,language,word_count,source,
                          original_text,corrected_text,explanation,errors)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING id""",
            (
                data.id,
                data.draft_id,
                data.language,
                data.word_count,
                data.source,
                data.original_text,
                data.corrected_text,
                data.explanation,
                Jsonb(concrete_changes(data.original_text, data.corrected_text)),
            ),
        ).fetchone()
        if row:
            for key, hits in data.hits.items():
                db.execute(
                    "INSERT INTO findings(check_id,key,hits) VALUES (%s,%s,%s)", (data.id, key, hits)
                )
        return {"saved": bool(row)}


class Translation(AcceptedText):
    id: UUID
    generation: UUID
    direction: Direction
    trigger: Literal["accept"]
    word_count: int = Field(ge=1, le=50000)
    key: str | None = None
    bookmarks: set[str] = Field(default_factory=set)


@router.post("/translations")
def record(data: Translation):
    keys = data.bookmarks | ({data.key} if data.key is not None else set())
    if not keys.issubset(VOCAB):
        raise HTTPException(422, "Unbekannter Ausdruck.")
    with database() as db:
        guard(db, "translation", data.generation)
        row = db.execute(
            """INSERT INTO translation_requests(id,direction,trigger_type,word_count,
                                original_text,corrected_text,explanation)
                    VALUES (%s,%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING RETURNING id""",
            (
                data.id,
                data.direction,
                data.trigger,
                data.word_count,
                data.original_text,
                data.corrected_text,
                data.explanation,
            ),
        ).fetchone()
        if row:
            for key in sorted(keys):
                db.execute(
                    "INSERT INTO translation_items(request_id,key) VALUES (%s,%s)", (data.id, key)
                )
                if key in data.bookmarks:
                    set_preference(db, data.direction, key, "saved")
        return {"saved": bool(row)}


def set_preference(db, direction, key, status):
    if key not in VOCAB:
        raise HTTPException(422, "Unbekannter Ausdruck.")
    db.execute(
        """INSERT INTO vocabulary_preferences(direction,key,status) VALUES (%s,%s,%s)
                  ON CONFLICT (direction,key) DO UPDATE SET status=EXCLUDED.status""",
        (direction, key, status),
    )


class Preference(BaseModel):
    generation: UUID
    direction: Direction
    key: str
    status: Literal["saved", "hidden", "normal"]


@router.put("/vocabulary")
def preference(data: Preference):
    with database() as db:
        guard(db, "translation", data.generation, False)
        set_preference(db, data.direction, data.key, data.status)
    return True


def writing_summary(db, scope, start):
    totals = db.execute(
        """SELECT count(*) AS total, coalesce(sum(word_count),0) AS words
        FROM checks WHERE language=%s AND created_at >= %s""",
        (scope, start),
    ).fetchone()
    rows = db.execute(
        """SELECT key, count(*) FILTER (WHERE NOT excluded) AS texts,
        coalesce(sum(hits) FILTER (WHERE NOT excluded),0) AS hits, max(created_at) AS latest
        FROM findings JOIN checks ON checks.id=check_id
        WHERE language=%s AND created_at >= %s GROUP BY key ORDER BY texts DESC, hits DESC, key""",
        (scope, start),
    ).fetchall()
    for row in rows:
        row["prompt"], row["answer"], row["category"] = RULES[row["key"]]
    return totals, rows


def translation_summary(db, scope, start):
    totals = db.execute(
        """SELECT count(*) AS total, coalesce(sum(word_count),0) AS words
        FROM translation_requests WHERE direction=%s AND created_at >= %s""",
        (scope, start),
    ).fetchone()
    rows = db.execute(
        """WITH counts AS (
        SELECT key, count(*) AS hits, count(DISTINCT created_at::date) AS texts, max(created_at) AS latest
        FROM translation_items JOIN translation_requests ON id=request_id
        WHERE direction=%s AND created_at >= %s GROUP BY key)
        SELECT key, coalesce(hits,0) AS hits, coalesce(texts,0) AS texts, latest,
               coalesce(status,'normal') AS status
        FROM counts FULL JOIN (SELECT key,status FROM vocabulary_preferences WHERE direction=%s) p USING(key)
        WHERE hits IS NOT NULL OR status IN ('saved','hidden')
        ORDER BY (coalesce(status,'normal')='saved') DESC, texts DESC, hits DESC, key""",
        (scope, start, scope),
    ).fetchall()
    for row in rows:
        pair = VOCAB[row["key"]]
        row["prompt"], row["answer"] = pair if scope == "DE-EN" else pair[::-1]
    return totals, rows


def period(db, days):
    return db.execute(
        """SELECT CASE WHEN %s=0 THEN date '0001-01-01'
                         ELSE current_date - %s + 1 END AS start""",
        (days, days),
    ).fetchone()["start"]


@router.get("/summary")
def summary(scope: Scope, days: int = Query(30, ge=0, le=3650)):
    with database() as db:
        start = period(db, days)
        query = translation_summary if "-" in scope else writing_summary
        totals, rows = query(db, scope, start)
        reviews = {
            r["key"]: r
            for r in db.execute(
                """SELECT DISTINCT ON (key) key,
            due_at, due_at <= now() AS due, count(*) OVER (PARTITION BY key) AS attempts,
            count(*) FILTER (WHERE known) OVER (PARTITION BY key) AS successes
            FROM reviews WHERE scope=%s ORDER BY key, created_at DESC""",
                (scope,),
            )
        }
        for row in rows:
            row.update(reviews.get(row["key"], {"due": True, "attempts": 0, "successes": 0}))
        return {**totals, "items": rows}


@router.get("/findings")
def history(key: str, days: int = Query(30, ge=0, le=3650), offset: int = Query(0, ge=0)):
    with database() as db:
        return db.execute(
            """SELECT check_id,hits,excluded,created_at,source
            FROM findings JOIN checks ON id=check_id WHERE key=%s AND created_at >= %s
            ORDER BY created_at DESC, check_id LIMIT 10 OFFSET %s""",
            (key, period(db, days), offset),
        ).fetchall()


class Finding(BaseModel):
    check_id: UUID
    key: str
    excluded: bool
    generation: UUID


@router.patch("/findings")
def exclude(data: Finding):
    with database() as db:
        guard(db, "writing", data.generation, False)
        db.execute(
            "UPDATE findings SET excluded=%s WHERE check_id=%s AND key=%s",
            (data.excluded, data.check_id, data.key),
        )
    return True


class Review(BaseModel):
    id: UUID
    scope: Scope
    key: str
    known: bool
    generation: UUID


@router.post("/reviews")
def review(data: Review):
    translation = "-" in data.scope
    if not (
        data.key in VOCAB
        if translation
        else data.key in RULES and RULES[data.key][1] and data.key.startswith(data.scope + ".")
    ):
        raise HTTPException(422, "Unbekannte Übung.")
    with database() as db:
        guard(db, "translation" if translation else "writing", data.generation)
        last = db.execute(
            """SELECT step FROM reviews WHERE scope=%s AND key=%s
                             ORDER BY created_at DESC LIMIT 1""",
            (data.scope, data.key),
        ).fetchone()
        step = min(5, (last["step"] if last else 0) + 1) if data.known else 0
        minutes = [10, 1440, 4320, 10080, 20160, 43200][step]
        db.execute(
            """INSERT INTO reviews(id,scope,key,known,due_at,step)
                      VALUES (%s,%s,%s,%s,now()+make_interval(mins => %s),%s) ON CONFLICT DO NOTHING""",
            (data.id, data.scope, data.key, data.known, minutes, step),
        )
    return True


EventKind = Literal["writing", "translation", "review"]


def describe_event(row):
    entries = []
    for item in row.pop("items") or []:
        key = item.pop("key")
        if "-" in row["scope"]:
            pair = VOCAB.get(key, (key, ""))
            prompt, answer = pair if row["scope"] == "DE-EN" else pair[::-1]
        else:
            prompt, answer, item["category"] = RULES.get(key, (key, "", ""))
        entries.append(dict(prompt=prompt, answer=answer, **item))
    return {**row, "items": entries}


@router.get("/events")
def events(
    kind: EventKind | None = None,
    scope: Scope | None = None,
    days: int = Query(0, ge=0, le=3650),
    q: str = Query("", max_length=100),
    before: AwareDatetime | None = None,
    before_id: UUID | None = None,
    before_kind: EventKind | None = None,
    limit: int = Query(30, ge=1, le=100),
):
    cursor = (before, before_id, before_kind)
    if any(cursor) and not all(cursor):
        raise HTTPException(422, "Unvollständige Position im Verlauf.")
    search = q.strip().casefold()
    keys = [
        key
        for catalog in (RULES, VOCAB)
        for key, labels in catalog.items()
        if search and search in " ".join(labels).casefold()
    ]
    with database() as db:
        # Page the parent records before loading all associated rules and expressions.
        rows = db.execute(
            """
            WITH events AS (
                SELECT id, created_at, 'writing' AS kind, language AS scope,
                       word_count, source AS origin, NULL::text AS key, NULL::boolean AS known,
                       NULL::timestamptz AS due_at, original_text IS NOT NULL AS has_text
                FROM checks c WHERE NOT %(search)s OR EXISTS (
                    SELECT FROM findings WHERE check_id=c.id AND key=ANY(%(keys)s::text[]))
                UNION ALL
                SELECT id, created_at, 'translation', direction, word_count, trigger_type, NULL, NULL, NULL, original_text IS NOT NULL
                FROM translation_requests t WHERE NOT %(search)s OR EXISTS (
                    SELECT FROM translation_items WHERE request_id=t.id AND key=ANY(%(keys)s::text[]))
                UNION ALL
                SELECT id, created_at, 'review', scope, NULL, NULL, key, known, due_at, false
                FROM reviews WHERE NOT %(search)s OR key=ANY(%(keys)s::text[])
            ), page AS (
                SELECT * FROM events WHERE created_at >= %(start)s
                  AND (%(kind)s::text IS NULL OR kind=%(kind)s)
                  AND (%(scope)s::text IS NULL OR scope=%(scope)s)
                  AND (%(before)s::timestamptz IS NULL OR
                    (created_at,id,kind) < (%(before)s,%(id)s::uuid,%(type)s::text))
                ORDER BY created_at DESC, id DESC, kind DESC LIMIT %(size)s
            )
            SELECT id, created_at, kind, scope, word_count, origin, known, due_at, has_text,
                CASE kind
                    WHEN 'writing' THEN (SELECT jsonb_agg(jsonb_build_object(
                        'key',key,'hits',hits,'excluded',excluded) ORDER BY key)
                        FROM findings WHERE check_id=page.id)
                    WHEN 'translation' THEN (SELECT jsonb_agg(jsonb_build_object(
                        'key',i.key,'status',v.status) ORDER BY i.key)
                        FROM translation_items i LEFT JOIN vocabulary_preferences v
                            ON i.key=v.key AND v.direction=page.scope WHERE request_id=page.id)
                    ELSE jsonb_build_array(jsonb_build_object('key',page.key))
                END AS items
            FROM page ORDER BY created_at DESC, id DESC, kind DESC
            """,
            dict(
                search=bool(search),
                keys=keys,
                start=period(db, days),
                kind=kind,
                scope=scope,
                before=before,
                id=before_id,
                type=before_kind,
                size=limit + 1,
            ),
        ).fetchall()
    return {"entries": [describe_event(r) for r in rows[:limit]], "more": len(rows) > limit}


# Only expose the application's own columns. The final tuple gives a stable default order.
TABLES = {
    "checks": (
        (
            "id",
            "original_text",
            "corrected_text",
            "explanation",
            "errors",
            "draft_id",
            "language",
            "created_at",
            "word_count",
            "source",
        ),
        ("created_at", "id"),
    ),
    "findings": (("check_id", "key", "hits", "excluded"), ("check_id", "key")),
    "translation_requests": (
        (
            "id",
            "original_text",
            "corrected_text",
            "explanation",
            "direction",
            "trigger_type",
            "created_at",
            "word_count",
        ),
        ("created_at", "id"),
    ),
    "translation_items": (("request_id", "key"), ("request_id", "key")),
    "vocabulary_preferences": (("direction", "key", "status"), ("direction", "key")),
    "reviews": (("id", "scope", "key", "known", "created_at", "due_at", "step"), ("created_at", "id")),
    "learning_settings": (("area", "enabled", "generation"), ("area",)),
}


@router.get("/tables/{name}")
def table_rows(
    name: str,
    sort: str | None = None,
    order: Literal["asc", "desc"] = "asc",
    q: str = Query("", max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
):
    if name not in TABLES:
        raise HTTPException(404, "Unbekannte Tabelle.")
    columns, default_order = TABLES[name]
    if sort is not None and sort not in columns:
        raise HTTPException(422, "Unbekannte Spalte.")
    primary = sort or default_order[0]
    descending = order == "desc" if sort else primary == "created_at"
    ordering = [sql.Identifier(primary) + sql.SQL(" DESC" if descending else " ASC")]
    ordering.extend(sql.Identifier(col) for col in default_order if col != primary)
    relation = sql.Identifier(name)
    where = sql.SQL("")
    params = {}
    if q.strip():
        where = sql.SQL(" WHERE ") + sql.SQL(" OR ").join(
            sql.SQL("strpos(lower({}::text), lower(%(q)s)) > 0").format(sql.Identifier(col))
            for col in columns
        )
        params["q"] = q.strip()
    with database() as db:
        total = db.execute(
            sql.SQL("SELECT count(*) AS n FROM {}").format(relation) + where, params
        ).fetchone()["n"]
        query = sql.SQL("SELECT {} FROM {}{} ORDER BY {} LIMIT %(limit)s OFFSET %(offset)s").format(
            sql.SQL(", ").join(map(sql.Identifier, columns)),
            relation,
            where,
            sql.SQL(", ").join(ordering),
        )
        rows = db.execute(query, dict(params, limit=limit, offset=offset)).fetchall()
    return dict(
        columns=columns, rows=rows, total=total, sort=primary, order="desc" if descending else "asc"
    )


@router.get("/texts/{kind}/{entry_id}")
def accepted_text(kind: Area, entry_id: UUID):
    query = (
        "SELECT original_text, corrected_text, explanation, errors FROM checks WHERE id=%s"
        if kind == "writing"
        else "SELECT original_text, corrected_text, explanation FROM translation_requests WHERE id=%s"
    )
    with database() as db:
        row = db.execute(query, (entry_id,)).fetchone()
        if not row or row["original_text"] is None:
            raise HTTPException(404, "Für diesen Eintrag ist kein Text gespeichert.")
        return row
