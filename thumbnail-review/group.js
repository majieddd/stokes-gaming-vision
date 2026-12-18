import { LABELS } from "./review-model.js?v=2";
import { get, make, thumbnailImage } from "./ui.js?v=3";
import { feedbackError, post, rank } from "./feedback.js?v=3";

const count = (n, label) => n + " " + label + (n === 1 ? "" : "s");

function people(results) {
  const users = new Map(results.map(row => [String(row.reviewer), row.name]));
  const used = new Map();
  for (const [id, name] of users) {
    const n = (used.get(name) || 0) + 1;
    used.set(name, n);
    if (n > 1) users.set(id, name + " (" + n + ")");
  }
  return users;
}

function rankingRow(row, i, names, showImage) {
  const { item, votes, responses, score } = row;
  const article = make("article", "ranking");
  const position = make("b", "rank", votes ? "#" + (i + 1) : "—");
  const preview = make("button", "rank-art");
  preview.setAttribute("aria-label", "Enlarge " + item.label);
  const fallback = make("span", "", "Unavailable");
  fallback.hidden = true;
  preview.append(thumbnailImage(item, fallback, true), fallback);
  preview.onclick = () => showImage(item);
  const info = make("div", "rank-info");
  info.append(make("strong", "", item.label));
  const tally = make("div", "rank-tally");
  for (const rating of ["yes", "maybe", "no"]) {
    tally.append(make("span", rating, row[rating] + " " + LABELS[rating]));
  }
  const grade = make("div", "rank-grade");
  grade.append(make("b", "", votes ? Math.round(score * 100) + "%" : "—"), make("span", "", count(votes, "vote")));
  info.append(grade, tally);
  const entries = make("div", "responses");
  for (const response of responses) {
    const line = make("p");
    line.append(make("strong", "", names.get(String(response.reviewer))),
      make("b", "choice " + (response.rating || "note"), LABELS[response.rating] || "Note"));
    if (response.comment) line.append(make("span", "response-text", response.comment));
    entries.append(line);
  }
  article.append(position, preview, info, entries);
  return article;
}

export function groupView(route, session, showImage) {
  const videos = get("group-video");
  const reviewers = get("group-reviewer");
  const rankings = get("rankings");
  const status = get("group-status");
  const refresh = get("refresh-group");
  let results = [], signature, timer, active = false, loading = false;
  let names = new Map();
  videos.replaceChildren(new Option("All videos", ""), ...route.batches.map((b, i) => new Option(b.name, i)));
  videos.hidden = route.batches.length < 2;
  reviewers.replaceChildren(new Option("All reviewers", ""));
  status.textContent = "";
  rankings.replaceChildren();
  get("group-stats").textContent = "";
  function draw() {
    const rows = results.filter(row => (!videos.value || videos.value === String(row.video))
      && (!reviewers.value || reviewers.value === String(row.reviewer)));
    const total = rows.filter(row => row.rating).length;
    const notes = rows.filter(row => row.comment.trim()).length;
    get("group-stats").textContent = [
      count(new Set(rows.map(row => row.reviewer)).size, "reviewer"), count(total, "vote"), count(notes, "comment")
    ].join(" · ");
    const fragment = document.createDocumentFragment();
    if (!rows.length) {
      const blank = make("div", "panel group-empty");
      if (!results.length) {
        blank.append(make("h3", "", "Waiting for the first review"),
          make("p", "", "Invite reviewers to start the ranking. Each vote and comment will appear here automatically."));
        const invite = make("button", "btn primary", "Invite reviewers");
        invite.onclick = () => get("copy-batch").click();
        blank.append(invite);
      } else blank.append(make("p", "", "No feedback matches these filters."));
      fragment.append(blank);
    }
    route.batches.forEach((batch, i) => {
      const ordered = rank(batch.items, rows.filter(row => row.video === i));
      if (!ordered.length) return;
      const section = make("section", "ranking-section");
      section.append(make("h3", "", batch.title));
      const list = make("div", "panel ranking-list");
      ordered.forEach((row, index) => list.append(rankingRow(row, index, names, showImage)));
      section.append(list);
      fragment.append(section);
    });
    rankings.replaceChildren(fragment);
  }
  async function load() {
    if (!active || loading || document.hidden) return;
    loading = true;
    refresh.disabled = true;
    status.textContent = "Updating…";
    try {
      const access = await session.ready();
      const data = await post("results", access);
      if (!active) return;
      const next = JSON.stringify(data.results);
      if (signature !== next) {
        signature = next;
        results = data.results;
        names = people(results);
        const selected = reviewers.value;
        reviewers.replaceChildren(new Option("All reviewers", ""), ...[...names].map(([id, name]) => new Option(name, id)));
        if (names.has(selected)) reviewers.value = selected;
        draw();
      }
      status.textContent = "Auto-refresh on · " + new Date().toLocaleTimeString();
    } catch (error) {
      if (active) status.textContent = feedbackError(error);
    } finally {
      loading = false;
      if (active) refresh.disabled = false;
    }
  }
  function hide() {
    active = false;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", load);
  }
  return {
    hide,
    show() {
      if (active) return;
      active = true;
      refresh.onclick = load;
      videos.onchange = reviewers.onchange = draw;
      document.addEventListener("visibilitychange", load);
      load();
      timer = setInterval(load, 12000);
    }
  };
}
