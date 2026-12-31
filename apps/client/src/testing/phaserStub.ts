/**
 * Phaser for a test with no browser (#601). The real module reads `window` as it loads, and the client reaches it at
 * load time only for classes to extend (`Phaser.Scene`, `Phaser.GameObjects.Container`) and names to read
 * (`Phaser.Scenes.Events.SHUTDOWN`). This stands in for it: every name, however deep, is one empty constructor.
 * A test that needs a scene or a game object to do something hands the code under test its own.
 *
 *   vi.mock('phaser', async () => (await import('../testing/phaserStub.js')).phaserStub());
 */
export function phaserStub(): { default: unknown } {
  const base = function (): void {
    // An empty constructor: a class that extends it gets nothing from it.
  };
  const stub: unknown = new Proxy(base, {
    get: (target, key): unknown => (key in target ? Reflect.get(target, key) : stub),
  });
  return { default: stub };
}
