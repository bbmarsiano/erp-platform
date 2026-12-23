import { Cron } from 'croner'

const DEFAULT_TIMEZONE = 'Europe/Sofia'

export type SchedulerLogger = {
  info: (...args: unknown[]) => void
  warn: (...args: unknown[]) => void
  error: (...args: unknown[]) => void
}

export type JobHandler = () => unknown | Promise<unknown>

export type RegisterJobInput = {
  name: string
  cron: string
  timezone?: string
  handler: JobHandler
}

export type JobLastResult =
  | { ok: true }
  | { ok: false; error: string }

export type JobStatus = {
  name: string
  cron: string
  running: boolean
  lastStartedAt: Date | null
  lastFinishedAt: Date | null
  lastResult: JobLastResult | null
  successCount: number
  failureCount: number
  nextRunAt: Date | null
}

export type RunNowResult =
  | { skipped: true }
  | { skipped: false; ok: true; value: unknown }
  | { skipped: false; ok: false; error: unknown }

export type UnregisterJobOptions = {
  wait?: boolean
}

export type CronValidationResult =
  | { valid: true }
  | { valid: false; message: string }

export function validateCronExpression(
  cron: string,
  timezone = DEFAULT_TIMEZONE
): CronValidationResult {
  const trimmed = cron.trim()
  if (!trimmed) {
    return { valid: false, message: 'Cron изразът е празен.' }
  }

  const validation = Cron.validate(trimmed, { timezone })
  if (!validation.valid) {
    return { valid: false, message: validation.message || 'Невалиден cron израз.' }
  }

  return { valid: true }
}

type ScheduledJob = {
  name: string
  cron: string
  timezone: string
  handler: JobHandler
  cronJob: Cron | null
  running: boolean
  currentRun: Promise<RunNowResult> | null
  lastStartedAt: Date | null
  lastFinishedAt: Date | null
  lastResult: JobLastResult | null
  successCount: number
  failureCount: number
}

/**
 * In-process scheduler for recurring jobs.
 *
 * Assumption: this scheduler lives inside a single application process and
 * expects one running instance of the app. If several instances run at once,
 * each instance will execute every job. That is acceptable for a self-hosted
 * installation.
 *
 * Integrations catalogue sync adds a durable overlap guard in the database:
 * a connection will not start a new IntegrationSyncRun while another run for
 * the same connectionId is already RUNNING. Several app instances therefore
 * will not launch two concurrent syncs for one connection. A narrow window
 * remains between that check and the insert; it is known and accepted.
 */
export class Scheduler {
  private readonly jobs = new Map<string, ScheduledJob>()
  private readonly inflight = new Set<Promise<RunNowResult>>()
  private started = false

  constructor(private readonly logger: SchedulerLogger) {}

  register(input: RegisterJobInput): void {
    if (this.jobs.has(input.name)) {
      throw new Error(`Job "${input.name}" is already registered`)
    }

    const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE
    const validation = Cron.validate(input.cron, { timezone })
    if (!validation.valid) {
      throw new Error(validation.message || `Invalid cron expression for job "${input.name}"`)
    }

    const job: ScheduledJob = {
      name: input.name,
      cron: input.cron,
      timezone,
      handler: input.handler,
      cronJob: null,
      running: false,
      currentRun: null,
      lastStartedAt: null,
      lastFinishedAt: null,
      lastResult: null,
      successCount: 0,
      failureCount: 0
    }

    this.jobs.set(input.name, job)

    if (this.started) {
      this.scheduleJob(job)
    }
  }

  start(): void {
    if (this.started) {
      return
    }

    this.started = true
    for (const job of this.jobs.values()) {
      this.scheduleJob(job)
    }
    this.logger.info({ jobs: this.jobs.size }, 'Scheduler started')
  }

  async stop(): Promise<void> {
    this.started = false

    for (const job of this.jobs.values()) {
      job.cronJob?.stop()
      job.cronJob = null
    }

    if (this.inflight.size > 0) {
      await Promise.all([...this.inflight])
    }

    this.logger.info({ jobs: this.jobs.size }, 'Scheduler stopped')
  }

  async runNow(name: string): Promise<RunNowResult> {
    const job = this.jobs.get(name)
    if (!job) {
      throw new Error(`Job "${name}" is not registered`)
    }
    return this.execute(job, 'manual')
  }

  async unregister(name: string, options?: UnregisterJobOptions): Promise<void> {
    const job = this.jobs.get(name)
    if (!job) {
      return
    }

    job.cronJob?.stop()
    job.cronJob = null

    if (options?.wait && job.currentRun) {
      await job.currentRun
    }

    this.jobs.delete(name)
  }

  async replace(input: RegisterJobInput): Promise<void> {
    await this.unregister(input.name)
    this.register(input)
  }

  status(): JobStatus[] {
    return [...this.jobs.values()].map((job) => ({
      name: job.name,
      cron: job.cron,
      running: job.running,
      lastStartedAt: job.lastStartedAt,
      lastFinishedAt: job.lastFinishedAt,
      lastResult: job.lastResult,
      successCount: job.successCount,
      failureCount: job.failureCount,
      nextRunAt: this.started && job.cronJob ? job.cronJob.nextRun() : null
    }))
  }

  private scheduleJob(job: ScheduledJob): void {
    job.cronJob?.stop()
    job.cronJob = new Cron(
      job.cron,
      { timezone: job.timezone },
      () => {
        void this.execute(job, 'schedule')
      }
    )
  }

  private execute(job: ScheduledJob, source: 'schedule' | 'manual'): Promise<RunNowResult> {
    if (job.running) {
      this.logger.warn(
        { job: job.name, source },
        'Skipping overlapping job run because the previous execution is still in progress'
      )
      return Promise.resolve({ skipped: true })
    }

    job.running = true
    job.lastStartedAt = new Date()

    const run = (async (): Promise<RunNowResult> => {
      try {
        const value = await job.handler()
        job.successCount += 1
        job.lastResult = { ok: true }
        this.logger.info({ job: job.name, source }, 'Scheduled job completed')
        return { skipped: false, ok: true, value }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        job.failureCount += 1
        job.lastResult = { ok: false, error: message }
        this.logger.error({ err: error, job: job.name, source }, 'Scheduled job failed')
        return { skipped: false, ok: false, error }
      } finally {
        job.running = false
        job.lastFinishedAt = new Date()
        job.currentRun = null
      }
    })()

    job.currentRun = run
    this.inflight.add(run)
    void run.finally(() => {
      this.inflight.delete(run)
    })
    return run
  }
}
