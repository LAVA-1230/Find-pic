import { useState, useEffect } from 'react'
import { Download, Image, CalendarDays, Clock, CheckCircle, AlertCircle } from 'lucide-react'
import DashboardLayout from '../layouts/DashboardLayout'
import { useAuth } from '../context/AuthContext'
import api from '../api/axios'

function StatusBadge({ status }) {
  const map = {
    processed: { color: 'bg-emerald-50 text-emerald-600', icon: CheckCircle, label: 'Ready' },
    pending:   { color: 'bg-amber-50 text-amber-600',    icon: Clock,        label: 'Processing' },
    failed:    { color: 'bg-red-50 text-red-500',        icon: AlertCircle,  label: 'Failed' },
  }
  const { color, icon: Icon, label } = map[status] ?? map.pending
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full ${color}`}>
      <Icon className="w-3 h-3" /> {label}
    </span>
  )
}

function EventChip({ event }) {
  return (
    <div className="shrink-0 bg-white rounded-2xl shadow-card p-4 w-48">
      <div className="w-9 h-9 bg-terracotta-50 rounded-xl flex items-center justify-center mb-3">
        <CalendarDays className="w-4 h-4 text-terracotta-500" />
      </div>
      <p className="text-sm font-semibold text-gray-900 truncate">{event.name}</p>
      <p className="text-xs text-gray-400 mt-0.5">
        {event.date ? new Date(event.date).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : 'No date'}
      </p>
    </div>
  )
}

function PhotoCard({ photo, onDownload }) {
  const [downloading, setDownloading] = useState(false)

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const res = await onDownload(photo.id)
      window.open(res.url, '_blank')
    } finally {
      setDownloading(false)
    }
  }

  const thumb = photo.cloudinary_url?.replace('/upload/', '/upload/c_fill,w_400,h_300/')

  return (
    <div className="group relative bg-white rounded-2xl shadow-card overflow-hidden hover:shadow-card-hover transition-shadow">
      {thumb ? (
        <img src={thumb} alt="" className="w-full h-44 object-cover" />
      ) : (
        <div className="w-full h-44 bg-stone-100 flex items-center justify-center">
          <Image className="w-8 h-8 text-stone-300" />
        </div>
      )}
      {/* Overlay on hover */}
      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
        <button
          onClick={handleDownload}
          disabled={downloading}
          className="flex items-center gap-2 px-4 py-2 bg-white text-gray-900 text-xs font-semibold rounded-xl shadow hover:bg-stone-50 transition"
        >
          {downloading ? (
            <span className="w-4 h-4 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5" />
          )}
          Download
        </button>
      </div>
    </div>
  )
}

export default function MemberDashboard() {
  const { user } = useAuth()
  const [events, setEvents] = useState([])
  const [photos, setPhotos] = useState([])
  const [loadingEvents, setLoadingEvents] = useState(true)
  const [loadingPhotos, setLoadingPhotos] = useState(true)

  useEffect(() => {
    api.get('/events/member/joined')
      .then(res => setEvents(res.data.events || []))
      .catch(() => {})
      .finally(() => setLoadingEvents(false))
  }, [])

  useEffect(() => {
    // Fetch matched photos across all events
    // In full implementation this would be scoped per event
    setLoadingPhotos(false)
  }, [])

  const handleDownload = async (photoId) => {
    const res = await api.get(`/photos/${photoId}/download`)
    return res.data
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
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">
          {greeting()}, {user?.name?.split(' ')[0]} 👋
        </h1>
        <p className="text-gray-400 text-sm mt-1">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 mb-8">
        <div className="bg-white rounded-2xl shadow-card p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-terracotta-500 flex items-center justify-center">
            <CalendarDays className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-2xl font-bold text-gray-900">{events.length}</p>
            <p className="text-xs text-gray-400 font-medium">Events Joined</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl shadow-card p-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-400 flex items-center justify-center">
            <Image className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="text-2xl font-bold text-gray-900">{photos.length}</p>
            <p className="text-xs text-gray-400 font-medium">Photos Found</p>
          </div>
        </div>
      </div>

      {/* My Events */}
      <div className="mb-8">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Events I've Joined</h2>
        {loadingEvents ? (
          <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
            {[1, 2, 3].map(i => <div key={i} className="shrink-0 w-48 h-28 bg-white rounded-2xl shadow-card animate-pulse" />)}
          </div>
        ) : events.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-card flex flex-col items-center justify-center py-10 text-center">
            <CalendarDays className="w-8 h-8 text-stone-300 mb-3" />
            <p className="text-sm text-gray-500 font-medium">You haven't joined any events yet</p>
            <p className="text-xs text-gray-400 mt-1">Ask your organizer for an event link or code</p>
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
            {events.map(event => <EventChip key={event.id} event={event} />)}
          </div>
        )}
      </div>

      {/* My Photos */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-gray-900">My Photos</h2>
          {photos.length > 0 && (
            <button className="flex items-center gap-1.5 px-4 py-2 bg-terracotta-500 hover:bg-terracotta-600 text-white text-xs font-semibold rounded-xl transition-colors">
              <Download className="w-3.5 h-3.5" /> Download All
            </button>
          )}
        </div>

        {loadingPhotos ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {[1,2,3,4,5,6].map(i => (
              <div key={i} className="bg-white rounded-2xl shadow-card h-44 animate-pulse" />
            ))}
          </div>
        ) : photos.length === 0 ? (
          <div className="bg-white rounded-2xl shadow-card flex flex-col items-center justify-center py-16 text-center">
            <div className="w-14 h-14 bg-terracotta-50 rounded-2xl flex items-center justify-center mb-4">
              <Image className="w-7 h-7 text-terracotta-400" />
            </div>
            <h3 className="text-gray-800 font-semibold mb-1">No photos yet</h3>
            <p className="text-gray-400 text-sm max-w-xs">
              Once you join an event and enroll your face, photos you appear in will show up here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {photos.map(photo => (
              <PhotoCard key={photo.id} photo={photo} onDownload={handleDownload} />
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
