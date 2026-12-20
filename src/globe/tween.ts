/** Holds at most one camera flight. Every flight's promise resolves — when it finishes, is cancelled, or is replaced. */
export class CameraTween<T> {
  current: T | null = null;
  private done: (() => void) | null = null;

  start(value: T): Promise<void> {
    this.finish();
    this.current = value;
    return new Promise((resolve) => (this.done = resolve));
  }

  /** The flight reached its target. */
  finish() {
    const d = this.done;
    this.current = null;
    this.done = null;
    d?.();
  }

  /** The user grabbed the globe: stop flying, but don't leave anyone waiting. */
  cancel() {
    this.finish();
  }
}
