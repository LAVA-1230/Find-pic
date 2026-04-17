import fetch from 'node-fetch'
import { photoQueue } from '../queues/photoQueue.js'
import { supabase } from '../config/supabase.js'

photoQueue.process(async (job) => {
  const { photoId, cloudinaryUrl, eventId } = job.data
  console.log(`[worker] processing photo ${photoId}`)

  try {
    // ── Step 1: Call Python inference service ──────────────────────────────
    const res = await fetch(`${process.env.PYTHON_SERVICE_URL}/detect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.INTERNAL_API_KEY,
      },
      body: JSON.stringify({ image_url: cloudinaryUrl }),
    })

    if (!res.ok) throw new Error(`Python service responded ${res.status}`)

    const { faces } = await res.json()
    console.log(`[worker] detected ${faces.length} face(s) in photo ${photoId}`)

    // ── Step 2: Store each face embedding ─────────────────────────────────
    if (faces.length > 0) {
      const rows = faces.map(({ bbox, embedding }) => ({
        photo_id:  photoId,
        user_id:   null,
        bbox:      { x: bbox[0], y: bbox[1], w: bbox[2], h: bbox[3] },
        embedding: `[${embedding.join(',')}]`,  // pgvector text format
      }))

      const { error: insertErr } = await supabase
        .from('face_embeddings')
        .insert(rows)

      if (insertErr) throw new Error(`Embedding insert failed: ${insertErr.message}`)
    }

    // ── Step 3: Mark photo as processed ───────────────────────────────────
    await supabase.from('photos').update({ status: 'processed' }).eq('id', photoId)

    // ── Step 4: Match embeddings against enrolled members ─────────────────
    await matchEmbeddingsForPhoto(photoId, eventId)

  } catch (err) {
    console.error(`[worker] failed for photo ${photoId}:`, err.message)
    await supabase.from('photos').update({ status: 'failed' }).eq('id', photoId)
    throw err
  }
})

async function matchEmbeddingsForPhoto(photoId, eventId) {
  const threshold = parseFloat(process.env.SIMILARITY_THRESHOLD || '0.35')

  // Get all unmatched face embeddings for this photo
  const { data: faces, error } = await supabase
    .from('face_embeddings')
    .select('id, embedding')
    .eq('photo_id', photoId)
    .is('user_id', null)

  if (error || !faces?.length) return

  for (const face of faces) {
    // Use the RPC function we created in the SQL migration
    const { data: matches } = await supabase.rpc('match_face_to_member', {
      query_embedding: face.embedding,
      p_event_id: eventId,
      match_threshold: threshold,
    })

    if (matches?.length > 0) {
      await supabase
        .from('face_embeddings')
        .update({ user_id: matches[0].user_id })
        .eq('id', face.id)

      console.log(`[worker] matched face ${face.id} → user ${matches[0].user_id} (similarity: ${matches[0].similarity.toFixed(3)})`)
    }
  }
}
