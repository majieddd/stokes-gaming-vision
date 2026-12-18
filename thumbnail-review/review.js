import {
  VOTES, LABELS, MAX_COMMENT, customConfig, makeLink, predictSwipe, readLink, readVotes, resultsText, tally
} from "./review-model.js";

const get = id => document.getElementById(id);
const select = selector => [...document.querySelectorAll(selector)];
const make = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};

const card = get("swipe-card");
const cardImage = get("card-image");
const stamp = get("swipe-stamp");
const previewDialog = get("preview-dialog");
const memory = new Map();
const optionName = item => `Option ${String(item.number).padStart(2, "0")}`;
const emptyVote = () => ({ rating: "", comment: "" });
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const devices = {
  mobile: { name: "Mobile", columns: 1, description: "Single-column home feed" },
  tablet: { name: "Tablet", columns: 2, description: "Two-column home feed" },
  desktop: { name: "Desktop", columns: 3, description: "Three-column home feed" },
  tv: { name: "TV", columns: 4, description: "Across-the-room browsing row" }
};

let route;
let batch;
let mode = "review";
let topOnly;
let storageKey;
let votes = new Map();
let history = [];
let lastRated = null;
let current = null;
let previewItem = null;
let previewMode = "auto";
let commentItem = null;
let drag = null;
let animating = null;
let suppressClickUntil = 0;
let toastTimer;

const activeItems = () => topOnly ? batch.items.slice(0, 5) : batch.items;

function save() {
  const snapshot = JSON.stringify([...votes].map(([id, { rating, comment }]) => [id, rating, comment]));
  memory.set(storageKey, snapshot);
  try {
    localStorage.setItem(storageKey, snapshot);
  } catch {
    get("storage-note").textContent = "Browser storage is unavailable. Copy your results before closing.";
  }
}

function loadBatch(selected, top) {
  route.selected = selected;
  batch = route.batches[selected];
  topOnly = Boolean(batch.deck && batch.items.length > 5 && top);
  storageKey = "stokes.thumbnail-review.v1:" + JSON.stringify([batch.deck, batch.title, batch.items.map(item => item.id).sort()]);
  let raw = memory.get(storageKey) ?? null;
  get("storage-note").textContent = "Votes and comments save in this browser.";
  try {
    raw = localStorage.getItem(storageKey) ?? raw;
  } catch {
    get("storage-note").textContent = "Browser storage is unavailable. Copy your results before closing.";
  }
  votes = readVotes(raw, batch.items);
  history = [];
  lastRated = null;
  get("overview-filter").value = "all";
  renderBatchControls();
  setView("review");
}

function renderBatchControls() {
  const batchControl = get("batch-select");
  batchControl.replaceChildren(...route.batches.map((item, index) => new Option(item.title, String(index))));
  batchControl.value = String(route.selected);
  if (route.batches.length === 1) batchControl.setAttribute("title", batch.title);
  else batchControl.removeAttribute("title");
  get("scope-control").hidden = !batch.deck || batch.items.length <= 5;
  const scope = get("scope-select");
  scope.replaceChildren(new Option("Top 5", "top"), new Option(`All ${batch.items.length}`, "all"));
  scope.value = topOnly ? "top" : "all";
  const source = get("source-deck");
  source.hidden = !batch.deck;
  if (batch.deck) source.href = `https://docs.google.com/presentation/d/${batch.deck}/edit`;
}

function setRoute() {
  drag = null;
  if (animating) animating.cancel();
  animating = null;
  card.style.transform = "";
  stamp.hidden = true;
  route = readLink(location.href);
  const error = get("route-error");
  error.hidden = !route.error;
  error.textContent = route.error;
  loadBatch(route.selected, route.topOnly);
}

function updateLocation() {
  if (!route.batches[0].config) return;
  const params = new URLSearchParams(location.hash.slice(1));
  params.set("video", String(route.selected));
  params.set("set", topOnly ? "top" : "all");
  window.history.replaceState(null, "", "#" + params.toString());
}

function setView(view) {
  mode = view;
  const reviewing = view === "review";
  get("page-title").textContent = reviewing ? "Thumbnail review" : "Session overview";
  get("page-description").textContent = reviewing
    ? "Swipe through a batch and record what you’d click."
    : "Edit your votes and comments, then copy the results to send back.";
  get("review-panel").hidden = !reviewing;
  get("overview-panel").hidden = reviewing;
  get("gesture-hint").hidden = !reviewing;
  for (const [name, tab] of [["review", get("review-tab")], ["overview", get("overview-tab")]]) {
    if (name === view) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  render();
}

function stats() {
  const items = activeItems();
  const counts = tally(items, votes);
  get("overview-count").textContent = counts.rated;
  get("progress").max = items.length;
  get("progress").value = counts.rated;
  get("percent-label").textContent = Math.round(100 * counts.rated / items.length) + "%";
  get("progress-label").textContent = `${counts.rated} of ${items.length} reviewed`;
  for (const rating of VOTES) get(`${rating}-count`).textContent = counts[rating];
  get("overview-summary").textContent = `${counts.rated}/${items.length} reviewed · ${counts.yes} Yes · ${counts.maybe} Maybe · ${counts.no} No`;
}

function render() {
  stats();
  if (mode === "overview") renderOverview();
  else renderReview();
}

function renderReview() {
  const items = activeItems();
  const next = items.find(item => !votes.get(item.id)?.rating) ?? null;
  const changedImage = next?.image !== current?.image;
  current = next;
  card.hidden = !current;
  get("finished").hidden = Boolean(current);
  get("rating-controls").hidden = !current;
  get("undo").disabled = history.length === 0;
  for (const button of select("#quick-devices button")) button.disabled = !current;
  if (current) {
    if (changedImage) {
      cardImage.hidden = false;
      get("card-image-error").hidden = true;
      cardImage.src = current.image;
    }
    card.setAttribute("aria-label", `Open device preview for ${current.label}`);
    get("card-position").textContent = `Thumbnail ${items.indexOf(current) + 1} of ${items.length}`;
    get("card-option").textContent = current.label;
    get("card-title").textContent = batch.title;
  } else {
    get("card-position").textContent = `${items.length} of ${items.length} reviewed`;
  }
  const last = lastRated && votes.get(lastRated.id);
  get("after-vote").hidden = !last?.rating;
  if (last?.rating) {
    get("last-vote").textContent = `${optionName(lastRated)} · ${LABELS[last.rating]}`;
    get("comment-button").textContent = last.comment ? "Edit comment" : "＋ Add comment";
  }
}

function thumbnailImage(item, fallback, lazy = false) {
  const image = make("img");
  image.alt = "";
  image.decoding = "async";
  if (lazy) image.loading = "lazy";
  image.addEventListener("error", () => {
    image.hidden = true;
    fallback.hidden = false;
  });
  image.src = item.image;
  return image;
}

function renderOverview() {
  const filter = get("overview-filter").value;
  const items = activeItems().filter(item => {
    const rating = votes.get(item.id)?.rating || "unrated";
    return filter === "all" || rating === filter;
  });
  const results = get("results");
  if (!items.length) {
    results.replaceChildren(make("p", "empty-results", "No thumbnails match this filter."));
    return;
  }
  const fragment = document.createDocumentFragment();
  for (const item of items) {
    const record = votes.get(item.id) ?? emptyVote();
    const row = make("article", "result-row");
    const imageButton = make("button", "result-image");
    imageButton.type = "button";
    imageButton.setAttribute("aria-label", `Preview ${item.label}`);
    const fallback = make("span", "", "Image unavailable");
    fallback.hidden = true;
    imageButton.append(thumbnailImage(item, fallback, true), fallback);
    imageButton.addEventListener("click", () => openPreview(item, "auto"));

    const details = make("div", "result-details");
    const title = make("strong", "", item.label);
    const link = make("a", "", "Open source ↗");
    link.href = item.source;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const buttons = make("div", "result-votes");
    buttons.setAttribute("role", "group");
    buttons.setAttribute("aria-label", `Vote for ${item.label}`);
    for (const vote of ["no", "maybe", "yes"]) {
      const button = make("button", `result-vote ${vote}`, LABELS[vote]);
      button.type = "button";
      button.setAttribute("aria-pressed", String(record.rating === vote));
      button.title = "Select again to clear the vote";
      button.addEventListener("click", () => {
        const rating = votes.get(item.id)?.rating === vote ? "" : vote;
        update(item, { rating });
        stats();
        if (filter !== "all" && (rating || "unrated") !== filter) {
          renderOverview();
          get("overview-filter").focus();
        } else {
          for (const choice of buttons.children) choice.setAttribute("aria-pressed", String(choice === button && Boolean(rating)));
        }
        notify(`${optionName(item)} · ${LABELS[rating] || "Vote cleared"}`, false);
      });
      buttons.append(button);
    }
    details.append(title, link, buttons);
    const commentLabel = make("label", "result-comment", "Comment");
    const comment = make("textarea");
    comment.rows = 2;
    comment.maxLength = MAX_COMMENT;
    comment.value = record.comment;
    comment.placeholder = "Add feedback";
    comment.setAttribute("aria-label", `Comment for ${item.label}`);
    comment.addEventListener("input", () => update(item, { comment: comment.value }));
    commentLabel.append(comment);
    row.append(imageButton, details, commentLabel);
    fragment.append(row);
  }
  results.replaceChildren(fragment);
}

function update(item, changes) {
  const record = { ...(votes.get(item.id) ?? emptyVote()), ...changes };
  if (record.rating || record.comment) votes.set(item.id, record);
  else votes.delete(item.id);
  save();
}

function notify(message, visible = true) {
  get("announcement").textContent = message;
  if (visible) {
    const toast = get("toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2500);
  }
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    notify(message);
  } catch {
    const input = get("copy-fallback");
    input.value = text;
    get("copy-dialog").showModal();
    input.select();
  }
}

async function rate(vote, animate = true) {
  if (!current || animating || mode !== "review" || drag) return;
  const item = current;
  const focusedCard = document.activeElement === card;
  if (animate && !reduceMotion.matches) {
    const end = vote === "maybe" ? "translateY(42%)" : `translateX(${vote === "no" ? "-" : ""}48%) rotate(${vote === "no" ? "-" : ""}8deg)`;
    const movement = card.animate([
      { transform: card.style.transform || "none", opacity: 1 },
      { transform: end, opacity: 0 }
    ], { duration: 165, easing: "ease-in", fill: "both" });
    animating = movement;
    try {
      await movement.finished;
    } catch {
      return;
    } finally {
      movement.cancel();
      if (animating === movement) animating = null;
    }
  }
  card.style.transform = "";
  stamp.hidden = true;
  history.push({ item, oldRating: votes.get(item.id)?.rating ?? "" });
  lastRated = item;
  update(item, { rating: vote });
  render();
  if (!current && mode === "review") get("finished-overview").focus({ preventScroll: true });
  else if (focusedCard && mode === "review") card.focus({ preventScroll: true });
  notify(`${optionName(item)} marked ${LABELS[vote]}. You can add a comment.`, false);
}

function changeScope(top) {
  if (animating || drag) {
    get("scope-select").value = topOnly ? "top" : "all";
    return;
  }
  topOnly = top;
  history = [];
  lastRated = null;
  get("overview-filter").value = "all";
  updateLocation();
  render();
}

function bestDevice() {
  const { innerWidth, innerHeight } = window;
  const screenWidth = window.screen.width;
  const screenHeight = window.screen.height;
  if (/SMART-TV|SmartTV|HbbTV|Tizen|Web0S|WebOS|AFT|GoogleTV|BRAVIA|AppleTV|Roku/i.test(navigator.userAgent)) return "tv";
  if (matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1) {
    const shortestSide = Math.min(screenWidth, screenHeight, innerWidth, innerHeight);
    return shortestSide < 600 ? "mobile" : "tablet";
  }
  if (innerWidth < 600) return "mobile";
  if (innerWidth < 1000) return "tablet";
  return "desktop";
}

function renderPreview() {
  if (!previewItem) return;
  const size = previewMode === "auto" ? bestDevice() : previewMode;
  const device = devices[size];
  for (const button of select("#preview-modes button")) {
    button.setAttribute("aria-pressed", String(button.dataset.device === previewMode));
  }
  get("preview-mode-label").textContent = `${previewMode === "auto" ? "Auto · " : ""}${device.name} · ${device.description} · simulated`;
  const shell = make("div", `device-shell ${size}`);
  const header = make("div", "feed-top", "Video feed");
  header.append(make("span", "", device.name));
  const grid = make("div", "feed-grid");
  const tile = make("div", "feed-item");
  const art = make("div", "feed-art");
  const fallback = make("span", "image-error", "Image unavailable");
  fallback.hidden = true;
  art.append(thumbnailImage(previewItem, fallback), fallback);
  tile.append(art, make("div", "feed-title", batch.title), make("div", "feed-channel", "Stokes Gaming"));
  grid.append(tile);
  for (let index = 1; index < device.columns; index++) {
    const placeholder = make("div", "feed-ghost");
    placeholder.setAttribute("aria-hidden", "true");
    placeholder.append(make("div"), make("span"), make("span"));
    grid.append(placeholder);
  }
  shell.append(header, grid);
  get("device-preview").replaceChildren(shell);
  get("preview-source").href = previewItem.source;
}

function openPreview(item, device) {
  if (!item) return;
  previewItem = item;
  previewMode = device;
  renderPreview();
  if (!previewDialog.open) previewDialog.showModal();
}

cardImage.addEventListener("error", () => {
  cardImage.hidden = true;
  get("card-image-error").hidden = false;
});

card.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.isPrimary || animating || drag) return;
  drag = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false };
});
card.addEventListener("pointermove", event => {
  if (drag?.pointer !== event.pointerId) return;
  const x = event.clientX - drag.startX;
  const y = event.clientY - drag.startY;
  if (!drag.moved && Math.hypot(x, y) < 9) return;
  if (!drag.moved) {
    drag.moved = true;
    card.setPointerCapture(event.pointerId);
  }
  const choice = predictSwipe(x, y);
  const vertical = Math.max(-22, y * .75);
  card.style.transform = `translate(${x * .76}px, ${vertical}px) rotate(${Math.max(-14, Math.min(14, x / 17))}deg)`;
  stamp.hidden = !choice;
  stamp.className = `stamp ${choice}`;
  stamp.textContent = LABELS[choice] ?? "";
});

function endDrag(event, canceled = false) {
  if (drag?.pointer !== event.pointerId) return;
  const { moved, startX, startY } = drag;
  drag = null;
  if (card.hasPointerCapture(event.pointerId)) card.releasePointerCapture(event.pointerId);
  if (moved) suppressClickUntil = performance.now() + 320;
  const choice = moved && !canceled && predictSwipe(event.clientX - startX, event.clientY - startY);
  if (choice) rate(choice);
  else {
    card.style.transform = "";
    stamp.hidden = true;
  }
}
window.addEventListener("pointerup", event => endDrag(event));
window.addEventListener("pointercancel", event => endDrag(event, true));
card.addEventListener("lostpointercapture", event => {
  if (event.target === card) endDrag(event, true);
});
card.addEventListener("click", event => {
  if (animating || (event.detail && performance.now() < suppressClickUntil)) return;
  openPreview(current, "auto");
});

for (const button of select("[data-vote]")) button.addEventListener("click", () => rate(button.dataset.vote));
for (const button of select("#quick-devices button")) button.addEventListener("click", () => openPreview(current, button.dataset.device));
for (const button of select("#preview-modes button")) {
  button.addEventListener("click", () => {
    previewMode = button.dataset.device;
    renderPreview();
  });
}
for (const button of select("[data-close]")) button.addEventListener("click", () => button.closest("dialog").close());

const keyboardVotes = { ArrowLeft: "no", ArrowRight: "yes", ArrowDown: "maybe" };
document.addEventListener("keydown", event => {
  if (mode !== "review" || event.repeat || event.altKey || event.metaKey || event.ctrlKey || !current) return;
  if (document.querySelector("dialog[open]") || event.target.closest("input, textarea, select, [contenteditable]")) return;
  const vote = keyboardVotes[event.key];
  if (!vote) return;
  event.preventDefault();
  rate(vote);
});

get("undo").addEventListener("click", () => {
  if (!history.length || animating || drag) return;
  const { item, oldRating } = history.pop();
  update(item, { rating: oldRating });
  lastRated = history.at(-1)?.item ?? null;
  render();
  notify(`Undid vote for ${optionName(item)}.`);
});
get("comment-button").addEventListener("click", () => {
  commentItem = lastRated;
  if (!commentItem) return;
  get("comment-option").textContent = `${optionName(commentItem)} · ${LABELS[votes.get(commentItem.id)?.rating] ?? "Unrated"}`;
  get("comment-value").value = votes.get(commentItem.id)?.comment ?? "";
  get("comment-dialog").showModal();
  get("comment-value").focus();
});
get("comment-form").addEventListener("submit", event => {
  event.preventDefault();
  if (!commentItem) return;
  update(commentItem, { comment: get("comment-value").value.trim() });
  get("comment-dialog").close();
  render();
  notify("Comment saved.");
});

get("review-tab").addEventListener("click", () => setView("review"));
get("overview-tab").addEventListener("click", () => setView("overview"));
get("finished-overview").addEventListener("click", () => {
  setView("overview");
  get("overview-tab").focus();
});
get("overview-filter").addEventListener("change", renderOverview);
get("batch-select").addEventListener("change", event => {
  if (animating || drag) {
    renderBatchControls();
    return;
  }
  loadBatch(Number(event.target.value), true);
  updateLocation();
});
get("scope-select").addEventListener("change", event => changeScope(event.target.value === "top"));
get("copy-batch").addEventListener("click", () => {
  copyText(makeLink(location.href, batch.config, topOnly), "Batch link copied.");
});
get("copy-results").addEventListener("click", () => {
  const text = resultsText(batch.title, activeItems(), votes, makeLink(location.href, batch.config, topOnly));
  copyText(text, "Results copied. Paste them into a message to send back.");
});

get("create-batch").addEventListener("click", () => {
  get("builder-error").hidden = true;
  get("builder-dialog").showModal();
});
get("builder-form").addEventListener("submit", event => {
  event.preventDefault();
  try {
    const config = customConfig(get("builder-title").value, get("builder-links").value);
    const url = makeLink(location.href, config);
    get("builder-dialog").close();
    window.history.pushState(null, "", url);
    setRoute();
    get("copy-batch").focus();
    notify("Batch ready to share.");
  } catch (error) {
    get("builder-error").textContent = error.message;
    get("builder-error").hidden = false;
  }
});

window.addEventListener("resize", () => {
  if (previewDialog.open && previewMode === "auto") renderPreview();
});
window.addEventListener("hashchange", setRoute);
setRoute();
