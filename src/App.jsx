import { useEffect, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'test-web-app.kitchen-planner'
const DEFAULT_UNIT = 'items'
const RECEIPT_UNIT_PATTERN =
  /(kg|g|gram|grams|l|lt|ltr|litre|litres|ml|pack|packs|bottle|bottles|tin|tins|loaf|loaves|tray|trays)/i
const RECEIPT_NOISE_PATTERNS = [
  /^total\b/i,
  /^sub\s*total\b/i,
  /^vat\b/i,
  /^tax\b/i,
  /^change\b/i,
  /^payment\b/i,
  /^balance\b/i,
  /^cash\b/i,
  /^card\b/i,
  /^receipt\b/i,
  /^thank\s+you\b/i,
  /^date\b/i,
  /^time\b/i,
  /^store\b/i,
  /^tel\b/i,
  /^operator\b/i,
  /^auth\b/i,
  /^ref\b/i,
  /^aid\b/i,
  /^approved\b/i,
  /^savings?\b/i,
  /^discount\b/i,
  /^item\s+count\b/i,
  /^transaction\b/i,
  /^invoice\b/i,
  /^order\b/i,
]
const UNIT_ALIASES = {
  bottle: 'bottles',
  bottles: 'bottles',
  ea: DEFAULT_UNIT,
  each: DEFAULT_UNIT,
  g: 'g',
  gram: 'g',
  grams: 'g',
  items: DEFAULT_UNIT,
  item: DEFAULT_UNIT,
  kg: 'kg',
  l: 'l',
  litre: 'l',
  litres: 'l',
  loaf: 'loaves',
  loaves: 'loaves',
  lt: 'l',
  ltr: 'l',
  ml: 'ml',
  pack: 'packs',
  packs: 'packs',
  pcs: DEFAULT_UNIT,
  pc: DEFAULT_UNIT,
  tin: 'tins',
  tins: 'tins',
  tray: 'trays',
  trays: 'trays',
}

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random()}`
}

function createEmptyState() {
  return {
    weekStartedAt: new Date().toISOString(),
    groceries: [],
    templates: [],
    mealLog: [],
  }
}

function createEmptyImportState() {
  return {
    error: '',
    fileName: '',
    progressLabel: '',
    progressValue: 0,
    rawText: '',
    source: '',
    status: 'idle',
    suggestions: [],
  }
}

function cleanText(value) {
  return value.trim().replace(/\s+/g, ' ')
}

function normalizeText(value) {
  return cleanText(value).toLowerCase()
}

function normalizeUnit(value) {
  const unit = cleanText(value).toLowerCase()

  return UNIT_ALIASES[unit] ?? (unit || DEFAULT_UNIT)
}

function sortByName(items) {
  return [...items].sort((first, second) => first.name.localeCompare(second.name))
}

function formatQuantity(value) {
  const roundedValue = Math.round(value * 100) / 100

  return Number.isInteger(roundedValue)
    ? `${roundedValue}`
    : `${roundedValue}`.replace(/0+$/, '').replace(/\.$/, '')
}

function formatDate(value) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(value))
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}

function loadAppState() {
  if (typeof window === 'undefined') {
    return createEmptyState()
  }

  try {
    const storedValue = window.localStorage.getItem(STORAGE_KEY)

    if (!storedValue) {
      return createEmptyState()
    }

    const parsedValue = JSON.parse(storedValue)

    return {
      weekStartedAt:
        typeof parsedValue.weekStartedAt === 'string'
          ? parsedValue.weekStartedAt
          : new Date().toISOString(),
      groceries: Array.isArray(parsedValue.groceries) ? parsedValue.groceries : [],
      templates: Array.isArray(parsedValue.templates) ? parsedValue.templates : [],
      mealLog: Array.isArray(parsedValue.mealLog) ? parsedValue.mealLog : [],
    }
  } catch {
    return createEmptyState()
  }
}

function createIngredientDraft() {
  return {
    id: createId(),
    name: '',
    quantity: '',
    unit: DEFAULT_UNIT,
  }
}

function parseNumber(value) {
  return Number.parseFloat(`${value}`.replace(',', '.'))
}

function humanizeReceiptName(value) {
  const cleanedValue = cleanText(value.replace(/[^A-Za-z0-9\s&'/-]/g, ' '))

  if (!cleanedValue) {
    return ''
  }

  if (cleanedValue === cleanedValue.toUpperCase()) {
    return cleanedValue
      .toLowerCase()
      .replace(/\b\w/g, (character) => character.toUpperCase())
  }

  return cleanedValue
}

function stripTrailingPrice(value) {
  return cleanText(
    value
      .replace(/\s+(?:GBP|EUR|USD)$/i, '')
      .replace(/\s+(?:£|\$|€)?-?\d+[.,]\d{2}[a-z]?$/i, '')
      .replace(/\s+[A-Z]$/i, ''),
  )
}

function looksLikeReceiptNoise(value) {
  if (value.length < 3) {
    return true
  }

  if (!/[A-Za-z]/.test(value)) {
    return true
  }

  if (/^[\d\s.,:/#*()%+-]+$/.test(value)) {
    return true
  }

  return RECEIPT_NOISE_PATTERNS.some((pattern) => pattern.test(value))
}

function parseReceiptLine(value) {
  let workingValue = stripTrailingPrice(cleanText(value))

  if (!workingValue || looksLikeReceiptNoise(workingValue)) {
    return null
  }

  let quantity = 1
  let unit = DEFAULT_UNIT
  let name = workingValue

  const leadingMultiplierMatch = workingValue.match(/^([0-9]+(?:[.,][0-9]+)?)\s*[xX]\s*(.+)$/)
  const trailingMultiplierMatch = workingValue.match(/^(.+?)\s+([0-9]+(?:[.,][0-9]+)?)\s*[xX]$/)
  const leadingMeasuredMatch = workingValue.match(
    new RegExp(`^([0-9]+(?:[.,][0-9]+)?)\\s*${RECEIPT_UNIT_PATTERN.source}\\s+(.+)$`, 'i'),
  )
  const trailingMeasuredMatch = workingValue.match(
    new RegExp(`^(.+?)\\s+([0-9]+(?:[.,][0-9]+)?)\\s*${RECEIPT_UNIT_PATTERN.source}$`, 'i'),
  )

  if (leadingMultiplierMatch) {
    quantity = parseNumber(leadingMultiplierMatch[1])
    name = leadingMultiplierMatch[2]
  } else if (trailingMultiplierMatch) {
    quantity = parseNumber(trailingMultiplierMatch[2])
    name = trailingMultiplierMatch[1]
  } else if (leadingMeasuredMatch) {
    quantity = parseNumber(leadingMeasuredMatch[1])
    unit = normalizeUnit(leadingMeasuredMatch[2])
    name = leadingMeasuredMatch[3]
  } else if (trailingMeasuredMatch) {
    quantity = parseNumber(trailingMeasuredMatch[2])
    unit = normalizeUnit(trailingMeasuredMatch[3])
    name = trailingMeasuredMatch[1]
  }

  const humanizedName = humanizeReceiptName(name)

  if (!humanizedName || !Number.isFinite(quantity) || quantity <= 0) {
    return null
  }

  return {
    id: createId(),
    name: humanizedName,
    quantity,
    unit: normalizeUnit(unit),
  }
}

function createReceiptSuggestions(rawText) {
  const mergedItems = new Map()
  const lines = rawText.split(/\r?\n/).map(cleanText).filter(Boolean)

  for (const line of lines) {
    const parsedItem = parseReceiptLine(line)

    if (!parsedItem) {
      continue
    }

    const key = `${normalizeText(parsedItem.name)}::${normalizeUnit(parsedItem.unit)}`
    const existingItem = mergedItems.get(key)

    if (!existingItem) {
      mergedItems.set(key, parsedItem)
      continue
    }

    mergedItems.set(key, {
      ...existingItem,
      quantity: existingItem.quantity + parsedItem.quantity,
    })
  }

  return sortByName([...mergedItems.values()])
}

async function extractTextFromPdf(file) {
  const [{ getDocument, GlobalWorkerOptions }, pdfWorkerModule] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.mjs?url'),
  ])

  GlobalWorkerOptions.workerSrc = pdfWorkerModule.default

  const pdfData = new Uint8Array(await file.arrayBuffer())
  const pdfDocument = await getDocument({ data: pdfData }).promise
  const lines = []

  for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
    const page = await pdfDocument.getPage(pageNumber)
    const textContent = await page.getTextContent()
    const rows = new Map()

    for (const item of textContent.items) {
      if (!item.str || !cleanText(item.str)) {
        continue
      }

      const yPosition = Math.round(item.transform[5])
      const currentRow = rows.get(yPosition) ?? []

      currentRow.push({
        text: item.str,
        xPosition: item.transform[4],
      })
      rows.set(yPosition, currentRow)
    }

    const pageLines = [...rows.entries()]
      .sort((first, second) => second[0] - first[0])
      .map(([, items]) =>
        cleanText(
          items
            .sort((first, second) => first.xPosition - second.xPosition)
            .map((item) => item.text)
            .join(' '),
        ),
      )
      .filter(Boolean)

    lines.push(...pageLines)
  }

  return lines.join('\n')
}

async function normalizeImageForOcr(file) {
  const imageUrl = URL.createObjectURL(file)

  try {
    const image = await new Promise((resolve, reject) => {
      const nextImage = new Image()

      nextImage.onload = () => resolve(nextImage)
      nextImage.onerror = () => {
        reject(new Error('The uploaded image could not be opened in the browser.'))
      }
      nextImage.src = imageUrl
    })
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')

    if (!context) {
      throw new Error('The browser could not prepare the receipt image for OCR.')
    }

    canvas.width = image.naturalWidth || image.width
    canvas.height = image.naturalHeight || image.height
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('The receipt image could not be converted for OCR.'))

            return
          }

          resolve(blob)
        },
        'image/png',
        1,
      )
    })
  } finally {
    URL.revokeObjectURL(imageUrl)
  }
}

async function extractTextFromImage(file, onProgress) {
  const { default: Tesseract } = await import('tesseract.js')
  const normalizedImage = await normalizeImageForOcr(file)
  const worker = await Tesseract.createWorker('eng', undefined, {
    logger: (message) => {
      onProgress({
        progressLabel: cleanText(message.status.replace(/_/g, ' ')),
        progressValue: Math.round((message.progress ?? 0) * 100),
      })
    },
  })

  try {
    const result = await worker.recognize(normalizedImage)

    return result.data.text ?? ''
  } finally {
    await worker.terminate()
  }
}

function mergePurchasedGrocery(groceries, draft) {
  const name = cleanText(draft.name)
  const normalizedName = normalizeText(draft.name)
  const unit = normalizeUnit(draft.unit)
  const quantity = parseNumber(draft.quantity)
  const existingItem = groceries.find(
    (item) => item.normalizedName === normalizedName && item.unit === unit,
  )

  if (!existingItem) {
    return sortByName([
      ...groceries,
      {
        id: createId(),
        name,
        normalizedName,
        unit,
        purchasedQuantity: quantity,
        currentQuantity: quantity,
      },
    ])
  }

  return sortByName(
    groceries.map((item) =>
      item.id === existingItem.id
        ? {
            ...item,
            purchasedQuantity: item.purchasedQuantity + quantity,
            currentQuantity: item.currentQuantity + quantity,
          }
        : item,
    ),
  )
}

function applyIngredientUsage(groceries, ingredient) {
  const normalizedName = normalizeText(ingredient.name)
  const unit = normalizeUnit(ingredient.unit)
  const quantity = parseNumber(ingredient.quantity)
  const existingItem = groceries.find(
    (item) => item.normalizedName === normalizedName && item.unit === unit,
  )

  if (!existingItem) {
    return sortByName([
      ...groceries,
      {
        id: createId(),
        name: cleanText(ingredient.name),
        normalizedName,
        unit,
        purchasedQuantity: 0,
        currentQuantity: -quantity,
      },
    ])
  }

  return sortByName(
    groceries.map((item) =>
      item.id === existingItem.id
        ? {
            ...item,
            currentQuantity: item.currentQuantity - quantity,
          }
        : item,
    ),
  )
}

function restoreIngredientUsage(groceries, ingredient) {
  const normalizedName = normalizeText(ingredient.name)
  const unit = normalizeUnit(ingredient.unit)
  const quantity = parseNumber(ingredient.quantity)
  const existingItem = groceries.find(
    (item) => item.normalizedName === normalizedName && item.unit === unit,
  )

  if (!existingItem) {
    return sortByName([
      ...groceries,
      {
        id: createId(),
        name: cleanText(ingredient.name),
        normalizedName,
        unit,
        purchasedQuantity: 0,
        currentQuantity: quantity,
      },
    ])
  }

  return sortByName(
    groceries.map((item) =>
      item.id === existingItem.id
        ? {
            ...item,
            currentQuantity: item.currentQuantity + quantity,
          }
        : item,
    ),
  )
}

function getReceiptSource(file) {
  const normalizedName = file.name.toLowerCase()

  if (file.type === 'application/pdf' || normalizedName.endsWith('.pdf')) {
    return 'pdf'
  }

  if (file.type.startsWith('image/')) {
    return 'image'
  }

  return 'unsupported'
}

function getReceiptImportErrorMessage(error) {
  if (error instanceof Error && error.message) {
    if (/parse/i.test(error.message)) {
      return 'The receipt image format could not be parsed for OCR. Try a screenshot, a clearer photo, or the PDF e-bill.'
    }

    return error.message
  }

  return 'The receipt could not be processed. Try a clearer photo or a PDF e-bill.'
}

function App() {
  const [appState, setAppState] = useState(loadAppState)
  const [groceryDraft, setGroceryDraft] = useState({
    name: '',
    quantity: '',
    unit: DEFAULT_UNIT,
  })
  const [templateName, setTemplateName] = useState('')
  const [ingredientDrafts, setIngredientDrafts] = useState([createIngredientDraft()])
  const [mealDraft, setMealDraft] = useState({
    templateId: '',
    servings: '1',
  })
  const [receiptImport, setReceiptImport] = useState(createEmptyImportState)
  const [receiptTextDraft, setReceiptTextDraft] = useState('')

  const { groceries, templates, mealLog, weekStartedAt } = appState

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appState))
  }, [appState])

  const grocerySummaries = groceries.map((item) => {
    const usedQuantity = Math.max(item.purchasedQuantity - item.currentQuantity, 0)
    const remainingRatio =
      item.purchasedQuantity > 0 ? item.currentQuantity / item.purchasedQuantity : 0
    const status = item.currentQuantity <= 0 ? 'out' : remainingRatio <= 0.25 ? 'low' : 'stocked'

    return {
      ...item,
      usedQuantity,
      progress: Math.max(Math.min(remainingRatio * 100, 100), 0),
      status,
      suggestedQuantity: Math.max(usedQuantity, Math.abs(Math.min(item.currentQuantity, 0))),
    }
  })

  const stockUpItems = grocerySummaries
    .filter((item) => item.status !== 'stocked' && item.suggestedQuantity > 0)
    .sort((first, second) => {
      if (first.status !== second.status) {
        return first.status === 'out' ? -1 : 1
      }

      return second.suggestedQuantity - first.suggestedQuantity
    })

  function handleGroceryChange(field, value) {
    setGroceryDraft((currentDraft) => ({
      ...currentDraft,
      [field]: value,
    }))
  }

  function handleAddGrocery(event) {
    event.preventDefault()

    const quantity = parseNumber(groceryDraft.quantity)

    if (!cleanText(groceryDraft.name) || !Number.isFinite(quantity) || quantity <= 0) {
      return
    }

    setAppState((currentState) => ({
      ...currentState,
      groceries: mergePurchasedGrocery(currentState.groceries, groceryDraft),
    }))
    setGroceryDraft({
      name: '',
      quantity: '',
      unit: groceryDraft.unit || DEFAULT_UNIT,
    })
  }

  function handleIngredientDraftChange(id, field, value) {
    setIngredientDrafts((currentDrafts) =>
      currentDrafts.map((draft) => (draft.id === id ? { ...draft, [field]: value } : draft)),
    )
  }

  function handleAddIngredientDraft() {
    setIngredientDrafts((currentDrafts) => [...currentDrafts, createIngredientDraft()])
  }

  function handleRemoveIngredientDraft(id) {
    setIngredientDrafts((currentDrafts) => {
      if (currentDrafts.length === 1) {
        return currentDrafts
      }

      return currentDrafts.filter((draft) => draft.id !== id)
    })
  }

  function handleSaveTemplate(event) {
    event.preventDefault()

    const validIngredients = ingredientDrafts
      .map((draft) => ({
        name: cleanText(draft.name),
        quantity: parseNumber(draft.quantity),
        unit: normalizeUnit(draft.unit),
      }))
      .filter(
        (ingredient) => ingredient.name && Number.isFinite(ingredient.quantity) && ingredient.quantity > 0,
      )

    if (!cleanText(templateName) || validIngredients.length === 0) {
      return
    }

    const nextTemplate = {
      id: createId(),
      name: cleanText(templateName),
      ingredients: sortByName(
        validIngredients.map((ingredient) => ({
          id: createId(),
          ...ingredient,
        })),
      ),
    }

    setAppState((currentState) => ({
      ...currentState,
      templates: sortByName([nextTemplate, ...currentState.templates]),
    }))
    setTemplateName('')
    setIngredientDrafts([createIngredientDraft()])
    setMealDraft((currentDraft) => ({
      ...currentDraft,
      templateId: currentDraft.templateId || nextTemplate.id,
    }))
  }

  function handleDeleteTemplate(id) {
    setAppState((currentState) => ({
      ...currentState,
      templates: currentState.templates.filter((template) => template.id !== id),
    }))
    setMealDraft((currentDraft) => ({
      ...currentDraft,
      templateId: currentDraft.templateId === id ? '' : currentDraft.templateId,
    }))
  }

  function handleLogMeal(event) {
    event.preventDefault()

    const servings = parseNumber(mealDraft.servings)
    const selectedTemplate = templates.find((template) => template.id === mealDraft.templateId)

    if (!selectedTemplate || !Number.isFinite(servings) || servings <= 0) {
      return
    }

    const ingredientsUsed = selectedTemplate.ingredients.map((ingredient) => ({
      ...ingredient,
      quantity: ingredient.quantity * servings,
    }))

    setAppState((currentState) => ({
      ...currentState,
      groceries: ingredientsUsed.reduce(applyIngredientUsage, currentState.groceries),
      mealLog: [
        {
          id: createId(),
          templateId: selectedTemplate.id,
          templateName: selectedTemplate.name,
          servings,
          cookedAt: new Date().toISOString(),
          ingredients: ingredientsUsed,
        },
        ...currentState.mealLog,
      ],
    }))
    setMealDraft((currentDraft) => ({
      ...currentDraft,
      servings: '1',
    }))
  }

  function handleUndoMeal(id) {
    setAppState((currentState) => {
      const meal = currentState.mealLog.find((entry) => entry.id === id)

      if (!meal) {
        return currentState
      }

      return {
        ...currentState,
        groceries: meal.ingredients.reduce(restoreIngredientUsage, currentState.groceries),
        mealLog: currentState.mealLog.filter((entry) => entry.id !== id),
      }
    })
  }

  function handleStartNewWeek() {
    if (
      !window.confirm(
        'Start a new week? This clears groceries and meal history but keeps your templates.',
      )
    ) {
      return
    }

    setAppState((currentState) => ({
      ...currentState,
      weekStartedAt: new Date().toISOString(),
      groceries: [],
      mealLog: [],
    }))
    setReceiptImport(createEmptyImportState())
    setReceiptTextDraft('')
  }

  async function handleReceiptFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    const source = getReceiptSource(file)

    if (source === 'unsupported') {
      setReceiptImport({
        ...createEmptyImportState(),
        error: 'Upload a PDF e-bill or an image of the receipt.',
        fileName: file.name,
        status: 'error',
      })

      return
    }

    setReceiptImport({
      ...createEmptyImportState(),
      fileName: file.name,
      progressLabel: source === 'pdf' ? 'Reading PDF text' : 'Preparing receipt scan',
      source,
      status: 'loading',
    })

    try {
      const rawText =
        source === 'pdf'
          ? await extractTextFromPdf(file)
          : await extractTextFromImage(file, ({ progressLabel, progressValue }) => {
              setReceiptImport((currentState) => ({
                ...currentState,
                progressLabel,
                progressValue,
              }))
            })
      const suggestions = createReceiptSuggestions(rawText)

      if (suggestions.length === 0) {
        setReceiptImport({
          ...createEmptyImportState(),
          error: 'The receipt text was read, but no grocery lines stood out. Review the extracted text below.',
          fileName: file.name,
          rawText,
          source,
          status: 'error',
        })

        return
      }

      setReceiptImport({
        ...createEmptyImportState(),
        fileName: file.name,
        rawText,
        source,
        status: 'ready',
        suggestions,
      })
    } catch (error) {
      setReceiptImport({
        ...createEmptyImportState(),
        error: getReceiptImportErrorMessage(error),
        fileName: file.name,
        source,
        status: 'error',
      })
    }
  }

  function handleParseReceiptText(event) {
    event.preventDefault()

    const nextRawText = receiptTextDraft.trim()

    if (!nextRawText) {
      return
    }

    const suggestions = createReceiptSuggestions(nextRawText)

    if (suggestions.length === 0) {
      setReceiptImport({
        ...createEmptyImportState(),
        error: 'No likely grocery lines were found in the pasted bill text yet.',
        fileName: 'Pasted receipt text',
        rawText: nextRawText,
        source: 'text',
        status: 'error',
      })

      return
    }

    setReceiptImport({
      ...createEmptyImportState(),
      fileName: 'Pasted receipt text',
      rawText: nextRawText,
      source: 'text',
      status: 'ready',
      suggestions,
    })
  }

  function handleReceiptSuggestionChange(id, field, value) {
    setReceiptImport((currentState) => ({
      ...currentState,
      suggestions: currentState.suggestions.map((suggestion) =>
        suggestion.id === id ? { ...suggestion, [field]: value } : suggestion,
      ),
    }))
  }

  function handleRemoveReceiptSuggestion(id) {
    setReceiptImport((currentState) => ({
      ...currentState,
      suggestions: currentState.suggestions.filter((suggestion) => suggestion.id !== id),
    }))
  }

  function handleImportReceiptSuggestions() {
    const validSuggestions = receiptImport.suggestions
      .map((suggestion) => ({
        name: cleanText(suggestion.name),
        quantity: parseNumber(suggestion.quantity),
        unit: normalizeUnit(suggestion.unit),
      }))
      .filter(
        (suggestion) => suggestion.name && Number.isFinite(suggestion.quantity) && suggestion.quantity > 0,
      )

    if (validSuggestions.length === 0) {
      return
    }

    setAppState((currentState) => ({
      ...currentState,
      groceries: validSuggestions.reduce(
        (nextGroceries, suggestion) => mergePurchasedGrocery(nextGroceries, suggestion),
        currentState.groceries,
      ),
    }))
    setReceiptImport(createEmptyImportState())
    setReceiptTextDraft('')
  }

  function handleResetReceiptImport() {
    setReceiptImport(createEmptyImportState())
    setReceiptTextDraft('')
  }

  return (
    <main className="app-shell">
      <div className="app-board">
        <section className="hero-panel">
          <div>
            <p className="eyebrow">Weekly kitchen tracker</p>
            <h1>Track what you bought, cooked, and need to top up.</h1>
            <p className="hero-copy">
              Add groceries manually or pull them in from an e-bill or receipt scan, then save meal
              templates once and log breakfast or lunch as you cook.
            </p>
          </div>

          <div className="hero-meta">
            <div className="meta-card">
              <span className="meta-label">Week started</span>
              <strong>{formatDate(weekStartedAt)}</strong>
            </div>
            <div className="meta-card">
              <span className="meta-label">Groceries tracked</span>
              <strong>{groceries.length}</strong>
            </div>
            <div className="meta-card">
              <span className="meta-label">Templates saved</span>
              <strong>{templates.length}</strong>
            </div>
            <div className="meta-card">
              <span className="meta-label">Meals logged</span>
              <strong>{mealLog.length}</strong>
            </div>
          </div>

          <button type="button" className="secondary-button" onClick={handleStartNewWeek}>
            Start new week
          </button>
        </section>

        <div className="dashboard-grid">
          <section className="panel panel-wide">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Groceries</p>
                <h2>This week&apos;s shop</h2>
              </div>
              <p className="panel-note">Upload a receipt first, or still add a quick top-up manually.</p>
            </div>

            <section className="receipt-import">
              <div className="panel-heading panel-heading-stack">
                <div>
                  <p className="section-kicker">Receipt import</p>
                  <h3>Scan a bill or upload an e-bill</h3>
                </div>
                <p className="panel-note">
                  PDF e-bills are usually cleaner. Photo receipts may need one quick review pass.
                </p>
              </div>

              <div className="import-methods">
                <label className="upload-field">
                  <span className="field-label">Upload PDF or image</span>
                  <input
                    type="file"
                    accept="application/pdf,image/*"
                    onChange={handleReceiptFileChange}
                  />
                </label>

                <form className="paste-form" onSubmit={handleParseReceiptText}>
                  <label>
                    <span className="field-label">Paste receipt text</span>
                    <textarea
                      rows="5"
                      value={receiptTextDraft}
                      onChange={(event) => setReceiptTextDraft(event.target.value)}
                      placeholder="Paste an e-bill email or copied receipt text here"
                    />
                  </label>

                  <div className="import-actions">
                    <button type="submit" className="secondary-button">
                      Parse pasted text
                    </button>
                    <button type="button" className="icon-button" onClick={handleResetReceiptImport}>
                      Clear import
                    </button>
                  </div>
                </form>
              </div>

              {receiptImport.status === 'loading' ? (
                <div className="import-banner">
                  <strong>Processing {receiptImport.fileName || 'receipt'}...</strong>
                  <p>
                    {receiptImport.progressLabel || 'Working on the receipt text'}
                    {receiptImport.progressValue > 0 ? ` (${receiptImport.progressValue}%)` : ''}
                  </p>
                </div>
              ) : null}

              {receiptImport.error ? (
                <div className="import-banner import-banner-error">
                  <strong>Import needs a review</strong>
                  <p>{receiptImport.error}</p>
                </div>
              ) : null}

              {receiptImport.suggestions.length > 0 ? (
                <div className="receipt-review">
                  <div className="receipt-review-header">
                    <div>
                      <p className="section-kicker">Review</p>
                      <h3>
                        {receiptImport.suggestions.length} items found from {receiptImport.fileName}
                      </h3>
                    </div>
                    <div className="import-actions">
                      <button
                        type="button"
                        className="primary-button"
                        onClick={handleImportReceiptSuggestions}
                      >
                        Import groceries
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={handleResetReceiptImport}
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <ul className="receipt-review-list">
                    {receiptImport.suggestions.map((suggestion) => (
                      <li key={suggestion.id} className="receipt-review-item">
                        <div className="receipt-review-grid">
                          <input
                            type="text"
                            value={suggestion.name}
                            onChange={(event) =>
                              handleReceiptSuggestionChange(suggestion.id, 'name', event.target.value)
                            }
                            placeholder="Item name"
                          />
                          <input
                            type="number"
                            min="0.25"
                            step="0.25"
                            inputMode="decimal"
                            value={suggestion.quantity}
                            onChange={(event) =>
                              handleReceiptSuggestionChange(
                                suggestion.id,
                                'quantity',
                                event.target.value,
                              )
                            }
                            placeholder="1"
                          />
                          <input
                            type="text"
                            value={suggestion.unit}
                            onChange={(event) =>
                              handleReceiptSuggestionChange(suggestion.id, 'unit', event.target.value)
                            }
                            placeholder="items"
                          />
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => handleRemoveReceiptSuggestion(suggestion.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {receiptImport.rawText ? (
                    <details className="raw-text-preview">
                      <summary>Show extracted receipt text</summary>
                      <pre>{receiptImport.rawText}</pre>
                    </details>
                  ) : null}
                </div>
              ) : null}
            </section>

            <form className="form-grid form-grid-grocery" onSubmit={handleAddGrocery}>
              <label>
                <span className="field-label">Item</span>
                <input
                  type="text"
                  value={groceryDraft.name}
                  onChange={(event) => handleGroceryChange('name', event.target.value)}
                  placeholder="Eggs"
                  autoComplete="off"
                />
              </label>
              <label>
                <span className="field-label">Quantity</span>
                <input
                  type="number"
                  min="0.25"
                  step="0.25"
                  inputMode="decimal"
                  value={groceryDraft.quantity}
                  onChange={(event) => handleGroceryChange('quantity', event.target.value)}
                  placeholder="12"
                />
              </label>
              <label>
                <span className="field-label">Unit</span>
                <input
                  type="text"
                  value={groceryDraft.unit}
                  onChange={(event) => handleGroceryChange('unit', event.target.value)}
                  placeholder="eggs"
                  autoComplete="off"
                />
              </label>
              <button type="submit" className="primary-button">
                Add grocery
              </button>
            </form>

            {grocerySummaries.length === 0 ? (
              <div className="empty-state">
                <h3>No groceries yet</h3>
                <p>Import the weekend shop from a receipt, or add a few items manually to get started.</p>
              </div>
            ) : (
              <ul className="inventory-list">
                {grocerySummaries.map((item) => (
                  <li key={item.id} className="inventory-item">
                    <div className="inventory-main">
                      <div>
                        <h3>{item.name}</h3>
                        <p>
                          Bought {formatQuantity(item.purchasedQuantity)} {item.unit} and used{' '}
                          {formatQuantity(item.usedQuantity)} {item.unit}
                        </p>
                      </div>
                      <span className={`status-pill status-pill-${item.status}`}>
                        {item.status === 'stocked'
                          ? 'In stock'
                          : item.status === 'low'
                            ? 'Running low'
                            : 'Restock'}
                      </span>
                    </div>

                    <div className="progress-row" aria-hidden="true">
                      <span style={{ width: `${item.progress}%` }}></span>
                    </div>

                    <div className="inventory-meta">
                      <span>
                        Remaining{' '}
                        {item.currentQuantity > 0
                          ? `${formatQuantity(item.currentQuantity)} ${item.unit}`
                          : item.currentQuantity === 0
                            ? `0 ${item.unit}`
                            : `-${formatQuantity(Math.abs(item.currentQuantity))} ${item.unit}`}
                      </span>
                      <span>
                        {item.currentQuantity >= 0
                          ? `${formatQuantity(Math.max(item.currentQuantity, 0))} ${item.unit} left`
                          : `Short by ${formatQuantity(Math.abs(item.currentQuantity))} ${item.unit}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Templates</p>
                <h2>Saved meals</h2>
              </div>
              <p className="panel-note">Save common breakfasts and lunches once, then reuse them.</p>
            </div>

            <form className="template-form" onSubmit={handleSaveTemplate}>
              <label>
                <span className="field-label">Meal name</span>
                <input
                  type="text"
                  value={templateName}
                  onChange={(event) => setTemplateName(event.target.value)}
                  placeholder="Omelette"
                  autoComplete="off"
                />
              </label>

              <div className="ingredient-block">
                <div className="ingredient-header">
                  <span className="field-label">Ingredients</span>
                  <button type="button" className="text-button" onClick={handleAddIngredientDraft}>
                    Add ingredient
                  </button>
                </div>

                <div className="ingredient-list">
                  {ingredientDrafts.map((draft, index) => (
                    <div key={draft.id} className="ingredient-row">
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(event) =>
                          handleIngredientDraftChange(draft.id, 'name', event.target.value)
                        }
                        placeholder={`Ingredient ${index + 1}`}
                        autoComplete="off"
                      />
                      <input
                        type="number"
                        min="0.25"
                        step="0.25"
                        inputMode="decimal"
                        value={draft.quantity}
                        onChange={(event) =>
                          handleIngredientDraftChange(draft.id, 'quantity', event.target.value)
                        }
                        placeholder="2"
                      />
                      <input
                        type="text"
                        value={draft.unit}
                        onChange={(event) =>
                          handleIngredientDraftChange(draft.id, 'unit', event.target.value)
                        }
                        placeholder="eggs"
                        autoComplete="off"
                      />
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => handleRemoveIngredientDraft(draft.id)}
                        aria-label={`Remove ingredient ${index + 1}`}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <button type="submit" className="primary-button primary-button-full">
                Save template
              </button>
            </form>

            {templates.length === 0 ? (
              <div className="empty-state empty-state-compact">
                <h3>No templates yet</h3>
                <p>Build your repeat meals here so logging takes one click later.</p>
              </div>
            ) : (
              <ul className="template-list">
                {templates.map((template) => (
                  <li key={template.id} className="template-item">
                    <div>
                      <h3>{template.name}</h3>
                      <p>
                        {template.ingredients
                          .map(
                            (ingredient) =>
                              `${formatQuantity(ingredient.quantity)} ${ingredient.unit} ${ingredient.name}`,
                          )
                          .join(' • ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => handleDeleteTemplate(template.id)}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Meals cooked</p>
                <h2>Log what you made</h2>
              </div>
              <p className="panel-note">Each log subtracts ingredients from your running stock.</p>
            </div>

            <form className="form-grid form-grid-meal" onSubmit={handleLogMeal}>
              <label>
                <span className="field-label">Template</span>
                <select
                  value={mealDraft.templateId}
                  onChange={(event) =>
                    setMealDraft((currentDraft) => ({
                      ...currentDraft,
                      templateId: event.target.value,
                    }))
                  }
                >
                  <option value="">Choose a meal</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="field-label">Servings</span>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  inputMode="decimal"
                  value={mealDraft.servings}
                  onChange={(event) =>
                    setMealDraft((currentDraft) => ({
                      ...currentDraft,
                      servings: event.target.value,
                    }))
                  }
                />
              </label>
              <button type="submit" className="primary-button">
                Log meal
              </button>
            </form>

            {mealLog.length === 0 ? (
              <div className="empty-state empty-state-compact">
                <h3>No meals logged</h3>
                <p>Once you cook, log it here to keep the stock numbers honest.</p>
              </div>
            ) : (
              <ul className="meal-log-list">
                {mealLog.map((meal) => (
                  <li key={meal.id} className="meal-log-item">
                    <div>
                      <div className="meal-log-header">
                        <h3>{meal.templateName}</h3>
                        <span>{formatDateTime(meal.cookedAt)}</span>
                      </div>
                      <p>
                        {formatQuantity(meal.servings)} servings •{' '}
                        {meal.ingredients
                          .map(
                            (ingredient) =>
                              `${formatQuantity(ingredient.quantity)} ${ingredient.unit} ${ingredient.name}`,
                          )
                          .join(' • ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      onClick={() => handleUndoMeal(meal.id)}
                    >
                      Undo
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel panel-wide">
            <div className="panel-heading">
              <div>
                <p className="section-kicker">Next shop</p>
                <h2>Stock-up summary</h2>
              </div>
              <p className="panel-note">
                Suggestions are based on what you have used or run out of this week.
              </p>
            </div>

            {stockUpItems.length === 0 ? (
              <div className="empty-state empty-state-compact">
                <h3>Nothing urgent yet</h3>
                <p>Keep logging meals and this list will call out what needs topping up first.</p>
              </div>
            ) : (
              <ul className="stockup-list">
                {stockUpItems.map((item) => (
                  <li key={item.id} className="stockup-item">
                    <div>
                      <div className="stockup-header">
                        <h3>{item.name}</h3>
                        <span className={`status-pill status-pill-${item.status}`}>
                          {item.status === 'low' ? 'Low' : 'Out'}
                        </span>
                      </div>
                      <p>
                        Buy around {formatQuantity(item.suggestedQuantity)} {item.unit} next time.
                      </p>
                    </div>
                    <div className="stockup-meta">
                      <span>
                        Used {formatQuantity(item.usedQuantity)} {item.unit}
                      </span>
                      <span>
                        Remaining{' '}
                        {item.currentQuantity > 0
                          ? `${formatQuantity(item.currentQuantity)} ${item.unit}`
                          : `0 ${item.unit}`}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}

export default App
