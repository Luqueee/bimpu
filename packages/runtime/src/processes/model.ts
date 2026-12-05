/** How to start a local HTTP process and when it counts as ready. */
export interface ServiceProcess {
  /** Working directory. */
  readonly cwd: string;
  /** Executable and arguments; no shell is involved. */
  readonly command: readonly string[];
  /** Environment variables; `{ service }` takes the URL of another service of `withEnvironment`. */
  readonly env?: Readonly<Record<string, string | { readonly service: string }>>;
  /** The process prints `LUQU_READY <url>`; then `path` must answer 2xx within `timeoutMs`. */
  readonly ready: { readonly path: string; readonly timeoutMs: number };
}
