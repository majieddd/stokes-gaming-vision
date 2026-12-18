export const VOTES = ["yes", "maybe", "no"];
export const LABELS = { yes: "Yes", maybe: "Maybe", no: "No" };
export const MAX_COMMENT = 1000;
export const MAX_LINK_LENGTH = 16000;
const ID = /^[A-Za-z0-9_-]{2,100}$/;
const PRESET = "gta-cities";
const presetTitle = "I Played GTA in Every GTA City";
const presetNames = [
  "Same corner, two worlds", "Three cities, one road", "Gaming on Miami beach",
  "Vice City comes alive", "The city in my hands"
];

function webImage(raw) {
  if (typeof raw !== "string" || raw.length > 1800) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return null;
  }
  return null;
}

export function customConfig(title, lines) {
  const name = title.trim();
  const entered = lines.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const images = [...new Set(entered.map(webImage))];
  if (!name || name.length > 160) throw new Error("Enter a video title of up to 160 characters.");
  if (!images.length || images.includes(null)) throw new Error("Use a valid HTTPS image URL on every line.");
  if (images.length > 40) throw new Error("Use up to 40 unique images in a custom batch.");
  return [1, "", [[name, images]]];
}

function unpack(encoded) {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length > MAX_LINK_LENGTH) throw new Error();
  const bytes = Uint8Array.from(atob(encoded.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function pack(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBatches(config) {
  if (!Array.isArray(config) || config.length !== 3 || config[0] !== 1) throw new Error();
  const [, deck, groups] = config;
  if ((deck !== "" && !ID.test(deck)) || typeof deck !== "string" || !Array.isArray(groups) || !groups.length || groups.length > 15) throw new Error();
  return groups.map(group => {
    const [title, entries] = Array.isArray(group) ? group : [];
    if (typeof title !== "string" || !title.trim() || title.length > 160 || !Array.isArray(entries) || !entries.length || entries.length > 250) throw new Error();
    const seen = new Set();
    const items = entries.map((entry, index) => {
      if (typeof entry !== "string" || seen.has(entry) || (deck ? !ID.test(entry) : !webImage(entry))) throw new Error();
      seen.add(entry);
      const source = deck ? `https://docs.google.com/presentation/d/${deck}` : "";
      return {
        id: entry,
        number: index + 1,
        label: `Option ${String(index + 1).padStart(2, "0")}`,
        image: deck ? `${source}/export/jpeg?pageid=${entry}` : webImage(entry),
        source: deck ? `${source}/edit#slide=id.${entry}` : webImage(entry)
      };
    });
    return { title, items, deck, config: [1, deck, [[title, entries]]] };
  });
}

function demo(origin) {
  return {
    title: presetTitle,
    deck: "",
    config: null,
    items: presetNames.map((name, index) => {
      const stem = `../thumbnail-lab/pitch-cities/option-${String(index + 1).padStart(2, "0")}`;
      return {
        id: `${PRESET}-${index + 1}`,
        number: index + 1,
        label: name,
        image: new URL(`${stem}-preview.webp`, origin).href,
        source: new URL(`${stem}.jpg`, origin).href
      };
    })
  };
}

export function readLink(href) {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const encoded = hash.get("b");
  if (hash.has("b")) {
    try {
      const batches = decodeBatches(unpack(encoded));
      const requested = Number(hash.get("video"));
      const selected = Number.isInteger(requested) && requested >= 0 && requested < batches.length ? requested : 0;
      return { batches, selected, topOnly: hash.get("set") !== "all", error: "" };
    } catch {
      return { batches: [demo(url)], selected: 0, topOnly: false, error: "This batch link is invalid. The sample batch is open instead." };
    }
  }
  return { batches: [demo(url)], selected: 0, topOnly: false, error: "" };
}

export function makeLink(href, config, topOnly = false) {
  const url = new URL(href);
  url.search = "";
  const hash = new URLSearchParams();
  if (config) hash.set("b", pack(config));
  if (config?.[1]) hash.set("set", topOnly ? "top" : "all");
  url.hash = hash.toString();
  if (url.href.length > MAX_LINK_LENGTH) throw new Error("These image links make the batch link too long. Use fewer or shorter links.");
  return url.href;
}

export function readVotes(raw, validItems) {
  const result = new Map();
  try {
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return result;
    const validIds = new Set(validItems.map(item => item.id));
    for (const entry of entries) {
      if (!Array.isArray(entry)) continue;
      const [id, rating, comment] = entry;
      if (validIds.has(id) && (rating === "" || VOTES.includes(rating)) && typeof comment === "string") {
        result.set(id, { rating, comment: comment.slice(0, MAX_COMMENT) });
      }
    }
  } catch {
    return result;
  }
  return result;
}

export function tally(items, votes) {
  const counts = { yes: 0, maybe: 0, no: 0, unrated: 0, rated: 0 };
  for (const item of items) {
    const rating = votes.get(item.id)?.rating;
    if (rating) {
      counts[rating]++;
      counts.rated++;
    } else counts.unrated++;
  }
  return counts;
}

export function resultsText(title, items, votes, url) {
  const counts = tally(items, votes);
  const heading = [
    title,
    `${counts.rated}/${items.length} reviewed · ${counts.yes} Yes · ${counts.maybe} Maybe · ${counts.no} No · ${counts.unrated} Unrated`,
    `Batch: ${url}`
  ];
  const rows = items.flatMap(item => {
    const record = votes.get(item.id);
    if (!record?.rating && !record?.comment.trim()) return [];
    const index = String(item.number).padStart(2, "0");
    const choice = LABELS[record.rating] || "Unrated";
    const label = item.label === `Option ${index}` ? "" : ` · ${item.label}`;
    const comment = record.comment.trim().replace(/\n/g, "\n   ");
    return [`#${index} ${choice}${label}\n   ${item.source}${comment ? `\n   ${comment}` : ""}`];
  });
  return [...heading, "", ...rows].join("\n");
}

export function predictSwipe(x, y, threshold = 64) {
  if (Math.abs(x) >= threshold && Math.abs(x) > Math.abs(y) * 1.15) return x < 0 ? "no" : "yes";
  if (y >= threshold && y > Math.abs(x)) return "maybe";
  return "";
}
