import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { supabase } from '../config/supabase.js'
import { authenticate } from '../middleware/auth.js'
import { requireRole } from '../middleware/requireRole.js'

const router = Router()

// Create event — organizer only
router.post('/', authenticate, requireRole('organizer'), async (req, res) => {
  const { name, date, passcode } = req.body
  if (!name) return res.status(400).json({ error: 'Event name required' })

  const hashedPasscode = passcode ? await bcrypt.hash(passcode, 10) : null

  const { data: event, error } = await supabase
    .from('events')
    .insert({ name, date, organizer_id: req.user.id, passcode: hashedPasscode })
    .select('id, name, date, created_at')
    .single()

  if (error) return res.status(500).json({ error: 'Failed to create event' })
  res.status(201).json({ event })
})

// List organizer's events
router.get('/', authenticate, requireRole('organizer'), async (req, res) => {
  const { data: events, error } = await supabase
    .from('events')
    .select(`
      id, name, date, created_at,
      photos(count),
      event_members(count)
    `)
    .eq('organizer_id', req.user.id)
    .order('created_at', { ascending: false })

  if (error) return res.status(500).json({ error: 'Failed to fetch events' })
  res.json({ events })
})

// Get single event details
router.get('/:id', authenticate, async (req, res) => {
  const { data: event, error } = await supabase
    .from('events')
    .select('id, name, date, created_at, organizer_id')
    .eq('id', req.params.id)
    .single()

  if (error || !event) return res.status(404).json({ error: 'Event not found' })

  // Member can only access events they've joined
  if (req.user.role === 'member') {
    const { data: membership } = await supabase
      .from('event_members')
      .select('id')
      .eq('event_id', req.params.id)
      .eq('user_id', req.user.id)
      .single()

    if (!membership) return res.status(403).json({ error: 'You have not joined this event' })
  }

  res.json({ event })
})

// Join event — member only
router.post('/:id/join', authenticate, requireRole('member'), async (req, res) => {
  const { passcode } = req.body

  const { data: event, error } = await supabase
    .from('events')
    .select('id, name, passcode')
    .eq('id', req.params.id)
    .single()

  if (error || !event) return res.status(404).json({ error: 'Event not found' })

  if (event.passcode) {
    if (!passcode) return res.status(400).json({ error: 'Passcode required for this event' })
    const valid = await bcrypt.compare(passcode, event.passcode)
    if (!valid) return res.status(401).json({ error: 'Incorrect passcode' })
  }

  const { error: joinError } = await supabase
    .from('event_members')
    .upsert({ event_id: req.params.id, user_id: req.user.id }, { onConflict: 'event_id,user_id' })

  if (joinError) return res.status(500).json({ error: 'Failed to join event' })
  res.json({ message: 'Joined event successfully' })
})

// List member's joined events
router.get('/member/joined', authenticate, requireRole('member'), async (req, res) => {
  const { data, error } = await supabase
    .from('event_members')
    .select('enrolled_at, selfie_url, events(id, name, date)')
    .eq('user_id', req.user.id)
    .order('enrolled_at', { ascending: false })

  if (error) return res.status(500).json({ error: 'Failed to fetch events' })
  res.json({ events: data.map(d => ({ ...d.events, enrolled_at: d.enrolled_at, selfie_url: d.selfie_url })) })
})

export default router
