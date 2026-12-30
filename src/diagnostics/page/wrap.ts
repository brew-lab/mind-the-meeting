/**
 * Watches built-in functions without the page noticing. A Proxy in front of the original keeps its name, length, statics
 * and prototype. The original always runs, with the same `this` and arguments, and its result or error is what comes out.
 */
const { apply } = Reflect;
const nativeThen = Promise.prototype.then;

/** Runs our own bookkeeping. Whatever goes wrong in there must never reach the page. */
export function quietly<T>(work: () => T): T | undefined {
  try {
    return work();
  } catch {
    return undefined;
  }
}

type Fn = (...args: never[]) => unknown;
type Handler = (run: () => unknown, self: unknown, args: unknown[]) => unknown;

function inFront(original: Fn, handler: Handler): Fn {
  return new Proxy(original, {
    apply: (target, self, args) => handler(() => apply(target, self, args), self, args),
  });
}

/** Puts `handler` in front of one part of a property, and leaves the rest of the property as it was. */
export function replace(
  owner: object,
  name: string,
  part: 'value' | 'get' | 'set',
  handler: Handler,
): void {
  const property = Object.getOwnPropertyDescriptor(owner, name);
  const original: unknown = property?.[part];
  if (!property || typeof original !== 'function') return;
  Object.defineProperty(owner, name, { ...property, [part]: inFront(original as Fn, handler) });
}

/** What to do once the original has run. Nothing is called when it threw. */
interface After {
  returned?: (result: any) => void;
  resolved?: (value: any) => void;
  rejected?: (error: any) => void;
}

/** Called before the original, with its `this` and arguments. */
type Watcher = (self: any, args: any[]) => After | void;

export function watch(
  owner: object,
  name: string,
  part: 'value' | 'get' | 'set',
  watcher: Watcher,
): void {
  replace(owner, name, part, (run, self, args) => {
    const after = quietly(() => watcher(self, args));
    const result = run();
    if (!after) return result;
    quietly(() => after.returned?.(result));
    if (!after.resolved && !after.rejected) return result;
    return settled(
      result,
      (value) => after.resolved?.(value),
      (error) => after.rejected?.(error),
    );
  });
}

/**
 * The page gets the promise that comes after ours. Listening on the side instead would mark a rejection as handled, and
 * the page would lose its `unhandledrejection` event.
 */
function settled(
  result: unknown,
  resolved: (value: unknown) => void,
  rejected: (error: unknown) => void,
): unknown {
  if (!(result instanceof Promise)) return result;
  return apply(nativeThen, result, [
    (value: unknown) => {
      quietly(() => resolved(value));
      return value;
    },
    (error: unknown) => {
      quietly(() => rejected(error));
      throw error;
    },
  ]);
}
