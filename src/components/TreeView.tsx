import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import DeletePersonDialog from './DeletePersonDialog'
import { InlineNodeControls, NodeActions } from './NodeActions'
import {
  computeLayout,
  LAYOUT_SPACING,
  type LayoutOrientation,
  type Point,
} from '../layout/computeLayout'
import {
  formatDateYears,
  formatPartialDate,
  buildPartialDate,
  parsePartialDate,
  validateDateOrder,
  validatePartialDate,
  type DateValidationError,
  type PartialDateParts,
} from '../model/dates'
import { guessGender } from '../model/gender'
import {
  getDeletePreview,
  getConnectedParts,
  getMoveLevelAvailability,
  getConnectionQuestions,
  getDefaultConnectionAnswers,
  getDisplayName,
  isSpacerNode,
  getParentsOf,
  getChildrenOf,
  getSiblingsOf,
  getPartnersOf,
  getParentCount,
  moveOne,
  TreeOperationError,
  type FamilyTree,
  type ConnectionAnswers,
  type ConnectionQuestionGroup,
  type DeletePreview,
  type PersonName,
  type PersonNode,
  type RelativeKind,
  type MoveRequest,
  type Gender,
  type TreeEdge,
} from '../model/tree'

interface TreeViewProps {
  tree: FamilyTree
  orientation: LayoutOrientation
  onChangeOrientation: (orientation: LayoutOrientation) => void
  selectedId: string | null
  onSelect: (id: string | null) => void
  onAddRelative: (
    selectedId: string,
    relation: RelativeKind,
    name: PersonName,
    answers: ConnectionAnswers,
    centers: Record<string, number>,
    side?: 'left' | 'right',
    dateOfMarriage?: string,
  ) => void
  onAddSpacer: (
    selectedId: string,
    side: 'left' | 'right',
    centers: Record<string, number>,
  ) => void
  onUpdatePerson: (personId: string, name: PersonName) => boolean
  onUpdateMarriageDate: (
    firstPersonId: string,
    secondPersonId: string,
    dateOfMarriage: string | undefined,
  ) => boolean
  onDeletePerson: (personId: string) => void
  onMovePerson: (tree: FamilyTree, personId: string) => void
}

interface DragPreview {
  personId: string
  pointerId: number
  startWorld: Point
  pointer: Point
  targetLayer: number
  dx: number
  dy: number
  availability: ReturnType<typeof getMoveLevelAvailability>
  partIds: string[]
  affectedIds: string[]
}

type PendingRecentering =
  | { kind: 'add-relative' }
  | { kind: 'move-person'; personId: string }

type PersonDateFields = {
  birth: PartialDateParts
  death: PartialDateParts
}

type DateError =
  | { group: 'birth' | 'death'; code: DateValidationError }
  | { group: 'death'; code: 'errorOrder' }

const minZoom = 0.25
const maxZoom = 2

export default function TreeView({
  tree,
  orientation,
  onChangeOrientation,
  selectedId,
  onSelect,
  onAddRelative,
  onAddSpacer,
  onUpdatePerson,
  onUpdateMarriageDate,
  onDeletePerson,
  onMovePerson,
}: TreeViewProps) {
  const { t, i18n } = useTranslation()
  const [cardWidth, setCardWidth] = useState(
    window.innerWidth < 640 ? 160 : 200,
  )
  const layout = useMemo(
    () => computeLayout(tree, cardWidth, orientation),
    [tree, cardWidth, orientation],
  )
  const peopleByLayer = useMemo(() => {
    const rows = new Map<number, PersonNode[]>()
    for (const person of tree.nodes) {
      const row = rows.get(person.metaData.layer) ?? []
      row.push(person)
      rows.set(person.metaData.layer, row)
    }
    return new Map(
      [...rows].map(([layer, people]) => [
        layer,
        people
          .sort((left, right) => left.metaData.order - right.metaData.order)
          .map(({ id }) => id),
      ]),
    )
  }, [tree.nodes])
  const canvasRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 })
  const userMovedRef = useRef(false)
  const pendingRecenteringRef = useRef<PendingRecentering | null>(null)
  const pointerMovedRef = useRef(false)
  const previousTreeRef = useRef<FamilyTree | null>(null)
  const previousOrientationRef = useRef<LayoutOrientation>(orientation)
  const pointers = useRef(new Map<number, Point>())
  const panStart = useRef<{ pointer: Point; viewport: typeof viewport } | null>(
    null,
  )
  const pinchStart = useRef<{
    distance: number
    midpoint: Point
    viewport: typeof viewport
  } | null>(null)
  const dragCandidate = useRef<{
    personId: string
    pointerId: number
    start: Point
    pointerType: string
  } | null>(null)
  const dragTimer = useRef<number | null>(null)
  const dragRef = useRef<DragPreview | null>(null)
  const suppressCardClick = useRef(false)
  const [drag, setDrag] = useState<DragPreview | null>(null)
  const [heldPersonId, setHeldPersonId] = useState<string | null>(null)
  const [relativeForm, setRelativeForm] = useState<RelativeKind | null>(null)
  const [weddingDateChooser, setWeddingDateChooser] = useState(false)
  const [editingMarriage, setEditingMarriage] = useState<TreeEdge | null>(null)
  const [weddingDateFields, setWeddingDateFields] = useState<PartialDateParts>(
    emptyPartialDateParts(),
  )
  const [weddingDateError, setWeddingDateError] =
    useState<DateValidationError | null>(null)
  const [relativeSide, setRelativeSide] = useState<
    'left' | 'right' | undefined
  >()
  const [editing, setEditing] = useState(false)
  const [showDeathDate, setShowDeathDate] = useState(false)
  const [movePopoverOpenForId, setMovePopoverOpenForId] = useState<
    string | null
  >(null)
  const [deletePreview, setDeletePreview] = useState<DeletePreview | null>(null)
  const [editAnnounced, setEditAnnounced] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [genderMode, setGenderMode] = useState<'automatic' | 'manual'>(
    'automatic',
  )
  const [manualGender, setManualGender] = useState<Gender | undefined>()
  const [dateFields, setDateFields] = useState<PersonDateFields>({
    birth: { day: '', month: '', year: '' },
    death: { day: '', month: '', year: '' },
  })
  const [dateError, setDateError] = useState<DateError | null>(null)
  const [formError, setFormError] = useState('')
  const [formErrorField, setFormErrorField] = useState<
    'firstName' | 'lastName' | null
  >(null)
  const [connectionAnswers, setConnectionAnswers] = useState<ConnectionAnswers>(
    { checked: {}, choice: null },
  )
  const [connectionError, setConnectionError] = useState(false)
  const [moveAnnouncement, setMoveAnnouncement] = useState('')
  const connectionChoiceRef = useRef<HTMLInputElement>(null)
  const relativeFirstNameRef = useRef<HTMLInputElement>(null)
  const weddingDateDayRef = useRef<HTMLInputElement>(null)
  const weddingDateChooserRef = useRef<HTMLButtonElement>(null)
  const formWasOpenRef = useRef(false)

  const selectedPerson = tree.nodes.find((node) => node.id === selectedId)
  const selectedPartnerIds = selectedId ? getPartnersOf(tree, selectedId) : []
  const selectedParentIds = selectedId ? getParentsOf(tree, selectedId) : []
  const selectedChildIds = selectedId ? getChildrenOf(tree, selectedId) : []
  const selectedSiblingIds = selectedId ? getSiblingsOf(tree, selectedId) : []
  const selectedPartnerEdges = tree.edges.filter(
    (edge) =>
      edge.type === 'marriage' &&
      selectedId !== null &&
      (edge.from === selectedId || edge.to === selectedId),
  )
  const editingPartner = editingMarriage
    ? tree.nodes.find(
        ({ id }) =>
          id !== selectedId &&
          (id === editingMarriage.from || id === editingMarriage.to),
      )
    : undefined
  const selectedName = selectedPerson
    ? isSpacerNode(selectedPerson)
      ? t('spacer.nodeLabel')
      : getDisplayName(selectedPerson)
    : ''
  const selectedGender =
    genderMode === 'automatic' ? guessGender(firstName) : manualGender
  const connectionQuestions = useMemo(
    () =>
      selectedId && relativeForm
        ? getConnectionQuestions(tree, selectedId, relativeForm)
        : [],
    [tree, selectedId, relativeForm],
  )
  const selectedHasTwoParents =
    selectedId !== null && getParentCount(tree, selectedId) >= 2
  const selectedLevels = selectedId
    ? getMoveLevelAvailability(tree, selectedId)
    : []
  const isMovePopoverOpen = selectedId !== null && movePopoverOpenForId === selectedId
  const spacerIds = useMemo(
    () =>
      new Set(
        tree.nodes.filter((person) => isSpacerNode(person)).map(({ id }) => id),
      ),
    [tree.nodes],
  )
  const applyMove = useCallback(
    (request: MoveRequest) => {
      const person = tree.nodes.find(({ id }) => id === request.personId)
      if (!person) return
      const dropX =
        (request.centers?.[request.personId] ?? person.metaData.order) +
        request.dx
      const result = moveOne(
        tree,
        request.personId,
        request.targetLayer,
        dropX,
        request.centers,
      )
      if (result === tree) return
      pendingRecenteringRef.current = {
        kind: 'move-person',
        personId: request.personId,
      }
      onMovePerson(result, request.personId)
      const moved = result.nodes.find(({ id }) => id === request.personId)
      setMoveAnnouncement(
        moved && moved.metaData.layer !== person.metaData.layer
          ? t('layers.announceLevel', {
              name: getDisplayName(person),
              level: moved.metaData.layer + 1,
            })
          : t('layers.announce', { name: getDisplayName(person) }),
      )
    },
    [onMovePerson, t, tree],
  )

  const requestMove = useCallback(
    (request: MoveRequest) => {
      const person = tree.nodes.find(({ id }) => id === request.personId)
      if (!person) return
      const availability = getMoveLevelAvailability(
        tree,
        request.personId,
      ).find(({ layer }) => layer === request.targetLayer)
      if (!availability || !availability.onlyThisPersonValid) return
      applyMove(request)
    },
    [applyMove, tree],
  )

  const moveDirection = useCallback(
    (
      direction: 'up' | 'down' | 'left' | 'right',
      personId = selectedId ?? undefined,
    ) => {
      const person = tree.nodes.find(({ id }) => id === personId)
      if (!person || relativeForm || editing) return
      const currentLayer = person.metaData.layer
      const centers = Object.fromEntries(
        tree.nodes.map((person) => [
          person.id,
          layout.cardCenters[person.id]
            ? layout.cardCenters[person.id]!.x
            : person.metaData.order,
        ]),
      )
      if (direction === 'up' || direction === 'down') {
        const targetLayer = currentLayer + (direction === 'up' ? -1 : 1)
        requestMove({
          personId: person.id,
          targetLayer,
          dx: 0,
          moveConnected: false,
          centers,
        })
        return
      }
      const ordered = tree.nodes
        .filter((person) => person.metaData.layer === currentLayer)
        .sort((a, b) => a.metaData.order - b.metaData.order)
      const index = ordered.findIndex(({ id }) => id === person.id)
      const neighbor = ordered[index + (direction === 'left' ? -1 : 1)]
      const point = layout.positions[person.id]
      const neighborPoint = neighbor ? layout.positions[neighbor.id] : undefined
      if (!point || !neighborPoint) return
      const selectedCenter = point.x + cardWidth / 2
      const neighborCenter = neighborPoint.x + cardWidth / 2
      const dx =
        neighborCenter -
        selectedCenter +
        (direction === 'right' ? cardWidth / 2 : -cardWidth / 2)
      requestMove({
        personId: person.id,
        targetLayer: currentLayer,
        dx,
        moveConnected: false,
        centers,
      })
    },
    [
      cardWidth,
      editing,
      layout.cardCenters,
      layout.positions,
      relativeForm,
      requestMove,
      selectedId,
      tree.nodes,
    ],
  )

  const setDragPreview = useCallback((preview: DragPreview | null) => {
    dragRef.current = preview
    setDrag(preview)
  }, [])

  const getNodeCenters = useCallback(
    () =>
      Object.fromEntries(
        tree.nodes.map((person) => [
          person.id,
          layout.cardCenters[person.id]
            ? layout.cardCenters[person.id]!.x
            : person.metaData.order,
        ]),
      ),
    [layout.cardCenters, tree.nodes],
  )

  const getAffectedNodeIds = useCallback(
    (previewTree: FamilyTree, draggedId: string) => {
      const before = new Map(
        tree.nodes.map((person) => [
          person.id,
          {
            layer: person.metaData.layer,
            order: person.metaData.order,
          },
        ]),
      )
      return previewTree.nodes
        .filter((person) => {
          if (person.id === draggedId) return false
          const prior = before.get(person.id)
          if (!prior) return false
          return (
            prior.layer !== person.metaData.layer ||
            prior.order !== person.metaData.order
          )
        })
        .map(({ id }) => id)
    },
    [tree.nodes],
  )

  const startCardDrag = useCallback(
    (personId: string, pointerId: number, start: Point) => {
      const person = tree.nodes.find(({ id }) => id === personId)
      if (!person) return
      const partIds =
        getConnectedParts(tree).find((ids) => ids.includes(personId)) ?? []
      const startWorld = {
        x: (start.x - viewport.x) / viewport.scale,
        y: (start.y - viewport.y) / viewport.scale,
      }
      const preview: DragPreview = {
        personId,
        pointerId,
        startWorld,
        pointer: start,
        targetLayer: person.metaData.layer,
        dx: 0,
        dy: 0,
        availability: getMoveLevelAvailability(tree, personId),
        partIds,
        affectedIds: [],
      }
      setDragPreview(preview)
      panStart.current = null
      setHeldPersonId(null)
    },
    [setDragPreview, tree, viewport.scale, viewport.x, viewport.y],
  )

  const updateCardDrag = useCallback(
    (pointer: Point) => {
      const current = dragRef.current
      if (!current) return
      const world = {
        x: (pointer.x - viewport.x) / viewport.scale,
        y: (pointer.y - viewport.y) / viewport.scale,
      }
      const rowCenters = [
        ...new Set(
          tree.nodes
            .filter(({ id }) => current.partIds.includes(id))
            .map(({ metaData }) => metaData.layer),
        ),
      ].map((layer) => {
        const row = tree.nodes.filter(
          (person) =>
            current.partIds.includes(person.id) &&
            person.metaData.layer === layer,
        )
        return {
          layer,
          coordinate:
            row.reduce(
              (sum, person) =>
                sum +
                (orientation === 'vertical'
                  ? (layout.positions[person.id]?.y ?? 0) +
                    LAYOUT_SPACING.cardHeight / 2
                  : (layout.positions[person.id]?.x ?? 0) + cardWidth / 2),
              0,
            ) / Math.max(1, row.length),
        }
      })
      const targetLayer =
        rowCenters.sort(
          (a, b) =>
            Math.abs(
              a.coordinate -
                (orientation === 'vertical' ? world.y : world.x),
            ) -
            Math.abs(
              b.coordinate -
                (orientation === 'vertical' ? world.y : world.x),
            ),
        )[0]?.layer ?? current.targetLayer
      const centers = getNodeCenters()
      const previewTree = moveOne(tree, current.personId, targetLayer, world.x, centers)
      setDragPreview({
        ...current,
        pointer,
        targetLayer,
        dx: world.x - current.startWorld.x,
        dy: world.y - current.startWorld.y,
        affectedIds: getAffectedNodeIds(previewTree, current.personId),
      })
    },
    [
      cardWidth,
      getAffectedNodeIds,
      getNodeCenters,
      layout.positions,
      orientation,
      setDragPreview,
      tree,
      viewport.scale,
      viewport.x,
      viewport.y,
    ],
  )

  const fitToScreen = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas || tree.nodes.length === 0) return
    const { width, height } = canvas.getBoundingClientRect()
    const scale = Math.min(
      maxZoom,
      (width - 48) / layout.width,
      (height - 48) / layout.height,
    )
    const fittedScale = Math.max(minZoom, scale)
    setViewport({
      scale: fittedScale,
      x: (width - layout.width * fittedScale) / 2,
      y: (height - layout.height * fittedScale) / 2,
    })
  }, [layout, tree.nodes.length])

  const keepSelectedVisible = useCallback(() => {
    if (!selectedId) return false
    const canvas = canvasRef.current
    const point = layout.positions[selectedId]
    if (!canvas || !point) return false
    const { width, height } = canvas.getBoundingClientRect()
    setViewport((current) => {
      let x = current.x
      let y = current.y
      const left = x + point.x * current.scale
      const top = y + point.y * current.scale
      const right = left + cardWidth * current.scale
      const bottom = top + LAYOUT_SPACING.cardHeight * current.scale
      if (right > width - 24) x -= right - width + 24
      if (left < 24) x += 24 - left
      if (bottom > height - 24) y -= bottom - height + 24
      if (top < 24) y += 24 - top
      return { ...current, x, y }
    })
    return true
  }, [cardWidth, layout.positions, selectedId])

  const centerPerson = useCallback(
    (personId: string) => {
      const canvas = canvasRef.current
      const point = layout.positions[personId]
      if (!canvas || !point) return false
      const { width, height } = canvas.getBoundingClientRect()
      setViewport((current) => ({
        ...current,
        x: width / 2 - (point.x + cardWidth / 2) * current.scale,
        y:
          height / 2 -
          (point.y + LAYOUT_SPACING.cardHeight / 2) * current.scale,
      }))
      return true
    },
    [cardWidth, layout.positions],
  )

  useEffect(() => {
    if (tree !== previousTreeRef.current) {
      const pendingRecentering = pendingRecenteringRef.current
      if (pendingRecentering) {
        const targetId =
          pendingRecentering.kind === 'move-person'
            ? pendingRecentering.personId
            : selectedId
        pendingRecenteringRef.current = null
        if (targetId && centerPerson(targetId)) {
          previousTreeRef.current = tree
          userMovedRef.current = true
          return
        }
      }
      if (!(previousTreeRef.current && userMovedRef.current && keepSelectedVisible())) {
        fitToScreen()
      }
      previousTreeRef.current = tree
      userMovedRef.current = false
    }
  }, [centerPerson, tree, fitToScreen, keepSelectedVisible, selectedId])

  useEffect(() => {
    if (previousOrientationRef.current === orientation) return
    if (!keepSelectedVisible()) fitToScreen()
    previousOrientationRef.current = orientation
  }, [fitToScreen, keepSelectedVisible, orientation])

  useEffect(() => {
    const onResize = () => setCardWidth(window.innerWidth < 640 ? 160 : 200)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !canvasRef.current) return
    const observer = new ResizeObserver(() => {
      if (!userMovedRef.current) fitToScreen()
    })
    observer.observe(canvasRef.current)
    return () => observer.disconnect()
  }, [fitToScreen])

  useEffect(() => {
    if (relativeForm) {
      formWasOpenRef.current = true
      relativeFirstNameRef.current?.focus()
    } else if (formWasOpenRef.current) {
      formWasOpenRef.current = false
      if (selectedId) {
        window.requestAnimationFrame(() =>
          focusPersonControl(selectedId, 'identity'),
        )
      }
    }
  }, [relativeForm, selectedId])

  useEffect(() => {
    if (editing) relativeFirstNameRef.current?.focus()
  }, [editing])

  useEffect(() => {
    if (editingMarriage) weddingDateDayRef.current?.focus()
    else if (weddingDateChooser) weddingDateChooserRef.current?.focus()
  }, [editingMarriage, weddingDateChooser])

  const closeDetail = useCallback(() => {
    const closingId = selectedId
    setRelativeForm(null)
    setEditing(false)
    setShowDeathDate(false)
    setWeddingDateChooser(false)
    setEditingMarriage(null)
    setMovePopoverOpenForId(null)
    setDeletePreview(null)
    onSelect(null)
    if (closingId) {
      window.requestAnimationFrame(() =>
        focusPersonControl(closingId, 'identity'),
      )
    }
  }, [onSelect, selectedId])

  const cancelEdit = useCallback(() => {
    setEditing(false)
    setShowDeathDate(false)
    setFormError('')
    setFormErrorField(null)
    if (selectedId) {
      window.requestAnimationFrame(() => focusPersonControl(selectedId, 'info'))
    }
  }, [selectedId])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      if (dragRef.current) {
        setDragPreview(null)
        dragCandidate.current = null
        if (dragTimer.current !== null) {
          window.clearTimeout(dragTimer.current)
          dragTimer.current = null
        }
        return
      }
      if (deletePreview) return
      if (editingMarriage) {
        setEditingMarriage(null)
        setWeddingDateError(null)
        return
      }
      if (weddingDateChooser) {
        setWeddingDateChooser(false)
        return
      }
      if (relativeForm) {
        setRelativeForm(null)
        setFormError('')
        setFormErrorField(null)
        setFirstName('')
        setLastName('')
        setConnectionAnswers({ checked: {}, choice: null })
        setConnectionError(false)
        return
      }
      if (editing) {
        cancelEdit()
        return
      }
      if (selectedId) closeDetail()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    relativeForm,
    editing,
    editingMarriage,
    weddingDateChooser,
    deletePreview,
    selectedId,
    closeDetail,
    cancelEdit,
    setDragPreview,
  ])

  function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedFirstName = firstName.trim()
    if (!trimmedFirstName) {
      setFormError('required')
      setFormErrorField('firstName')
      relativeFirstNameRef.current?.focus()
      return
    }
    if (trimmedFirstName.length > 100) {
      setFormError('tooLong')
      setFormErrorField('firstName')
      return
    }
    if (lastName.trim().length > 100) {
      setFormError('tooLong')
      setFormErrorField('lastName')
      return
    }
    if (!validatePersonDates()) return
    if (!selectedPerson) {
      setFormError('unknownPerson')
      return
    }
    try {
      const changed = onUpdatePerson(selectedPerson.id, {
        firstName: trimmedFirstName,
        lastName: lastName.trim(),
        ...getPersonDetails(),
      })
      setEditing(false)
      setShowDeathDate(Boolean(selectedPerson.data.dateOfDeath))
      setFormError('')
      setFormErrorField(null)
      setEditAnnounced(changed)
      if (selectedId) {
        window.requestAnimationFrame(() =>
          focusPersonControl(selectedId, 'info'),
        )
      }
    } catch (error) {
      if (!(error instanceof TreeOperationError)) throw error
      setFormError(error.code)
    }
  }

  function submitRelative(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedFirstName = firstName.trim()
    if (!trimmedFirstName) {
      setFormError('required')
      setFormErrorField('firstName')
      relativeFirstNameRef.current?.focus()
      return
    }
    if (trimmedFirstName.length > 100) {
      setFormError('tooLong')
      setFormErrorField('firstName')
      return
    }
    if (lastName.trim().length > 100) {
      setFormError('tooLong')
      setFormErrorField('lastName')
      return
    }
    if (!selectedId || !relativeForm) return
    if (
      connectionQuestions.some((question) => question.kind === 'choice') &&
      connectionAnswers.choice === null
    ) {
      setConnectionError(true)
      connectionChoiceRef.current?.focus()
      return
    }
    if (!validatePersonDates()) return
    if (relativeForm === 'partner' && !validateWeddingDate()) return
    try {
      onAddRelative(
        selectedId,
        relativeForm,
        {
          firstName: trimmedFirstName,
          lastName: lastName.trim(),
          ...getPersonDetails(),
        },
        connectionAnswers,
        Object.fromEntries(
          Object.entries(layout.cardCenters).map(([id, point]) => [
            id,
            point.x,
          ]),
        ),
        relativeSide,
        relativeForm === 'partner'
          ? buildPartialDate(weddingDateFields)
          : undefined,
      )
      pendingRecenteringRef.current = { kind: 'add-relative' }
    } catch (error) {
      if (!(error instanceof TreeOperationError)) throw error
      if (error.code === 'missingConnectionChoice') {
        setConnectionError(true)
        connectionChoiceRef.current?.focus()
      } else {
        setFormError(error.code)
      }
      return
    }
    setFirstName('')
    setLastName('')
    setFormError('')
    setFormErrorField(null)
    setConnectionError(false)
    setConnectionAnswers({ checked: {}, choice: null })
    setRelativeForm(null)
    setWeddingDateFields(emptyPartialDateParts())
    setWeddingDateError(null)
  }

  function openRelativeForm(kind: RelativeKind, side?: 'left' | 'right') {
    if (selectedPerson && isSpacerNode(selectedPerson)) return
    if (kind === 'parent' && selectedHasTwoParents) return
    const questions = selectedId
      ? getConnectionQuestions(tree, selectedId, kind)
      : []
    setConnectionAnswers(getDefaultConnectionAnswers(questions))
    setConnectionError(false)
    setFormError('')
    setFormErrorField(null)
    setFirstName('')
    setLastName('')
    setGenderMode('automatic')
    setManualGender(undefined)
    setDateFields(emptyPersonDateFields())
    setDateError(null)
    setWeddingDateFields(emptyPartialDateParts())
    setWeddingDateError(null)
    setWeddingDateChooser(false)
    setEditingMarriage(null)
    setEditing(false)
    setShowDeathDate(false)
    setEditAnnounced(false)
    setRelativeSide(side)
    setRelativeForm(kind)
  }

  function getPersonDetails(): Pick<
    PersonName,
    'gender' | 'dateOfBirth' | 'dateOfDeath'
  > {
    const gender =
      genderMode === 'automatic' ? guessGender(firstName) : manualGender
    const dateOfBirth = buildPartialDate(dateFields.birth)
    const dateOfDeath = buildPartialDate(dateFields.death)
    return {
      ...(gender ? { gender } : {}),
      ...(dateOfBirth ? { dateOfBirth } : {}),
      ...(dateOfDeath ? { dateOfDeath } : {}),
    }
  }

  function addSpacer(side: 'left' | 'right', personId = selectedId ?? undefined) {
    if (!personId || relativeForm || editing) return
    const selected = tree.nodes.find(({ id }) => id === personId)
    if (!selected) return
    onAddSpacer(
      personId,
      side,
      Object.fromEntries(
        Object.entries(layout.cardCenters).map(([id, point]) => [id, point.x]),
      ),
    )
    pendingRecenteringRef.current = { kind: 'add-relative' }
  }

  function validatePersonDates(): boolean {
    for (const group of ['birth', 'death'] as const) {
      const code = validatePartialDate(dateFields[group], new Date())
      if (code) {
        setDateError({ group, code })
        return false
      }
    }
    if (!validateDateOrder(dateFields.birth, dateFields.death)) {
      setDateError({ group: 'death', code: 'errorOrder' })
      return false
    }
    setDateError(null)
    return true
  }

  function validateDateField(group: 'birth' | 'death') {
    const code = validatePartialDate(dateFields[group], new Date())
    if (code) {
      setDateError({ group, code })
      return
    }
    if (
      validatePartialDate(dateFields.birth, new Date()) === undefined &&
      validatePartialDate(dateFields.death, new Date()) === undefined &&
      !validateDateOrder(dateFields.birth, dateFields.death)
    ) {
      setDateError({ group: 'death', code: 'errorOrder' })
      return
    }
    setDateError((current) => (current?.group === group ? null : current))
  }

  function validateWeddingDate(): boolean {
    const code = validatePartialDate(weddingDateFields, new Date())
    setWeddingDateError(code ?? null)
    return !code
  }

  function validateWeddingDateField() {
    const code = validatePartialDate(weddingDateFields, new Date())
    setWeddingDateError(code ?? null)
  }

  function openWeddingDateEditor(partnerId: string) {
    const edge = selectedPartnerEdges.find(
      (candidate) =>
        (candidate.from === selectedId && candidate.to === partnerId) ||
        (candidate.to === selectedId && candidate.from === partnerId),
    )
    if (!edge || edge.type !== 'marriage') {
      throw new TreeOperationError('unknownMarriage')
    }
    setWeddingDateFields(parsePartialDate(edge.dateOfMarriage))
    setWeddingDateError(null)
    setWeddingDateChooser(false)
    setEditingMarriage(edge)
  }

  function submitWeddingDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingMarriage || !selectedId || !validateWeddingDate()) return
    const partnerId =
      editingMarriage.from === selectedId
        ? editingMarriage.to
        : editingMarriage.from
    onUpdateMarriageDate(
      selectedId,
      partnerId,
      buildPartialDate(weddingDateFields),
    )
    setEditingMarriage(null)
    setWeddingDateError(null)
    if (selectedId) {
      window.requestAnimationFrame(() =>
        focusPersonControl(selectedId, 'identity'),
      )
    }
  }

  const pointerPosition = (event: ReactPointerEvent<HTMLDivElement>) => ({
    x: event.clientX - event.currentTarget.getBoundingClientRect().left,
    y: event.clientY - event.currentTarget.getBoundingClientRect().top,
  })

  function pointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const personCard =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('.person-card')
        : null
    if (
      event.target instanceof Element &&
      event.target.closest('.canvas-controls, .person-card__controls')
    )
      return
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    if (pointers.current.size === 0) pointerMovedRef.current = false
    pointers.current.set(event.pointerId, pointerPosition(event))
    if (personCard) {
      const personId = personCard.id.replace(/^person-/, '')
      const start = pointerPosition(event)
      dragCandidate.current = {
        personId,
        pointerId: event.pointerId,
        start,
        pointerType: event.pointerType,
      }
      if (event.pointerType === 'touch') {
        panStart.current = { pointer: start, viewport }
        setHeldPersonId(personId)
        dragTimer.current = window.setTimeout(() => {
          const candidate = dragCandidate.current
          if (!candidate || candidate.pointerId !== event.pointerId) return
          startCardDrag(
            candidate.personId,
            candidate.pointerId,
            candidate.start,
          )
        }, 400)
      }
      return
    }
    if (pointers.current.size === 1) {
      panStart.current = { pointer: pointerPosition(event), viewport }
    } else if (pointers.current.size === 2) {
      const points = [...pointers.current.values()]
      pinchStart.current = {
        distance: distance(points[0]!, points[1]!),
        midpoint: midpoint(points[0]!, points[1]!),
        viewport,
      }
    }
  }

  function pointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return
    const point = pointerPosition(event)
    const previousPoint = pointers.current.get(event.pointerId)!
    const candidate = dragCandidate.current
    if (candidate?.pointerId === event.pointerId && !dragRef.current) {
      const moved =
        Math.hypot(point.x - candidate.start.x, point.y - candidate.start.y) > 6
      if (candidate.pointerType === 'touch' && moved) {
        if (dragTimer.current !== null) {
          window.clearTimeout(dragTimer.current)
          dragTimer.current = null
        }
        dragCandidate.current = null
        setHeldPersonId(null)
      } else if (candidate.pointerType !== 'touch' && moved) {
        startCardDrag(candidate.personId, candidate.pointerId, candidate.start)
      }
    }
    if (dragRef.current?.pointerId === event.pointerId) {
      updateCardDrag(point)
      pointerMovedRef.current = true
      event.preventDefault()
      pointers.current.set(event.pointerId, point)
      return
    }
    if (
      Math.abs(point.x - previousPoint.x) > 4 ||
      Math.abs(point.y - previousPoint.y) > 4
    ) {
      pointerMovedRef.current = true
    }
    pointers.current.set(event.pointerId, point)
    if (pointers.current.size >= 2 && pinchStart.current) {
      const points = [...pointers.current.values()]
      const start = pinchStart.current
      const newMidpoint = midpoint(points[0]!, points[1]!)
      const scale = clamp(
        start.viewport.scale *
          (distance(points[0]!, points[1]!) / start.distance),
      )
      const worldX =
        (start.midpoint.x - start.viewport.x) / start.viewport.scale
      const worldY =
        (start.midpoint.y - start.viewport.y) / start.viewport.scale
      setViewport({
        scale,
        x: newMidpoint.x - worldX * scale,
        y: newMidpoint.y - worldY * scale,
      })
      userMovedRef.current = true
    } else if (panStart.current) {
      setViewport({
        ...panStart.current.viewport,
        x: panStart.current.viewport.x + point.x - panStart.current.pointer.x,
        y: panStart.current.viewport.y + point.y - panStart.current.pointer.y,
      })
      userMovedRef.current = true
    }
  }

  function pointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.type === 'pointercancel') {
      setDragPreview(null)
      dragCandidate.current = null
      setHeldPersonId(null)
      if (dragTimer.current !== null) {
        window.clearTimeout(dragTimer.current)
        dragTimer.current = null
      }
      pointers.current.delete(event.pointerId)
      panStart.current = null
      return
    }
    if (dragRef.current?.pointerId === event.pointerId) {
      updateCardDrag(pointerPosition(event))
    }
    const activeDrag = dragRef.current
    if (activeDrag?.pointerId === event.pointerId) {
      const canvas = canvasRef.current
      const bounds = canvas?.getBoundingClientRect()
      const outside =
        !bounds ||
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      if (!outside) {
        const selected = tree.nodes.find(({ id }) => id === activeDrag.personId)
        const availability = activeDrag.availability.find(
          ({ layer }) => layer === activeDrag.targetLayer,
        )
        if (selected && availability && availability.onlyThisPersonValid) {
          requestMove({
            personId: activeDrag.personId,
            targetLayer: activeDrag.targetLayer,
            dx: activeDrag.dx,
            moveConnected: false,
            centers: getNodeCenters(),
          })
        }
      }
      suppressCardClick.current = true
      window.setTimeout(() => {
        suppressCardClick.current = false
      }, 0)
      setDragPreview(null)
    }
    dragCandidate.current = null
    setHeldPersonId(null)
    if (dragTimer.current !== null) {
      window.clearTimeout(dragTimer.current)
      dragTimer.current = null
    }
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinchStart.current = null
    if (pointers.current.size === 0) panStart.current = null
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    const bounds = event.currentTarget.getBoundingClientRect()
    const cursor = {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    }
    setViewport((current) => {
      const scale = clamp(current.scale * (event.deltaY < 0 ? 1.1 : 0.9))
      const ratio = scale / current.scale
      return {
        scale,
        x: cursor.x - (cursor.x - current.x) * ratio,
        y: cursor.y - (cursor.y - current.y) * ratio,
      }
    })
    userMovedRef.current = true
  }

  function zoomBy(factor: number) {
    const canvas = canvasRef.current
    if (!canvas) return
    const bounds = canvas.getBoundingClientRect()
    const center = { x: bounds.width / 2, y: bounds.height / 2 }
    setViewport((current) => {
      const scale = clamp(current.scale * factor)
      const ratio = scale / current.scale
      return {
        scale,
        x: center.x - (center.x - current.x) * ratio,
        y: center.y - (center.y - current.y) * ratio,
      }
    })
    userMovedRef.current = true
  }

  function deselectFromCanvas(event: React.MouseEvent<HTMLDivElement>) {
    if (pointerMovedRef.current) {
      pointerMovedRef.current = false
      return
    }
    if (
      selectedId &&
      event.target instanceof Element &&
      !event.target.closest('.person-card, .canvas-controls, .detail-panel')
    ) {
      closeDetail()
    }
  }

  const draggedPerson = drag
    ? tree.nodes.find(({ id }) => id === drag.personId)
    : undefined

  return (
    <div
      className={`tree-workspace${relativeForm || editing || weddingDateChooser || editingMarriage ? ' tree-workspace--detail-open' : ''}`}
    >
      <div
        ref={canvasRef}
        className="tree-canvas"
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onWheel={handleWheel}
        onClick={deselectFromCanvas}
        aria-label={t('treeCanvas')}
      >
        <div
          className="tree-surface"
          style={{
            width: layout.width,
            height: layout.height,
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
          }}
        >
          {drag &&
            drag.availability.map((level) => {
              const band = layout.rowBands.find(
                (item) =>
                  item.layer === level.layer &&
                  item.personIds.some((id) => drag.partIds.includes(id)),
              )
              if (!band) return null
              const available =
                level.onlyThisPersonValid || level.withConnectedPeopleValid
              return (
                <div
                  key={level.layer}
                  className={`drag-level-band${available ? '' : ' drag-level-band--unavailable'}${drag.targetLayer === level.layer && available ? ' drag-level-band--target' : ''}`}
                  style={{
                    left: band.left,
                    top: band.top,
                    width: band.width,
                    height: band.height,
                  }}
                  aria-hidden="true"
                >
                  <span>{t('layers.level', { level: level.layer + 1 })}</span>
                </div>
              )
            })}
          <svg
            className="tree-lines"
            width={layout.width}
            height={layout.height}
            aria-hidden="true"
          >
            {layout.edgePaths
              .filter(
                ({ edge }) =>
                  !spacerIds.has(edge.from) && !spacerIds.has(edge.to),
              )
              .map(
              ({ edge, path, people, dots, dateLabelPosition }, index) => {
                const highlighted =
                  selectedId !== null && people.includes(selectedId)
                const key = `${edge.type}-${edge.from}-${edge.to}-${index}`
                return (
                  <g
                    key={key}
                    className={
                      highlighted ? 'tree-line-group--selected' : undefined
                    }
                  >
                    <path d={path} />
                    {dots.map((dot, dotIndex) => (
                      <circle
                        key={`${key}-dot-${dotIndex}`}
                        cx={dot.x}
                        cy={dot.y}
                        r="3"
                      />
                    ))}
                    {edge.type === 'marriage' &&
                      edge.dateOfMarriage &&
                      dateLabelPosition && (
                        <text
                          className="marriage-date-label"
                          x={dateLabelPosition.x}
                          y={dateLabelPosition.y}
                          textAnchor="middle"
                          aria-hidden="true"
                        >
                          {formatPartialDate(
                            edge.dateOfMarriage,
                            i18n.resolvedLanguage ?? 'en',
                          )}
                        </text>
                      )}
                  </g>
                )
              },
            )}
          </svg>
          {tree.nodes.map((person) => {
            const originalPoint = layout.positions[person.id]
            const point = originalPoint
            const personLevels = selectedId === person.id ? selectedLevels : []
            const personName = isSpacerNode(person)
              ? t('spacer.nodeLabel')
              : getDisplayName(person)
            const row = peopleByLayer.get(person.metaData.layer) ?? []
            const rowIndex = row.indexOf(person.id)
            return (
              <PersonCard
                key={person.id}
                person={person}
                point={point}
                selected={selectedId === person.id}
                width={cardWidth}
                held={heldPersonId === person.id}
                dragging={drag?.personId === person.id}
                dragConnected={drag?.affectedIds.includes(person.id) ?? false}
                isSpacer={isSpacerNode(person)}
                controls={
                  <InlineNodeControls
                    personId={person.id}
                    personName={personName}
                    currentLevel={person.metaData.layer}
                    selectedLevels={personLevels}
                    canMoveLeft={rowIndex > 0}
                    canMoveRight={rowIndex >= 0 && rowIndex < row.length - 1}
                    onInfo={() => {
                      onSelect(person.id)
                      setRelativeForm(null)
                      setWeddingDateChooser(false)
                      setEditingMarriage(null)
                      setMovePopoverOpenForId(null)
                      setFirstName(person.data.firstName)
                      setLastName(person.data.lastName ?? '')
                      setGenderMode(
                        person.data.gender &&
                          person.data.gender !==
                            guessGender(person.data.firstName)
                          ? 'manual'
                          : 'automatic',
                      )
                      setManualGender(person.data.gender)
                      setDateFields({
                        birth: parsePartialDate(person.data.dateOfBirth),
                        death: parsePartialDate(person.data.dateOfDeath),
                      })
                      setShowDeathDate(Boolean(person.data.dateOfDeath))
                      setDateError(null)
                      setFormError('')
                      setFormErrorField(null)
                      setEditAnnounced(false)
                      setEditing(true)
                    }}
                    onDelete={() => {
                      onSelect(person.id)
                      setDeletePreview(getDeletePreview(tree, person.id))
                    }}
                    moveDirection={(direction) =>
                      moveDirection(direction, person.id)
                    }
                    onAddSpacer={(side) => addSpacer(side, person.id)}
                    isSpacer={isSpacerNode(person)}
                    onMoveToggle={(open) => {
                      onSelect(person.id)
                      setMovePopoverOpenForId(open ? person.id : null)
                    }}
                  />
                }
                onSelect={() => {
                  if (suppressCardClick.current) {
                    suppressCardClick.current = false
                    return
                  }
                  setRelativeForm(null)
                  setEditing(false)
                  setShowDeathDate(false)
                  setWeddingDateChooser(false)
                  setEditingMarriage(null)
                  setMovePopoverOpenForId(null)
                  setDeletePreview(null)
                  setFirstName('')
                  setLastName('')
                  setFormError('')
                  setFormErrorField(null)
                  onSelect(person.id)
                }}
                onMoveDirection={(direction) =>
                  moveDirection(direction, person.id)
                }
              />
            )
          })}
          {drag && draggedPerson && (
            <PersonCard
              person={draggedPerson}
              point={{
                x: (drag.pointer.x - viewport.x) / viewport.scale - cardWidth / 2,
                y:
                  (drag.pointer.y - viewport.y) / viewport.scale -
                  LAYOUT_SPACING.cardHeight / 2,
              }}
              selected={false}
              width={cardWidth}
              held={false}
              dragging={false}
              dragConnected={false}
              ghost
              isSpacer={isSpacerNode(draggedPerson)}
              controls={null}
              onSelect={() => {}}
              onMoveDirection={() => {}}
            />
          )}
        </div>
        <div
          className="canvas-controls"
          role="group"
          aria-label={t('canvasControls')}
        >
          <button
            type="button"
            className="icon-pill"
            aria-label={t('zoomIn')}
            onClick={() => zoomBy(1.2)}
          >
            +
          </button>
          <button
            type="button"
            className="icon-pill"
            aria-label={t('zoomOut')}
            onClick={() => zoomBy(1 / 1.2)}
          >
            −
          </button>
          <button
            type="button"
            className="icon-pill icon-pill--fit"
            aria-label={t('fitToScreen')}
            onClick={() => {
              fitToScreen()
              userMovedRef.current = true
            }}
          >
            ↔
          </button>
          <div
            className="canvas-controls__orientation"
            role="group"
            aria-label={t('orientation.label')}
          >
            <button
              type="button"
              aria-label={t('orientation.vertical')}
              aria-pressed={orientation === 'vertical'}
              onClick={() => onChangeOrientation('vertical')}
            >
              {t('orientation.verticalShort')}
            </button>
            <button
              type="button"
              aria-label={t('orientation.horizontal')}
              aria-pressed={orientation === 'horizontal'}
              onClick={() => onChangeOrientation('horizontal')}
            >
              {t('orientation.horizontalShort')}
            </button>
          </div>
        </div>
      </div>

      {selectedPerson &&
        !relativeForm &&
        !editing &&
        !weddingDateChooser &&
        !editingMarriage &&
        !deletePreview &&
        !isMovePopoverOpen &&
        !isSpacerNode(selectedPerson) &&
        !drag && (
          <>
            <NodeActions
              selectedName={selectedName}
              cardLeft={
                viewport.x +
                (layout.positions[selectedPerson.id]?.x ?? 0) * viewport.scale
              }
              cardTop={
                viewport.y +
                (layout.positions[selectedPerson.id]?.y ?? 0) * viewport.scale
              }
              cardWidth={cardWidth * viewport.scale}
              cardHeight={LAYOUT_SPACING.cardHeight * viewport.scale}
              selectedHasTwoParents={selectedHasTwoParents}
              hasPartners={selectedPartnerIds.length > 0}
              onAddRelative={openRelativeForm}
              onWeddingDate={() => setWeddingDateChooser(true)}
            />
            <span className="visually-hidden" aria-live="polite">
              {moveAnnouncement}
            </span>
            <span className="visually-hidden" aria-live="polite">
              {editAnnounced ? t('editNameAnnounce') : ''}
            </span>
          </>
        )}
      {selectedPerson &&
        (relativeForm || editing || weddingDateChooser || editingMarriage) && (
          <aside className="panel detail-panel" aria-label={selectedName}>
            <button
              type="button"
              className="icon-pill detail-panel__close"
              aria-label={t('close')}
              onClick={closeDetail}
            >
              ×
            </button>
            {relativeForm ? (
              <RelativeForm
                relation={relativeForm}
                name={selectedName}
                firstName={firstName}
                lastName={lastName}
                gender={selectedGender}
                genderMode={genderMode}
                dateFields={dateFields}
                dateError={dateError}
                weddingDateFields={weddingDateFields}
                weddingDateError={weddingDateError}
                onWeddingDateField={(field, value) => {
                  setWeddingDateFields((current) => ({
                    ...current,
                    [field]: value,
                  }))
                  setWeddingDateError(null)
                }}
                onWeddingDateBlur={validateWeddingDateField}
                onGender={(gender) => {
                  setGenderMode('manual')
                  setManualGender(gender)
                }}
                onDateField={(group, field, value) => {
                  setDateFields((current) => ({
                    ...current,
                    [group]: { ...current[group], [field]: value },
                  }))
                  setDateError((current) =>
                    current?.group === group || current?.code === 'errorOrder'
                      ? null
                      : current,
                  )
                }}
                onDateBlur={validateDateField}
                error={formError}
                errorField={formErrorField}
                tree={tree}
                questions={connectionQuestions}
                answers={connectionAnswers}
                connectionError={connectionError}
                choiceRef={connectionChoiceRef}
                onAnswers={(answers) => {
                  setConnectionAnswers(answers)
                  setConnectionError(
                    answers.choice === null ? connectionError : false,
                  )
                  setFormError('')
                }}
                firstNameRef={relativeFirstNameRef}
                onFirstName={(value) => {
                  setFirstName(value)
                  setFormError('')
                  setFormErrorField(null)
                }}
                onLastName={(value) => {
                  setLastName(value)
                  setFormError('')
                  setFormErrorField(null)
                }}
                onSubmit={submitRelative}
                onCancel={() => {
                  setRelativeForm(null)
                  setFirstName('')
                  setLastName('')
                  setFormError('')
                  setFormErrorField(null)
                  setConnectionAnswers({ checked: {}, choice: null })
                  setConnectionError(false)
                  setWeddingDateFields(emptyPartialDateParts())
                  setWeddingDateError(null)
                }}
              />
            ) : editing && selectedPerson ? (
              <EditPersonForm
                firstName={firstName}
                lastName={lastName}
                gender={selectedGender}
                genderMode={genderMode}
                dateFields={dateFields}
                showDeathDate={showDeathDate}
                dateError={dateError}
                onGender={(gender) => {
                  setGenderMode('manual')
                  setManualGender(gender)
                }}
                onShowDeathDate={() => setShowDeathDate(true)}
                onDateField={(group, field, value) => {
                  setDateFields((current) => ({
                    ...current,
                    [group]: { ...current[group], [field]: value },
                  }))
                  setDateError((current) =>
                    current?.group === group || current?.code === 'errorOrder'
                      ? null
                      : current,
                  )
                }}
                onDateBlur={validateDateField}
                error={formError}
                errorField={formErrorField}
                firstNameRef={relativeFirstNameRef}
                onFirstName={(value) => {
                  setFirstName(value)
                  setFormError('')
                  setFormErrorField(null)
                }}
                onLastName={(value) => {
                  setLastName(value)
                  setFormError('')
                  setFormErrorField(null)
                }}
                onSubmit={submitEdit}
                onCancel={cancelEdit}
                onDelete={() => setDeletePreview(getDeletePreview(tree, selectedPerson.id))}
                relationSections={[
                  {
                    title: t('partners'),
                    names: selectedPartnerIds
                      .map((id) => tree.nodes.find((person) => person.id === id))
                      .filter((person): person is PersonNode => Boolean(person))
                      .map((person) => getDisplayName(person)),
                    action:
                      selectedPartnerIds.length > 0 ? (
                        <button
                          className="button button--ghost detail-panel__section-action"
                          type="button"
                          onClick={() => {
                            setEditing(false)
                            setWeddingDateChooser(true)
                          }}
                        >
                          {t('weddingDate.manage')}
                        </button>
                      ) : undefined,
                  },
                  {
                    title: t('parents'),
                    names: selectedParentIds
                      .map((id) => tree.nodes.find((person) => person.id === id))
                      .filter((person): person is PersonNode => Boolean(person))
                      .map((person) => getDisplayName(person)),
                  },
                  {
                    title: t('children'),
                    names: selectedChildIds
                      .map((id) => tree.nodes.find((person) => person.id === id))
                      .filter((person): person is PersonNode => Boolean(person))
                      .map((person) => getDisplayName(person)),
                  },
                  {
                    title: t('siblings'),
                    names: selectedSiblingIds
                      .map((id) => tree.nodes.find((person) => person.id === id))
                      .filter((person): person is PersonNode => Boolean(person))
                      .map((person) => getDisplayName(person)),
                  },
                ]}
              />
            ) : weddingDateChooser ? (
              <section className="wedding-date-chooser">
                <h2 className="detail-panel__form-title">
                  {t('weddingDate.manage')}
                </h2>
                <div className="wedding-date-chooser__partners">
                  {selectedPartnerIds.map((partnerId) => {
                    const partner = tree.nodes.find(
                      ({ id }) => id === partnerId,
                    )
                    if (!partner) return null
                    const edge = selectedPartnerEdges.find(
                      (candidate) =>
                        candidate.type === 'marriage' &&
                        ((candidate.from === selectedId &&
                          candidate.to === partnerId) ||
                          (candidate.to === selectedId &&
                            candidate.from === partnerId)),
                    )
                    const dateLabel =
                      edge?.type === 'marriage' && edge.dateOfMarriage
                        ? formatPartialDate(
                            edge.dateOfMarriage,
                            i18n.resolvedLanguage ?? 'en',
                          )
                        : t('weddingDate.notSet')
                    return (
                      <button
                        ref={
                          selectedPartnerIds[0] === partnerId
                            ? weddingDateChooserRef
                            : undefined
                        }
                        className="button button--ghost"
                        key={partnerId}
                        type="button"
                        onClick={() => openWeddingDateEditor(partnerId)}
                      >
                        {t('weddingDate.editWith', {
                          name: getDisplayName(partner),
                          date: dateLabel,
                        })}
                      </button>
                    )
                  })}
                </div>
              </section>
            ) : editingMarriage ? (
              <WeddingDateForm
                partnerName={
                  editingPartner ? getDisplayName(editingPartner) : ''
                }
                dateFields={weddingDateFields}
                dateError={weddingDateError}
                onDateField={(field, value) => {
                  setWeddingDateFields((current) => ({
                    ...current,
                    [field]: value,
                  }))
                  setWeddingDateError(null)
                }}
                dateInputRef={weddingDateDayRef}
                onDateBlur={validateWeddingDateField}
                onSubmit={submitWeddingDate}
                onCancel={() => {
                  setEditingMarriage(null)
                  setWeddingDateError(null)
                  if (selectedId) {
                    window.requestAnimationFrame(() =>
                      focusPersonControl(selectedId, 'identity'),
                    )
                  }
                }}
              />
            ) : null}
          </aside>
        )}
      {selectedPerson && deletePreview && (
        <DeletePersonDialog
          name={selectedName}
          preview={deletePreview}
          isOnlyPerson={tree.nodes.length === 1}
          onConfirm={() => {
            onDeletePerson(selectedPerson.id)
            setDeletePreview(null)
          }}
          onCancel={() => {
            setDeletePreview(null)
            window.requestAnimationFrame(() =>
              focusPersonControl(
                selectedPerson.id,
                isSpacerNode(selectedPerson) ? 'identity' : 'info',
              ),
            )
          }}
        />
      )}
    </div>
  )
}

function focusPersonControl(
  personId: string,
  control: 'identity' | 'info' | 'move',
) {
  const className = {
    identity: 'person-card__identity',
    info: 'person-card__control--info',
    move: 'person-card__control--move',
  }[control]
  document
    .getElementById(`person-${personId}`)
    ?.querySelector<HTMLButtonElement>(`.${className}`)
    ?.focus()
}

function PersonCard({
  person,
  point,
  selected,
  width,
  held,
  dragging,
  dragConnected,
  ghost = false,
  isSpacer = false,
  controls,
  onSelect,
  onMoveDirection,
}: {
  person: PersonNode
  point: Point | undefined
  selected: boolean
  width: number
  held: boolean
  dragging: boolean
  dragConnected: boolean
  ghost?: boolean
  isSpacer?: boolean
  controls: React.ReactNode
  onSelect: () => void
  onMoveDirection: (
    direction: 'up' | 'down' | 'left' | 'right',
    personId?: string,
  ) => void
}) {
  const { t } = useTranslation()
  const name = isSpacer ? t('spacer.nodeLabel') : getDisplayName(person)
  const cardName = [person.data.firstName, person.data.lastName]
    .filter(Boolean)
    .join('\n')
  const datesLine = formatDateYears(
    person.data.dateOfBirth,
    person.data.dateOfDeath,
    (year) => t('person.dates.born', { year }),
    (year) => t('person.dates.died', { year }),
    (from, to) => t('person.dates.range', { from, to }),
  )
  const initials =
    `${person.data.firstName.charAt(0)}${(person.data.lastName ?? '').charAt(0)}`.toLocaleUpperCase()
  if (!point) return null
  return (
    <div
      id={`person-${person.id}`}
      className={`person-card${selected ? ' person-card--selected' : ''}${held ? ' person-card--held' : ''}${dragging ? ' person-card--dragging' : ''}${dragConnected ? ' person-card--drag-connected' : ''}${ghost ? ' person-card--drag-ghost' : ''}${isSpacer ? ' person-card--spacer' : ''}`}
      style={{ left: point.x, top: point.y, width }}
      role="group"
      aria-label={ghost ? undefined : name}
      aria-hidden={ghost || undefined}
      onClick={ghost ? undefined : onSelect}
    >
      <button
        type="button"
        className="person-card__identity"
        aria-label={ghost ? undefined : name}
        aria-pressed={ghost ? undefined : selected}
        tabIndex={ghost ? -1 : undefined}
        onKeyDown={(event) => {
          if (ghost) return
          if (!event.altKey) return
          const direction = {
            ArrowUp: 'up',
            ArrowDown: 'down',
            ArrowLeft: 'left',
            ArrowRight: 'right',
          }[event.key]
          if (!direction) return
          event.preventDefault()
          onMoveDirection(
            direction as 'up' | 'down' | 'left' | 'right',
            person.id,
          )
        }}
      >
        {isSpacer ? (
          <span className="person-card__spacer-fill" aria-hidden="true" />
        ) : (
          <>
            <span className="person-card__avatar" aria-hidden="true">
              {initials}
            </span>
            <span className="person-card__copy">
              <span className="person-card__name" title={name}>
                {cardName}
              </span>
              {datesLine && (
                <span className="person-card__dates" title={datesLine}>
                  {datesLine}
                </span>
              )}
            </span>
          </>
        )}
      </button>
      {!ghost && controls}
    </div>
  )
}

function emptyPersonDateFields(): PersonDateFields {
  return {
    birth: { day: '', month: '', year: '' },
    death: { day: '', month: '', year: '' },
  }
}

function emptyPartialDateParts(): PartialDateParts {
  return { day: '', month: '', year: '' }
}

interface PersonFieldsProps {
  firstName: string
  lastName: string
  gender: Gender | undefined
  genderMode: 'automatic' | 'manual'
  dateFields: PersonDateFields
  showDeathDate?: boolean
  dateError: DateError | null
  error: string
  errorField: 'firstName' | 'lastName' | null
  firstNameRef: React.RefObject<HTMLInputElement | null>
  onFirstName: (value: string) => void
  onLastName: (value: string) => void
  onGender: (gender: Gender) => void
  onShowDeathDate?: () => void
  onDateField: (
    group: 'birth' | 'death',
    field: keyof PartialDateParts,
    value: string,
  ) => void
  onDateBlur: (group: 'birth' | 'death') => void
}

function WeddingDateFieldset({
  dateFields,
  dateError,
  dayInputRef,
  onDateField,
  onDateBlur,
}: {
  dateFields: PartialDateParts
  dateError: DateValidationError | null
  dayInputRef?: React.RefObject<HTMLInputElement | null>
  onDateField: (field: keyof PartialDateParts, value: string) => void
  onDateBlur: () => void
}) {
  const { t } = useTranslation()
  const dateParts = [
    { key: 'day', label: t('person.date.day'), maxLength: 2 },
    { key: 'month', label: t('person.date.month'), maxLength: 2 },
    { key: 'year', label: t('person.date.year'), maxLength: 4 },
  ] as const
  const errorId = 'wedding-date-error'
  return (
    <fieldset className="person-date">
      <legend>{t('weddingDate.label')}</legend>
      <div className="person-date__inputs">
        {dateParts.map(({ key, label, maxLength }) => {
          const id = `wedding-date-${key}`
          return (
            <div
              className={`person-date__field person-date__field--${key}`}
              key={key}
            >
              <label htmlFor={id}>{label}</label>
              <input
                id={id}
                ref={key === 'day' ? dayInputRef : undefined}
                inputMode="numeric"
                maxLength={maxLength}
                value={dateFields[key]}
                aria-invalid={Boolean(dateError)}
                aria-describedby={dateError ? errorId : undefined}
                onBlur={onDateBlur}
                onChange={(event) => onDateField(key, event.target.value)}
              />
            </div>
          )
        })}
      </div>
      {dateError ? (
        <p className="field__error" id={errorId} role="alert">
          {t(`person.date.${dateError}`)}
        </p>
      ) : (
        <p className="person-field__hint">{t('person.date.hint')}</p>
      )}
    </fieldset>
  )
}

function WeddingDateForm({
  partnerName,
  dateFields,
  dateError,
  dateInputRef,
  onDateField,
  onDateBlur,
  onSubmit,
  onCancel,
}: {
  partnerName: string
  dateFields: PartialDateParts
  dateError: DateValidationError | null
  dateInputRef: React.RefObject<HTMLInputElement | null>
  onDateField: (field: keyof PartialDateParts, value: string) => void
  onDateBlur: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <h2 className="detail-panel__form-title">
        {t('weddingDate.title', { name: partnerName })}
      </h2>
      <form className="relative-form" onSubmit={onSubmit} noValidate>
        <WeddingDateFieldset
          dateFields={dateFields}
          dateError={dateError}
          dayInputRef={dateInputRef}
          onDateField={onDateField}
          onDateBlur={onDateBlur}
        />
        <div className="form-actions">
          <button className="button button--primary" type="submit">
            {t('save')}
          </button>
          <button
            className="button button--ghost"
            type="button"
            onClick={onCancel}
          >
            {t('cancel')}
          </button>
        </div>
      </form>
    </>
  )
}

function PersonFields({
  firstName,
  lastName,
  gender,
  genderMode,
  dateFields,
  showDeathDate = true,
  dateError,
  error,
  errorField,
  firstNameRef,
  onFirstName,
  onLastName,
  onGender,
  onShowDeathDate,
  onDateField,
  onDateBlur,
}: PersonFieldsProps) {
  const { t } = useTranslation()
  const dateGroups = showDeathDate
    ? ([
        { key: 'birth', label: t('person.birth.label') },
        { key: 'death', label: t('person.death.label') },
      ] as const)
    : ([{ key: 'birth', label: t('person.birth.label') }] as const)
  const dateParts = [
    { key: 'day', label: t('person.date.day'), maxLength: 2 },
    { key: 'month', label: t('person.date.month'), maxLength: 2 },
    { key: 'year', label: t('person.date.year'), maxLength: 4 },
  ] as const
  return (
    <>
      <div className="field">
        <label htmlFor="person-first-name">{t('firstName')}</label>
        <input
          id="person-first-name"
          ref={firstNameRef}
          autoComplete="given-name"
          maxLength={101}
          value={firstName}
          aria-invalid={errorField === 'firstName'}
          aria-describedby={
            errorField === 'firstName' ? 'person-first-name-error' : undefined
          }
          onChange={(event) => onFirstName(event.target.value)}
        />
        {error && errorField === 'firstName' && (
          <span
            className="field__error"
            id="person-first-name-error"
            role="alert"
          >
            {error === 'required'
              ? t('firstNameRequired')
              : t('nameTooLong', { max: 100 })}
          </span>
        )}
      </div>
      <div className="field">
        <label htmlFor="person-last-name">{t('lastName')}</label>
        <input
          id="person-last-name"
          autoComplete="family-name"
          maxLength={101}
          value={lastName}
          aria-invalid={errorField === 'lastName'}
          aria-describedby={
            errorField === 'lastName' ? 'person-last-name-error' : undefined
          }
          onChange={(event) => onLastName(event.target.value)}
        />
        {error && errorField === 'lastName' && (
          <span
            className="field__error"
            id="person-last-name-error"
            role="alert"
          >
            {t('nameTooLong', { max: 100 })}
          </span>
        )}
      </div>
      <fieldset className="person-gender">
        <legend>{t('person.gender.label')}</legend>
        <div className="person-gender__options">
          {(['female', 'male'] as const).map((value) => (
            <label className="person-gender__option" key={value}>
              <input
                type="radio"
                name="person-gender"
                value={value}
                checked={gender === value}
                onChange={() => onGender(value)}
              />
              {t(`person.gender.${value}`)}
            </label>
          ))}
        </div>
        {genderMode === 'automatic' && gender && (
          <p className="person-field__hint">{t('person.gender.auto')}</p>
        )}
      </fieldset>
      {dateGroups.map(({ key, label }) => {
        const errorForGroup =
          dateError?.group === key ? dateError.code : undefined
        const errorId = `person-date-${key}-error`
        return (
          <fieldset className="person-date" key={key}>
            <legend>{label}</legend>
            <div className="person-date__inputs">
              {dateParts.map(({ key: part, label: partLabel, maxLength }) => {
                const id = `person-date-${key}-${part}`
                return (
                  <div
                    className={`person-date__field person-date__field--${part}`}
                    key={part}
                  >
                    <label htmlFor={id}>{partLabel}</label>
                    <input
                      id={id}
                      inputMode="numeric"
                      maxLength={maxLength}
                      value={dateFields[key][part]}
                      aria-invalid={Boolean(errorForGroup)}
                      aria-describedby={errorForGroup ? errorId : undefined}
                      onBlur={() => onDateBlur(key)}
                      onChange={(event) =>
                        onDateField(key, part, event.target.value)
                      }
                    />
                  </div>
                )
              })}
            </div>
            {errorForGroup ? (
              <p className="field__error" id={errorId} role="alert">
                {t(`person.date.${errorForGroup}`)}
              </p>
            ) : (
              <p className="person-field__hint">{t('person.date.hint')}</p>
            )}
          </fieldset>
        )
      })}
      {!showDeathDate && onShowDeathDate && (
        <button
          className="button button--ghost person-date__reveal-death"
          type="button"
          onClick={onShowDeathDate}
        >
          {t('person.death.add')}
        </button>
      )}
    </>
  )
}

function EditPersonForm({
  onSubmit,
  onCancel,
  onDelete,
  relationSections,
  ...fields
}: PersonFieldsProps & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCancel: () => void
  onDelete: () => void
  relationSections: Array<{ title: string; names: string[]; action?: React.ReactNode }>
}) {
  const { t } = useTranslation()
  return (
    <>
      <h2 className="detail-panel__form-title">{t('editPersonTitle')}</h2>
      <form className="relative-form" onSubmit={onSubmit} noValidate>
        <PersonFields {...fields} />
        <div className="relations">
          {relationSections.map((section) => (
            <div className="relations__group" key={section.title}>
              <h3>{section.title}</h3>
              {section.names.length > 0 ? (
                <ul>
                  {section.names.map((name, index) => (
                    <li key={`${section.title}-${name}-${index}`}>{name}</li>
                  ))}
                </ul>
              ) : (
                <p className="relative-action-hint">{t('relation.none')}</p>
              )}
              {section.action}
            </div>
          ))}
        </div>
        <div className="form-actions">
          <button className="button button--primary" type="submit">
            {t('save')}
          </button>
          <button
            className="button button--ghost"
            type="button"
            onClick={onCancel}
          >
            {t('cancel')}
          </button>
          <button
            className="button button--ghost detail-panel__delete-button"
            type="button"
            onClick={onDelete}
          >
            {t('nodeActions.delete')}
          </button>
        </div>
        {fields.error && fields.errorField === null && (
          <p className="field__error" role="alert">
            {t('editSaveError')}
          </p>
        )}
      </form>
    </>
  )
}

function RelativeForm({
  relation,
  name,
  firstName,
  lastName,
  gender,
  genderMode,
  dateFields,
  dateError,
  weddingDateFields,
  weddingDateError,
  error,
  errorField,
  tree,
  questions,
  answers,
  connectionError,
  choiceRef,
  onAnswers,
  firstNameRef,
  onFirstName,
  onLastName,
  onGender,
  onDateField,
  onDateBlur,
  onWeddingDateField,
  onWeddingDateBlur,
  onSubmit,
  onCancel,
}: {
  relation: RelativeKind
  name: string
  firstName: string
  lastName: string
  gender: Gender | undefined
  genderMode: 'automatic' | 'manual'
  dateFields: PersonDateFields
  dateError: DateError | null
  weddingDateFields: PartialDateParts
  weddingDateError: DateValidationError | null
  error: string
  errorField: 'firstName' | 'lastName' | null
  tree: FamilyTree
  questions: ConnectionQuestionGroup[]
  answers: ConnectionAnswers
  connectionError: boolean
  choiceRef: React.RefObject<HTMLInputElement | null>
  onAnswers: (answers: ConnectionAnswers) => void
  firstNameRef: React.RefObject<HTMLInputElement | null>
  onFirstName: (value: string) => void
  onLastName: (value: string) => void
  onGender: (gender: Gender) => void
  onDateField: PersonFieldsProps['onDateField']
  onDateBlur: PersonFieldsProps['onDateBlur']
  onWeddingDateField: (field: keyof PartialDateParts, value: string) => void
  onWeddingDateBlur: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const relationTranslation: Record<RelativeKind, string> = {
    parent: t('parentRelation'),
    child: t('childRelation'),
    sibling: t('siblingRelation'),
    partner: t('partnerRelation'),
  }
  return (
    <>
      <h2 className="detail-panel__form-title">
        {t('addTo', { relation: relationTranslation[relation], name })}
      </h2>
      <form className="relative-form" onSubmit={onSubmit} noValidate>
        <PersonFields
          firstName={firstName}
          lastName={lastName}
          gender={gender}
          genderMode={genderMode}
          dateFields={dateFields}
          dateError={dateError}
          error={error}
          errorField={errorField}
          firstNameRef={firstNameRef}
          onFirstName={onFirstName}
          onLastName={onLastName}
          onGender={onGender}
          onDateField={onDateField}
          onDateBlur={onDateBlur}
        />
        {relation === 'partner' && (
          <WeddingDateFieldset
            dateFields={weddingDateFields}
            dateError={weddingDateError}
            onDateField={onWeddingDateField}
            onDateBlur={onWeddingDateBlur}
          />
        )}
        <ConnectionQuestions
          groups={questions}
          tree={tree}
          targetName={name}
          answers={answers}
          error={connectionError}
          choiceRef={choiceRef}
          onAnswers={onAnswers}
        />
        {error && errorField === null && (
          <p className="field__error" role="alert">
            {error === 'tooManyParents'
              ? t('connectTooManyParents')
              : t('connectSaveError')}
          </p>
        )}
        <div className="form-actions">
          <button className="button button--primary" type="submit">
            {t('save')}
          </button>
          <button
            className="button button--ghost"
            type="button"
            onClick={onCancel}
          >
            {t('cancel')}
          </button>
        </div>
      </form>
    </>
  )
}

function ConnectionQuestions({
  groups,
  tree,
  targetName,
  answers,
  error,
  choiceRef,
  onAnswers,
}: {
  groups: ConnectionQuestionGroup[]
  tree: FamilyTree
  targetName: string
  answers: ConnectionAnswers
  error: boolean
  choiceRef: React.RefObject<HTMLInputElement | null>
  onAnswers: (answers: ConnectionAnswers) => void
}) {
  const { t } = useTranslation()
  if (!groups.length) return null

  const getName = (personId: string) => {
    const person = tree.nodes.find((node) => node.id === personId)
    return person ? getDisplayName(person) : ''
  }
  const coupleParentId = groups.find((group) => group.id === 'parentCouple')
    ?.items[0]?.personId
  const legends: Record<ConnectionQuestionGroup['id'], string> = {
    partnerChildren: t('connectPartnerLegend', { name: targetName }),
    childOtherParent: t('connectChildLegend'),
    childSiblings: t('connectChildSiblingsLegend', { name: targetName }),
    siblingParents: t('connectSiblingParentsLegend', { name: targetName }),
    siblingSiblings: t('connectSiblingsLegend', { name: targetName }),
    parentSiblings: t('connectSiblingsLegend', { name: targetName }),
    parentCouple: t('connectParentCoupleLegend', {
      parent: coupleParentId ? getName(coupleParentId) : '',
    }),
  }
  const getItemLabel = (group: ConnectionQuestionGroup, personId: string) => {
    const personName = getName(personId)
    switch (group.id) {
      case 'partnerChildren':
        return t('connectPartnerItem', { child: personName })
      case 'childOtherParent':
      case 'siblingParents':
        return t('connectAlsoChildOf', { parent: personName })
      case 'childSiblings':
      case 'siblingSiblings':
        return t('connectAlsoSiblingOf', { name: personName })
      case 'parentSiblings':
        return t('connectParentSiblingItem', { name: personName })
      case 'parentCouple':
        return t('connectParentCouple', { parent: personName })
    }
  }

  return (
    <div className="connection-questions">
      {groups.map((group) => {
        const enabledItems = group.items.filter((item) => !item.disabledReason)
        const selectAllAvailable =
          group.kind === 'checkboxes' && enabledItems.length >= 4
        const allSelected =
          selectAllAvailable &&
          enabledItems.every(
            (item) => answers.checked[`${group.id}:${item.personId}`],
          )
        return (
          <fieldset
            className="connection-group"
            key={group.id}
            aria-describedby={
              error && group.kind === 'choice'
                ? `connection-${group.id}-error`
                : undefined
            }
          >
            <legend>{legends[group.id]}</legend>
            {selectAllAvailable && (
              <button
                className="button button--ghost connection-select-all"
                type="button"
                onClick={() => {
                  const checked = { ...answers.checked }
                  for (const item of enabledItems) {
                    checked[`${group.id}:${item.personId}`] = !allSelected
                  }
                  onAnswers({ ...answers, checked })
                }}
              >
                {allSelected ? t('connectClearAll') : t('connectSelectAll')}
              </button>
            )}
            <div className="connection-items">
              {group.items.map((item, index) => {
                const personName = getName(item.personId)
                const controlId = `connection-${group.id}-${index}`
                const disabledId = `${controlId}-disabled`
                const label = getItemLabel(group, item.personId)
                return (
                  <label
                    className={`connection-item${item.disabledReason ? ' connection-item--disabled' : ''}`}
                    htmlFor={controlId}
                    key={`${group.id}:${item.personId}`}
                  >
                    {group.kind === 'choice' ? (
                      <input
                        ref={index === 0 ? choiceRef : undefined}
                        id={controlId}
                        type="radio"
                        name="other-parent-choice"
                        value={item.personId}
                        checked={answers.choice === item.personId}
                        disabled={Boolean(item.disabledReason)}
                        aria-describedby={
                          item.disabledReason ? disabledId : undefined
                        }
                        aria-invalid={error}
                        onChange={() => {
                          onAnswers({ ...answers, choice: item.personId })
                        }}
                      />
                    ) : (
                      <input
                        id={controlId}
                        type="checkbox"
                        checked={
                          answers.checked[`${group.id}:${item.personId}`] ??
                          item.defaultChecked
                        }
                        disabled={Boolean(item.disabledReason)}
                        aria-describedby={
                          item.disabledReason ? disabledId : undefined
                        }
                        onChange={(event) => {
                          onAnswers({
                            ...answers,
                            checked: {
                              ...answers.checked,
                              [`${group.id}:${item.personId}`]:
                                event.target.checked,
                            },
                          })
                        }}
                      />
                    )}
                    <span className="connection-item__copy">
                      <span>
                        {group.kind === 'choice' ? personName : label}
                      </span>
                      {item.disabledReason && (
                        <span className="connection-item__note" id={disabledId}>
                          {t('connectDisabledTwoParents')}
                        </span>
                      )}
                    </span>
                  </label>
                )
              })}
              {group.kind === 'choice' && (
                <label
                  className="connection-item"
                  htmlFor="connection-no-parent"
                >
                  <input
                    id="connection-no-parent"
                    type="radio"
                    name="other-parent-choice"
                    value="__none__"
                    checked={answers.choice === '__none__'}
                    aria-invalid={error}
                    onChange={() =>
                      onAnswers({ ...answers, choice: '__none__' })
                    }
                  />
                  <span>{t('connectChildNone')}</span>
                </label>
              )}
            </div>
            {error && group.kind === 'choice' && (
              <p
                className="field__error"
                id={`connection-${group.id}-error`}
                role="alert"
              >
                {t('connectChildError')}
              </p>
            )}
          </fieldset>
        )
      })}
    </div>
  )
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

function clamp(value: number) {
  return Math.max(minZoom, Math.min(maxZoom, value))
}
