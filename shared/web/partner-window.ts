// What the runtime leaves open while a visitor finishes something in a partner's window.
interface Clock { pause(): void; resume(): void }
interface Composition { deadline: number; clock?: Clock }
interface Receipt { status: string; error?: string }
interface Runtime {
  _makeCtx(options: { composition?: Composition }): unknown;
  actions: {
    register(scope: unknown, definition: { effect?: string }, execute?: (...args: unknown[]) => Promise<unknown>): unknown;
    execute(...args: unknown[]): Promise<Receipt[] | null>;
  };
}

/**
 * Each message gives the agents 90 seconds. The runtime stops that clock while a visitor answers a
 * card in the chat, but not while they sign in and confirm in a partner's window. Without this, an
 * application that took longer went through and the chat reported a failure.
 * And a window that never opened is no "unknown": nothing was sent.
 */
export function waitForPartnerWindows(engine: Runtime) {
  let turn: Composition | undefined;
  const makeCtx = engine._makeCtx.bind(engine), register = engine.actions.register.bind(engine.actions), execute = engine.actions.execute.bind(engine.actions);
  engine._makeCtx = (options) => { turn = options.composition; return makeCtx(options); };
  // Only a partner's action comes with a function that runs it. A read opens no window.
  engine.actions.register = (scope, definition, run) => register(scope, definition, !run || definition.effect === "read" ? run : async (...args) => {
    const now = turn, from = Date.now();
    now?.clock?.pause();
    try { return await run(...args); } finally { if (now) { now.deadline += Date.now() - from; now.clock?.resume(); } }
  });
  engine.actions.execute = async (...args) => {
    const receipts = await execute(...args);
    return receipts && receipts.map((r) => (r.status !== "unknown" || !/action not started|no action was sent/.test(r.error || "") ? r
      : { ...r, status: "cancelled", error: "The window did not open. Nothing was sent and nothing changed." }));
  };
}
