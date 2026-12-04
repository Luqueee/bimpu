import { setTimeout as delay } from 'node:timers/promises';
import type { OwnedChild } from './child';
import type { ServiceProcess } from './model';

export async function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  const listener = new AbortController();
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {
      once: true,
      signal: listener.signal,
    });
  });
  try {
    return await Promise.race([promise, aborted]);
  } finally {
    listener.abort();
  }
}

function baseUrl(marker: string): string {
  if (!/^http:\/\/127\.0\.0\.1:[0-9]+\/?$/.test(marker))
    throw new Error(`Invalid BIMPU_READY URL: ${marker}`);
  const url = new URL(marker);
  if (!url.port || Number(url.port) === 0) throw new Error(`Invalid BIMPU_READY port: ${marker}`);
  return url.origin;
}

async function healthResponse(url: URL, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(url, { signal, redirect: 'manual' });
    await response.body?.cancel();
    return response.ok;
  } catch (error) {
    if (signal.aborted) throw error;
    return false;
  }
}

async function checkHealth(url: URL, signal: AbortSignal): Promise<void> {
  while (true) {
    signal.throwIfAborted();
    if (await healthResponse(url, signal)) return;
    await delay(50, undefined, { signal });
  }
}

export async function waitForReady(
  child: OwnedChild,
  service: ServiceProcess,
  signal?: AbortSignal,
): Promise<string> {
  const controller = new AbortController();
  const deadline = AbortSignal.timeout(service.ready.timeoutMs);
  const combined = AbortSignal.any(
    signal ? [controller.signal, deadline, signal] : [controller.signal, deadline],
  );
  const stopped = child.stopped.then((error) => {
    throw error;
  });
  try {
    const marker = await untilAborted(Promise.race([child.marker, stopped]), combined);
    const base = baseUrl(marker);
    if (!service.ready.path.startsWith('/') || service.ready.path.startsWith('//'))
      throw new Error('Readiness path must be a local absolute path');
    const url = new URL(service.ready.path, base);
    if (url.origin !== base) throw new Error('Readiness path must be local');
    await untilAborted(Promise.race([checkHealth(url, combined), stopped]), combined);
    return base;
  } finally {
    controller.abort();
  }
}
