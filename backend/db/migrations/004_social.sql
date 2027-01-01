ALTER TABLE chat_conversations ADD COLUMN visitor_seen_id BIGINT NOT NULL DEFAULT 0;

ALTER TABLE chat_messages
  ADD COLUMN liked_by_owner   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN liked_by_visitor BOOLEAN NOT NULL DEFAULT false;

-- One row: when the owner last had the inbox on screen.
CREATE TABLE owner_presence (
  id        SMALLINT    PRIMARY KEY CHECK (id = 1),
  last_seen TIMESTAMPTZ NOT NULL
);

CREATE TABLE stories (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  image      BYTEA       NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '24 hours'
);
