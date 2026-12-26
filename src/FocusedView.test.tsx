import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import i18n from './i18n'
import * as layout from './layout/computeLayout'

describe('person-centered view', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 360,
    })
    await i18n.changeLanguage('en')
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('does not show view switches in the person editor', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))

    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(personInfo('Anna'))
    const firstName = screen.getByLabelText('First name')
    await user.clear(firstName)
    await user.type(firstName, 'Anna Testowa')
    const panel = firstName.closest('aside')!
    expect(
      within(panel).queryByRole('group', { name: 'Family view' }),
    ).toBeNull()
    expect(screen.getByLabelText('First name')).toHaveValue('Anna Testowa')
    await user.click(within(panel).getByRole('button', { name: 'Save' }))
    expect(
      screen.getByRole('button', { name: 'Anna Testowa' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'People' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('adds and edits a relative through the shared forms', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    expect(
      screen.queryByRole('button', { name: 'Add child' }),
    ).not.toBeInTheDocument()
    await user.click(personInfo('Anna'))
    await user.click(screen.getByRole('button', { name: 'Add child' }))
    expect(screen.getByLabelText('First name')).not.toHaveFocus()
    await user.type(screen.getByLabelText('First name'), 'Mia')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('button', { name: 'Mia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Anna' })).toBeInTheDocument()
    await user.click(personInfo('Mia'))
    await user.type(screen.getByLabelText('Last name'), 'Testowa')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Mia Testowa' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('deletes and restores the focused person without losing their family', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await user.click(personInfo('Anna'))
    await user.click(screen.getByRole('button', { name: 'Add child' }))
    await user.type(screen.getByLabelText('First name'), 'Mia')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await user.click(personInfo('Mia'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Delete',
      }),
    )
    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByLabelText('First name')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Mia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Anna' })).toBeInTheDocument()
  })

  it('offers the focused view and directory in Polish', async () => {
    const user = userEvent.setup()
    await i18n.changeLanguage('pl')
    render(<App />)
    await user.click(
      screen.getByRole('button', { name: 'Zacznij nowe drzewo' }),
    )
    await user.type(screen.getByLabelText('Imię'), 'Żaneta')
    await user.click(screen.getByRole('button', { name: 'Utwórz drzewo' }))
    expect(screen.getByRole('button', { name: 'Żaneta' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByRole('button', { name: 'Żaneta' }),
    ).not.toHaveAccessibleDescription()
    expect(personInfo('Żaneta')).toHaveAccessibleName('Info')
    await user.click(screen.getByRole('button', { name: 'Wszystkie osoby' }))
    expect(
      screen.getByRole('heading', { name: 'Część rodziny 1' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Pokolenie 1' }),
    ).toBeInTheDocument()
  })

  it('uses the selected card info action and returns focus to it after editing', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    const info = personInfo('Anna')
    expect(info).toHaveTextContent('ℹ')
    expect(info).toHaveAttribute('title', 'Info')
    expect(
      screen.queryByRole('button', { name: 'Person details' }),
    ).not.toBeInTheDocument()
    const tree = screen.getByRole('region', { name: 'Family tree canvas' })
    const controlsHost = screen
      .getByRole('group', { name: 'Canvas controls' })
      .closest('.focused-view__controls-host')
    expect(tree.closest('.focused-view')).not.toBeNull()
    expect(tree).not.toHaveAttribute('tabindex')
    await user.click(info)
    expect(tree.closest('.focused-view')).toHaveAttribute('inert')
    expect(controlsHost).toHaveAttribute('inert')
    expect(screen.getByLabelText('First name')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(info).toHaveFocus())
  })

  it.each([360, 1280])(
    'keeps the selected person and navigation usable at %ipx',
    async (width) => {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: width,
      })
      window.localStorage.setItem('family-tree-view-mode', 'focused')
      const text = JSON.stringify({
        version: 1,
        nodes: [
          {
            id: 'fake-a',
            data: { firstName: 'Anna', dateOfBirth: '1980-02-01' },
            metaData: { layer: 0, order: 0 },
          },
        ],
        edges: [],
      })
      const file = new File([text], 'fake.json', { type: 'application/json' })
      Object.defineProperty(file, 'text', { value: async () => text })
      const user = userEvent.setup()
      render(<App />)
      await user.upload(
        screen.getByLabelText('Import a tree from a file', {
          selector: 'input',
        }),
        file,
      )
      const selected = await screen.findByRole('button', { name: 'Anna' })
      expect(selected).toHaveAttribute('aria-pressed', 'true')
      expect(screen.queryByRole('heading', { name: 'Anna' })).toBeNull()
      expect(screen.getAllByText('b. 1980')).toHaveLength(1)
      expect(personInfo('Anna')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
      const directory = screen.getByRole('button', { name: 'All people' })
      await user.click(directory)
      expect(directory).toHaveAttribute('aria-expanded', 'true')
      await user.keyboard('{Escape}')
      expect(directory).toHaveFocus()
      expect(directory).toHaveAttribute('aria-expanded', 'false')
    },
  )

  it('navigates to a node before opening its details', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await user.click(personInfo('Anna'))
    await user.click(screen.getByRole('button', { name: 'Add child' }))
    await user.type(screen.getByLabelText('First name'), 'Mia')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const anna = screen.getByRole('button', { name: 'Anna' })
    expect(anna).toHaveAccessibleDescription('1 connection')
    await user.click(within(anna).getByText('+ 1'))
    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByLabelText('First name')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Mia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Mia' })).toHaveFocus(),
    )
    screen.getByRole('button', { name: 'Anna' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(personInfo('Anna'))
    expect(screen.getByLabelText('First name')).toHaveValue('Anna')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Anna' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() => expect(personInfo('Anna')).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Mia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('lets spacer-only trees return to the canvas', async () => {
    const user = userEvent.setup()
    const text = JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'spacer',
          data: { firstName: 'Empty', isSpacer: true },
          metaData: { layer: 0, order: 0 },
        },
      ],
      edges: [],
    })

    const file = new File([text], 'fake.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => text })
    render(<App />)
    await user.upload(
      screen.getByLabelText('Import a tree from a file', { selector: 'input' }),
      file,
    )
    expect(
      await screen.findByText('This tree only has empty nodes.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show tree' }))
    expect(
      screen.getByRole('button', { name: 'Empty node' }),
    ).toBeInTheDocument()
  })

  function personInfo(name: string) {
    const card = screen
      .getByRole('button', { name })
      .closest<HTMLElement>('.person-card')!
    return within(card).getByRole('button', { name: 'Info' })
  }

  it('navigates a large imported tree and disconnected people without laying out the entire tree', async () => {
    const user = userEvent.setup()
    const computeLayout = vi.spyOn(layout, 'computeLayout')
    const nodes = Array.from({ length: 52 }, (_, index) => ({
      id: `fake-${index}`,
      data: { firstName: `Fake${index}` },
      metaData: {
        layer: index === 0 || index === 51 ? 0 : 1,
        order: index === 0 || index === 51 ? 0 : index - 1,
      },
    }))
    const edges = Array.from({ length: 50 }, (_, index) => ({
      from: 'fake-0',
      to: `fake-${index + 1}`,
      type: 'child',
    }))
    const text = JSON.stringify({ version: 1, nodes, edges })
    const file = new File([text], 'fake.json', {
      type: 'application/json',
    })
    Object.defineProperty(file, 'text', { value: async () => text })
    render(<App />)
    const input = screen.getByLabelText('Import a tree from a file', {
      selector: 'input',
    })
    await user.upload(input, file)
    expect(
      await screen.findByRole('button', { name: 'Fake0' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Fake1' }),
    ).toHaveAccessibleDescription('1 connection')
    await user.click(screen.getByRole('button', { name: 'Fake1' }))
    expect(screen.getByRole('button', { name: 'Fake1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Fake0' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(screen.getByRole('button', { name: 'All people' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'All people' })).toHaveFocus(),
    )
    expect(
      screen.getByRole('heading', { name: 'Family part 2' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fake51' }))
    expect(screen.getByRole('button', { name: 'Fake51' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Fake51' })).toHaveFocus(),
    )
    expect(computeLayout).toHaveBeenCalled()
    expect(
      computeLayout.mock.calls.every(([tree]) => tree.nodes.length < 52),
    ).toBe(true)
  })

  it('browses 500 people while laying out only their close relatives', async () => {
    const user = userEvent.setup()
    const computeLayout = vi.spyOn(layout, 'computeLayout')
    const nodes = Array.from({ length: 500 }, (_, index) => ({
      id: `fake-${index}`,
      data: { firstName: `Fake${index}` },
      metaData: { layer: index, order: 0 },
    }))
    const edges = Array.from({ length: 499 }, (_, index) => ({
      from: `fake-${index}`,
      to: `fake-${index + 1}`,
      type: 'child',
    }))
    const text = JSON.stringify({ version: 1, nodes, edges })
    const file = new File([text], 'fake.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => text })
    render(<App />)
    await user.upload(
      screen.getByLabelText('Import a tree from a file', { selector: 'input' }),
      file,
    )
    expect(
      await screen.findByRole('button', { name: 'Fake0' }),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fake1' }))
    expect(screen.getByRole('button', { name: 'Fake1' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(computeLayout).toHaveBeenCalled()
    expect(
      computeLayout.mock.calls.every(([tree]) => tree.nodes.length <= 3),
    ).toBe(true)
  })

  it('shows a mini tree and refreshes relatives when a node is selected', async () => {
    const user = userEvent.setup()
    const computeLayout = vi.spyOn(layout, 'computeLayout')
    window.localStorage.setItem('family-tree-orientation', 'vertical')
    const nodes = [
      ['focus', 'Anna', 1, 0],
      ['parent', 'Pat', 0, 0],
      ['sibling', 'Mia', 1, 1],
      ['partner', 'Alex', 1, 2],
      ['sibling-partner', 'Sam', 1, 3],
      ['child', 'Jan', 2, 0],
      ['sibling-child', 'Ola', 2, 1],
      ['isolated', 'Kim', 0, 0],
    ].map(([id, firstName, layer, order]) => ({
      id,
      data: { firstName },
      metaData: { layer, order },
    }))
    const edges = [
      { from: 'parent', to: 'focus', type: 'child' },
      { from: 'parent', to: 'sibling', type: 'child' },
      { from: 'focus', to: 'partner', type: 'marriage' },
      { from: 'focus', to: 'child', type: 'child' },
      { from: 'partner', to: 'child', type: 'child' },
      { from: 'sibling', to: 'sibling-partner', type: 'marriage' },
      { from: 'sibling', to: 'sibling-child', type: 'child' },
    ]
    const text = JSON.stringify({ version: 1, nodes, edges })
    const file = new File([text], 'fake.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => text })
    render(<App />)
    await user.upload(
      screen.getByLabelText('Import a tree from a file', { selector: 'input' }),
      file,
    )
    expect(
      await screen.findByRole('button', { name: 'Anna' }),
    ).toBeInTheDocument()
    const miniTree = screen.getByRole('region', { name: 'Family tree canvas' })
    for (const name of ['Anna', 'Pat', 'Mia', 'Alex', 'Jan']) {
      expect(within(miniTree).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(
      within(miniTree).getByRole('button', { name: 'Anna' }),
    ).not.toHaveAccessibleDescription()
    expect(
      within(miniTree).getByRole('button', { name: 'Mia' }),
    ).toHaveAccessibleDescription('3 connections')
    expect(
      within(miniTree).getByRole('button', { name: 'Jan' }),
    ).toHaveAccessibleDescription('2 connections')
    expect(personInfo('Anna')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Anna' })).toBeNull()
    expect(computeLayout.mock.calls.at(-1)?.[2]).toBe('horizontal')
    const parentCard = within(miniTree)
      .getByRole('button', { name: 'Pat' })
      .closest<HTMLElement>('.person-card')!
    const childCard = within(miniTree)
      .getByRole('button', { name: 'Jan' })
      .closest<HTMLElement>('.person-card')!
    expect(parseFloat(parentCard.style.left)).toBeLessThan(
      parseFloat(childCard.style.left),
    )
    await user.click(screen.getByRole('button', { name: 'Vertical view' }))
    expect(parseFloat(parentCard.style.top)).toBeLessThan(
      parseFloat(childCard.style.top),
    )
    expect(window.localStorage.getItem('family-tree-focused-orientation')).toBe(
      'vertical',
    )
    expect(miniTree.querySelectorAll('svg path').length).toBeGreaterThan(0)
    for (const name of ['Sam', 'Ola', 'Kim']) {
      expect(
        within(miniTree).queryByRole('button', { name }),
      ).not.toBeInTheDocument()
    }
    await user.click(within(miniTree).getByRole('button', { name: 'Mia' }))
    expect(screen.getByRole('button', { name: 'Mia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(personInfo('Mia')).toBeInTheDocument()
    expect(
      within(miniTree).getByRole('button', { name: 'Anna' }),
    ).toHaveAccessibleDescription('3 connections')
    for (const name of ['Mia', 'Pat', 'Anna', 'Sam', 'Ola']) {
      expect(within(miniTree).getByRole('button', { name })).toBeInTheDocument()
    }
    expect(
      within(miniTree).queryByRole('button', { name: 'Alex' }),
    ).not.toBeInTheDocument()
    expect(
      within(miniTree).queryByRole('button', { name: 'Jan' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'All people' }))
    for (const name of ['Alex', 'Jan', 'Sam', 'Ola', 'Kim']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: 'Kim' }))
    expect(screen.getByRole('button', { name: 'Kim' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByRole('button', { name: 'Kim' }),
    ).not.toHaveAccessibleDescription()
    await user.click(screen.getByRole('button', { name: 'Tree' }))
    const verticalButton = screen.getByRole('button', {
      name: 'Vertical view',
    })
    expect(verticalButton).toHaveAttribute('aria-pressed', 'true')
    expect(verticalButton.querySelector('.orientation-icon')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Horizontal view' }))
    await user.click(screen.getByRole('button', { name: 'People' }))
    expect(window.localStorage.getItem('family-tree-orientation')).toBe(
      'horizontal',
    )
    expect(computeLayout.mock.calls.at(-1)?.[2]).toBe('vertical')
    expect(
      screen.getByRole('button', { name: 'Vertical view' }),
    ).toHaveAttribute('aria-pressed', 'true')
    cleanup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Fake')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    expect(
      screen.getByRole('button', { name: 'Vertical view' }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('zooms the mini tree with buttons, wheel and pinch while keeping navigation usable', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    const tree = screen.getByRole('region', { name: 'Family tree canvas' })
    const surface = tree.querySelector<HTMLElement>('.focused-tree__surface')!
    const viewport = tree.closest<HTMLElement>('.focused-view')!
    const controls = screen.getByRole('group', { name: 'Canvas controls' })
    expect(controls).toHaveClass('canvas-controls')
    expect(viewport).not.toContainElement(controls)
    expect(controls.closest('.focused-view-container')).toContainElement(
      viewport,
    )
    const originalWidth = parseFloat(tree.style.width)
    await user.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(parseFloat(tree.style.width)).toBeLessThan(originalWidth)
    expect(surface.style.transform).toBe('scale(0.8333333333333334)')
    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(parseFloat(tree.style.width)).toBeCloseTo(originalWidth)
    await user.click(screen.getByRole('button', { name: 'Zoom out' }))
    fireEvent.wheel(surface, {
      ctrlKey: true,
      deltaY: -10,
      clientX: 100,
      clientY: 100,
    })
    expect(parseFloat(tree.style.width)).toBeGreaterThan(originalWidth / 1.2)
    fireEvent.touchStart(surface, {
      touches: [
        { clientX: 0, clientY: 0 },
        { clientX: 100, clientY: 0 },
      ],
    })
    const widthBeforePinch = parseFloat(tree.style.width)
    fireEvent.touchMove(surface, {
      touches: [
        { clientX: 0, clientY: 0 },
        { clientX: 50, clientY: 0 },
      ],
    })
    expect(parseFloat(tree.style.width)).toBeCloseTo(widthBeforePinch / 2)
    fireEvent.touchEnd(surface, { touches: [] })
    viewport.scrollLeft = 100
    viewport.scrollTop = 100
    fireEvent.touchStart(surface, {
      touches: [{ clientX: 100, clientY: 100 }],
    })
    fireEvent.touchMove(surface, {
      touches: [{ clientX: 80, clientY: 70 }],
    })
    expect(viewport.scrollLeft).toBe(120)
    expect(viewport.scrollTop).toBe(130)
    fireEvent.touchEnd(surface, { touches: [] })
    await user.click(screen.getByRole('button', { name: 'All people' }))
    expect(screen.queryByRole('group', { name: 'Canvas controls' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Anna' }))
    expect(
      screen.getByRole('region', { name: 'Family tree canvas' }).style.width,
    ).toBe(tree.style.width)
    const newTree = screen.getByRole('region', { name: 'Family tree canvas' })
    Object.defineProperty(viewport, 'clientWidth', {
      configurable: true,
      value: 100,
    })
    Object.defineProperty(viewport, 'clientHeight', {
      configurable: true,
      value: 100,
    })
    await user.click(screen.getByRole('button', { name: 'Fit to screen' }))
    expect(parseFloat(newTree.style.width)).toBeLessThanOrEqual(100)
  })

  it('counts each stored connection even when two people have multiple relationship types', async () => {
    const user = userEvent.setup()
    const text = JSON.stringify({
      version: 1,
      nodes: ['Anna', 'Mia'].map((firstName, order) => ({
        id: `fake-${order}`,
        data: { firstName },
        metaData: { layer: 0, order },
      })),
      edges: [
        { from: 'fake-0', to: 'fake-1', type: 'sibling' },
        { from: 'fake-1', to: 'fake-0', type: 'marriage' },
      ],
    })
    const file = new File([text], 'fake.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => text })
    render(<App />)
    await user.upload(
      screen.getByLabelText('Import a tree from a file', { selector: 'input' }),
      file,
    )
    expect(
      await screen.findByRole('button', { name: 'Anna' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Mia' }),
    ).toHaveAccessibleDescription('2 connections')
    expect(
      screen.getByRole('button', { name: 'Mia' }).closest('.person-card'),
    ).toHaveTextContent('+ 2')
  })
})
