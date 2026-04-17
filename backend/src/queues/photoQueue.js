import Bull from 'bull'

export const photoQueue = new Bull('photo-processing', process.env.REDIS_URL, {
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 200,
  },
})

photoQueue.on('error', (err) => console.error('[photoQueue] error:', err.message))
photoQueue.on('failed', (job, err) => console.error(`[photoQueue] job ${job.id} failed:`, err.message))
photoQueue.on('completed', (job) => console.log(`[photoQueue] job ${job.id} completed`))
