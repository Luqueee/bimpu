import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { ServiceProcess } from './model';

export interface OwnedChild {
  readonly process: ChildProcess;
  readonly marker: Promise<string>;
  readonly stopped: Promise<Error>;
  readonly closed: Promise<void>;
}

export function spawnService(
  service: ServiceProcess,
  urls: Readonly<Record<string, string>>,
): OwnedChild {
  const [command, ...args] = service.command;
  if (!command) throw new Error('Service command must contain an executable');
  const env = { ...process.env };
  for (const [key, value] of Object.entries(service.env ?? {})) {
    env[key] = typeof value === 'string' ? value : urls[value.service];
  }
  const child = spawn(command, args, {
    cwd: service.cwd,
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const stopped = new Promise<Error>((resolve) => {
    child.once('error', (error) => resolve(error));
    child.once('exit', (code, signal) =>
      resolve(new Error(`Service exited (code ${code}, signal ${signal})`)),
    );
  });
  const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
  const marker = new Promise<string>((resolve) => {
    const lines = createInterface({ input: child.stdout });
    lines.on('line', (line) => {
      if (line.startsWith('BIMPU_READY ')) resolve(line.slice('BIMPU_READY '.length));
    });
  });
  return { process: child, marker, stopped, closed };
}

async function closedWithin(child: OwnedChild, milliseconds: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), milliseconds);
    timer.unref();
  });
  try {
    return await Promise.race([child.stopped.then(() => true), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function sendSignal(child: OwnedChild, signal: 'SIGTERM' | 'SIGKILL'): void {
  if (
    !child.process.kill(signal) &&
    child.process.exitCode === null &&
    child.process.signalCode === null
  )
    throw new Error(`Failed to send ${signal} to service ${child.process.pid}`);
}

export async function stopService(child: OwnedChild): Promise<void> {
  if (child.process.exitCode !== null || child.process.signalCode !== null) return;
  if (!child.process.pid) {
    await child.closed;
    return;
  }
  sendSignal(child, 'SIGTERM');
  if (await closedWithin(child, 1000)) return;
  sendSignal(child, 'SIGKILL');
  if (!(await closedWithin(child, 1000)))
    throw new Error(`Service ${child.process.pid} did not exit after SIGKILL`);
}
