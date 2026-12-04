export interface ServiceProcess {
  readonly cwd: string;
  readonly command: readonly string[];
  readonly env?: Readonly<Record<string, string | { readonly service: string }>>;
  readonly ready: { readonly path: string; readonly timeoutMs: number };
}
