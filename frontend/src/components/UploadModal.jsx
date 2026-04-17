import { useState, useRef, useCallback } from 'react'
import { X, UploadCloud, CheckCircle, XCircle, Loader2, ImageIcon } from 'lucide-react'
import axios from 'axios'
import api from '../api/axios'

const STATUS = { IDLE: 'idle', UPLOADING: 'uploading', DONE: 'done', FAILED: 'failed' }

function FileItem({ item }) {
  const statusIcon = {
    [STATUS.IDLE]:      <div className="w-4 h-4 rounded-full border-2 border-stone-300" />,
    [STATUS.UPLOADING]: <Loader2 className="w-4 h-4 text-terracotta-500 animate-spin" />,
    [STATUS.DONE]:      <CheckCircle className="w-4 h-4 text-emerald-500" />,
    [STATUS.FAILED]:    <XCircle className="w-4 h-4 text-red-400" />,
  }

  return (
    <div className="flex items-center gap-3 p-2.5 rounded-xl bg-stone-50 border border-stone-100">
      {/* Thumbnail */}
      <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-stone-200">
        {item.preview
          ? <img src={item.preview} alt="" className="w-full h-full object-cover" />
          : <div className="w-full h-full flex items-center justify-center"><ImageIcon className="w-5 h-5 text-stone-400" /></div>
        }
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-gray-800 truncate">{item.file.name}</p>
        <p className="text-xs text-gray-400">{(item.file.size / 1024 / 1024).toFixed(1)} MB</p>
        {item.status === STATUS.UPLOADING && (
          <div className="mt-1 h-1 rounded-full bg-stone-200 overflow-hidden">
            <div
              className="h-full bg-terracotta-500 transition-all duration-300"
              style={{ width: `${item.progress}%` }}
            />
          </div>
        )}
        {item.status === STATUS.FAILED && (
          <p className="text-xs text-red-400 mt-0.5">{item.error}</p>
        )}
      </div>

      {/* Status icon */}
      <div className="shrink-0">{statusIcon[item.status]}</div>
    </div>
  )
}

export default function UploadModal({ eventId, eventName, onClose, onUploadComplete }) {
  const [items, setItems] = useState([])
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const inputRef = useRef(null)

  const addFiles = useCallback((fileList) => {
    const newItems = Array.from(fileList)
      .filter(f => f.type.startsWith('image/'))
      .map(file => ({
        id: `${file.name}-${file.size}-${Math.random()}`,
        file,
        preview: URL.createObjectURL(file),
        status: STATUS.IDLE,
        progress: 0,
        error: '',
      }))
    setItems(prev => [...prev, ...newItems])
  }, [])

  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    addFiles(e.dataTransfer.files)
  }

  const updateItem = (id, patch) =>
    setItems(prev => prev.map(it => it.id === id ? { ...it, ...patch } : it))

  const handleUpload = async () => {
    if (!items.length) return
    setUploading(true)

    try {
      // Get one signed signature for the entire batch
      const { data: signData } = await api.post('/photos/sign-upload', {
        folder: `findpic/events/${eventId}`,
      })

      let doneCount = 0

      await Promise.all(
        items.map(async (item) => {
          if (item.status === STATUS.DONE) return  // skip already-uploaded

          updateItem(item.id, { status: STATUS.UPLOADING, progress: 0 })

          try {
            // ── 1. Upload directly to Cloudinary ──────────────────────────
            const formData = new FormData()
            formData.append('file', item.file)
            formData.append('api_key', signData.api_key)
            formData.append('timestamp', String(signData.timestamp))
            formData.append('signature', signData.signature)
            formData.append('folder', signData.folder)

            const uploadRes = await axios.post(
              `https://api.cloudinary.com/v1_1/${signData.cloud_name}/image/upload`,
              formData,
              {
                onUploadProgress: (e) => {
                  const pct = Math.round((e.loaded * 100) / e.total)
                  updateItem(item.id, { progress: pct })
                },
              }
            )

            const { secure_url, public_id } = uploadRes.data

            // ── 2. Register photo in our backend (triggers Bull job) ───────
            await api.post('/photos/register', {
              event_id: eventId,
              cloudinary_url: secure_url,
              cloudinary_id: public_id,
            })

            updateItem(item.id, { status: STATUS.DONE, progress: 100 })
            doneCount++

          } catch (err) {
            const msg = err.response?.data?.error || err.message || 'Upload failed'
            updateItem(item.id, { status: STATUS.FAILED, error: msg })
          }
        })
      )

      if (doneCount > 0) onUploadComplete?.(doneCount)

    } catch (err) {
      console.error('Failed to get upload signature:', err)
    } finally {
      setUploading(false)
    }
  }

  const pendingCount = items.filter(i => i.status !== STATUS.DONE).length
  const doneCount   = items.filter(i => i.status === STATUS.DONE).length

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg flex flex-col max-h-[90vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-7 pt-7 pb-4 border-b border-stone-100">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Upload Photos</h2>
            <p className="text-xs text-gray-400 mt-0.5 truncate max-w-xs">{eventName}</p>
          </div>
          <button
            onClick={onClose}
            disabled={uploading}
            className="text-gray-400 hover:text-gray-600 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-7 py-5 space-y-4">
          {/* Drop zone */}
          <div
            onDrop={handleDrop}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onClick={() => !uploading && inputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl py-10 flex flex-col items-center justify-center gap-2 cursor-pointer transition-all ${
              dragOver
                ? 'border-terracotta-400 bg-terracotta-50'
                : 'border-stone-200 hover:border-terracotta-300 hover:bg-stone-50'
            } ${uploading ? 'pointer-events-none opacity-50' : ''}`}
          >
            <UploadCloud className={`w-8 h-8 ${dragOver ? 'text-terracotta-500' : 'text-stone-400'}`} />
            <p className="text-sm font-medium text-gray-600">
              {dragOver ? 'Drop photos here' : 'Drag & drop photos here'}
            </p>
            <p className="text-xs text-gray-400">or <span className="text-terracotta-600 font-medium">browse files</span> — multiple allowed</p>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>

          {/* File list */}
          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                {items.length} photo{items.length !== 1 ? 's' : ''} selected
                {doneCount > 0 && ` · ${doneCount} uploaded`}
              </p>
              {items.map(item => <FileItem key={item.id} item={item} />)}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-7 py-5 border-t border-stone-100 flex gap-3">
          <button
            onClick={onClose}
            disabled={uploading}
            className="flex-1 py-3 rounded-xl border border-stone-200 text-sm font-medium text-gray-500 hover:bg-stone-50 disabled:opacity-50"
          >
            {doneCount > 0 ? 'Done' : 'Cancel'}
          </button>
          <button
            onClick={handleUpload}
            disabled={uploading || pendingCount === 0}
            className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-terracotta-500 hover:bg-terracotta-600 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {uploading ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Uploading…</>
            ) : (
              <><UploadCloud className="w-4 h-4" /> Upload {pendingCount > 0 ? `${pendingCount} photo${pendingCount !== 1 ? 's' : ''}` : ''}</>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
