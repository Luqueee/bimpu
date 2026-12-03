export function interpolatePath(path: string, params: unknown): string {
  return path.replace(/:([A-Za-z0-9_]+)/g, (_match, key: string) => {
    if (typeof params !== 'object' || params === null || !Object.hasOwn(params, key))
      throw new TypeError(`Missing HTTP path parameter: ${key}`);
    return encodeURIComponent(String(Reflect.get(params, key)));
  });
}
