const KEY = "city-daily:session";
let memory: string | null = null;

/** A random id for this browser, so it can read back its own questions. */
export function sessionId(): string {
  if (memory) return memory;
  try {
    memory = localStorage.getItem(KEY);
  } catch {
    // Storage is blocked: the conversation lasts as long as the page.
  }
  if (!memory) {
    memory = crypto.randomUUID();
    try {
      localStorage.setItem(KEY, memory);
    } catch {
      // As above.
    }
  }
  return memory;
}
