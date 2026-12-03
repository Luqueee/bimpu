export interface ProjectDefinition<TServices extends Readonly<Record<string, unknown>>> {
  readonly services: TServices;
}

export function defineProject<const TServices extends Readonly<Record<string, unknown>>>(
  services: TServices,
): ProjectDefinition<TServices> {
  return { services };
}
