import type { StorageLike } from '../lib/storage'

export const APP_VIEW_MODE_STORAGE_KEY = 'mfa-web/view-mode:v1'

export type AppViewMode = 'list' | 'grid'

export function readAppViewMode(storage?: StorageLike): AppViewMode {
  const resolvedStorage = resolveStorage(storage)

  if (!resolvedStorage) {
    return 'list'
  }

  try {
    return resolvedStorage.getItem(APP_VIEW_MODE_STORAGE_KEY) === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

export function writeAppViewMode(viewMode: AppViewMode, storage?: StorageLike): void {
  const resolvedStorage = resolveStorage(storage)

  if (!resolvedStorage) {
    return
  }

  try {
    resolvedStorage.setItem(APP_VIEW_MODE_STORAGE_KEY, viewMode)
  } catch {
    // The view still switches for this session when browser storage is unavailable.
  }
}

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) {
    return storage
  }

  if (typeof window === 'undefined') {
    return null
  }

  try {
    return window.localStorage
  } catch {
    return null
  }
}
