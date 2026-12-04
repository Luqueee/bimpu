export class CycleError extends Error {
  constructor(path: readonly string[]) {
    super(`Resource dependency cycle: ${path.join(' -> ')}`);
    this.name = 'CycleError';
  }
}
