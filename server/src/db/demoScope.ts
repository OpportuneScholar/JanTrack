import { AsyncLocalStorage } from 'async_hooks';

/**
 * Per-request demo database scope.
 *
 * When a judge uses an isolated demo account, every model call made while
 * handling that request must run against the dedicated demo database instead
 * of the production database. AsyncLocalStorage keeps this scope isolated to
 * the request chain. Code that runs outside a demo scope (all normal
 * production users, public pages and background jobs) always uses the
 * production connection.
 */
export interface DemoScope {
  dbName: string;
  models: Record<string, any>;
}

const storage = new AsyncLocalStorage<DemoScope>();

export function currentDemoScope(): DemoScope | undefined {
  return storage.getStore();
}

export function isDemoScopeActive(): boolean {
  return Boolean(storage.getStore());
}

export function runWithDemoScope<T>(scope: DemoScope, fn: () => T): T {
  return storage.run(scope, fn);
}

/**
 * Wraps a Mongoose model so that static calls are delegated to the
 * model bound to the demo connection when a demo scope is active.
 * Outside a demo scope the original production model is used unchanged.
 */
export function scopedModel<T extends object>(name: string, primary: T): T {
  return new Proxy(primary, {
    get(target, prop, receiver) {
      const scope = storage.getStore();
      const scoped = scope?.models?.[name];
      if (scoped) {
        const value = Reflect.get(scoped, prop, scoped);
        return typeof value === 'function' ? value.bind(scoped) : value;
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
