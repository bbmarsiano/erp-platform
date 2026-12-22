import { afterEach, describe, expect, it, vi } from 'vitest'
import { Scheduler, type SchedulerLogger } from '../src/scheduler'

function createLogger(): SchedulerLogger & {
  warnings: unknown[]
  errors: unknown[]
} {
  const warnings: unknown[] = []
  const errors: unknown[] = []
  return {
    warnings,
    errors,
    info: vi.fn(),
    warn: (...args: unknown[]) => {
      warnings.push(args)
    },
    error: (...args: unknown[]) => {
      errors.push(args)
    }
  }
}

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('Scheduler', () => {
  let scheduler: Scheduler | null = null

  afterEach(async () => {
    if (scheduler) {
      await scheduler.stop()
      scheduler = null
    }
  })

  it('skips a second concurrent runNow for the same job and calls the handler once', async () => {
    const logger = createLogger()
    scheduler = new Scheduler(logger)
    const gate = deferred()
    const handler = vi.fn(async () => {
      await gate.promise
      return 'done'
    })

    scheduler.register({
      name: 'overlap',
      cron: '0 0 1 1 *',
      handler
    })

    const first = scheduler.runNow('overlap')
    const second = scheduler.runNow('overlap')
    gate.resolve()

    const [firstResult, secondResult] = await Promise.all([first, second])
    expect(handler).toHaveBeenCalledTimes(1)
    expect(firstResult).toEqual({ skipped: false, ok: true, value: 'done' })
    expect(secondResult).toEqual({ skipped: true })
    expect(logger.warnings.length).toBeGreaterThan(0)
  })

  it('captures a throwing handler, records failure in status, and allows the next runNow', async () => {
    const logger = createLogger()
    scheduler = new Scheduler(logger)
    const handler = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('recovered')

    scheduler.register({
      name: 'flaky',
      cron: '0 0 1 1 *',
      handler
    })

    const failed = await scheduler.runNow('flaky')
    expect(failed.skipped).toBe(false)
    if (!failed.skipped) {
      expect(failed.ok).toBe(false)
    }
    expect(logger.errors.length).toBeGreaterThan(0)

    const afterFailure = scheduler.status().find((job) => job.name === 'flaky')
    expect(afterFailure?.failureCount).toBe(1)
    expect(afterFailure?.successCount).toBe(0)
    expect(afterFailure?.lastResult).toEqual({ ok: false, error: 'boom' })
    expect(afterFailure?.running).toBe(false)

    const recovered = await scheduler.runNow('flaky')
    expect(recovered).toEqual({ skipped: false, ok: true, value: 'recovered' })
    expect(handler).toHaveBeenCalledTimes(2)
  })

  it('throws when registering a job with a name that is already taken', () => {
    scheduler = new Scheduler(createLogger())
    scheduler.register({
      name: 'dup',
      cron: '0 0 1 1 *',
      handler: () => undefined
    })

    expect(() =>
      scheduler!.register({
        name: 'dup',
        cron: '0 0 1 1 *',
        handler: () => undefined
      })
    ).toThrow(/already registered/)
  })

  it('reports success and failure counters in status()', async () => {
    scheduler = new Scheduler(createLogger())
    const handler = vi
      .fn()
      .mockResolvedValueOnce('one')
      .mockRejectedValueOnce(new Error('two'))
      .mockResolvedValueOnce('three')

    scheduler.register({
      name: 'counts',
      cron: '0 15 3 * * *',
      handler
    })

    await scheduler.runNow('counts')
    await scheduler.runNow('counts')
    await scheduler.runNow('counts')

    expect(scheduler.status()).toEqual([
      expect.objectContaining({
        name: 'counts',
        cron: '0 15 3 * * *',
        running: false,
        successCount: 2,
        failureCount: 1,
        lastResult: { ok: true }
      })
    ])
    const job = scheduler.status()[0]
    expect(job?.lastStartedAt).toBeInstanceOf(Date)
    expect(job?.lastFinishedAt).toBeInstanceOf(Date)
  })

  it('waits for the current run to finish when stop() is called', async () => {
    scheduler = new Scheduler(createLogger())
    const gate = deferred()
    let finished = false

    scheduler.register({
      name: 'slow',
      cron: '0 0 1 1 *',
      handler: async () => {
        await gate.promise
        finished = true
      }
    })

    const running = scheduler.runNow('slow')
    const stopping = scheduler.stop()
    expect(finished).toBe(false)

    gate.resolve()
    await stopping
    await running
    expect(finished).toBe(true)
    scheduler = null
  })

  it('returns a future nextRunAt after start() and null before start() and after stop()', async () => {
    scheduler = new Scheduler(createLogger())
    scheduler.register({
      name: 'hourly',
      cron: '0 0 * * * *',
      handler: () => undefined
    })

    expect(scheduler.status()[0]?.nextRunAt).toBeNull()

    scheduler.start()
    const nextRunAt = scheduler.status()[0]?.nextRunAt
    expect(nextRunAt).toBeInstanceOf(Date)
    expect(nextRunAt!.getTime()).toBeGreaterThan(Date.now())

    await scheduler.stop()
    expect(scheduler.status()[0]?.nextRunAt).toBeNull()
    scheduler = null
  })

  it('unregisters a job and ignores an unknown name', async () => {
    scheduler = new Scheduler(createLogger())
    scheduler.register({
      name: 'temp',
      cron: '0 0 1 1 *',
      handler: () => undefined
    })

    await scheduler.unregister('temp')
    expect(scheduler.status().find((job) => job.name === 'temp')).toBeUndefined()
    await expect(scheduler.unregister('missing')).resolves.toBeUndefined()
  })

  it('returns immediately from unregister by default while the current run finishes on its own', async () => {
    scheduler = new Scheduler(createLogger())
    const gate = deferred()
    let finished = false

    scheduler.register({
      name: 'slow-unregister-default',
      cron: '0 0 1 1 *',
      handler: async () => {
        await gate.promise
        finished = true
      }
    })

    const running = scheduler.runNow('slow-unregister-default')
    await scheduler.unregister('slow-unregister-default')
    expect(finished).toBe(false)
    expect(scheduler.status().find((job) => job.name === 'slow-unregister-default')).toBeUndefined()

    gate.resolve()
    await running
    expect(finished).toBe(true)
  })

  it('waits for a running job to finish when unregister is called with wait: true', async () => {
    scheduler = new Scheduler(createLogger())
    const gate = deferred()
    let finished = false

    scheduler.register({
      name: 'slow-unregister',
      cron: '0 0 1 1 *',
      handler: async () => {
        await gate.promise
        finished = true
      }
    })

    const running = scheduler.runNow('slow-unregister')
    const removing = scheduler.unregister('slow-unregister', { wait: true })
    expect(finished).toBe(false)

    gate.resolve()
    await removing
    await running
    expect(finished).toBe(true)
    expect(scheduler.status().find((job) => job.name === 'slow-unregister')).toBeUndefined()
  })

  it('returns quickly from replace while a job is still running', async () => {
    scheduler = new Scheduler(createLogger())
    const gate = deferred()
    let finished = false

    scheduler.register({
      name: 'slow-replace',
      cron: '0 0 1 1 *',
      handler: async () => {
        await gate.promise
        finished = true
      }
    })

    const running = scheduler.runNow('slow-replace')
    await scheduler.replace({
      name: 'slow-replace',
      cron: '0 15 3 * * *',
      handler: () => undefined
    })

    expect(finished).toBe(false)
    expect(scheduler.status()).toEqual([
      expect.objectContaining({
        name: 'slow-replace',
        cron: '0 15 3 * * *'
      })
    ])

    gate.resolve()
    await running
    expect(finished).toBe(true)
  })

  it('replace() swaps the cron expression and handler of an existing job', async () => {
    scheduler = new Scheduler(createLogger())
    const first = vi.fn()
    const second = vi.fn()

    scheduler.register({
      name: 'swap',
      cron: '0 0 1 1 *',
      handler: first
    })

    await scheduler.replace({
      name: 'swap',
      cron: '0 15 3 * * *',
      handler: second
    })

    expect(scheduler.status()).toEqual([
      expect.objectContaining({
        name: 'swap',
        cron: '0 15 3 * * *'
      })
    ])

    await scheduler.runNow('swap')
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('runs a registered job on a seconds-based cron expression', async () => {
    scheduler = new Scheduler(createLogger())
    const handler = vi.fn()

    scheduler.register({
      name: 'tick',
      cron: '* * * * * *',
      timezone: 'Europe/Sofia',
      handler
    })
    scheduler.start()

    await vi.waitFor(() => {
      expect(handler.mock.calls.length).toBeGreaterThan(0)
    }, { timeout: 2500, interval: 50 })

    await scheduler.stop()
    scheduler = null
  })
})
