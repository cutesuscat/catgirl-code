// oxlint-disable effecttsgo/global-timers, effecttsgo/global-date -- The pet page steps frames and hover delays with plain timers.
import { ipcRenderer } from "electron";
import type { CatPetSnapshot, CatPetThread } from "@t3tools/contracts/catPet";
import {
  CAT_PET_ICONS,
  CAT_PET_KIND_LABELS,
  CAT_PET_LIST_MAX,
  CAT_PET_LOOK_ICONS,
  CatPetPlayer,
  catPetDotColors,
  catPetStatusLine,
  catPetTaskCounts,
  catPetTaskLook,
  type CatPetAnimation,
  type CatPetIconName,
  type CatPetTaskCounts,
} from "@t3tools/shared/catPetSprite";

import {
  CAT_PET_CARD_INSET,
  CAT_PET_PAGE_CHANNEL,
  CAT_PET_RENDER_CHANNEL,
  type CatPetPageMessage,
  type CatPetRenderMessage,
} from "./catPet/catPetChannels.ts";

const send = (message: CatPetPageMessage) => ipcRenderer.send(CAT_PET_PAGE_CHANNEL, message);
/** Passing over her on the way somewhere else doesn't open the pill. */
const OPEN_MS = 70;
/** The gap between her and the pill, or the pill and the list, is crossed without closing it. */
const CLOSE_MS = 320;
/** The list closes this long after the pointer leaves her, the pill and the list. */
const LIST_CLOSE_MS = 1200;
/** A new needs-you shows her fully this long, or until she has looked. */
const ALERT_MS = 30_000;
const SVG = "http://www.w3.org/2000/svg";
const PILL_IDLE_WIDTH = 44;
const PILL_STATUS_PAD = 14;
const PILL_OPEN_PAD = 8;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className !== "") node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name: CatPetIconName): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  for (const d of CAT_PET_ICONS[name]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** Up to three breathing dots for working runs (then one dot and the count), one warm dot for
 * what needs her (with a count past one), and a green check for unseen finishes. */
/** Her running dots in her own colour, and needs-you / done moved off it if they would clash. */
function setDotColors(accent: string | null): void {
  const colors = catPetDotColors(accent);
  const root = document.documentElement.style;
  for (const [theme, suffix] of [
    ["light", ""],
    ["dark", "-dark"],
  ] as const) {
    const values = colors?.[theme];
    for (const name of ["work", "ask", "ok"] as const) {
      const value = values?.[name] ?? null;
      if (value === null) root.removeProperty(`--pet-${name}${suffix}`);
      else root.setProperty(`--pet-${name}${suffix}`, value);
    }
  }
}

function statusDots(target: HTMLElement, counts: CatPetTaskCounts): void {
  const nodes: HTMLElement[] = [];
  if (counts.working > 0) {
    const shown = counts.working > 3 ? 1 : counts.working;
    for (let i = 0; i < shown; i++) nodes.push(element("span", "dot work"));
    if (counts.working > 3) nodes.push(element("span", "num", String(counts.working)));
  }
  if (counts.attention > 0) {
    nodes.push(element("span", "dot ask"));
    if (counts.attention > 1) nodes.push(element("span", "num", String(counts.attention)));
  }
  if (counts.done > 0) {
    const check = element("span", "dot ok");
    check.append(icon("check"));
    nodes.push(check);
  }
  target.replaceChildren(...nodes);
}

const LOOK_WORDS = {
  "needs-you": "Needs you",
  limited: "Usage limit",
  failed: "Failed",
  working: "Working",
  done: "Done",
} as const;

function badge(thread: CatPetThread): HTMLElement {
  const look = catPetTaskLook(thread.kind);
  const node = element("span", `badge ${look}`);
  if (look !== "working") node.append(icon(CAT_PET_LOOK_ICONS[look]));
  return node;
}

/** The title, or with titles hidden a muted word for its state. */
function titleNode(thread: CatPetThread): HTMLElement {
  return thread.title === ""
    ? element("span", "title word", LOOK_WORDS[catPetTaskLook(thread.kind)])
    : element("span", "title", thread.title);
}

window.addEventListener("DOMContentLoaded", () => {
  const fade = document.getElementById("fade")!;
  const pet = document.getElementById("pet")!;
  const sheet = document.getElementById("sheet") as HTMLImageElement;
  const pill = document.getElementById("pill")!;
  const mini = document.getElementById("mini")!;
  const bar = document.getElementById("bar")!;
  const newChat = document.getElementById("new")!;
  const tasks = document.getElementById("tasks")!;
  const tasksDots = tasks.querySelector<HTMLElement>(".dots")!;
  const list = document.getElementById("list")!;
  const toast = document.getElementById("toast")!;
  const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  newChat.append(icon("pencil"));
  newChat.title = "New chat";
  tasks.querySelector(".chev")!.append(icon("chevron"));

  let current: CatPetRenderMessage | null = null;
  let art: NonNullable<CatPetRenderMessage["pet"]> | null = null;
  let playingKey = "";
  let scale = 1;
  let pointerOver = false;
  let inside = false;
  let overToast = false;
  let open = false;
  let openTimer: ReturnType<typeof setTimeout> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  let listTimer: ReturnType<typeof setTimeout> | null = null;
  let alertCount = 0;
  let alertUntil = 0;
  let alertTimer: ReturnType<typeof setTimeout> | null = null;
  let statusKey = "";
  let listKey = "";
  let toastId: number | null = null;
  const widths = { status: PILL_IDLE_WIDTH, open: 0 };

  const clear = (timer: ReturnType<typeof setTimeout> | null) => {
    if (timer !== null) clearTimeout(timer);
    return null;
  };

  const isSolid = (target: EventTarget | null) =>
    target instanceof Node &&
    (pet.contains(target) ||
      pill.contains(target) ||
      (current?.panel === "list" && list.contains(target)) ||
      (current !== null && current.toast !== null && toast.contains(target)));

  // Opacity is a style on her and the pill, with a CSS transition; the list and pop-up are never
  // faded. She shows fully while pointed at, held, with her list or menu open, and for ALERT_MS
  // after a new needs-you unless she looks or it is answered sooner.
  const updateOpacity = () => {
    if (current === null) return;
    const engaged =
      inside || current.panel !== "none" || current.menuOpen || current.state === "held";
    if (engaged) alertUntil = 0;
    const full = engaged || Date.now() < alertUntil || current.opacity >= 1;
    fade.style.opacity = full ? "" : String(current.opacity);
  };
  const trackAlert = (render: CatPetRenderMessage) => {
    const asking = render.snapshot?.mood === "needs-you" ? render.snapshot.needsYou : 0;
    if (asking > alertCount) {
      alertUntil = Date.now() + ALERT_MS;
      alertTimer = clear(alertTimer);
      alertTimer = setTimeout(() => {
        alertTimer = null;
        updateOpacity();
      }, ALERT_MS);
    } else if (asking === 0) {
      // Answered elsewhere: nothing is left to see.
      alertUntil = 0;
    }
    alertCount = asking;
  };

  const player = new CatPetPlayer(
    {
      setTimeout: (callback, ms) => setTimeout(callback, ms),
      clearTimeout: (h) => clearTimeout(h as never),
    },
    (animation: CatPetAnimation, frame: number) => {
      if (art === null) return;
      const x = -Math.round(frame * art.spec.cell.width * scale);
      const y = -Math.round(animation.row * art.spec.cell.height * scale);
      sheet.style.transform = `translate(${x}px, ${y}px)`;
    },
  );

  const sizePill = () => {
    pill.style.width = `${open ? widths.open : widths.status}px`;
  };
  const setOpen = (next: boolean) => {
    if (next === open) return;
    open = next;
    pill.classList.toggle("open", open);
    document.body.classList.toggle("pill-open", open);
    sizePill();
  };

  /** Opens while the pointer is on her, the pill or the list, and while the list is open. */
  const settleOpen = () => {
    if (current?.state === "held") {
      // Picked up: the pill closes at once and stays closed until she is put down.
      openTimer = clear(openTimer);
      closeTimer = clear(closeTimer);
      setOpen(false);
      return;
    }
    const want = inside || current?.panel === "list";
    if (want === open) {
      openTimer = clear(openTimer);
      closeTimer = clear(closeTimer);
      return;
    }
    if (want) {
      closeTimer = clear(closeTimer);
      openTimer ??= setTimeout(() => {
        openTimer = null;
        setOpen(true);
      }, OPEN_MS);
    } else {
      openTimer = clear(openTimer);
      closeTimer ??= setTimeout(() => {
        closeTimer = null;
        setOpen(false);
      }, CLOSE_MS);
    }
  };

  const settleList = () => {
    if (current?.panel === "list" && !inside) {
      listTimer ??= setTimeout(() => {
        listTimer = null;
        if (current?.panel === "list" && !inside) send({ type: "list", open: false });
      }, LIST_CLOSE_MS);
    } else {
      listTimer = clear(listTimer);
    }
  };

  const setInside = (next: boolean, target: EventTarget | null) => {
    const onToast = next && target instanceof Node && toast.contains(target);
    if (onToast !== overToast) {
      overToast = onToast;
      send({ type: "toast-hover", on: onToast });
    }
    // The pop-up is not her: pointing at it doesn't open the pill.
    const nextInside = next && !onToast;
    if (nextInside === inside) return;
    inside = nextInside;
    updateOpacity();
    settleOpen();
    settleList();
  };

  const openThread = (thread: CatPetThread) =>
    send({ type: "open", environmentId: thread.environmentId, threadId: thread.threadId });

  const buildList = (snapshot: CatPetSnapshot | null) => {
    const threads = (snapshot?.threads ?? []).slice(0, CAT_PET_LIST_MAX);
    const key = JSON.stringify(threads);
    if (key === listKey) return;
    listKey = key;
    list.replaceChildren(
      ...threads.map((thread) => {
        const row = element("div", "row");
        row.title = [thread.title || CAT_PET_KIND_LABELS[thread.kind], thread.machine]
          .filter((part) => part !== "")
          .join(" · ");
        row.append(badge(thread), titleNode(thread), element("span", "machine", thread.machine));
        row.addEventListener("click", () => openThread(thread));
        return row;
      }),
    );
  };

  const placeCard = (node: HTMLElement, render: CatPetRenderMessage, fill: boolean) => {
    const slot = render.layout.card;
    if (slot === null) return;
    const width = slot.width - CAT_PET_CARD_INSET * 2;
    node.style.top = `${slot.y + CAT_PET_CARD_INSET}px`;
    if (fill) {
      node.style.left = `${slot.x + CAT_PET_CARD_INSET}px`;
      node.style.width = `${width}px`;
      return;
    }
    // The pop-up is as wide as its words; it stays centred under her, or hugs her side.
    node.style.width = "";
    node.style.maxWidth = `${width}px`;
    const own = Math.min(node.offsetWidth, width);
    const left =
      slot.placement === "below"
        ? slot.x + CAT_PET_CARD_INSET + (width - own) / 2
        : slot.placement === "left"
          ? slot.x + CAT_PET_CARD_INSET + width - own
          : slot.x + CAT_PET_CARD_INSET;
    node.style.left = `${Math.round(left)}px`;
  };

  const showToast = (render: CatPetRenderMessage) => {
    const next = render.toast;
    document.body.classList.toggle("toast", next !== null && render.layout.card !== null);
    if (next === null) {
      toastId = null;
      document.body.classList.remove("toast-in");
      if (overToast) setInside(false, null);
      return;
    }
    if (next.id !== toastId) {
      toastId = next.id;
      toast.replaceChildren(badge(next.thread), titleNode(next.thread));
      toast.title = next.thread.machine;
      toast.onclick = () => openThread(next.thread);
      document.body.classList.remove("toast-in");
      placeCard(toast, render, false);
      requestAnimationFrame(() => document.body.classList.add("toast-in"));
    } else {
      placeCard(toast, render, false);
    }
    toast.toggleAttribute("data-below", render.layout.card?.placement === "below");
    toast.classList.toggle("fading", next.fading);
  };

  const reduced = (render: CatPetRenderMessage) =>
    render.motion === "reduced" ||
    (render.motion === "system" && reducedQuery.matches) ||
    (render.stillWhenIdle && render.state === "idle");

  const apply = (render: CatPetRenderMessage) => {
    current = render;
    trackAlert(render);
    updateOpacity();
    if (render.pet !== null && render.pet !== art) {
      art = render.pet;
      sheet.src = art.sheetUrl;
      playingKey = "";
      setDotColors(art.spec.accent);
    }
    if (art === null) return;
    const still = reduced(render) || render.paused;
    document.body.classList.toggle("still", still);
    scale = render.petSize.width / art.spec.cell.width;
    pet.style.left = `${render.layout.pet.x}px`;
    pet.style.top = `${render.layout.pet.y}px`;
    pet.style.width = `${render.petSize.width}px`;
    pet.style.height = `${render.petSize.height}px`;
    sheet.style.width = `${Math.round(art.sheetWidth * scale)}px`;
    sheet.style.height = `${Math.round(art.sheetHeight * scale)}px`;
    sheet.classList.toggle("pixelated", art.spec.imageRendering === "pixelated");
    const animation = art.spec.animations[render.state];
    pet.classList.toggle("dim", animation.dim === true);
    pet.classList.toggle("held", render.state === "held");

    // The pill and its dots.
    pill.style.left = `${render.layout.pill.x}px`;
    pill.style.top = `${render.layout.pill.y}px`;
    const counts = catPetTaskCounts(render.snapshot);
    const line = catPetStatusLine(render.snapshot, { now: new Date() });
    const key = `${counts.working}|${counts.attention}|${counts.done}|${line}`;
    if (key !== statusKey) {
      statusKey = key;
      statusDots(mini, counts);
      statusDots(tasksDots, counts);
      const any = counts.working + counts.attention + counts.done > 0;
      pill.classList.toggle("status", any);
      pill.title = line;
      tasks.title = line;
      widths.status = any
        ? Math.max(PILL_IDLE_WIDTH, Math.ceil(mini.offsetWidth) + PILL_STATUS_PAD)
        : PILL_IDLE_WIDTH;
      widths.open = Math.ceil(bar.offsetWidth) + PILL_OPEN_PAD;
      sizePill();
    }

    document.body.classList.toggle("list", render.panel === "list" && render.layout.card !== null);
    if (render.panel === "list") {
      buildList(render.snapshot);
      placeCard(list, render, true);
      list.toggleAttribute("data-below", render.layout.card?.placement === "below");
    }
    showToast(render);
    settleOpen();
    settleList();

    const playKey = `${art.spec.id}|${render.state}|${reduced(render)}|${render.paused}`;
    if (playKey === playingKey) return;
    playingKey = playKey;
    if (render.paused) player.stop();
    else player.play(animation, { reduced: reduced(render) });
  };

  ipcRenderer.on(CAT_PET_RENDER_CHANNEL, (_event, render: CatPetRenderMessage) => apply(render));
  reducedQuery.addEventListener("change", () => {
    if (current !== null) {
      playingKey = "";
      apply(current);
    }
  });

  document.addEventListener("pointermove", (event) =>
    setInside(isSolid(event.target), event.target),
  );
  window.addEventListener("mouseout", (event) => {
    if (event.relatedTarget === null) setInside(false, null);
  });

  // macOS and Windows forward moves over the transparent window; only what is drawn is solid.
  document.addEventListener("mousemove", (event) => {
    if (current?.clickThrough !== true) return;
    const over = isSolid(document.elementFromPoint(event.clientX, event.clientY));
    if (over === pointerOver) return;
    pointerOver = over;
    send({ type: "pointer", over });
  });

  pet.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    pet.setPointerCapture(event.pointerId);
    send({ type: "press" });
  });
  pet.addEventListener("pointerup", (event) => {
    if (event.button !== 0) return;
    send({ type: "release" });
  });
  for (const target of [pet, pill]) {
    target.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      send({ type: "menu" });
    });
  }
  newChat.addEventListener("click", () => send({ type: "new-thread" }));
  tasks.addEventListener("click", () => send({ type: "list", open: current?.panel !== "list" }));

  send({ type: "ready" });
});
