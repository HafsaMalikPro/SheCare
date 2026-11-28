/** Blocks until the E2E API reports ready, so the worker never starts against a database being reset. */
const url = `${process.env.API_URL}/health/ready`;
const deadline = Date.now() + 90_000;
(async function poll() {
  try {
    const res = await fetch(url);
    if (res.ok) return;
  } catch {
    /* not up yet */
  }
  if (Date.now() > deadline) {
    console.error(`API not ready at ${url}`);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 500));
  return poll();
})();
