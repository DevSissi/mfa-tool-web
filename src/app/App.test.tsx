import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

import { maskSecret } from '../features/cards'
import { createCardRepository, type CardRecord, type StorageError, type StorageLike } from '../lib/storage'
import { generateTotpCode, getTotpTimeWindow } from '../lib/totp'
import App from './App'
import { APP_VIEW_MODE_STORAGE_KEY } from './app-view-mode'
import { createCardCollectionStore, type CardCollectionSnapshot, type CardCollectionStore } from './card-store'
import type { TimeStore } from './time-store'

describe('App', () => {
  beforeAll(() => {
    if (!HTMLElement.prototype.setPointerCapture) {
      HTMLElement.prototype.setPointerCapture = () => {}
    }

    if (!HTMLElement.prototype.releasePointerCapture) {
      HTMLElement.prototype.releasePointerCapture = () => {}
    }

    if (!HTMLElement.prototype.hasPointerCapture) {
      HTMLElement.prototype.hasPointerCapture = () => false
    }
  })

  it('首页默认只显示卡片区与添加入口，操作面板按需打开', () => {
    render(<App cardStore={createMockCardStore(createSnapshot())} timeStore={createMockTimeStore()} />)

    const toggleSecretVisibilityButton = screen.getByTestId('toggle-secret-visibility-button')
    const importButton = screen.getByTestId('import-button')

    expect(screen.getByRole('heading', { name: 'MFA 卡片面板' })).toBeInTheDocument()
    expect(screen.getByTestId('open-composer-button')).toBeInTheDocument()
    expect(toggleSecretVisibilityButton).toHaveTextContent('显示密钥')
    expect(toggleSecretVisibilityButton.nextElementSibling).toContainElement(importButton)
    expect(importButton).toBeInTheDocument()
    expect(screen.getByTestId('export-button')).toBeDisabled()
    expect(screen.getByTestId('card-list')).toBeInTheDocument()
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.queryByTestId('secret-input')).not.toBeInTheDocument()
    expect(screen.queryByTestId('toggle-utility-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('clear-cards-button')).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('open-composer-button'))

    expect(screen.getByTestId('workspace-overlay')).toBeInTheDocument()
    expect(screen.getByTestId('secret-input')).toBeInTheDocument()
    expect(screen.getByTestId('note-input')).toBeInTheDocument()
    expect(screen.queryByTestId('color-option-blue')).not.toBeInTheDocument()
    expect(screen.getByTestId('import-button')).toBeInTheDocument()
    expect(screen.getByTestId('import-file-input')).toBeInTheDocument()
    expect(screen.getByTestId('export-button')).toBeDisabled()
  })

  it('工具栏同行最左侧是视图切换按钮，GitHub 链接紧随其后', () => {
    render(<App cardStore={createMockCardStore(createSnapshot())} timeStore={createMockTimeStore()} />)

    const githubLink = screen.getByTestId('github-project-link')
    const toggleViewButton = screen.getByTestId('toggle-card-view-button')
    const toolbar = document.querySelector('.app-toolbar')

    expect(toolbar?.firstElementChild).toBe(toggleViewButton)
    expect(toolbar?.children[1]).toBe(githubLink)

    expect(githubLink).toHaveAccessibleName('在 GitHub 打开项目')
    expect(githubLink).toHaveAttribute('href', 'https://github.com/CissiBot/mfa-tool-web')
    expect(githubLink).toHaveAttribute('target', '_blank')
    expect(githubLink).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('打开操作面板后会聚焦到密钥输入框', () => {
    render(<App cardStore={createMockCardStore(createSnapshot())} timeStore={createMockTimeStore()} />)

    fireEvent.click(screen.getByTestId('open-composer-button'))

    expect(screen.getByTestId('secret-input')).toHaveFocus()
    expect(screen.getByRole('button', { name: '关闭工作区' })).toBeInTheDocument()
  })

  it('空仓储 hydrated 后显示空状态', () => {
    render(<App cardStore={createMockCardStore(createSnapshot())} timeStore={createMockTimeStore()} />)

    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
    expect(screen.getByText('点击“添加卡片”开始使用。')).toBeInTheDocument()
    expect(screen.queryByTestId('otp-code')).not.toBeInTheDocument()
  })

  it('成功新增后会从空状态切换到真实卡片列表', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const currentTime = Date.parse('2026-04-12T12:00:19.000Z')

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore(currentTime)} />)

    fireEvent.click(screen.getByTestId('open-composer-button'))
    fireEvent.change(screen.getByTestId('secret-input'), { target: { value: 'JBSW Y3DP EH PK3PXP' } })
    fireEvent.change(screen.getByTestId('note-input'), { target: { value: 'GitHub' } })
    fireEvent.click(screen.getByTestId('save-card-button'))

    const expectedCode = await createExpectedCode('JBSWY3DPEHPK3PXP', currentTime)

    expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument()
    expect(screen.getByText('GitHub')).toBeInTheDocument()
    expect(screen.getByTestId('otp-secret')).toHaveTextContent(maskSecret('JBSW Y3DP EH PK3PXP'))
    await waitFor(() => {
      expect(screen.getByTestId('otp-code')).toHaveTextContent(expectedCode)
    })
  })

  it('重新挂载后仍能从同一份 localStorage 数据恢复卡片', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const currentTime = Date.parse('2026-04-12T12:00:19.000Z')
    const timeStore = createMockTimeStore(currentTime)
    const view = render(<App cardStore={cardStore} cardRepository={repository} timeStore={timeStore} />)

    fireEvent.click(screen.getByTestId('open-composer-button'))
    fireEvent.change(screen.getByTestId('secret-input'), { target: { value: 'GEZD GNBV GY3T QOJQ' } })
    fireEvent.change(screen.getByTestId('note-input'), { target: { value: 'AWS' } })
    fireEvent.click(screen.getByTestId('save-card-button'))

    expect(screen.getByText('AWS')).toBeInTheDocument()
    view.unmount()

    render(
      <App
        cardStore={createCardCollectionStore({
          repository: createCardRepository({ storage }),
          targetWindow: undefined,
        })}
        cardRepository={createCardRepository({ storage })}
        timeStore={timeStore}
      />,
    )

    const expectedCode = await createExpectedCode('GEZDGNBVGY3TQOJQ', currentTime)

    expect(screen.getByText('AWS')).toBeInTheDocument()
    expect(screen.getByTestId('otp-secret')).toHaveTextContent(maskSecret('GEZD GNBV GY3T QOJQ'))

    await waitFor(() => {
      expect(screen.getByTestId('otp-code')).toHaveTextContent(expectedCode)
    })
  })

  it('点击修改备注后可在编辑工作区更新备注', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    fireEvent.click(screen.getByTestId('edit-note-button'))

    expect(screen.getByTestId('note-input')).toHaveFocus()
    fireEvent.change(screen.getByTestId('note-input'), { target: { value: 'GitHub Team' } })
    fireEvent.click(screen.getByTestId('save-card-button'))

    await waitFor(() => {
      expect(screen.getByText('GitHub Team')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('workspace-overlay')).not.toBeInTheDocument()
  })

  it('点击修改密钥后会更新密钥文本与验证码', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const currentTime = Date.parse('2026-04-12T12:00:19.000Z')

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore(currentTime)} />)

    fireEvent.click(screen.getByTestId('edit-secret-button'))

    expect(screen.getByTestId('secret-input')).toHaveFocus()
    fireEvent.change(screen.getByTestId('secret-input'), { target: { value: 'GEZD GNBV GY3T QOJQ' } })
    fireEvent.click(screen.getByTestId('save-card-button'))

    const expectedCode = await createExpectedCode('GEZDGNBVGY3TQOJQ', currentTime)

    await waitFor(() => {
      expect(screen.getByTestId('otp-secret')).toHaveTextContent(maskSecret('GEZD GNBV GY3T QOJQ'))
      expect(screen.getByTestId('otp-code')).toHaveTextContent(expectedCode)
    })
  })

  it('点击显示密钥按钮后会统一切换所有卡片的密钥显示状态', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    render(
      <App
        cardStore={createCardCollectionStore({ repository, targetWindow: undefined })}
        cardRepository={repository}
        timeStore={createMockTimeStore()}
      />,
    )

    const toggleButton = screen.getByTestId('toggle-secret-visibility-button')

    expect(toggleButton).toHaveTextContent('显示密钥')
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('card-card-github')).toHaveTextContent(maskSecret('JBSW Y3DP EH PK3PXP'))
    expect(screen.getByTestId('card-card-aws')).toHaveTextContent(maskSecret('GEZD GNBV GY3T QOJQ'))

    fireEvent.click(toggleButton)

    expect(toggleButton).toHaveTextContent('隐藏密钥')
    expect(toggleButton).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('card-card-github')).toHaveTextContent('JBSW Y3DP EH PK3PXP')
    expect(screen.getByTestId('card-card-aws')).toHaveTextContent('GEZD GNBV GY3T QOJQ')

    fireEvent.click(toggleButton)

    expect(toggleButton).toHaveTextContent('显示密钥')
    expect(toggleButton).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('card-card-github')).toHaveTextContent(maskSecret('JBSW Y3DP EH PK3PXP'))
    expect(screen.getByTestId('card-card-aws')).toHaveTextContent(maskSecret('GEZD GNBV GY3T QOJQ'))
  })

  it('删除卡片前需要确认，取消后卡片保持不变', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    fireEvent.click(screen.getByTestId('delete-card-button'))

    expect(screen.getByTestId('confirm-dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('cancel-confirm-button'))

    await waitFor(() => {
      expect(screen.queryByTestId('confirm-dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByText('GitHub')).toBeInTheDocument()
  })

  it('确认删除后会移除卡片并在删掉最后一张时回到空状态', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    fireEvent.click(screen.getByTestId('delete-card-button'))
    fireEvent.click(screen.getByTestId('confirm-delete-card-button'))

    await waitFor(() => {
      expect(screen.queryByText('GitHub')).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('empty-state')).toBeInTheDocument()
  })

  it('拖动卡片后会更新列表顺序并持久化', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const view = render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    mockCardItemRect('card-card-github', { top: 0, left: 0, width: 1200, height: 110 })
    mockCardItemRect('card-card-aws', { top: 132, left: 0, width: 1200, height: 110 })

    expect(readCardOrder()).toEqual(['GitHub', 'AWS'])

    fireEvent.pointerDown(within(screen.getByTestId('card-card-github')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 1,
      clientX: 96,
      clientY: 54,
    })
    fireEvent.pointerMove(window, {
      pointerId: 1,
      clientX: 96,
      clientY: 244,
    })
    fireEvent.pointerUp(window, { pointerId: 1 })

    await waitFor(() => {
      expect(readCardOrder()).toEqual(['AWS', 'GitHub'])
    })

    view.unmount()

    render(
      <App
        cardStore={createCardCollectionStore({
          repository: createCardRepository({ storage }),
          targetWindow: undefined,
        })}
        cardRepository={createCardRepository({ storage })}
        timeStore={createMockTimeStore()}
      />,
    )

    expect(readCardOrder()).toEqual(['AWS', 'GitHub'])
  })

  it('无效拖拽结束后会保持原顺序', () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    mockCardItemRect('card-card-github', { top: 0, left: 0, width: 1200, height: 110 })
    mockCardItemRect('card-card-aws', { top: 132, left: 0, width: 1200, height: 110 })

    fireEvent.pointerDown(within(screen.getByTestId('card-card-github')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 1,
      clientX: 96,
      clientY: 54,
    })
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(readCardOrder()).toEqual(['GitHub', 'AWS'])
  })

  it('pointercancel 后会清掉悬浮预览与占位状态', () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    mockCardItemRect('card-card-github', { top: 0, left: 0, width: 1200, height: 110 })
    mockCardItemRect('card-card-aws', { top: 132, left: 0, width: 1200, height: 110 })

    fireEvent.pointerDown(within(screen.getByTestId('card-card-github')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 1,
      clientX: 96,
      clientY: 54,
    })

    expect(screen.getByTestId('card-list').querySelector('.card-list__placeholder')).not.toBeNull()
    expect(document.querySelector('.card-list__drag-overlay')).not.toBeNull()

    fireEvent.pointerCancel(window, { pointerId: 1 })

    expect(readCardOrder()).toEqual(['GitHub', 'AWS'])
    expect(screen.getByTestId('card-list').querySelector('.card-list__placeholder')).toBeNull()
    expect(document.querySelector('.card-list__drag-overlay')).toBeNull()
  })

  it('拖拽悬浮卡片只沿纵向移动，不跟随鼠标横向偏移', () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    mockCardItemRect('card-card-github', { top: 0, left: 48, width: 1200, height: 110 })
    mockCardItemRect('card-card-aws', { top: 132, left: 48, width: 1200, height: 110 })

    fireEvent.pointerDown(within(screen.getByTestId('card-card-github')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 1,
      clientX: 144,
      clientY: 54,
    })
    fireEvent.pointerMove(window, {
      pointerId: 1,
      clientX: 364,
      clientY: 186,
    })

    const overlay = document.querySelector('.card-list__drag-overlay') as HTMLDivElement | null

    expect(overlay).not.toBeNull()
    expect(overlay?.style.left).toBe('48px')
    expect(overlay?.style.top).toBe('132px')
  })

  it('动画中的可视位置不会干扰拖拽阈值判断', () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })

    render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    mockCardItemRect('card-card-github', { top: 0, left: 0, width: 1200, height: 110 })
    mockCardItemRect(
      'card-card-aws',
      { top: -50, left: 0, width: 1200, height: 110 },
      { layoutTop: 132 },
    )

    fireEvent.pointerDown(within(screen.getByTestId('card-card-github')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 1,
      clientX: 96,
      clientY: 54,
    })
    fireEvent.pointerMove(window, {
      pointerId: 1,
      clientX: 96,
      clientY: 99,
    })
    fireEvent.pointerUp(window, { pointerId: 1 })

    expect(readCardOrder()).toEqual(['GitHub', 'AWS'])
  })

  it('键盘可完成卡片排序并持久化', async () => {
    const storage = createMemoryStorage()
    const repository = createCardRepository({ storage })
    repository.save({
      id: 'card-github',
      rawSecret: 'JBSW Y3DP EH PK3PXP',
      normalizedSecret: 'JBSWY3DPEHPK3PXP',
      note: 'GitHub',
      color: 'blue',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })
    repository.save({
      id: 'card-aws',
      rawSecret: 'GEZD GNBV GY3T QOJQ',
      normalizedSecret: 'GEZDGNBVGY3TQOJQ',
      note: 'AWS',
      color: 'green',
      createdAt: '2026-04-12T00:00:00.000Z',
      updatedAt: '2026-04-12T00:00:00.000Z',
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const view = render(<App cardStore={cardStore} cardRepository={repository} timeStore={createMockTimeStore()} />)

    const githubHandle = within(screen.getByTestId('card-card-github')).getByTestId('drag-handle')

    githubHandle.focus()
    fireEvent.keyDown(githubHandle, { key: 'Enter' })
    fireEvent.keyDown(githubHandle, { key: 'ArrowDown' })

    expect(readCardOrder()).toEqual(['AWS', 'GitHub'])

    fireEvent.keyDown(githubHandle, { key: 'Enter' })

    await waitFor(() => {
      expect(readCardOrder()).toEqual(['AWS', 'GitHub'])
    })

    view.unmount()

    render(
      <App
        cardStore={createCardCollectionStore({
          repository: createCardRepository({ storage }),
          targetWindow: undefined,
        })}
        cardRepository={createCardRepository({ storage })}
        timeStore={createMockTimeStore()}
      />,
    )

    expect(readCardOrder()).toEqual(['AWS', 'GitHub'])
  })

  it('hydrated state 会渲染卡片列表而不是空状态', async () => {
    const cardStore = createMockCardStore({
      hydrated: false,
      cards: [],
      error: null,
    })

    cardStore.hydrate = () => {
      cardStore.setSnapshot(
        createSnapshot([
          {
            id: 'card-github',
            rawSecret: 'ASJ4DJA2PATIKJCFGULCABVETNDGVJUD',
            normalizedSecret: 'ASJ4DJA2PATIKJCFGULCABVETNDGVJUD',
            note: 'GitHub',
            color: 'blue',
            createdAt: '2026-04-12T00:00:00.000Z',
            updatedAt: '2026-04-12T00:00:00.000Z',
          },
        ]),
      )
    }

    render(<App cardStore={cardStore} timeStore={createMockTimeStore()} />)

    const expectedCode = await createExpectedCode(
      'ASJ4DJA2PATIKJCFGULCABVETNDGVJUD',
      Date.parse('2026-04-12T12:00:19.000Z'),
    )

    expect(screen.getByText('GitHub')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.getByTestId('otp-code')).toHaveTextContent(expectedCode)
    })
    expect(screen.queryByTestId('empty-state')).not.toBeInTheDocument()
  })

  it('共享时间源跨过 30 秒边界后会同步刷新卡片验证码与计时条', async () => {
    const timeStore = createMockTimeStore(Date.parse('2026-04-12T12:00:29.000Z'))

    render(
      <App
        cardStore={
          createMockCardStore(
            createSnapshot([
              {
                id: 'card-github',
                rawSecret: 'JBSW Y3DP EH PK3PXP',
                normalizedSecret: 'JBSWY3DPEHPK3PXP',
                note: 'GitHub',
                color: 'blue',
                createdAt: '2026-04-12T00:00:00.000Z',
                updatedAt: '2026-04-12T00:00:00.000Z',
              },
              {
                id: 'card-aws',
                rawSecret: 'GEZD GNBV GY3T QOJQ',
                normalizedSecret: 'GEZDGNBVGY3TQOJQ',
                note: 'AWS',
                color: 'green',
                createdAt: '2026-04-12T00:00:00.000Z',
                updatedAt: '2026-04-12T00:00:00.000Z',
              },
            ]),
          )
        }
        timeStore={timeStore}
      />,
    )

    const previousGithubCode = await createExpectedCode('JBSWY3DPEHPK3PXP', Date.parse('2026-04-12T12:00:29.000Z'))
    const nextGithubCode = await createExpectedCode('JBSWY3DPEHPK3PXP', Date.parse('2026-04-12T12:00:30.000Z'))
    const nextAwsCode = await createExpectedCode('GEZDGNBVGY3TQOJQ', Date.parse('2026-04-12T12:00:30.000Z'))

    await waitFor(() => {
      expect(screen.getAllByTestId('otp-code')[0]).toHaveTextContent(previousGithubCode)
    })
    expect(screen.getAllByTestId('otp-progress')[0]).toHaveAttribute('aria-valuenow', '29')

    timeStore.setNow(Date.parse('2026-04-12T12:00:30.000Z'))

    await waitFor(() => {
      expect(screen.getAllByTestId('otp-code')[0]).toHaveTextContent(nextGithubCode)
      expect(screen.getAllByTestId('otp-code')[1]).toHaveTextContent(nextAwsCode)
    })

    expect(screen.getAllByTestId('otp-code')[0]).not.toHaveTextContent(previousGithubCode)
    expect(screen.getAllByTestId('otp-progress')[0]).toHaveAttribute('aria-valuenow', '0')
  })

  it('页面右上角默认显示导入导出按钮，且不再展示数据操作折叠入口', () => {
    render(<App cardStore={createMockCardStore(createSnapshot())} timeStore={createMockTimeStore()} />)

    expect(screen.getByTestId('import-button')).toBeInTheDocument()
    expect(screen.getByTestId('export-button')).toBeDisabled()
    expect(screen.queryByTestId('toggle-utility-button')).not.toBeInTheDocument()
    expect(screen.queryByTestId('clear-cards-button')).not.toBeInTheDocument()
  })

  it('存在卡片时会显示表格式表头', () => {
    render(
      <App
        cardStore={
          createMockCardStore(
            createSnapshot([
              {
                id: 'card-github',
                rawSecret: 'JBSW Y3DP EH PK3PXP',
                normalizedSecret: 'JBSWY3DPEHPK3PXP',
                note: 'GitHub',
                color: 'blue',
                createdAt: '2026-04-12T00:00:00.000Z',
                updatedAt: '2026-04-12T00:00:00.000Z',
              },
            ]),
          )
        }
        timeStore={createMockTimeStore()}
      />,
    )

    const tableHead = screen.getByTestId('card-table-head')

    expect(within(tableHead).getByText('备注 / 密钥')).toBeInTheDocument()
    expect(within(tableHead).getByText('验证码')).toBeInTheDocument()
    expect(within(tableHead).getByText('操作')).toBeInTheDocument()
  })

  it('切换到紧凑网格后会隐藏密钥并独立持久化显示模式', async () => {
    const viewModeStorage = createMemoryStorage()
    const card = createTestCard('card-github', 'GitHub', 'blue')
    const cardStore = createMockCardStore(createSnapshot([card]))
    const timeStore = createMockTimeStore()
    const view = render(
      <App cardStore={cardStore} timeStore={timeStore} viewModeStorage={viewModeStorage} />,
    )

    const toggleViewButton = screen.getByTestId('toggle-card-view-button')

    expect(screen.getByTestId('card-list')).toHaveAttribute('data-view-mode', 'list')
    expect(screen.getByTestId('card-table-head')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('toggle-secret-visibility-button'))
    expect(screen.getByTestId('otp-secret')).toHaveTextContent(card.rawSecret)

    fireEvent.click(toggleViewButton)

    const gridCard = screen.getByTestId('card-card-github')

    expect(screen.getByTestId('card-list')).toHaveAttribute('data-view-mode', 'grid')
    expect(toggleViewButton).toHaveAccessibleName('切换到列表视图')
    expect(screen.queryByTestId('card-table-head')).not.toBeInTheDocument()
    expect(screen.queryByTestId('toggle-secret-visibility-button')).not.toBeInTheDocument()
    expect(within(gridCard).queryByTestId('otp-secret')).not.toBeInTheDocument()
    expect(within(gridCard).getByTestId('drag-handle')).toHaveAttribute('tabindex', '-1')
    expect(within(gridCard).getByTestId('edit-note-button')).toHaveClass('otp-card__action-button--icon-only')
    expect(viewModeStorage.getItem(APP_VIEW_MODE_STORAGE_KEY)).toBe('grid')

    fireEvent.click(toggleViewButton)

    expect(screen.getByTestId('toggle-secret-visibility-button')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('otp-secret')).toHaveTextContent(card.rawSecret)

    fireEvent.click(screen.getByTestId('toggle-card-view-button'))

    view.unmount()

    render(<App cardStore={cardStore} timeStore={timeStore} viewModeStorage={viewModeStorage} />)

    expect(screen.getByTestId('card-list')).toHaveAttribute('data-view-mode', 'grid')

    fireEvent.click(screen.getByTestId('toggle-card-view-button'))

    expect(screen.getByTestId('card-list')).toHaveAttribute('data-view-mode', 'list')
    expect(screen.getByTestId('toggle-secret-visibility-button')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('otp-secret')).toHaveTextContent(maskSecret(card.rawSecret))
  })

  it('网格指针拖拽会跨行移动并持久化同一份行优先顺序', async () => {
    const cardStorage = createMemoryStorage()
    const repository = createCardRepository({ storage: cardStorage })
    const cards = [
      createTestCard('card-alpha', 'Alpha', 'blue'),
      createTestCard('card-bravo', 'Bravo', 'green'),
      createTestCard('card-charlie', 'Charlie', 'amber'),
      createTestCard('card-delta', 'Delta', 'violet'),
    ]

    cards.forEach((card) => {
      repository.save(card)
    })

    const viewModeStorage = createMemoryStorage({ [APP_VIEW_MODE_STORAGE_KEY]: 'grid' })
    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const timeStore = createMockTimeStore()
    const view = render(
      <App
        cardRepository={repository}
        cardStore={cardStore}
        timeStore={timeStore}
        viewModeStorage={viewModeStorage}
      />,
    )

    mockCardItemRect('card-card-alpha', { top: 0, left: 0, width: 280, height: 200 })
    mockCardItemRect('card-card-bravo', { top: 0, left: 300, width: 280, height: 200 })
    mockCardItemRect('card-card-charlie', { top: 220, left: 0, width: 280, height: 200 })
    mockCardItemRect('card-card-delta', { top: 220, left: 300, width: 280, height: 200 })

    fireEvent.pointerDown(within(screen.getByTestId('card-card-alpha')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 9,
      clientX: 60,
      clientY: 60,
    })
    fireEvent.pointerMove(window, {
      pointerId: 9,
      clientX: 360,
      clientY: 280,
    })

    const overlay = document.querySelector('.card-list__drag-overlay') as HTMLDivElement | null

    expect(overlay?.style.left).toBe('300px')
    expect(overlay?.style.top).toBe('220px')

    fireEvent.pointerUp(window, { pointerId: 9 })

    await waitFor(() => {
      expect(readCardOrder()).toEqual(['Bravo', 'Charlie', 'Delta', 'Alpha'])
    })

    view.unmount()

    render(
      <App
        cardRepository={repository}
        cardStore={createCardCollectionStore({ repository, targetWindow: undefined })}
        timeStore={timeStore}
        viewModeStorage={viewModeStorage}
      />,
    )

    expect(readCardOrder()).toEqual(['Bravo', 'Charlie', 'Delta', 'Alpha'])
  })

  it('在面板内按下后于遮罩上松开不会关闭工作区，只有直接点击遮罩才会关闭', () => {
    render(<App cardStore={createMockCardStore(createSnapshot())} timeStore={createMockTimeStore()} />)

    fireEvent.click(screen.getByTestId('open-composer-button'))

    const overlay = screen.getByTestId('workspace-overlay')

    fireEvent.pointerDown(screen.getByTestId('secret-input'))
    fireEvent.click(overlay)

    expect(screen.getByTestId('workspace-overlay')).toBeInTheDocument()

    fireEvent.pointerDown(overlay)
    fireEvent.click(overlay)

    expect(screen.queryByTestId('workspace-overlay')).not.toBeInTheDocument()
  })

  it('编辑面板沿用卡片颜色、说明当前卡片，并提供取消按钮', () => {
    const card = createTestCard('card-github', 'GitHub', 'blue')

    render(<App cardStore={createMockCardStore(createSnapshot([card]))} timeStore={createMockTimeStore()} />)

    fireEvent.click(screen.getByTestId('edit-note-button'))

    const dialog = screen.getByRole('dialog')

    expect(dialog).toHaveAttribute('data-color', 'blue')
    expect(dialog).toHaveAccessibleName('编辑卡片')
    expect(dialog).toHaveAccessibleDescription(/GitHub/)
    expect(screen.getByRole('button', { name: '关闭工作区' })).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('cancel-composer-button'))

    expect(screen.queryByTestId('workspace-overlay')).not.toBeInTheDocument()
  })

  it('切换视图时通过 View Transitions API 提交布局变化，图标随目标视图变形', () => {
    const startViewTransition = vi.fn((callback: () => void) => {
      callback()
      return {} as ViewTransition
    })

    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: startViewTransition })

    try {
      const card = createTestCard('card-github', 'GitHub', 'blue')

      render(<App cardStore={createMockCardStore(createSnapshot([card]))} timeStore={createMockTimeStore()} />)

      const toggleViewButton = screen.getByTestId('toggle-card-view-button')
      const glyph = toggleViewButton.querySelector('.view-mode-glyph')
      const cardItem = screen.getByTestId('card-card-github').parentElement as HTMLElement

      expect(glyph).toHaveAttribute('data-target', 'grid')
      expect(cardItem.style.viewTransitionName).toBe('card-card-github')

      fireEvent.click(toggleViewButton)

      expect(startViewTransition).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('card-list')).toHaveAttribute('data-view-mode', 'grid')
      expect(glyph).toHaveAttribute('data-target', 'list')
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition
    }
  })

  it('网格中独占一行的占位卡在原位移动时不会误改顺序', async () => {
    const cardStorage = createMemoryStorage()
    const repository = createCardRepository({ storage: cardStorage })
    const cards = [
      createTestCard('card-alpha', 'Alpha', 'blue'),
      createTestCard('card-bravo', 'Bravo', 'green'),
      createTestCard('card-charlie', 'Charlie', 'amber'),
    ]

    cards.forEach((card) => {
      repository.save(card)
    })

    const cardStore = createCardCollectionStore({ repository, targetWindow: undefined })
    const view = render(
      <App
        cardRepository={repository}
        cardStore={cardStore}
        timeStore={createMockTimeStore()}
        viewModeStorage={createMemoryStorage({ [APP_VIEW_MODE_STORAGE_KEY]: 'grid' })}
      />,
    )

    mockCardItemRect('card-card-alpha', { top: 0, left: 0, width: 280, height: 200 })
    mockCardItemRect('card-card-bravo', { top: 220, left: 0, width: 280, height: 200 })
    mockCardItemRect('card-card-charlie', { top: 440, left: 0, width: 280, height: 200 })

    fireEvent.pointerDown(within(screen.getByTestId('card-card-alpha')).getByTestId('drag-handle'), {
      button: 0,
      pointerId: 12,
      clientX: 60,
      clientY: 60,
    })
    fireEvent.pointerMove(window, {
      pointerId: 12,
      clientX: 60,
      clientY: 60,
    })
    fireEvent.pointerUp(window, { pointerId: 12 })

    await waitFor(() => {
      expect(readCardOrder()).toEqual(['Alpha', 'Bravo', 'Charlie'])
    })

    view.unmount()
  })
})

async function createExpectedCode(secret: string, now: number): Promise<string> {
  return generateTotpCode(secret, getTotpTimeWindow(now).startedAt)
}

function createSnapshot(cards: CardRecord[] = [], error: StorageError | null = null): CardCollectionSnapshot {
  return {
    hydrated: true,
    cards,
    error,
  }
}

function createTestCard(id: string, note: string, color: CardRecord['color']): CardRecord {
  const normalizedSecret = `JBSWY3DPEHPK3PXP${note.toUpperCase().replace(/[^A-Z2-7]/g, '')}`

  return {
    id,
    rawSecret: normalizedSecret,
    normalizedSecret,
    note,
    color,
    createdAt: '2026-04-12T00:00:00.000Z',
    updatedAt: '2026-04-12T00:00:00.000Z',
  }
}

function readCardOrder(): string[] {
  return screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent ?? '')
}

function mockCardItemRect(
  testId: string,
  rect: { top: number; left: number; width: number; height: number },
  options?: { layoutLeft?: number; layoutTop?: number; offsetParentLeft?: number; offsetParentTop?: number },
): void {
  const card = screen.getByTestId(testId)
  const item = card.parentElement
  const cardList = screen.getByTestId('card-list')

  if (!item) {
    throw new Error(`未找到 ${testId} 的列表项容器`)
  }

  const layoutTop = options?.layoutTop ?? rect.top
  const layoutLeft = options?.layoutLeft ?? rect.left
  const offsetParentTop = options?.offsetParentTop ?? 0
  const offsetParentLeft = options?.offsetParentLeft ?? 0

  Object.defineProperty(cardList, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      x: offsetParentLeft,
      y: offsetParentTop,
      top: offsetParentTop,
      left: offsetParentLeft,
      width: rect.width,
      height: 0,
      right: rect.width,
      bottom: offsetParentTop,
      toJSON() {
        return { top: offsetParentTop }
      },
    }),
  })

  Object.defineProperty(item, 'offsetParent', {
    configurable: true,
    value: cardList,
  })

  Object.defineProperty(item, 'offsetTop', {
    configurable: true,
    value: layoutTop - offsetParentTop,
  })

  Object.defineProperty(item, 'offsetLeft', {
    configurable: true,
    value: layoutLeft - offsetParentLeft,
  })

  Object.defineProperty(item, 'offsetHeight', {
    configurable: true,
    value: rect.height,
  })

  Object.defineProperty(item, 'offsetWidth', {
    configurable: true,
    value: rect.width,
  })

  Object.defineProperty(item, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      x: rect.left,
      y: rect.top,
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      toJSON() {
        return rect
      },
    }),
  })
}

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

function createMockCardStore(initialSnapshot: CardCollectionSnapshot): CardCollectionStore & {
  setSnapshot(snapshot: CardCollectionSnapshot): void
} {
  const listeners = new Set<() => void>()
  let snapshot = initialSnapshot

  return {
    getSnapshot() {
      return snapshot
    },
    subscribe(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    hydrate() {
      snapshot = {
        ...snapshot,
        hydrated: true,
      }
    },
    refresh() {
      snapshot = {
        ...snapshot,
        hydrated: true,
      }
    },
    setSnapshot(nextSnapshot) {
      act(() => {
        snapshot = nextSnapshot
        listeners.forEach((listener) => {
          listener()
        })
      })
    },
  }
}

function createMockTimeStore(initialNow = Date.parse('2026-04-12T12:00:19.000Z')): TimeStore & {
  setNow(nextNow: number): void
} {
  const listeners = new Set<() => void>()
  let now = initialNow

  return {
    getSnapshot() {
      return now
    },

    subscribe(listener) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    setNow(nextNow) {
      act(() => {
        now = nextNow
        listeners.forEach((listener) => {
          listener()
        })
      })
    },
  }
}
