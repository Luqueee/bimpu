/** The resources of an environment reference each other in a loop; `message` shows the loop. */
export class CycleError extends Error {
  constructor(path: readonly string[]) {
    super(`Resource dependency cycle: ${path.join(' -> ')}`);
    this.name = 'CycleError';
  }
}
