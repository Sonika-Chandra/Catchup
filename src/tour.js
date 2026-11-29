// tour.js — a game-style guided tour. It darkens the page, cuts a bright
// "spotlight" around one element, and explains it in a small card.
// Steps whose element isn't on screen are skipped automatically.

const SETUP_STEPS = [
  { target: "#step1", title: "Tell CatchUp who you are", text: "Type your name, nicknames and teams. CatchUp then spots messages about you, even when people write misspellings or just shortforms." },
  { target: "#step2", title: "Add chats from WhatsApp Web", text: "Open WhatsApp Web, open a group and press the green “Catch up” button. The extension only reads messages already on screen and never sends anything." },
  { target: "#step3", title: "Catch up", text: "Gemini Nano reads the chats right here on your laptop. Your chats are never uploaded." },
  { target: ".topbar-pills", title: "Always private", text: "This badge is a promise: raw chats stay on this device. You can replay this tour from here any time." },
];

const RESULT_STEPS = [
  { target: "#chatList", title: "Your chats", text: "Each chat you add shows up here. The number badge is how many things need you. Pick “All chats” to see everything together." },
  { target: "#addChatBtn", title: "Add more chats", text: "Opens WhatsApp Web. Press “Catch up” in any other group and it joins this list." },
  { target: ".tldr", title: "In short", text: "A 2–3 line summary of each chat, written on-device from the important messages only." },
  { target: ".upnext", title: "Up next", text: "Your three nearest deadlines with a countdown. Click one to open that day." },
  { target: "#statCards", title: "Four lists", text: "Needs you, Dates, Group asks and Decisions. Click a card to switch lists." },
  { target: "#tabBody", title: "Calendar for every chat", tab: "dates", text: "All your chats share one calendar, so clashes show up. Hover a day to preview, click it to see details or add your own to-do, and drag an icon to move a deadline." },
  { target: "#settingsBox", title: "Settings and privacy", text: "Choose “only new messages”, turn on strict privacy so the cloud is never used, or clear everything in one click." },
];

export function createTour({ onTab, onOpenGuide } = {}) {
  const root = document.getElementById("tour");
  const hole = root.querySelector(".tour-hole");
  const tip = root.querySelector(".tour-tip");
  const els = {
    count: tip.querySelector(".tour-count"),
    title: tip.querySelector("h3"),
    text: tip.querySelector(".tour-text"),
    back: tip.querySelector('[data-tour="back"]'),
    next: tip.querySelector('[data-tour="next"]'),
  };
  let steps = [];
  let i = 0;
  let lastFocus = null;

  const visible = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.offsetParent !== null ? el : null;
  };

  function place() {
    const step = steps[i];
    const el = step && visible(step.target);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const pad = 8;
    Object.assign(hole.style, {
      top: `${r.top - pad}px`,
      left: `${r.left - pad}px`,
      width: `${r.width + pad * 2}px`,
      height: `${Math.min(r.height + pad * 2, window.innerHeight - 24)}px`,
    });

    // Put the card below the spotlight, or above, or beside it: wherever it fits.
    const tw = Math.min(340, window.innerWidth - 24);
    tip.style.width = `${tw}px`;
    const th = tip.offsetHeight || 190;
    let top = r.bottom + pad + 12;
    let left = r.left;
    if (top + th > window.innerHeight - 12) top = r.top - pad - 12 - th;
    if (top < 12) {
      top = Math.max(12, Math.min(r.top, window.innerHeight - th - 12));
      left = r.right + pad + 16;
      if (left + tw > window.innerWidth - 12) left = r.left - pad - 16 - tw;
    }
    left = Math.max(12, Math.min(left, window.innerWidth - tw - 12));
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
  }

  function show() {
    const step = steps[i];
    if (step.tab) onTab?.(step.tab);
    const el = visible(step.target);
    if (!el) return go(1); // skip steps that aren't on screen
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    els.count.textContent = `${i + 1} of ${steps.length}`;
    els.title.textContent = step.title;
    els.text.textContent = step.text;
    els.back.hidden = i === 0;
    els.next.textContent = i === steps.length - 1 ? "Finish" : "Next";
    setTimeout(place, 250); // after the smooth scroll settles
    place();
    els.next.focus();
  }

  function go(d) {
    i += d;
    if (i < 0) i = 0;
    if (i >= steps.length) return end(true);
    show();
  }

  function end(finished = false) {
    root.hidden = true;
    document.body.classList.remove("touring");
    window.removeEventListener("resize", place);
    window.removeEventListener("scroll", place, true);
    document.removeEventListener("keydown", onKey);
    lastFocus?.focus?.();
    if (finished && steps === RESULT_STEPS) onOpenGuide?.();
  }

  function onKey(e) {
    if (e.key === "Escape") end();
    if (e.key === "ArrowRight") go(1);
    if (e.key === "ArrowLeft") go(-1);
  }

  tip.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tour]");
    if (!b) return;
    ({ next: () => go(1), back: () => go(-1), skip: () => end() })[b.dataset.tour]();
  });

  return {
    start(kind) {
      steps = (kind === "results" ? RESULT_STEPS : SETUP_STEPS).filter((s) => s.tab || document.querySelector(s.target));
      if (!steps.length) return;
      i = 0;
      lastFocus = document.activeElement;
      root.hidden = false;
      document.body.classList.add("touring");
      window.addEventListener("resize", place);
      window.addEventListener("scroll", place, true);
      document.addEventListener("keydown", onKey);
      show();
    },
    // First visit only. The flag is just "seen: yes", nothing personal.
    startOnce(kind) {
      const key = `catchup-tour-${kind}`;
      try {
        if (localStorage.getItem(key)) return;
        localStorage.setItem(key, "1");
      } catch { /* storage blocked: still show it once per page load */ }
      setTimeout(() => this.start(kind), 600);
    },
  };
}
