import { useEffect, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'test-web-app.kitchen-planner'
const DEFAULT_UNIT = 'items'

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

function cleanText(value) {
  return value.trim().replace(/\s+/g, ' ')
}

function normalizeText(value) {
  return cleanText(value).toLowerCase()
}

function normalizeUnit(value) {
  const unit = cleanText(value)

  return unit ? unit.toLowerCase() : DEFAULT_UNIT
}

function sortByName(items) {
  return [...items].sort((first, second) => first.name.localeCompare(second.name))
}

function formatQuantity(value) {
  const roundedValue = Math.round(value * 100) / 100

  return Number.isInteger(roundedValue) ? `${roundedValue}` : `${roundedValue}`.replace(/0+$/, '').replace(/\.$/, '')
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

function mergePurchasedGrocery(groceries, draft) {
  const name = cleanText(draft.name)
  const normalizedName = normalizeText(draft.name)
  const unit = normalizeUnit(draft.unit)
  const quantity = Number(draft.quantity)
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
  const quantity = Number(ingredient.quantity)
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
  const quantity = Number(ingredient.quantity)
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

    const quantity = Number(groceryDraft.quantity)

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
        quantity: Number(draft.quantity),
        unit: normalizeUnit(draft.unit),
      }))
      .filter((ingredient) => ingredient.name && Number.isFinite(ingredient.quantity) && ingredient.quantity > 0)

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

    const servings = Number(mealDraft.servings)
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
    if (!window.confirm('Start a new week? This clears groceries and meal history but keeps your templates.')) {
      return
    }

    setAppState((currentState) => ({
      ...currentState,
      weekStartedAt: new Date().toISOString(),
      groceries: [],
      mealLog: [],
    }))
  }

  return (
    <main className="app-shell">
      <div className="app-board">
        <section className="hero-panel">
          <div>
            <p className="eyebrow">Weekly kitchen tracker</p>
            <h1>Track what you bought, cooked, and need to top up.</h1>
            <p className="hero-copy">
              Add groceries at the start of the week, save meal templates once, then log breakfast
              and lunch as you make them.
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
              <p className="panel-note">Add the same item again if you do a midweek top-up.</p>
            </div>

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
                <p>Start by adding the shop you brought home this weekend.</p>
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
                  <button
                    type="button"
                    className="text-button"
                    onClick={handleAddIngredientDraft}
                  >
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
              <p className="panel-note">Suggestions are based on what you have used or run out of this week.</p>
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
