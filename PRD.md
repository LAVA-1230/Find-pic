# FindPic — Product Requirements Document

## 1. Overview

**Problem:** At group events (weddings, trips, parties), hundreds of photos get taken. Distributing only the photos each person appears in is tedious — someone has to manually sift through everything.

**Solution:** FindPic lets an event organizer upload all photos to a shared album. Each attendee then logs in by taking a selfie; the app uses face recognition to instantly surface every photo they appear in, with a one-click download option.

**Value proposition:** Zero manual sorting. Private by default — you only see photos you're in.

---

## 2. Users & Roles

| Role | Description |
|------|-------------|
| **Organizer** | Creates an event, uploads photos, shares event link/code |
| **Member** | Joins an event via link/code, registers their face, views & downloads their photos |

---

## 3. Core User Flows

### 3.1 Organizer Flow
1. Sign up / log in (email + password)
2. Create an event (name, date, optional passcode)
3. Upload photos (bulk upload supported)
4. Share event link or 6-digit code with attendees
5. View event dashboard (upload progress, member count)

### 3.2 Member Flow
1. Open event link or enter event code
2. Register: enter name + take a selfie (face enrollment)
3. Wait for processing (async job; email or in-app notification when ready)
4. View personal gallery — only photos they appear in
5. Download individual photos or all at once (ZIP)

---

## 4. Technical Architecture

```
┌─────────────────────────────────────────────────────┐
│                    React Frontend                    │
│   (Event pages · Selfie capture · Gallery · DL)     │
└────────────────────┬────────────────────────────────┘
                     │ REST/JSON
┌────────────────────▼────────────────────────────────┐
│               Node.js + Express API                  │
│   Auth · Events · Upload · Match · Download          │
└──┬──────────────┬──────────────┬────────────────────┘
   │              │              │
   ▼              ▼              ▼
Supabase     Cloudinary     Bull (Redis)
(Postgres +  (Image store   Job Queue
 pgvector)    + CDN)         Workers
   │
   ▼
GCP VM (e2-medium free tier)
  RetinaFace + AdaFace
  Python inference service (REST)
```

### Component responsibilities

| Component | Responsibility |
|-----------|---------------|
| React | UI, selfie capture via webcam/mobile camera, gallery display |
| Express API | Business logic, auth, routing, orchestration |
| Supabase Postgres | Users, events, face embeddings, photo–member matches |
| pgvector extension | ANN similarity search on 512-dim face embeddings |
| Cloudinary | Persistent image storage, CDN delivery, thumbnail transforms |
| Bull + Redis | Async job queue for batch embedding generation |
| GCP VM (Python) | RetinaFace detection + AdaFace embedding inference |

---

## 5. Data Model

### Table: `users`
```sql
id          uuid PRIMARY KEY DEFAULT gen_random_uuid()
email       text UNIQUE NOT NULL
password    text NOT NULL          -- bcrypt hash
role        text CHECK (role IN ('organizer','member'))
name        text
created_at  timestamptz DEFAULT now()
```

### Table: `events`
```sql
id           uuid PRIMARY KEY DEFAULT gen_random_uuid()
organizer_id uuid REFERENCES users(id)
name         text NOT NULL
passcode     text                  -- optional 6-digit
created_at   timestamptz DEFAULT now()
```

### Table: `photos`
```sql
id             uuid PRIMARY KEY DEFAULT gen_random_uuid()
event_id       uuid REFERENCES events(id)
cloudinary_url text NOT NULL
cloudinary_id  text NOT NULL       -- for deletion
status         text DEFAULT 'pending'   -- pending | processed | failed
uploaded_at    timestamptz DEFAULT now()
```

### Table: `face_embeddings`
```sql
id           uuid PRIMARY KEY DEFAULT gen_random_uuid()
photo_id     uuid REFERENCES photos(id)
user_id      uuid REFERENCES users(id) NULLABLE   -- null until matched
bbox         jsonb                  -- {x,y,w,h} for display crop
embedding    vector(512)            -- AdaFace embedding
created_at   timestamptz DEFAULT now()
```

### Table: `event_members`
```sql
id              uuid PRIMARY KEY DEFAULT gen_random_uuid()
event_id        uuid REFERENCES events(id)
user_id         uuid REFERENCES users(id)
selfie_url      text                -- Cloudinary selfie
selfie_embedding vector(512)
enrolled_at     timestamptz DEFAULT now()
```

---

## 6. Face Recognition Pipeline

### Step A — Photo ingestion (async, triggered on upload)
```
[Photo uploaded to Cloudinary]
       ↓
[Bull job: "process_photo" queued]
       ↓
[Worker downloads photo from Cloudinary]
       ↓
[POST /detect → Python GCP service]
  RetinaFace → list of face bboxes + crops
  AdaFace    → 512-dim embedding per crop
       ↓
[Store embeddings in face_embeddings table]
       ↓
[photo.status = 'processed']
       ↓
[Run matching against enrolled members (see Step C)]
```

### Step B — Member enrollment (on selfie submit)
```
[Member submits selfie]
       ↓
[Upload selfie to Cloudinary]
       ↓
[POST /detect → Python GCP service]
  RetinaFace → find primary face
  AdaFace    → 512-dim embedding
       ↓
[Store in event_members.selfie_embedding]
       ↓
[Bull job: "match_member" queued]
```

### Step C — Matching
```
[For each enrolled member's selfie_embedding]
       ↓
[pgvector cosine similarity search over face_embeddings]
  WHERE event_id = ? AND similarity > threshold (0.35)
       ↓
[face_embeddings.user_id = member's user_id for matches]
       ↓
[Member gallery is now queryable]
```

**Similarity threshold:** 0.35 cosine distance (AdaFace recommendation). Tunable via env var.

---

## 7. API Endpoints

### Auth
```
POST /api/auth/signup        { email, password, name, role }
POST /api/auth/login         { email, password } → JWT
```

### Events
```
POST /api/events             Create event (organizer)
GET  /api/events/:id         Get event details
POST /api/events/:id/join    Join event (member, with passcode if set)
```

### Photos
```
POST /api/events/:id/photos  Bulk upload (multipart, organizer only)
GET  /api/events/:id/photos  Get all photos (organizer) or own photos (member)
```

### Members
```
POST /api/events/:id/enroll  Submit selfie for face enrollment
GET  /api/events/:id/members Member list (organizer only)
```

### Download
```
GET  /api/events/:id/download        Download all my photos as ZIP
GET  /api/photos/:photoId/download   Download single photo
```

### Internal (Python service → Node, not public)
```
POST /internal/face/detect   { image_url } → { faces: [{bbox, embedding}] }
```

---

## 8. Python Inference Service (GCP VM)

**Runtime:** Python 3.10, FastAPI, runs on GCP e2-medium (2 vCPU / 4 GB)

**Models used:**
- `insightface` library — packages RetinaFace detector + pretrained weights
- `AdaFace` — `adaface-ir18` (lightweight, ~60 MB) pretrained on WebFace12M

**Endpoint:**
```python
POST /detect
Body: { "image_url": "https://..." }
Response: {
  "faces": [
    { "bbox": [x,y,w,h], "embedding": [512 floats] },
    ...
  ]
}
```

**Why separate service:** Node.js cannot run PyTorch models. Keeping inference isolated lets us scale or swap models independently.

**GCP credit usage estimate:**
- e2-medium: ~$0.034/hr → ~$25/month → well within $300 credits
- Storage, egress, Redis (Memorystore micro): ~$15/month additional

---

## 9. Frontend Pages

| Route | Page | Notes |
|-------|------|-------|
| `/` | Landing | App intro, CTA |
| `/signup` `/login` | Auth | Email/password |
| `/dashboard` | Organizer dashboard | Events list, create event |
| `/events/:id/upload` | Photo upload | Drag-drop, progress bar |
| `/events/:id/join` | Member join | Enter passcode → selfie capture |
| `/events/:id/gallery` | Personal gallery | Grid, download buttons |
| `/events/:id/manage` | Organizer manage | Member list, photo count |

**Selfie capture:** Use `react-webcam` library. Show face-alignment guide overlay. Submit on capture.

---

## 10. Infrastructure & Deployment

### Backend (GCP)
- **API server:** GCP Cloud Run (Node.js, scales to zero, free tier: 2M requests/month)
- **Inference VM:** GCP e2-medium Compute Engine (always-on, reserved for model inference)
- **Redis:** GCP Memorystore Redis basic tier (1 GB, ~$16/month)
- **Or:** Self-host Redis on the same e2-medium VM to stay within free tier

### Storage
- **Cloudinary free tier:** 25 GB storage, 25 GB bandwidth/month
- Store original photos + auto-generate 400px thumbnails via Cloudinary transforms (`c_fill,w_400`)

### Database
- **Supabase free tier:** 500 MB Postgres, pgvector enabled, 2 GB bandwidth

### Environment Variables (Node.js API)
```
SUPABASE_URL
SUPABASE_SERVICE_KEY
CLOUDINARY_CLOUD_NAME
CLOUDINARY_API_KEY
CLOUDINARY_API_SECRET
REDIS_URL
PYTHON_SERVICE_URL        # internal GCP VM address
JWT_SECRET
SIMILARITY_THRESHOLD=0.35
```

---

## 11. Implementation Phases

### Phase 1 — Foundation (Week 1)
- [ ] Project scaffold: React (Vite) + Express monorepo
- [ ] Supabase schema: run migrations for all 5 tables + enable pgvector
- [ ] Auth endpoints + JWT middleware
- [ ] Basic React auth pages (signup, login)

### Phase 2 — Event & Upload (Week 2)
- [ ] Event CRUD (create, join with passcode)
- [ ] Cloudinary integration: bulk photo upload endpoint
- [ ] Bull queue setup + Redis
- [ ] Upload UI with progress tracking

### Phase 3 — Inference Service (Week 2–3)
- [ ] GCP e2-medium VM provisioned
- [ ] FastAPI service with RetinaFace + AdaFace
- [ ] `/detect` endpoint tested with sample images
- [ ] Docker container for easy redeploy

### Phase 4 — Face Pipeline (Week 3)
- [ ] `process_photo` Bull worker (calls Python service, stores embeddings)
- [ ] `enroll_member` selfie capture + embedding storage
- [ ] `match_member` Bull worker (pgvector cosine search, threshold filter)

### Phase 5 — Gallery & Download (Week 4)
- [ ] Member gallery page: fetch matched photos
- [ ] Single-photo download (signed Cloudinary URL)
- [ ] Bulk ZIP download (archiver npm package, streamed)
- [ ] Cloudinary thumbnail display in gallery

### Phase 6 — Polish & Deploy (Week 4–5)
- [ ] Cloud Run deployment for Node API
- [ ] Environment config, secrets management
- [ ] Error states, loading states, mobile-responsive UI
- [ ] End-to-end test with a real event scenario

---

## 12. Security Considerations

- JWT tokens expire in 7 days; refresh on activity
- Organizer-only routes gated by role check middleware
- Event passcode hashed with bcrypt before storage
- Cloudinary signed URLs for downloads (expire in 1 hour)
- Python inference service is **not** exposed publicly — only reachable from Cloud Run via VPC or internal IP
- Rate limiting on `/enroll` (1 selfie per member per event)
- Photo access scoped: members only query their own `face_embeddings` matches

---

## 13. Out of Scope (v1)

- Real-time notifications (polling is sufficient for v1)
- Video support
- Face liveness detection (anti-spoofing)
- Mobile native app (PWA-friendly React is sufficient)
- Social sharing integrations
- Paid tiers / billing

---

## 14. Open Questions

1. **Threshold tuning:** 0.35 cosine distance is a starting point. May need adjustment after testing with real group photos. Plan to make it configurable per-event.
2. **Privacy / GDPR:** Face data is biometric. For v1 (personal/hobby use) this is acceptable. Production would require explicit consent flows and data deletion endpoints.
3. **Concurrent uploads:** Cloudinary free tier bandwidth caps at 25 GB/month. For large events (500+ photos at 3 MB each = 1.5 GB), this could be a bottleneck. Compress images client-side before upload.
4. **Matching latency:** Enrolling a new member triggers a scan over all existing photo embeddings in the event. For 1000 photos with 3 faces each = 3000 vectors — pgvector handles this well under 1 second with an HNSW index.

---

*Document version: 1.0 — 2026-04-17*
