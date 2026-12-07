export interface UpstreamWatcherOptions {
  /** Identity of the current upstream — any stable string; changes mean "re-list". */
  signature: () => string;
  /** Called whenever the signature changes. */
  onChange: () => void;
  /** Poll interval; kept long in production, short in tests. */
  intervalMs?: number;
}

/**
 * Watches the MCP registry and reports when this project's upstream appears,
 * disappears or moves to another port.
 *
 * The stdio proxy advertises a different tool list in each state: with no
 * extension running it offers only `querymoat-status`, and a client that
 * listed tools in that state would keep the stub forever — even after the
 * project's VS Code window opens. Firing a tools/list_changed notification on
 * the transition makes the client re-list and pick up the real tools.
 *
 * Polls the signature itself rather than watching the file. fs.watch loses
 * the registry when writeFileSync replaces its inode, and fs.watchFile takes
 * its baseline stat asynchronously, so a write landing before that baseline
 * is never reported. Reading the small registry file every interval has
 * neither problem and also covers a registry file that does not exist yet.
 *
 * Returns a function that stops watching.
 */
export function watchUpstream(options: UpstreamWatcherOptions): () => void {
  const { signature, onChange, intervalMs = 2000 } = options;
  let last = signature();

  const listener = (): void => {
    const current = signature();
    if (current === last) return;
    last = current;
    onChange();
  };

  const timer = setInterval(listener, intervalMs);
  return () => clearInterval(timer);
}
