export function newId(): string {
  const value = globalThis.crypto
  if (value && typeof value.randomUUID === 'function') return value.randomUUID()
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
