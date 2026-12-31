CREATE TABLE chat_conversations (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash      CHAR(64)     NOT NULL,
  visitor_name    VARCHAR(60)  NOT NULL,
  visitor_contact VARCHAR(100) NOT NULL DEFAULT '',
  owner_seen_id   BIGINT       NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  last_message_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE chat_messages (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id BIGINT        NOT NULL REFERENCES chat_conversations (id) ON DELETE CASCADE,
  sender          VARCHAR(7)    NOT NULL CHECK (sender IN ('visitor', 'owner')),
  body            VARCHAR(1000) NOT NULL CHECK (char_length(body) >= 1),
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX chat_messages_conversation_idx ON chat_messages (conversation_id, id);
