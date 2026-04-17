-- Enable pgvector extension for storing face embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- ─── Users ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text UNIQUE NOT NULL,
  password    text NOT NULL,
  role        text NOT NULL CHECK (role IN ('organizer', 'member')),
  name        text NOT NULL,
  created_at  timestamptz DEFAULT now()
);

-- ─── Events ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS events (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL,
  date         date,
  passcode     text,
  created_at   timestamptz DEFAULT now()
);

-- ─── Photos ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS photos (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  cloudinary_url text NOT NULL,
  cloudinary_id  text NOT NULL,
  status         text DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  uploaded_at    timestamptz DEFAULT now()
);

-- ─── Face Embeddings ──────────────────────────────────────────────────────────
-- One row per face detected in a photo.
-- user_id is NULL until the face is matched to an enrolled member.
CREATE TABLE IF NOT EXISTS face_embeddings (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id   uuid NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  bbox       jsonb NOT NULL,          -- { x, y, w, h }
  embedding  vector(512) NOT NULL,    -- AdaFace 512-dim embedding
  created_at timestamptz DEFAULT now()
);

-- ─── Event Members ────────────────────────────────────────────────────────────
-- Members who have joined an event and enrolled their face.
CREATE TABLE IF NOT EXISTS event_members (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id         uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  selfie_url       text,
  selfie_embedding vector(512),       -- AdaFace embedding of the member's selfie
  enrolled_at      timestamptz DEFAULT now(),
  UNIQUE (event_id, user_id)
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────
-- HNSW index: fast approximate nearest-neighbour search with cosine distance
CREATE INDEX IF NOT EXISTS face_embeddings_hnsw_idx
  ON face_embeddings USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS event_members_hnsw_idx
  ON event_members USING hnsw (selfie_embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS photos_event_id_idx ON photos (event_id);
CREATE INDEX IF NOT EXISTS face_embeddings_photo_id_idx ON face_embeddings (photo_id);
CREATE INDEX IF NOT EXISTS face_embeddings_user_id_idx ON face_embeddings (user_id);

-- ─── RPC: match a face embedding against enrolled members ────────────────────
-- Returns the best-matching member in the event above the similarity threshold.
CREATE OR REPLACE FUNCTION match_face_to_member(
  query_embedding  vector(512),
  p_event_id       uuid,
  match_threshold  float DEFAULT 0.35
)
RETURNS TABLE (user_id uuid, similarity float)
LANGUAGE plpgsql STABLE
AS $$
BEGIN
  RETURN QUERY
  SELECT
    em.user_id,
    (1 - (em.selfie_embedding <=> query_embedding))::float AS similarity
  FROM event_members em
  WHERE
    em.event_id         = p_event_id
    AND em.selfie_embedding IS NOT NULL
    AND (1 - (em.selfie_embedding <=> query_embedding)) > match_threshold
  ORDER BY em.selfie_embedding <=> query_embedding ASC
  LIMIT 1;
END;
$$;
