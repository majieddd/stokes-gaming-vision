import { LABELS, tally } from "./review-model.js?v=2";

// Load the PDF renderer and its fonts on demand. Both files are pinned to their
// expected contents. Rendering, including reviewer comments, runs in the browser.
let renderer;
function loadScript(file, hash) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.20/" + file;
    script.integrity = "sha384-" + hash;
    script.crossOrigin = "anonymous";
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}

async function loadRenderer() {
  await loadScript("pdfmake.min.js", "G23ofMOEI98f9UnroUBjDi6Ll55Y5E6bOX4VAMJo0nIbuQRIxzn0g4athUOb58zs");
  await loadScript("vfs_fonts.js", "pyX89Hpbc+Q69oqX3uaEmH7wTLnvQn7R4DbEWPR/LruraqU74R3W8U+HWS51oh/G");
  return window.pdfMake;
}

function embedImage(image) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(640 / image.naturalWidth, 360 / image.naturalHeight, 1);
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.93);
}

function row(item, record, image) {
  const name = "Option " + String(item.number).padStart(2, "0");
  const choice = record?.rating;
  const colors = { yes: "#146443", no: "#ad2d3d", maybe: "#8a5107" };
  const text = [
    { text: [
      { text: name, bold: true, fontSize: 13 },
      { text: "    " + (LABELS[choice] || "Unrated"), bold: true, color: colors[choice] || "#575e6d" }
    ], margin: [0, 4, 0, 7] }
  ];
  if (name !== item.label) text.push({ text: item.label, bold: true, margin: [0, 0, 0, 5] });
  if (record?.comment?.trim()) text.push({ text: record.comment.trim(), lineHeight: 1.15 });
  return [{ image, fit: [178, 100], link: item.source }, { stack: text }];
}

export async function downloadReport({ title, items, votes }, images, signal, progress) {
  const counts = tally(items, votes);
  const summary = `${counts.rated} of ${items.length} reviewed    •    ${counts.yes} Yes    •    ${counts.maybe} Maybe    •    ${counts.no} No    •    ${counts.unrated} unrated`;
  // Let the browser's print engine handle scripts outside the bundled Latin
  // font and exceptionally tall comments rather than drop glyphs or split text.
  const copy = [title, ...items.map(item => votes.get(item.id)?.comment || "")];
  if (copy.some(text => /[^\u0009\u000a\u000d\u0020-\u007e\u00a0-\u017f\u2010-\u2027]/u.test(text) || text.split("\n").length > 25)) {
    throw new Error("native-print");
  }

  renderer ??= loadRenderer().catch(error => {
    renderer = null;
    throw error;
  });
  const pdf = await renderer;
  const rows = [];
  for (let i = 0; i < items.length; i++) {
    signal.throwIfAborted();
    const item = items[i];
    rows.push(row(item, votes.get(item.id), embedImage(images[i])));
    progress(rows.length);
    if (i % 4 === 3) await new Promise(resolve => setTimeout(resolve, 0));
  }
  signal.throwIfAborted();
  const document = pdf.createPdf({
    info: { title: title + " | Thumbnail review" },
    pageSize: "LETTER",
    pageMargins: [36, 50, 36, 32],
    defaultStyle: { fontSize: 10.5, color: "#191b20" },
    header: (page, pages) => ({
      columns: [
        { text: "STOKES GAMING    /    THUMBNAIL REVIEW", color: "#555c6a", bold: true },
        { text: page + " / " + pages, alignment: "right", color: "#555c6a" }
      ],
      margin: [36, 24, 36, 0], fontSize: 9
    }),
    content: [
      { text: title, fontSize: 19, bold: true },
      { text: summary, margin: [0, 8, 0, 14], color: "#3d444e" },
      {
        table: { widths: [185, "*"], body: rows, dontBreakRows: true },
        layout: {
          hLineColor: i => i === 0 ? "#191b20" : "#d8dbe1",
          hLineWidth: i => i === 0 ? 1.4 : 0.6,
          vLineWidth: () => 0,
          paddingTop: () => 10,
          paddingBottom: () => 10,
          paddingLeft: column => column ? 10 : 0,
          paddingRight: () => 0
        }
      }
    ]
  });
  const blob = await new Promise(resolve => document.getBlob(resolve));
  signal.throwIfAborted();
  const link = window.document.createElement("a");
  link.href = URL.createObjectURL(blob);
  const name = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  link.download = (name || "thumbnail") + "-review.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
