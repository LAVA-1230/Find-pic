import { useState, useEffect } from 'react'
import { Plus, Image, Users, CalendarDays, Share2, Upload, ChevronRight, X } from 'lucide-react'
import DashboardLayout from '../layouts/DashboardLayout'
import { useAuth } from '../context/AuthContext'
import api from '../api/axios'
import UploadModal from '../components/UploadModal'

function StatCard({ icon: Icon, label, value, color }) {
  return (
    <div className="bg-white rounded-2xl p-5 shadow-card flex items-center gap-4">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-5 h-5 text-white" />
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900">{value}</p>
        <p className="text-xs text-gray-400 font-medium">{label}</p>
      </div>
    </div>
  )
}

function EventCard({ event, onShare, onUpload }) {
  const photoCount = event.photos?.[0]?.count ?? 0
  const memberCount = event.event_members?.[0]?.count ?? 0

  return (
    <div className="bg-white rounded-2xl shadow-card hover:shadow-card-hover transition-shadow p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-semibold text-gray-900 text-base">{event.name}</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            {event.date ? new Date(event.date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date set'}
          </p>
        </div>
        <span className="text-xs bg-terracotta-50 text-terracotta-600 font-medium px-2.5 py-1 rounded-full">
          Active
        </span>
      </div>

      {/* Stats row */}
      <div className="flex gap-4 text-sm text-gray-500">
        <span className="flex items-center gap-1.5">
          <Image className="w-3.5 h-3.5" /> {photoCount} photos
        </span>
        <span className="flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" /> {memberCount} members
        </span>
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-1 border-t border-stone-100">
        <button
          onClick={() => onUpload(event)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-terracotta-600 bg-terracotta-50 hover:bg-terracotta-100 rounded-xl transition-colors"
        >
          <Upload className="w-3.5 h-3.5" /> Upload
        </button>
        <button className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-gray-500 bg-stone-50 hover:bg-stone-100 rounded-xl transition-colors">
          <Users className="w-3.5 h-3.5" /> Manage
        </button>
        <button
          onClick={() => onShare(event.id)}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-gray-500 bg-stone-50 hover:bg-stone-100 rounded-xl transition-colors"
        >
          <Share2 className="w-3.5 h-3.5" /> Share
        </button>
      </div>
    </div>
  )
}

function CreateEventModal({ onClose, onCreate }) {
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [passcode, setPasscode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await api.post('/events', { name, date, passcode: passcode || undefined })
      onCreate(res.data.event)
      onClose()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create event')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-7">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-lg font-bold text-gray-900">New Event</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 text-sm rounded-xl px-4 py-3 mb-4">{error}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Event name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Priya & Rahul's Wedding"
              required
              className="w-full px-4 py-3 rounded-xl border border-stone-200 bg-stone-50 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-400 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">Event date</label>
            <input
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-stone-200 bg-stone-50 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-400 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">
              Passcode <span className="text-gray-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={passcode}
              onChange={e => setPasscode(e.target.value)}
              placeholder="Leave blank for open access"
              className="w-full px-4 py-3 rounded-xl border border-stone-200 bg-stone-50 text-sm focus:outline-none focus:ring-2 focus:ring-terracotta-400 focus:border-transparent"
            />
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-xl border border-stone-200 text-sm font-medium text-gray-500 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-3 rounded-xl bg-terracotta-500 hover:bg-terracotta-600 text-white text-sm font-semibold disabled:opacity-60"
            >
              {loading ? 'Creating…' : 'Create Event'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function OrganizerDashboard() {
  const { user } = useAuth()
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [uploadTarget, setUploadTarget] = useState(null)  // { id, name }

  useEffect(() => {
    api.get('/events')
      .then(res => setEvents(res.data.events || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const totalPhotos = events.reduce((sum, e) => sum + (e.photos?.[0]?.count ?? 0), 0)
  const totalMembers = events.reduce((sum, e) => sum + (e.event_members?.[0]?.count ?? 0), 0)

  const handleShare = (eventId) => {
    const url = `${window.location.origin}/events/${eventId}/join`
    navigator.clipboard.writeText(url).then(() => alert('Event link copied!'))
  }

  const greeting = () => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 18) return 'Good afternoon'
    return 'Good evening'
  }

  return (
    <DashboardLayout>
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {greeting()}, {user?.name?.split(' ')[0]} 👋
          </h1>
          <p className="text-gray-400 text-sm mt-1">
            {new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-5 py-2.5 bg-terracotta-500 hover:bg-terracotta-600 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" /> New Event
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <StatCard icon={CalendarDays} label="Events Created" value={events.length} color="bg-terracotta-500" />
        <StatCard icon={Image} label="Photos Uploaded" value={totalPhotos} color="bg-amber-400" />
        <StatCard icon={Users} label="Members Enrolled" value={totalMembers} color="bg-emerald-500" />
      </div>

      {/* Events */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-gray-900">Your Events</h2>
        {events.length > 0 && (
          <button className="flex items-center gap-1 text-sm text-terracotta-600 hover:underline font-medium">
            View all <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white rounded-2xl shadow-card p-5 animate-pulse h-44" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-card flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 bg-terracotta-50 rounded-2xl flex items-center justify-center mb-4">
            <CalendarDays className="w-7 h-7 text-terracotta-400" />
          </div>
          <h3 className="text-gray-800 font-semibold mb-1">No events yet</h3>
          <p className="text-gray-400 text-sm mb-5">Create your first event to start sharing photos</p>
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-terracotta-500 hover:bg-terracotta-600 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            <Plus className="w-4 h-4" /> Create Event
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {events.map(event => (
            <EventCard
              key={event.id}
              event={event}
              onShare={handleShare}
              onUpload={(ev) => setUploadTarget({ id: ev.id, name: ev.name })}
            />
          ))}
        </div>
      )}

      {showModal && (
        <CreateEventModal
          onClose={() => setShowModal(false)}
          onCreate={(event) => setEvents(prev => [event, ...prev])}
        />
      )}

      {uploadTarget && (
        <UploadModal
          eventId={uploadTarget.id}
          eventName={uploadTarget.name}
          onClose={() => setUploadTarget(null)}
          onUploadComplete={(count) => {
            console.log(`${count} photo(s) uploaded and queued for processing`)
          }}
        />
      )}
    </DashboardLayout>
  )
}
