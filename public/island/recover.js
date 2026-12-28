// The island whole again after the browser loses its graphics (a driver restart, memory running out, a page long in the background).
// What was on a lost canvas is gone, and what was being made at that moment may be half made. So nothing is patched up: once every
// lost canvas has its graphics back, the page starts over by itself. It never does while
//   - a canvas is still without graphics: if they never return, the page stays as it is, quietly
//   - a card, a project or the trainer is open, or the page is out of sight: it waits for that to end
//   - it has already started over TRIES times without the island standing whole for WELL in between: then it stays as it is, for good.
//     Only the time before a page's first loss counts: after it the island is no longer whole, and only a fresh load makes it so
// The count lives in the tab's history entry, which outlives a reload and needs no storage.
(function () {
  const TRIES = 3, WELL = 5 * 60_000, OURS = "#world, #clouds, #tree";   // the night sky's canvas starts itself again (night-sky.js)
  const lost = new Set();
  let wholeSince = 0, well = false, hurt = false, done = false, timer = 0;
  const busy = () => document.hidden || document.querySelector(".sheet.open, .trainer.open, .moon-card.open, .skyev-card.open");
  function startOver() {
    clearTimeout(timer);
    if (done || lost.size) return;
    if (busy()) { timer = setTimeout(startOver, 500); return; }
    done = true;
    const state = history.state || {}, tries = well ? 0 : state.islandTries || 0;
    if (tries >= TRIES) { console.warn("island: the graphics keep getting lost, so it stays as it is"); return; }
    history.replaceState({ ...state, islandTries: tries + 1 }, "");
    location.reload();
  }
  // heard on the way down to the canvas, so from its first moment on, whoever makes it
  addEventListener("webglcontextlost", (e) => {
    if (!e.target.matches(OURS)) return;
    e.preventDefault();      // without this the browser never brings it back
    if (wholeSince && performance.now() - wholeSince >= WELL) well = true;
    wholeSince = 0; hurt = true;
    lost.add(e.target);
  }, true);
  addEventListener("webglcontextrestored", (e) => { if (lost.delete(e.target)) startOver(); }, true);
  window.RECOVER = { whole() { if (!hurt) wholeSince ||= performance.now(); } };   // told on every frame that has the whole island in it
})();
