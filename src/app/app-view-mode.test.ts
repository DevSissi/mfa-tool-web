import type { StorageLike } from '../lib/storage'
import { APP_VIEW_MODE_STORAGE_KEY, readAppViewMode, writeAppViewMode } from './app-view-mode'

describe('app view mode preference', () => {
  it('默认和非法值会回退到列表模式', () => {
    expect(readAppViewMode(createMemoryStorage())).toBe('list')
    expect(readAppViewMode(createMemoryStorage({ [APP_VIEW_MODE_STORAGE_KEY]: 'unknown' }))).toBe('list')
  })

  it('会用独立 key 保存并恢复网格模式', () => {
    const storage = createMemoryStorage()

    writeAppViewMode('grid', storage)

    expect(storage.getItem(APP_VIEW_MODE_STORAGE_KEY)).toBe('grid')
    expect(readAppViewMode(storage)).toBe('grid')
  })

  it('浏览器存储不可用时安全回退且不阻断切换', () => {
    const storage: StorageLike = {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('blocked')
      },
      removeItem() {
        throw new Error('blocked')
      },
    }

    expect(readAppViewMode(storage)).toBe('list')
    expect(() => writeAppViewMode('grid', storage)).not.toThrow()
  })
})

function createMemoryStorage(initialState: Record<string, string> = {}): StorageLike {
  const store = new Map(Object.entries(initialState))

  return {
    getItem(key) {
      return store.get(key) ?? null
    },
    setItem(key, value) {
      store.set(key, value)
    },
    removeItem(key) {
      store.delete(key)
    },
  }
}
