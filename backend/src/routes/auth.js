import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { supabase } from '../config/supabase.js'
import { authenticate } from '../middleware/auth.js'

const router = Router()

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  maxAge: 7 * 24 * 60 * 60 * 1000,
}

router.post('/signup', async (req, res) => {
  const { email, password, name, role } = req.body

  if (!email || !password || !name || !role) {
    return res.status(400).json({ error: 'All fields are required' })
  }
  if (!['organizer', 'member'].includes(role)) {
    return res.status(400).json({ error: 'Role must be organizer or member' })
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' })
  }

  const hashed = await bcrypt.hash(password, 12)

  const { data: user, error } = await supabase
    .from('users')
    .insert({ email, password: hashed, name, role })
    .select('id, email, name, role, created_at')
    .single()

  if (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Email already registered' })
    console.error('Supabase signup error:', error)
    return res.status(500).json({ error: 'Signup failed', details: error.message ?? 'Unknown error' })
  }

  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' })
  res.cookie('token', token, COOKIE_OPTIONS)
  res.status(201).json({ user })
})

router.post('/login', async (req, res) => {
  const { email, password } = req.body

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' })
  }

  const { data: user, error } = await supabase
    .from('users')
    .select('id, email, name, role, password')
    .eq('email', email)
    .single()

  if (error || !user) return res.status(401).json({ error: 'Invalid credentials' })

  const valid = await bcrypt.compare(password, user.password)
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' })

  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' })
  res.cookie('token', token, COOKIE_OPTIONS)

  const { password: _, ...safeUser } = user
  res.json({ user: safeUser })
})

router.post('/logout', (_, res) => {
  res.clearCookie('token', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' })
  res.json({ message: 'Logged out' })
})

router.get('/me', authenticate, async (req, res) => {
  const { data: user, error } = await supabase
    .from('users')
    .select('id, email, name, role, created_at')
    .eq('id', req.user.id)
    .single()

  if (error || !user) return res.status(401).json({ error: 'User not found' })
  res.json({ user })
})

export default router
