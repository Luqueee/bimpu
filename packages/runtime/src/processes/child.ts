import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Effect, Option } from 'effect';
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
      if (line.startsWith('LUQU_READY ')) resolve(line.slice('LUQU_READY '.length));
    });
  });
  return { process: child, marker, stopped, closed };
}

function sendSignal(child: OwnedChild, signal: 'SIGTERM' | 'SIGKILL'): void {
  if (
    !child.process.kill(signal) &&
    child.process.exitCode === null &&
    child.process.signalCode === null
  )
    throw new Error(`Failed to send ${signal} to service ${child.process.pid}`);
}

export function stopService(child: OwnedChild) {
  const wait = Effect.promise(() => child.stopped).pipe(Effect.timeoutOption(1000));
  return Effect.gen(function* () {
    if (child.process.exitCode !== null || child.process.signalCode !== null) return;
    if (!child.process.pid) {
      yield* Effect.promise(() => child.closed);
      return;
    }
    yield* Effect.try({ try: () => sendSignal(child, 'SIGTERM'), catch: (error) => error });
    if (Option.isSome(yield* wait)) return;
    yield* Effect.try({ try: () => sendSignal(child, 'SIGKILL'), catch: (error) => error });
    if (Option.isNone(yield* wait))
      yield* Effect.fail(new Error(`Service ${child.process.pid} did not exit after SIGKILL`));
  });
}
