-- Older rows keep NULL. No original text can be reconstructed from their rule keys.
ALTER TABLE checks
    ADD COLUMN IF NOT EXISTS original_text text,
    ADD COLUMN IF NOT EXISTS corrected_text text,
    ADD COLUMN IF NOT EXISTS explanation text,
    ADD COLUMN IF NOT EXISTS errors jsonb;

ALTER TABLE translation_requests
    ADD COLUMN IF NOT EXISTS original_text text,
    ADD COLUMN IF NOT EXISTS corrected_text text,
    ADD COLUMN IF NOT EXISTS explanation text;
