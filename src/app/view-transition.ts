import { flushSync } from 'react-dom'

/**
 * 布局切换（列表 / 网格）的过渡封装。支持 View Transitions API 时，浏览器会按各元素的
 * `view-transition-name` 分别截取新旧两帧并做位置、尺寸与交叉淡化的变形；不支持或用户
 * 偏好减弱动画时退化为直接更新，界面状态本身不依赖动画是否发生。
 */

export function supportsViewTransitions(): boolean {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function'
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * 执行会改变页面布局的状态更新，并在可用时以视图过渡包裹。
 * `update` 里的 React 状态更新会被 `flushSync` 同步提交，否则浏览器截取“新帧”时 DOM 还未变化。
 */
export function runLayoutTransition(update: () => void): void {
  if (!supportsViewTransitions() || prefersReducedMotion()) {
    update()
    return
  }

  document.startViewTransition(() => {
    flushSync(update)
  })
}

/** 由任意 id 生成合法的 `view-transition-name`：custom-ident 不能以数字开头，也不能含空白与标点。 */
export function toViewTransitionName(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
}
