import type { Res } from '../../shared/ipc'

export class ApiError extends Error {}

export async function unwrap<T>(promise: Promise<Res<T>>): Promise<T> {
  const result = await promise
  if (!result.ok) throw new ApiError(result.error)
  return result.data
}
