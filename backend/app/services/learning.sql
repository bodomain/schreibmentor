CREATE TABLE learning_settings (
    area text PRIMARY KEY, enabled boolean NOT NULL DEFAULT false,
    generation uuid NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO learning_settings(area) VALUES ('writing'), ('translation');

CREATE TABLE checks (
    id uuid PRIMARY KEY, draft_id uuid NOT NULL, language text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    word_count int NOT NULL, source text NOT NULL,
    UNIQUE (draft_id, language)
);
CREATE INDEX checks_period ON checks(language, created_at);
CREATE TABLE findings (
    check_id uuid REFERENCES checks ON DELETE CASCADE,
    key text, hits int NOT NULL, excluded boolean NOT NULL DEFAULT false,
    PRIMARY KEY (check_id, key)
);
CREATE INDEX findings_key ON findings(key);

CREATE TABLE translation_requests (
    id uuid PRIMARY KEY, direction text NOT NULL, trigger_type text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(), word_count int NOT NULL
);
CREATE INDEX requests_period ON translation_requests(direction, created_at);
CREATE TABLE translation_items (
    request_id uuid REFERENCES translation_requests ON DELETE CASCADE,
    key text, PRIMARY KEY (request_id, key)
);
CREATE TABLE vocabulary_preferences (
    direction text, key text, status text NOT NULL, PRIMARY KEY (direction, key)
);
CREATE TABLE reviews (
    id uuid PRIMARY KEY, scope text NOT NULL, key text NOT NULL,
    known boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    due_at timestamptz NOT NULL, step int NOT NULL
);
CREATE INDEX reviews_latest ON reviews(scope, key, created_at DESC);
