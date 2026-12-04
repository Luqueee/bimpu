export class ResourceError extends Error {
  readonly cleanup: ResourceError[] = [];
  constructor(
    readonly id: string,
    readonly phase: 'acquire' | 'ready' | 'release',
    cause: unknown,
  ) {
    super(`Resource ${id} failed during ${phase}`, { cause });
    this.name = 'ResourceError';
  }
}
