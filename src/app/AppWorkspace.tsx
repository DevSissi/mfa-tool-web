import {
  useEffect,
  useRef,
  type ComponentProps,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { PenLine, Plus, X } from 'lucide-react'

import { CardComposer, getCardNoteLabel } from '../features/cards'
import type { CardRecord } from '../lib/storage'
import type { CardRepository } from '../lib/storage/repository'
import type { WorkspaceState } from './app-workspace-contract'

interface AppWorkspaceProps {
  workspaceState: WorkspaceState
  repository: CardRepository
  returnFocusTarget: HTMLElement | null
  onClose: () => void
  onSaved: (card: CardRecord) => void
}

type InputRef = ComponentProps<'input'>['ref']

export function AppWorkspace({
  workspaceState,
  repository,
  returnFocusTarget,
  onClose,
  onSaved,
}: AppWorkspaceProps) {
  const workspacePanelRef = useRef<HTMLElement | null>(null)
  const secretInputRef = useRef<HTMLInputElement | null>(null)
  const noteInputRef = useRef<HTMLInputElement | null>(null)
  // 在面板里拖选文字、把指针移出面板再松开时，浏览器会把 click 派发到二者的共同祖先（遮罩）。
  // 只有按下与松开都落在遮罩上才视为“点击外部”，否则会误关正在编辑的面板。
  const backdropPressedRef = useRef(false)
  const editingCard = workspaceState.mode === 'edit' ? workspaceState.card : null

  useEffect(() => {
    const focusTarget = workspaceState.focusField === 'note' ? noteInputRef.current : secretInputRef.current

    focusTarget?.focus()

    return () => {
      returnFocusTarget?.focus()
    }
  }, [returnFocusTarget, workspaceState.focusField])

  const handleBackdropPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    backdropPressedRef.current = event.target === event.currentTarget
  }

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const pressedOnBackdrop = backdropPressedRef.current

    backdropPressedRef.current = false

    if (pressedOnBackdrop && event.target === event.currentTarget) {
      onClose()
    }
  }

  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }

    if (event.key !== 'Tab') {
      return
    }

    const panel = workspacePanelRef.current

    if (!panel) {
      return
    }

    const focusableElements = getFocusableElements(panel)

    if (focusableElements.length === 0) {
      return
    }

    const firstElement = focusableElements[0]
    const lastElement = focusableElements[focusableElements.length - 1]

    if (event.shiftKey && document.activeElement === firstElement) {
      event.preventDefault()
      lastElement?.focus()
    }

    if (!event.shiftKey && document.activeElement === lastElement) {
      event.preventDefault()
      firstElement?.focus()
    }
  }

  return (
    <div
      className="workspace-overlay"
      data-testid="workspace-overlay"
      onClick={handleBackdropClick}
      onPointerDown={handleBackdropPointerDown}
    >
      <section
        aria-describedby="workspace-description"
        aria-labelledby="workspace-title"
        aria-modal="true"
        className="workspace-panel"
        data-color={editingCard?.color}
        data-mode={workspaceState.mode}
        ref={workspacePanelRef}
        role="dialog"
        onKeyDown={handlePanelKeyDown}
      >
        <header className="workspace-panel__header">
          <span className="workspace-panel__badge" aria-hidden="true">
            {editingCard ? <PenLine size={18} strokeWidth={2.2} /> : <Plus size={18} strokeWidth={2.4} />}
          </span>

          <div className="workspace-panel__heading">
            <h2 id="workspace-title">{editingCard ? '编辑卡片' : '添加卡片'}</h2>
            <p className="workspace-panel__subtitle" id="workspace-description">
              {editingCard
                ? `正在修改「${getCardNoteLabel(editingCard.note)}」，保存后立即生效。`
                : '密钥只会保存在当前浏览器的本地存储中。'}
            </p>
          </div>

          <button
            aria-label="关闭工作区"
            className="workspace-panel__close"
            data-testid="close-composer-button"
            title="关闭（Esc）"
            type="button"
            onClick={onClose}
          >
            <X aria-hidden="true" size={16} strokeWidth={2.4} />
          </button>
        </header>

        <CardComposer
          key={getWorkspaceComposerKey(workspaceState)}
          card={editingCard ?? undefined}
          compact
          mode={workspaceState.mode}
          noteInputRef={noteInputRef as InputRef}
          repository={repository}
          secretInputRef={secretInputRef as InputRef}
          onCancel={onClose}
          onSaved={onSaved}
        />
      </section>
    </div>
  )
}

function getWorkspaceComposerKey(workspaceState: WorkspaceState): string {
  if (workspaceState.mode === 'edit') {
    return `${workspaceState.card.id}-${workspaceState.focusField}`
  }

  return `create-${workspaceState.focusField}`
}

function getFocusableElements(panel: HTMLElement): HTMLElement[] {
  const focusableSelectors = [
    'button:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[href]',
    '[tabindex]:not([tabindex="-1"])',
  ]

  return Array.from(panel.querySelectorAll<HTMLElement>(focusableSelectors.join(', '))).filter(
    (element) => !element.hasAttribute('hidden') && element.getAttribute('aria-hidden') !== 'true',
  )
}
