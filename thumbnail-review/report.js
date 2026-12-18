import { LABELS, tally } from "./review-model.js?v=2";
import { get, make, select } from "./ui.js?v=2";
import { downloadReport } from "./download.js?v=2";

const report = get("report");
const dialog = get("print-dialog");
const download = get("download-pdf");
const status = get("print-status");

function createReport({ title, items, votes }, deferred = false) {
  const counts = tally(items, votes);
  const summary = make("header");
  summary.append(
    make("p", "report-brand", "STOKES GAMING   /   THUMBNAIL REVIEW"),
    make("h1", "", title),
    make("p", "report-total",
      `${counts.rated} of ${items.length} reviewed   •   ${counts.yes} Yes   •   ${counts.maybe} Maybe   •   ${counts.no} No   •   ${counts.unrated} unrated`)
  );
  report.replaceChildren(summary);
  for (const item of items) {
    const vote = votes.get(item.id);
    const row = make("article");
    const original = make("a");
    original.href = item.source;
    const image = make("img");
    image.alt = "";
    if (!deferred) image.src = item.image;
    original.append(image);
    const content = make("div", "report-feedback");
    const line = make("div", "report-heading");
    const option = "Option " + String(item.number).padStart(2, "0");
    line.append(make("h2", "", option), make("b", vote?.rating, LABELS[vote?.rating] || "Unrated"));
    content.append(line);
    if (item.label !== option) content.append(make("strong", "", item.label));
    if (vote?.comment?.trim()) content.append(make("p", "", vote.comment.trim()));
    row.append(original, content);
    report.append(row);
  }
}

async function prepare(session) {
  const confirm = get("print-now");
  confirm.disabled = true;
  download.disabled = true;
  download.hidden = false;
  dialog.showModal();
  createReport(session, true);
  const marker = report.firstChild;
  const images = [...report.querySelectorAll("img")];
  let completed = 0;
  let failed = 0;
  function progress() {
    status.textContent = `Preparing thumbnails · ${completed} of ${images.length}`;
  }
  progress();
  // Wait for the actual images even if Overview only loaded the visible rows.
  const pending = images.entries();
  async function loadNext() {
    for (const [index, image] of pending) {
      if (report.firstChild !== marker || !dialog.open) return;
      // Reuse the same loaded image for printing and direct PDF downloads.
      image.crossOrigin = "anonymous";
      image.src = session.items[index].image;
      try {
        await image.decode();
      } catch {
        // Some image hosts only allow ordinary display and browser printing.
        image.removeAttribute("crossorigin");
        image.src = session.items[index].image;
        try {
          await image.decode();
        } catch {
          image.parentElement.textContent = "Open original image";
          failed++;
        }
      }
      if (report.firstChild !== marker) return;
      completed++;
      progress();
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, images.length) }, loadNext));
  if (report.firstChild !== marker || !dialog.open) return;
  const count = images.length;
  const warning = failed ? ` ${failed} unavailable image${failed === 1 ? " has" : "s have"} a source link instead.` : "";
  const printOnly = images.some(image => !image.crossOrigin);
  const instructions = printOnly ? " Choose Print, then Save as PDF." : "";
  status.textContent = `Includes all ${count} option${count === 1 ? "" : "s"} in this set, with thumbnails, votes and comments.${warning}${instructions}`;
  confirm.disabled = false;
  download.disabled = false;
  download.hidden = printOnly;
}

export function setupReport(session) {
  let printing = false;
  let task;
  for (const button of select("[data-export]")) {
    button.addEventListener("click", () => prepare(session()));
  }
  download.addEventListener("click", async () => {
    task = new AbortController();
    const activeTask = task;
    const { signal } = activeTask;
    download.disabled = true;
    const snapshot = session();
    const count = snapshot.items.length;
    const progress = done => {
      if (!signal.aborted) status.textContent = `Creating PDF · ${done} of ${count}`;
    };
    progress(0);
    const timeout = setTimeout(() => {
      if (signal.aborted) return;
      activeTask.abort();
      status.textContent = "The PDF is taking too long. Choose Print, then Save as PDF.";
    }, 60000);
    try {
      await downloadReport(snapshot, [...report.querySelectorAll("img")], signal, progress);
      dialog.close();
    } catch {
      if (signal.aborted) return;
      status.textContent = "Use Print, then Save as PDF to include all images and text in this review.";
      download.hidden = true;
    } finally {
      clearTimeout(timeout);
    }
  });
  get("print-now").addEventListener("click", () => {
    printing = true;
    dialog.close();
    window.print();
  });
  dialog.addEventListener("close", () => {
    task?.abort();
    if (!printing) report.replaceChildren();
  });
  window.addEventListener("beforeprint", () => {
    if (!printing && !dialog.open) createReport(session());
  });
  window.addEventListener("afterprint", () => {
    printing = false;
    if (!dialog.open) report.replaceChildren();
  });
}
