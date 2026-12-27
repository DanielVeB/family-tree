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
import * as googleDrive from './io/googleDrive'
import * as googleDriveAuth from './io/googleDriveAuth'
import * as googleDriveFolder from './io/googleDriveFolder'

describe('person details', () => {
  beforeEach(async () => {
    window.localStorage.clear()
    window.localStorage.setItem('family-tree-view-mode', 'canvas')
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
    vi.unstubAllGlobals()
  })

  async function createAndOpen(user: ReturnType<typeof userEvent.setup>) {
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Start a new tree' }))
    await user.type(screen.getByLabelText('First name'), 'Anna')
    await user.click(screen.getByRole('button', { name: 'Create tree' }))
    await openDetails(user, 'Anna')
  }

  async function openFolderTree(user: ReturnType<typeof userEvent.setup>) {
    vi.spyOn(googleDriveAuth, 'signInToGoogleDrive').mockResolvedValue({
      accessToken: 'fictional-token',
      expiresAt: Date.now() + 60_000,
    })
    vi.spyOn(googleDriveFolder, 'inspectGoogleDriveFolder').mockResolvedValue({
      folderId: 'fictional-folder',
      folderName: 'Fictional folder',
      canAddChildren: true,
      treeFile: {
        id: 'fictional-tree',
        name: 'tree.json',
        mimeType: 'application/json',
        canEdit: true,
        link: 'https://drive.google.com/file/d/fictional-tree/view',
      },
    })
    vi.spyOn(googleDrive, 'loadTreeFromGoogleDriveLink').mockResolvedValue({
      source: {
        fileId: 'fictional-tree',
        fileName: 'tree.json',
        canEdit: true,
      },
      tree: {
        version: 1,
        nodes: [
          {
            id: 'fictional-person',
            data: { firstName: 'Anna' },
            metaData: { layer: 0, order: 0 },
          },
        ],
        edges: [],
      },
    })
    render(<App />)
    await user.click(
      screen.getByRole('button', {
        name: 'Open a tree from a Google Drive link',
      }),
    )
    await user.type(
      screen.getByLabelText('Google Drive file or folder link'),
      'https://drive.google.com/drive/folders/fictional-folder',
    )
    await user.click(screen.getByRole('button', { name: 'Open link' }))
    await screen.findByRole('button', { name: 'Anna' })
    await openDetails(user, 'Anna')
  }

  async function openDetails(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) {
    const identity = screen.getByRole('button', { name })
    await user.click(identity)
    const info = identity
      .closest('.person-card')
      ?.querySelector<HTMLButtonElement>('.person-card__control--info')
    if (!info) throw new Error('Missing person info action')
    await user.click(info)
  }

  it('adds a memory from person details and displays it in the timeline', async () => {
    const user = userEvent.setup()
    await openFolderTree(user)
    const photosButton = screen.getByRole('button', {
      name: 'Photos and memories',
    })
    expect(photosButton.parentElement).toHaveClass(
      'person-details-form__photos',
    )
    expect(photosButton.parentElement?.nextElementSibling).toHaveClass(
      'relations',
    )
    await user.click(photosButton)
    const dialog = screen.getByRole('dialog', { name: 'Photos and memories' })
    await user.click(within(dialog).getByRole('button', { name: 'Add memory' }))
    await user.type(within(dialog).getByLabelText('Title'), 'Fictional journey')
    await user.type(within(dialog).getByLabelText('Date'), '2001-06')
    await user.type(within(dialog).getByLabelText('Notes'), 'A fictional note')
    await user.click(
      within(dialog).getByRole('button', { name: 'Save memory' }),
    )
    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    const timeline = screen.getByRole('dialog', { name: 'Family timeline' })
    expect(within(timeline).getByText('Fictional journey')).toBeInTheDocument()
    expect(within(timeline).getByText(/A fictional note/)).toBeInTheDocument()
    expect(within(timeline).getByText(/People: Anna/)).toBeInTheDocument()
  })

  it('restores a deleted person and their memories with undo', async () => {
    const user = userEvent.setup()
    await openFolderTree(user)
    await user.click(
      screen.getByRole('button', { name: 'Photos and memories' }),
    )
    const photos = screen.getByRole('dialog', { name: 'Photos and memories' })
    await user.click(within(photos).getByRole('button', { name: 'Add memory' }))
    await user.type(within(photos).getByLabelText('Title'), 'Fictional journey')
    await user.type(within(photos).getByLabelText('Date'), '2001')
    await user.click(
      within(photos).getByRole('button', { name: 'Save memory' }),
    )
    await user.click(within(photos).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const confirmation = screen.getByRole('alertdialog', {
      name: 'Delete Anna?',
    })
    expect(
      within(confirmation).getByText(/removed from shared memories/),
    ).toBeInTheDocument()
    await user.click(
      within(confirmation).getByRole('button', { name: 'Delete' }),
    )
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    await user.click(screen.getByRole('button', { name: 'Timeline' }))
    expect(screen.getByText('Fictional journey')).toBeInTheDocument()
  })

  it('reveals an optional death date and preserves full dates until cleared', async () => {
    const user = userEvent.setup()
    await createAndOpen(user)
    expect(screen.queryByRole('group', { name: 'Date of death' })).toBeNull()
    expect(document.querySelector('input[type="date"]')).toBeNull()
    const birth = within(screen.getByRole('group', { name: 'Date of birth' }))
    await user.type(birth.getByLabelText('Day'), '21')
    await user.type(birth.getByLabelText('Month'), '05')
    await user.type(birth.getByLabelText('Year'), '1980')
    const addDeath = screen.getByRole('button', { name: 'Add death date' })
    expect(addDeath).toHaveTextContent('✝')
    await user.click(addDeath)
    const death = within(screen.getByRole('group', { name: 'Date of death' }))
    await user.type(death.getByLabelText('Day'), '29')
    await user.type(death.getByLabelText('Month'), '02')
    await user.type(death.getByLabelText('Year'), '2020')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('1980 – 2020')).toBeInTheDocument()
    await openDetails(user, 'Anna')
    const savedBirth = within(
      screen.getByRole('group', { name: 'Date of birth' }),
    )
    const savedDeath = within(
      screen.getByRole('group', { name: 'Date of death' }),
    )
    expect(savedBirth.getByLabelText('Day')).toHaveValue('21')
    expect(savedBirth.getByLabelText('Month')).toHaveValue('05')
    expect(savedBirth.getByLabelText('Year')).toHaveValue('1980')
    expect(savedDeath.getByLabelText('Day')).toHaveValue('29')
    expect(savedDeath.getByLabelText('Month')).toHaveValue('02')
    expect(savedDeath.getByLabelText('Year')).toHaveValue('2020')
    await user.clear(savedDeath.getByLabelText('Day'))
    await user.clear(savedDeath.getByLabelText('Month'))
    await user.clear(savedDeath.getByLabelText('Year'))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByText('b. 1980')).toBeInTheDocument()
    await openDetails(user, 'Anna')
    expect(screen.queryByRole('group', { name: 'Date of death' })).toBeNull()
  })

  it('uses editable names as the details heading and offers labeled gender icons', async () => {
    const user = userEvent.setup()
    await createAndOpen(user)
    expect(screen.queryByRole('heading', { name: 'Edit person' })).toBeNull()
    const firstName = screen.getByLabelText('First name')
    const identity = firstName.closest(
      '.person-details-form__name-fields',
    )?.parentElement
    expect(firstName).toHaveValue('Anna')
    expect(identity).toHaveClass('person-details-form__identity')
    expect(identity?.querySelector('.person-card__avatar')).not.toBeNull()
    expect(screen.getByLabelText('Last name')).toHaveValue('')
    const female = screen.getByRole('radio', { name: 'Female' })
    const male = screen.getByRole('radio', { name: 'Male' })
    expect(female.closest('label')).toHaveTextContent('♀')
    expect(male.closest('label')).toHaveTextContent('♂')
    await user.click(male)
    expect(male).toBeChecked()
    await user.type(screen.getByLabelText('Last name'), 'Testowa')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await openDetails(user, 'Anna Testowa')
    expect(screen.getByRole('radio', { name: 'Male' })).toBeChecked()
    expect(screen.getByLabelText('Last name')).toHaveValue('Testowa')
  })

  it.each([
    [360, false],
    [1024, true],
  ])('focuses details appropriately at %ipx', async (width, focusName) => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: width,
    })
    const user = userEvent.setup()
    await createAndOpen(user)
    await waitFor(() =>
      expect(
        focusName
          ? screen.getByLabelText('First name')
          : screen.getByRole('complementary', { name: 'Anna' }),
      ).toHaveFocus(),
    )
  })

  it('rejects a death date before the birth date', async () => {
    const user = userEvent.setup()
    await createAndOpen(user)
    await user.type(
      within(
        screen.getByRole('group', { name: 'Date of birth' }),
      ).getByLabelText('Year'),
      '1980',
    )
    await user.click(screen.getByRole('button', { name: 'Add death date' }))
    await user.type(
      within(
        screen.getByRole('group', { name: 'Date of death' }),
      ).getByLabelText('Year'),
      '1970',
    )
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The date of death can't be before the date of birth.",
    )
  })

  it.each([
    ['year only', '', '1980'],
    ['month and year', '05', '1980'],
  ])('preserves %s dates', async (_label, month, year) => {
    const user = userEvent.setup()
    await createAndOpen(user)
    const birth = within(screen.getByRole('group', { name: 'Date of birth' }))
    if (month) await user.type(birth.getByLabelText('Month'), month)
    await user.type(birth.getByLabelText('Year'), year)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await openDetails(user, 'Anna')
    const saved = within(screen.getByRole('group', { name: 'Date of birth' }))
    expect(saved.getByLabelText('Day')).toHaveValue('')
    expect(saved.getByLabelText('Month')).toHaveValue(month)
    expect(saved.getByLabelText('Year')).toHaveValue(year)
  })

  it.each([
    ['parent', 'Add parent'],
    ['child', 'Add child'],
    ['partner', 'Add partner'],
    ['sibling', 'Add sibling'],
  ] as const)(
    'adds a %s from details after saving changes',
    async (kind, label) => {
      const user = userEvent.setup()
      await createAndOpen(user)
      await user.clear(screen.getByLabelText('First name'))
      await user.type(screen.getByLabelText('First name'), 'Mia')
      await user.click(screen.getByRole('button', { name: label }))
      expect(
        screen.getByRole('heading', { name: `Add ${kind} of Mia` }),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Mia' })).toBeInTheDocument()
      await user.type(screen.getByLabelText('First name'), 'Jan')
      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.getByRole('button', { name: 'Jan' })).toBeInTheDocument()
      await openDetails(user, 'Mia')
      const section = screen
        .getByText(
          {
            parent: 'Parents',
            child: 'Children',
            sibling: 'Siblings',
            partner: 'Partners',
          }[kind],
        )
        .closest('.relations__group')!
      expect(
        within(section as HTMLElement).getByText('Jan'),
      ).toBeInTheDocument()
    },
  )

  it('keeps invalid edits in place when adding a relative', async () => {
    const user = userEvent.setup()
    await createAndOpen(user)
    await user.clear(screen.getByLabelText('First name'))
    await user.click(screen.getByRole('button', { name: 'Add child' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'First name is required',
    )
    expect(screen.getByLabelText('First name')).toHaveValue('')
  })

  it.each([false, true])(
    'preserves absent gender unless explicitly chosen before adding a relative (%s)',
    async (chooseGender) => {
      const user = userEvent.setup()
      const createObjectURL = vi.fn((blob: Blob) => {
        expect(blob).toBeInstanceOf(Blob)
        return 'blob:fictional'
      })
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL: vi.fn() })
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
        () => {},
      )
      render(<App />)
      const tree = JSON.stringify({
        version: 1,
        nodes: [
          {
            id: 'one',
            data: { firstName: 'Anna' },
            metaData: { layer: 0, order: 0 },
          },
        ],
        edges: [],
      })
      const file = new File([tree], 'fictional.json')
      Object.defineProperty(file, 'text', { value: async () => tree })
      fireEvent.change(document.querySelector('input[type="file"]')!, {
        target: { files: [file] },
      })
      await screen.findByRole('button', { name: 'Anna' })
      await openDetails(user, 'Anna')
      if (chooseGender) {
        await user.click(screen.getByRole('radio', { name: 'Male' }))
        await user.click(screen.getByRole('radio', { name: 'Female' }))
      }
      await user.click(screen.getByRole('button', { name: 'Add child' }))
      await user.click(screen.getByRole('button', { name: 'Cancel' }))
      await user.click(
        screen.getByRole('button', { name: 'Export tree as a file' }),
      )
      await user.click(screen.getByRole('button', { name: 'Export' }))
      const blob = createObjectURL.mock.calls[0]![0]
      const exported = JSON.parse(await blob.text()) as {
        nodes: Array<{ data: { gender?: string } }>
      }
      expect(exported.nodes[0]?.data.gender).toBe(
        chooseGender ? 'female' : undefined,
      )
    },
  )

  it('disables adding a third parent', async () => {
    const user = userEvent.setup()
    render(<App />)
    const tree = JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'one',
          data: { firstName: 'Anna' },
          metaData: { layer: 0, order: 0 },
        },
        {
          id: 'two',
          data: { firstName: 'Jan' },
          metaData: { layer: 0, order: 1 },
        },
        {
          id: 'child',
          data: { firstName: 'Mia' },
          metaData: { layer: 1, order: 0 },
        },
      ],
      edges: [
        { from: 'one', to: 'child', type: 'child' },
        { from: 'two', to: 'child', type: 'child' },
      ],
    })
    const file = new File([tree], 'fictional.json')
    Object.defineProperty(file, 'text', { value: async () => tree })
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    })
    await screen.findByRole('button', { name: 'Mia' })
    await openDetails(user, 'Mia')
    expect(screen.getByRole('button', { name: 'Add parent' })).toBeDisabled()
  })

  it('allows selecting a wedding date from the calendar', async () => {
    const user = userEvent.setup()
    await createAndOpen(user)
    await user.click(screen.getByRole('button', { name: 'Add partner' }))
    await user.type(screen.getByLabelText('First name'), 'Jan')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await openDetails(user, 'Anna')
    await user.click(
      screen.getByRole('button', { name: 'Wedding date with Jan: Not set' }),
    )
    fireEvent.change(
      screen.getByLabelText('Choose wedding date from calendar'),
      {
        target: { value: '2000-06-23' },
      },
    )
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(
      screen.getByRole('button', {
        name: 'Wedding date with Jan: Jun 23, 2000',
      }),
    ).toBeInTheDocument()
  })

  it('opens the chosen partner directly and keeps unfinished person edits', async () => {
    const user = userEvent.setup()
    render(<App />)
    const tree = JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'one',
          data: { firstName: 'Anna' },
          metaData: { layer: 0, order: 0 },
        },
        {
          id: 'two',
          data: { firstName: 'Jan' },
          metaData: { layer: 0, order: 1 },
        },
        {
          id: 'three',
          data: { firstName: 'Ola' },
          metaData: { layer: 0, order: 2 },
        },
      ],
      edges: [
        { from: 'one', to: 'two', type: 'marriage', dateOfMarriage: '2000' },
        { from: 'three', to: 'one', type: 'marriage' },
      ],
    })
    const file = new File([tree], 'fictional.json')
    Object.defineProperty(file, 'text', { value: async () => tree })
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [file] },
    })
    await screen.findByRole('button', { name: 'Anna' })
    await openDetails(user, 'Anna')
    await user.type(screen.getByLabelText('Last name'), 'Testowa')
    const janButton = screen.getByRole('button', {
      name: 'Wedding date with Jan: 2000',
    })
    const olaButton = screen.getByRole('button', {
      name: 'Wedding date with Ola: Not set',
    })
    expect(janButton.closest('li')).toHaveTextContent('Jan')
    expect(olaButton.closest('li')).toHaveTextContent('Ola')
    expect(screen.queryByRole('button', { name: 'Wedding dates' })).toBeNull()
    await user.click(olaButton)
    expect(
      screen.getByRole('heading', { name: 'Wedding date with Ola' }),
    ).toBeInTheDocument()
    await user.type(document.getElementById('wedding-date-year')!, '2010')
    await user.keyboard('{Escape}')
    expect(screen.getByLabelText('Last name')).toHaveValue('Testowa')
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Wedding date with Ola: Not set' }),
      ).toHaveFocus(),
    )
    await user.click(
      screen.getByRole('button', { name: 'Wedding date with Ola: Not set' }),
    )
    await user.type(document.getElementById('wedding-date-year')!, '2011')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByLabelText('Last name')).toHaveValue('Testowa')
    expect(
      screen.getByRole('button', { name: 'Wedding date with Jan: 2000' }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Wedding date with Ola: 2011' }),
      ).toHaveFocus(),
    )
  })
})
