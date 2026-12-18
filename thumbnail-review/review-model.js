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

// The December batch order is fixed so old votes and option numbers stay aligned.
// The shared link supplies the deck ID.
const december = [
  ["How Long Can You Survive With Six Stars in GTA 6?",
    "p33 p15 p60 p28 p6 p57 p17 p14 p5 p3 p4 p10 p7 p8 p9 p12 p13 p16 p18 p19 p20 p21 p22 p23 p24 p25 p26 p27 p29 p30 p31 p32 p34 p35 p36 p37 p38 p39 p40 p41 p42 p43 p44 p45 p46 p47 p48 p49 p50 p51 p52 p53 p54 p55 p56 p58 p59 p61 p62 p63 p64 p65 p66 p67 p68 p69 p70 p71 p72 p73 p74 p75 p76 p77 p78 p79 p80 p81 p82 p83 p84 p85 p86 p87 p88 p89 p90 p91 p92 p93 p94 p95 stokes_six_scratch_06_timed p97 p98 p99 p100 p101".split(" ")],
  ["Beat GTA, Win $1,000,000",
    "p104 p109 p112 p116 p111 p103 p106 p107 p108 p110 p113 p105 p114 p115 p117".split(" ")],
  ["I Built a SECRET $1,000,000 Gaming Room!",
    "p126 p119 p133 p124 p130 p120 p121 p122 p123 p125 p127 p128 p129 p131 p132 p134 p135 p136".split(" ")],
  ["World’s Greatest Video Game",
    "stokes_wg_20261217_01 p148 stokes_wg_20261217_04 p138 stokes_wg_20261217_03 p149 p144 p153 p150 stokes_wg_20261217_02 stokes_wg_20261217_05 p139 p140 p141 p142 p143 p145 p146 p147 p151 p152 p154 p155 p156 p157 p158 p159 p160 p161 p162 p163 p164 p165 p166 p167 p168 p169 p170 p171 p172 p173 p174 p175 p176 p177 p178 p179 p180 p181 p182 p183 p184 p185 p186 p187 p188 p189 p190 p191 p192 p193 p194 p195".split(" ")]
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
    const shortNames = ["Six Stars in GTA 6", "Beat GTA", "Secret Gaming Room", "World’s Greatest Video Game"];
    const index = december.findIndex(group => group[0] === title);
    return { title, name: shortNames[index] || title, items, deck, config: [1, deck, [[title, entries]]] };
  });
}

function demo(origin) {
  return {
    title: presetTitle,
    name: "GTA Cities",
    deck: "",
    config: null,
    items: presetNames.map((name, index) => {
      const stem = `../thumbnail-lab/pitch-cities/option-${String(index + 1).padStart(2, "0")}`;
      return {
        id: `${PRESET}-${index + 1}`,
        number: index + 1,
        label: name,
        image: new URL(`${stem}.jpg`, origin).href,
        source: new URL(`${stem}.jpg`, origin).href
      };
    })
  };
}

export function readLink(href) {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const encoded = hash.get("b");
  const release = hash.get("dec26");
  if (hash.has("b") || release) {
    try {
      const only = hash.get("only");
      const groups = only === null ? december : [december[Number(only)]];
      const config = release ? [1, release, groups] : unpack(encoded);
      const batches = decodeBatches(config);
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
  if (config) {
    const index = config[1] && config[2].length === 1
      ? december.findIndex(group => JSON.stringify(group) === JSON.stringify(config[2][0]))
      : -1;
    if (index >= 0) {
      hash.set("dec26", config[1]);
      hash.set("only", String(index));
    } else hash.set("b", pack(config));
  }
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
