export function startQueueJobs(runtime, reportFailure, canRun = () => true) {
  let running;
  let stopped = false;
  let nextSweep = performance.now() + 5000;

  async function run(phase, work) {
    const started = performance.now();
    try {
      await work();
    } catch (error) {
      reportFailure(error, {
        phase,
        elapsedMs: Math.round(performance.now() - started),
      });
    }
  }

  async function cycle() {
    try {
      if (performance.now() >= nextSweep) {
        nextSweep = performance.now() + 5000;
        await run("expiry sweep", runtime.sweep);
      }
      if (!stopped) await run("queue tick", () => runtime.tick(reportFailure));
    } finally {
      running = undefined;
    }
  }
  const timer = setInterval(() => {
    if (running || stopped || !canRun()) return;
    running = cycle();
  }, 1000).unref();

  return () => {
    stopped = true;
    clearInterval(timer);
    return running;
  };
}
