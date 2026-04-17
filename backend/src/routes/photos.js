import { Router } from 'express'
import cloudinary from '../config/cloudinary.js'
import { supabase } from '../config/supabase.js'
import { authenticate } from '../middleware/auth.js'
import { requireRole } from '../middleware/requireRole.js'
import { photoQueue } from '../queues/photoQueue.js'

const router = Router()

// Generate a signed Cloudinary upload signature — organizer only
// Frontend uploads directly to Cloudinary using this signature
router.post('/sign-upload', authenticate, requireRole('organizer'), (req, res) => {
  const { folder } = req.body
  const timestamp = Math.round(Date.now() / 1000)
  const params = { folder: folder || 'findpic/photos', timestamp }

  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET)

  res.json({
    signature,
    timestamp,
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    folder: params.folder,
  })
})

// Register a photo after direct Cloudinary upload — organizer only
router.post('/register', authenticate, requireRole('organizer'), async (req, res) => {
  const { event_id, cloudinary_url, cloudinary_id } = req.body
  if (!event_id || !cloudinary_url || !cloudinary_id) {
    return res.status(400).json({ error: 'event_id, cloudinary_url, and cloudinary_id required' })
  }

  const { data: photo, error } = await supabase
    .from('photos')
    .insert({ event_id, cloudinary_url, cloudinary_id, status: 'pending' })
    .select('id, cloudinary_url, status')
    .single()

  if (error) return res.status(500).json({ error: 'Failed to register photo' })

  await photoQueue.add({ photoId: photo.id, cloudinaryUrl: photo.cloudinary_url, eventId: event_id })

  res.status(201).json({ photo })
})

// Get photos for an event
// Organizer: all photos. Member: only matched photos
router.get('/event/:eventId', authenticate, async (req, res) => {
  const { eventId } = req.params

  if (req.user.role === 'organizer') {
    const { data: photos, error } = await supabase
      .from('photos')
      .select('id, cloudinary_url, status, uploaded_at')
      .eq('event_id', eventId)
      .order('uploaded_at', { ascending: false })

    if (error) return res.status(500).json({ error: 'Failed to fetch photos' })
    return res.json({ photos })
  }

  // Member: return only photos where their face was matched
  const { data: matches, error } = await supabase
    .from('face_embeddings')
    .select('photo_id, bbox, photos(id, cloudinary_url, uploaded_at)')
    .eq('user_id', req.user.id)

  if (error) return res.status(500).json({ error: 'Failed to fetch photos' })

  const photos = matches
    .filter(m => m.photos)
    .map(m => ({ ...m.photos, bbox: m.bbox }))

  res.json({ photos })
})

// Generate signed download URL (expires in 1 hour)
router.get('/:photoId/download', authenticate, async (req, res) => {
  const { data: photo, error } = await supabase
    .from('photos')
    .select('id, cloudinary_id, event_id')
    .eq('id', req.params.photoId)
    .single()

  if (error || !photo) return res.status(404).json({ error: 'Photo not found' })

  // Member: verify they have a face match for this photo
  if (req.user.role === 'member') {
    const { data: match } = await supabase
      .from('face_embeddings')
      .select('id')
      .eq('photo_id', photo.id)
      .eq('user_id', req.user.id)
      .single()

    if (!match) return res.status(403).json({ error: 'Access denied' })
  }

  const signedUrl = cloudinary.utils.private_download_url(photo.cloudinary_id, 'jpg', {
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    attachment: true,
  })

  res.json({ url: signedUrl })
})

export default router
