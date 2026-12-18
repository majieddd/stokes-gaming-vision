import {
  VOTES, LABELS, MAX_COMMENT, customConfig, makeLink, predictSwipe, readLink, readVotes, resultsText, tally
} from "./review-model.js?v=2";
import { get, icon, make, select, thumbnailImage } from "./ui.js?v=2";
import { openPreview, setupFeed } from "./feed.js?v=2";
import { setupReport } from "./report.js?v=2";

for (const placeholder of select("[data-icon]")) {
  const glyph = icon(placeholder.dataset.icon);
  glyph.classList.add(...placeholder.classList);
  placeholder.replaceWith(glyph);
}

const card = get("swipe-card");
const cardImage = get("card-image");
const stamp = get("swipe-stamp");
const memory = new Map();
const optionName = item => `Option ${String(item.number).padStart(2, "0")}`;
const emptyVote = () => ({ rating: "", comment: "" });
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const queue = get("queue-list");
const moreMenu = get("more-menu");

let route;
let batch;
let mode = "review";
let topOnly;
let storageKey;
let votes = new Map();
let undoStack = [];
let lastRated = null;
let current = null;
let highlighted = null;
let commentItem = null;
let queueItems;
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
    get("storage-note").textContent = "Unsaved · Copy results before closing";
  }
}

function loadBatch(selected, top) {
  route.selected = selected;
  batch = route.batches[selected];
  topOnly = Boolean(batch.deck && batch.items.length > 5 && top);
  storageKey = "stokes.thumbnail-review.v1:" + JSON.stringify([batch.deck, batch.title, batch.items.map(item => item.id).sort()]);
  let raw = memory.get(storageKey) ?? null;
  get("storage-note").textContent = "Saved on this device";
  try {
    raw = localStorage.getItem(storageKey) ?? raw;
  } catch {
    get("storage-note").textContent = "Unsaved · Copy results before closing";
  }
  votes = readVotes(raw, batch.items);
  undoStack = [];
  highlighted = null;
  lastRated = null;
  get("overview-filter").value = "all";
  renderBatchControls();
  setView("review");
}

function renderBatchControls() {
  const batchControl = get("batch-select");
  batchControl.replaceChildren(...route.batches.map((item, index) => new Option(item.title, String(index))));
  batchControl.value = String(route.selected);
  batchControl.disabled = route.batches.length === 1;
  get("video-name").textContent = batch.name;
  get("batch-control").title = batch.title;
  get("scope-name").textContent = topOnly ? "Top 5" : "All " + batch.items.length;
  get("scope-control").hidden = !batch.deck || batch.items.length <= 5;
  const scope = get("scope-select");
  scope.replaceChildren(new Option("Top 5", "top"), new Option(`All ${batch.items.length}`, "all"));
  scope.value = topOnly ? "top" : "all";
  const source = get("source-deck");
  source.hidden = !batch.deck;
  if (batch.deck) source.href = `https://docs.google.com/presentation/d/${batch.deck}/edit`;
}

function setRoute() {
  for (const dialog of select("dialog[open]")) dialog.close();
  moreMenu.hidePopover();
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
  if (animating || drag) return;
  mode = view;
  const reviewing = view === "review";
  get("page-title").textContent = reviewing ? "Thumbnail review" : "Session overview";
  get("review-panel").hidden = !reviewing;
  get("overview-panel").hidden = reviewing;
  get("simulation-note").hidden = !reviewing;
  for (const [name, tab] of [["review", get("review-tab")], ["overview", get("overview-tab")]]) {
    if (name === view) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  render();
}

function stats() {
  const items = activeItems();
  const counts = tally(items, votes);
  for (const bar of [get("progress"), get("mobile-progress")]) {
    bar.max = items.length;
    bar.value = counts.rated;
  }
  get("progress-label").textContent = counts.rated + " / " + items.length;
  for (const rating of VOTES) get(rating + "-count").textContent = counts[rating];
  const summary = `${counts.yes} Yes · ${counts.maybe} Maybe · ${counts.no} No`;
  get("overview-summary").textContent = `${counts.rated} of ${items.length} reviewed · ${summary}`;
  get("final-tally").textContent = summary;
}

function render() {
  stats();
  if (mode === "overview") renderOverview();
  else renderReview();
}

function buildQueue(items) {
  const rows = items.map(item => {
    const row = make("button", "queue-row");
    const preview = make("span", "queue-art");
    const fallback = make("span", "", "Unavailable");
    fallback.hidden = true;
    preview.append(thumbnailImage(item, fallback, item.number > 5), fallback);
    const text = make("span", "queue-copy");
    text.append(make("strong", "", optionName(item)), make("span", "queue-status"));
    row.append(preview, text, make("span", "queue-state"));
    row.addEventListener("click", () => {
      if (animating || drag) return;
      highlighted = item;
      renderReview();
      if (matchMedia("(max-width: 820px)").matches) {
        get("swipe-stage").scrollIntoView({ block: "center", behavior: reduceMotion.matches ? "auto" : "smooth" });
      }
    });
    return row;
  });
  queue.replaceChildren(...rows);
  queue.scrollTop = 0;
}

function refreshQueue(items) {
  if (items.length !== queue.children.length || queueItems !== batch.items) {
    buildQueue(items);
    queueItems = batch.items;
  }
  items.forEach((item, i) => {
    const row = queue.children[i];
    const record = votes.get(item.id);
    const choice = record?.rating;
    const active = item === current;
    row.className = "queue-row " + (choice || "pending");
    row.setAttribute("aria-current", String(active));
    row.querySelector(".queue-status").textContent = choice ? LABELS[choice] : active ? "Reviewing" : "Unrated";
    const state = row.querySelector(".queue-state");
    state.replaceChildren();
    if (record?.comment?.trim()) state.append(icon("comment"));
    if (active) state.append(icon("play"));
    else if (choice) state.append(icon({ yes: "check", no: "close", maybe: "question" }[choice]));
    if (active) {
      const rect = row.getBoundingClientRect();
      const box = queue.getBoundingClientRect();
      if (rect.top < box.top) queue.scrollTop += rect.top - box.top;
      if (rect.bottom > box.bottom) queue.scrollTop += rect.bottom - box.bottom;
    }
  });
}

function renderReview() {
  const items = activeItems();
  const next = highlighted || items.find(item => !votes.get(item.id)?.rating) || null;
  const changed = current?.image !== next?.image;
  current = next;
  card.hidden = !current;
  get("finished").hidden = Boolean(current);
  get("rating-controls").hidden = !current;
  get("undo").disabled = !undoStack.length;
  const last = lastRated && votes.get(lastRated.id);
  get("after-vote").hidden = !last?.rating;
  get("last-undo").hidden = Boolean(current) || !undoStack.length;
  get("gesture-hint").hidden = !current || Boolean(last?.rating);
  for (const button of select(".devices button")) button.disabled = !current && !lastRated;
  if (current) {
    if (changed) loadArtwork();
    get("card-title").textContent = batch.title;
    get("card-source").href = current.source;
    get("card-position").textContent = optionName(current) + " of " + items.length;
    get("current-comment").classList.toggle("has-note", Boolean(votes.get(current.id)?.comment));
    for (const button of select("[data-vote]")) {
      button.setAttribute("aria-pressed", String(button.dataset.vote === votes.get(current.id)?.rating));
    }
  } else {
    get("card-position").textContent = items.length + " reviewed";
  }
  if (last?.rating) {
    get("last-vote").textContent = optionName(lastRated) + " · " + LABELS[last.rating];
    get("comment-button").textContent = last.comment ? "Edit comment" : "Add comment";
  }
  refreshQueue(items);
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
    imageButton.addEventListener("click", () => openPreview(item, batch.title));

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
        undoStack = undoStack.filter(entry => entry.item !== item);
        if (lastRated === item) lastRated = null;
        if (highlighted === item) highlighted = null;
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
    details.append(title, buttons, link);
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

async function rate(vote) {
  if (!current || animating || mode !== "review" || drag) return;
  if (cardImage.hidden || !cardImage.complete || !cardImage.naturalWidth) {
    card.style.transform = "";
    stamp.hidden = true;
    notify(cardImage.hidden ? "Tap the thumbnail to retry or choose another option in the queue." : "The thumbnail is still loading.");
    return;
  }
  const item = current;
  const focusedCard = card.contains(document.activeElement);
  if (!reduceMotion.matches) {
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
  undoStack.push({ item, oldRating: votes.get(item.id)?.rating ?? "" });
  lastRated = item;
  highlighted = null;
  update(item, { rating: vote });
  render();
  if (!current && mode === "review") get("finished-overview").focus({ preventScroll: true });
  else if (focusedCard && mode === "review") get("card-art").focus({ preventScroll: true });
  if (vote === "maybe") openComment(item, true);
  notify(`${optionName(item)} marked ${LABELS[vote]}. You can add a comment.`, false);
}

function changeScope(top) {
  if (animating || drag) {
    get("scope-select").value = topOnly ? "top" : "all";
    return;
  }
  topOnly = top;
  renderBatchControls();
  undoStack = [];
  highlighted = null;
  lastRated = null;
  get("overview-filter").value = "all";
  updateLocation();
  render();
}

function openComment(item, followUp = false) {
  if (!item || animating || drag) return;
  commentItem = item;
  const record = votes.get(item.id);
  get("comment-heading").textContent = followUp ? "What would make it a yes?" : "Your comment";
  get("comment-art").src = item.image;
  get("comment-option").textContent = [optionName(item), LABELS[record?.rating]].filter(Boolean).join(" · ");
  get("comment-title").textContent = batch.title;
  get("comment-value").value = record?.comment ?? "";
  get("comment-cancel").textContent = followUp ? "Skip" : "Cancel";
  get("comment-dialog").showModal();
  get("comment-value").focus();
}

function showImage(item = current) {
  if (!item) return;
  get("image-only").src = item.image;
  get("image-only").alt = item.label;
  get("image-dialog").showModal();
}

function launchPreview(device) {
  if (!animating) openPreview(current || lastRated, batch.title, device);
}

setupFeed(launchPreview, showImage);
setupReport(() => ({ title: batch.title, items: activeItems(), votes }));
get("auto-preview").addEventListener("click", () => launchPreview("auto"));
get("video-info").addEventListener("click", () => launchPreview("auto"));
function viewArtwork() {
  if (cardImage.hidden) loadArtwork();
  else if (cardImage.complete) showImage();
}
get("card-art").addEventListener("click", viewArtwork);
get("menu-zoom").addEventListener("click", viewArtwork);
get("menu-preview").addEventListener("click", () => launchPreview("auto"));
get("show-help").addEventListener("click", () => get("help-dialog").showModal());
moreMenu.addEventListener("click", () => moreMenu.hidePopover());
moreMenu.addEventListener("toggle", event => {
  if (event.newState !== "open") return;
  const anchor = get("card-more").getBoundingClientRect();
  moreMenu.style.top = Math.min(anchor.bottom, innerHeight - moreMenu.offsetHeight - 12) + "px";
  moreMenu.style.left = Math.max(8, anchor.right - moreMenu.offsetWidth) + "px";
});

function loadArtwork() {
  for (const button of select("[data-vote]")) button.disabled = true;
  get("card-art").setAttribute("aria-busy", "true");
  get("card-art").setAttribute("aria-label", "View thumbnail only");
  cardImage.hidden = false;
  get("card-image-error").hidden = true;
  cardImage.alt = current.label;
  cardImage.src = current.image;
}
cardImage.addEventListener("load", () => {
  for (const button of select("[data-vote]")) button.disabled = false;
  get("card-art").setAttribute("aria-busy", "false");
});
cardImage.addEventListener("error", () => {
  get("card-art").setAttribute("aria-busy", "false");
  get("card-art").setAttribute("aria-label", "Thumbnail unavailable. Retry loading.");
  cardImage.hidden = true;
  get("card-image-error").hidden = false;
});

card.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.isPrimary || animating || drag || event.target.closest("#card-more")) return;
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
  if (animating || (event.detail && performance.now() < suppressClickUntil)) {
    event.stopPropagation();
    event.preventDefault();
  }
}, true);

for (const button of select("[data-vote]")) button.addEventListener("click", () => rate(button.dataset.vote));
for (const button of select("[data-close]")) button.addEventListener("click", () => button.closest("dialog").close());

const keyboardVotes = { ArrowLeft: "no", ArrowRight: "yes", ArrowDown: "maybe" };
document.addEventListener("keydown", event => {
  if (mode !== "review" || event.repeat || event.altKey || event.metaKey || event.ctrlKey || !current) return;
  if (document.querySelector("dialog[open]") || event.target.closest("input, textarea, select, [contenteditable]")) return;
  if (moreMenu.matches(":popover-open")) return;
  if (event.key.toLowerCase() === "c") return openComment(current);
  if (event.key.toLowerCase() === "z") return undo();
  const vote = keyboardVotes[event.key];
  if (!vote) return;
  event.preventDefault();
  rate(vote);
});

function undo() {
  if (!undoStack.length || animating || drag) return;
  const { item, oldRating } = undoStack.pop();
  highlighted = item;
  update(item, { rating: oldRating });
  lastRated = undoStack.at(-1)?.item ?? null;
  render();
  notify(`Undid vote for ${optionName(item)}.`);
}
get("undo").addEventListener("click", undo);
get("last-undo").addEventListener("click", undo);
get("current-comment").addEventListener("click", () => openComment(current));
get("comment-button").addEventListener("click", () => openComment(lastRated));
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
for (const button of select("[data-copy]")) button.addEventListener("click", () => {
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


window.addEventListener("hashchange", setRoute);
setRoute();
