// "See the fleet": a glass pill on the island that opens the fleet kitchen (/kitchen) in a card on this
// same page, so the visitor never leaves the site. Esc, the close button or a click outside closes it.
(() => {
  const css = `
  .fleet-pill { position: fixed; right: calc(24px + env(safe-area-inset-right, 0px)); bottom: calc(18px + env(safe-area-inset-bottom, 0px)); z-index: 7;
    display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border: 0; border-radius: 999px; cursor: pointer; font: inherit; font-size: 13px; letter-spacing: .03em;
    color: rgba(255,255,255,.9); text-shadow: 0 1px 8px rgba(0,0,0,.3); background: rgba(12,20,34,.26); -webkit-backdrop-filter: blur(14px) saturate(1.3); backdrop-filter: blur(14px) saturate(1.3);
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.22), inset 0 1px 0 rgba(255,255,255,.28), 0 6px 24px rgba(0,0,0,.18); transition: background .3s, box-shadow .3s, opacity .6s; }
  .fleet-pill:hover { background: rgba(12,20,34,.38); box-shadow: inset 0 0 0 1px rgba(255,255,255,.34), inset 0 1px 0 rgba(255,255,255,.36), 0 6px 24px rgba(0,0,0,.2); }
  /* the local time shares this corner: it sits just left of the pill, never under it */
  .local-time { right: calc(38px + var(--fleet-w, 112px) + env(safe-area-inset-right, 0px)); }
  @media (pointer: coarse), (max-width: 700px) { .local-time { right: calc(24px + var(--fleet-w, 126px) + env(safe-area-inset-right, 0px)); bottom: calc(22px + env(safe-area-inset-bottom, 0px)); } }
  @media (max-width: 372px) { .local-time { right: calc(20px + env(safe-area-inset-right, 0px)); bottom: calc(62px + env(safe-area-inset-bottom, 0px)); } }
  body.tree-intro .fleet-pill, body.sheet-up .fleet-pill { opacity: .15; pointer-events: none; }
  .fleet-veil { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center; padding: 3vh 3vw; background: rgba(4,8,16,.5);
    -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
  .fleet-veil.open { display: flex; }
  .fleet-card { position: relative; width: min(1180px, 100%); height: min(760px, 100%); border-radius: 22px; overflow: hidden; background: #0b1220;
    box-shadow: inset 0 0 0 1px rgba(255,255,255,.2), 0 24px 80px rgba(0,0,0,.5); }
  .fleet-card iframe { width: 100%; height: 100%; border: 0; display: block; }
  .fleet-x { position: absolute; top: 10px; right: 10px; z-index: 2; width: 34px; height: 34px; border: 0; border-radius: 50%; cursor: pointer; color: #fff; font-size: 18px; line-height: 1;
    background: rgba(12,20,34,.5); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
  @media (pointer: coarse), (max-width: 700px) { .fleet-pill { min-height: 44px; padding: 10px 18px; font-size: 14px; right: calc(14px + env(safe-area-inset-right, 0px)); bottom: calc(14px + env(safe-area-inset-bottom, 0px)); }
    .fleet-veil { padding: 0; } .fleet-card { width: 100%; height: 100%; border-radius: 0; } .fleet-x { width: 44px; height: 44px; top: calc(10px + env(safe-area-inset-top, 0px)); right: 10px; font-size: 22px; } }`;
  const style = document.createElement("style"); style.textContent = css; document.head.appendChild(style);
  const pill = document.createElement("button"); pill.className = "fleet-pill"; pill.type = "button"; pill.textContent = "See the fleet";
  const veil = document.createElement("div"); veil.className = "fleet-veil"; veil.setAttribute("role", "dialog"); veil.setAttribute("aria-label", "The fleet kitchen");
  const card = document.createElement("div"); card.className = "fleet-card";
  const x = document.createElement("button"); x.className = "fleet-x"; x.type = "button"; x.setAttribute("aria-label", "Close"); x.textContent = "×";
  card.appendChild(x); veil.appendChild(card);
  let frame = null;
  const open = () => { if (!frame) { frame = document.createElement("iframe"); frame.title = "The fleet kitchen"; frame.src = "/kitchen"; card.appendChild(frame); } veil.classList.add("open"); x.focus(); };
  const close = () => { veil.classList.remove("open"); pill.focus(); };
  pill.addEventListener("click", open); x.addEventListener("click", close);
  veil.addEventListener("click", (e) => { if (e.target === veil) close(); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && veil.classList.contains("open")) close(); });
  document.body.append(pill, veil);
  const fit = () => document.documentElement.style.setProperty("--fleet-w", pill.offsetWidth + "px");
  fit(); new ResizeObserver(fit).observe(pill);
})();
