CREATE TABLE contact_messages (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name        VARCHAR(100)  NOT NULL CHECK (char_length(name) >= 2),
  email       VARCHAR(254)  NOT NULL,
  subject     VARCHAR(150)  NOT NULL CHECK (char_length(subject) >= 3),
  message     VARCHAR(4000) NOT NULL CHECK (char_length(message) >= 10),
  status      VARCHAR(10)   NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'archived')),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX contact_messages_created_at_idx ON contact_messages (created_at DESC);
