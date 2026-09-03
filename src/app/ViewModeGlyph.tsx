import type { AppViewMode } from './app-view-mode'

interface ViewModeGlyphProps {
  /** 图标所表达的目标视图：2×2 方块代表网格，三道横条代表列表。 */
  target: AppViewMode
  size?: number
}

/**
 * 视图切换按钮的图标。四个矩形的几何属性全部由 CSS 按 `data-target` 给定并加过渡，
 * 因而网格态与列表态之间是连续变形（顶部两块合并成一道横条），而不是替换两枚图标。
 */
export function ViewModeGlyph({ target, size = 18 }: ViewModeGlyphProps) {
  return (
    <svg
      aria-hidden="true"
      className="view-mode-glyph"
      data-target={target}
      fill="currentColor"
      height={size}
      viewBox="0 0 24 24"
      width={size}
    >
      <rect className="view-mode-glyph__tile" />
      <rect className="view-mode-glyph__tile" />
      <rect className="view-mode-glyph__tile" />
      <rect className="view-mode-glyph__tile" />
    </svg>
  )
}
