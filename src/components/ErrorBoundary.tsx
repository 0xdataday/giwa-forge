import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/** Shows a readable message instead of a blank page if rendering ever fails. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('GIWA Forge render error:', error.message, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-sm text-mist-300">{this.state.error.message}</p>
        <button
          onClick={() => window.location.reload()}
          className="mt-6 min-h-11 rounded-2xl bg-ember-500 px-5 text-sm font-semibold text-ink-950"
        >
          Reload
        </button>
      </div>
    )
  }
}
