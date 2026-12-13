/// <reference types="vite/client" />
import type { ArchiveApi } from '../shared/ipc'

declare global {
  interface Window {
    api: ArchiveApi
  }
}

export {}
