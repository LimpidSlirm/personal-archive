import type { Res } from '../../shared/ipc'

export async function wrapResult<T>(task: () => Promise<T> | T): Promise<Res<T>> {
  try {
    return { ok: true, data: await task() }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { ok: false, error: message }
  }
}
