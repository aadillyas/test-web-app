import { useEffect, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'test-web-app.todos'

function loadTodos() {
  try {
    const storedTodos = window.localStorage.getItem(STORAGE_KEY)

    if (!storedTodos) {
      return []
    }

    const parsedTodos = JSON.parse(storedTodos)

    return Array.isArray(parsedTodos) ? parsedTodos : []
  } catch {
    return []
  }
}

function App() {
  const [draft, setDraft] = useState('')
  const [todos, setTodos] = useState(loadTodos)

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(todos))
  }, [todos])

  const remainingCount = todos.filter((todo) => !todo.completed).length

  function handleSubmit(event) {
    event.preventDefault()

    const trimmedDraft = draft.trim()

    if (!trimmedDraft) {
      return
    }

    setTodos((currentTodos) => [
      {
        id: crypto.randomUUID(),
        text: trimmedDraft,
        completed: false,
      },
      ...currentTodos,
    ])
    setDraft('')
  }

  function toggleTodo(id) {
    setTodos((currentTodos) =>
      currentTodos.map((todo) =>
        todo.id === id ? { ...todo, completed: !todo.completed } : todo,
      ),
    )
  }

  function deleteTodo(id) {
    setTodos((currentTodos) => currentTodos.filter((todo) => todo.id !== id))
  }

  return (
    <main className="app-shell">
      <section className="app-card">
        <div className="app-copy">
          <p className="eyebrow">Quick setup</p>
          <h1>Test Web App</h1>
          <p className="subtitle">
            A tiny todo app running locally, backed by GitHub, ready for Vercel.
          </p>
        </div>

        <form className="todo-form" onSubmit={handleSubmit}>
          <label className="sr-only" htmlFor="todo-input">
            Add a todo
          </label>
          <input
            id="todo-input"
            name="todo"
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Add a task"
            autoComplete="off"
          />
          <button type="submit">Add</button>
        </form>

        <div className="todo-summary">
          <span>{todos.length} total</span>
          <span>{remainingCount} left</span>
        </div>

        <ul className="todo-list">
          {todos.map((todo) => (
            <li key={todo.id} className="todo-item">
              <label>
                <input
                  type="checkbox"
                  checked={todo.completed}
                  onChange={() => toggleTodo(todo.id)}
                />
                <span className={todo.completed ? 'todo-text is-complete' : 'todo-text'}>
                  {todo.text}
                </span>
              </label>

              <button
                type="button"
                className="ghost-button"
                onClick={() => deleteTodo(todo.id)}
                aria-label={`Delete ${todo.text}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>

        {todos.length === 0 ? (
          <p className="empty-state">
            Your list is empty. Add one task to confirm the app is wired up.
          </p>
        ) : null}
      </section>
    </main>
  )
}

export default App
