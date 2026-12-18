import { get, icon, make, select, thumbnailImage } from "./ui.js?v=2";

// Public channel photos and video IDs from the creators' YouTube pages.
// Counts and ages describe the sample feed and stay fixed between options.
const profiles = {
  "Stokes Gaming": "ytc/AIdro_licRUYkb1mqyEXaQPq67wtqgk7qinfWOEvc6gjnsSofu4",
  "MrBeast Gaming": "ytc/AIdro_lMiSL6eHqg2dVxvll6mVMeXo1qVak4TZ4_7mEWdobRRCk",
  "PrestonPlayz": "ytc/AIdro_lsdcmmUcwdYIBXTz4H3bae3QalHQcbCHg9aJs6ve4HZZM",
  "Caylus": "kblANfSEZOqoxF7ksSS978scYK8_x8dnlVwTLzCOOAZTTeQS9tg-EGrSbtiJ7FeJ721qdDtHMLA",
  "FoltynPlays": "sSLTg18iI6d0mxwM_vC1ara0xWvZjhnp-6UVRDlmxktUxt7NVfeDgPtz1QgZ6LzLXdkfJshLAA"
};

const videos = [
  ["Caylus", "7RLePLnkvZo", "Collecting Decillionaire Supercars in GTA 6!", "11:53", "156K", "20 hours"],
  ["MrBeast Gaming", "YJ6MBae2ODE", "GTA 6 Without Breaking Any Laws!", "42:34", "68M", "12 days"],
  ["PrestonPlayz", "XsD1LvoSfjg", "Minecraft But You PAINT The World!", "21:10", "928K", "7 days"],
  ["FoltynPlays", "kWlveZtDu_M", "ROBLOX FLOOD A HOUSE!", "11:33", "1.2M", "7 days"],
  ["MrBeast Gaming", "kJu5VMN3yow", "I Survived 100 Days on One Block", "30:35", "74M", "3 months"],
  ["Caylus", "4R-hqu1OLaY", "I Hunted Every Legendary Animal in GTA 6", "43:59", "624K", "3 days"],
  ["FoltynPlays", "al4D3opz3C0", "ROBLOX +1 HEAT A KNIFE!", "14:08", "2.3M", "8 days"],
  ["PrestonPlayz", "AMTA0u9Brio", "Built a House inside BED in Minecraft…", "21:07", "2.7M", "1 month"],
  ["Caylus", "AJBTkxZuMnU", "I Robbed a Supercar Shipment in GTA 6", "14:28", "280K", "4 days"],
  ["MrBeast Gaming", "ymCHX_Dcc-U", "I Survived 100 Hours In GTA 6", "30:21", "95M", "4 weeks"],
  ["PrestonPlayz", "bgGyCVbTOv8", "Flooding the World to Prank My Friends in Minecraft!", "20:04", "1.3M", "3 weeks"],
  ["FoltynPlays", "45JOM4cvVQ4", "ROBLOX PIXEL LEGENDS..", "14:12", "187K", "5 days"],
  ["MrBeast Gaming", "nM21hVqvhmk", "If You Escape, You Win $1,000,000", "25:12", "66M", "1 month"],
  ["Caylus", "FGgMG-I5h_U", "I Busted 38 MYTHS in GTA 6", "30:28", "709K", "6 days"],
  ["FoltynPlays", "HPxNEHxmyLs", "ROBLOX KIDNAP A STREAMER!", "13:22", "275K", "1 day"],
  ["PrestonPlayz", "6L2dMhJ-G10", "From POOR to MILLIONAIRE Chunk In Minecraft!", "23:53", "932K", "6 days"]
].map(([channel, id, title, duration, views, age]) => ({
  channel, title, duration, stats: `${views} views • ${age} ago`,
  image: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`
}));

const sample = { channel: "Stokes Gaming", duration: "18:42", stats: "284K views • 1 hour ago" };
const modes = {
  mobile: { name: "Mobile", count: 5 },
  tablet: { name: "Tablet", count: 6 },
  desktop: { name: "Desktop", count: 6 },
  tv: { name: "TV", count: 8 }
};
let device = "auto";
let selected;
let offset = 0;
const dialog = get("preview-dialog");

function avatar(channel) {
  const wrap = make("span", "avatar", channel[0]);
  const img = make("img");
  img.alt = "";
  img.draggable = false;
  img.src = `https://yt3.googleusercontent.com/${profiles[channel]}=s160-c-k-c0x00ffffff-no-rj`;
  img.onerror = () => img.remove();
  wrap.append(img);
  return wrap;
}

function bestDevice() {
  if (/SMART-TV|SmartTV|HbbTV|Tizen|Web0S|WebOS|AFT|GoogleTV|BRAVIA|AppleTV|Roku/i.test(navigator.userAgent)) return "tv";
  if (matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 1) {
    return Math.min(screen.width, screen.height) < 600 ? "mobile" : "tablet";
  }
  if (innerWidth < 600) return "mobile";
  if (innerWidth < 1000) return "tablet";
  return "desktop";
}

function videoTile(video) {
  const tile = make("article", "feed-item");
  const art = make(video === selected ? "button" : "div", "feed-art");
  if (video === selected) art.setAttribute("aria-label", "View thumbnail only");
  const fallback = make("span", "image-error", "Image unavailable");
  fallback.hidden = true;
  const image = thumbnailImage(video, fallback);
  if (video !== selected) {
    image.addEventListener("error", () => {
      image.hidden = false;
      fallback.hidden = true;
      image.src = video.image.replace("maxresdefault", "mqdefault");
    }, { once: true });
  }
  art.append(image, fallback, make("span", "duration", video.duration));
  const info = make("div", "feed-info");
  const copy = make("div", "video-copy");
  const byline = make("span", "byline");
  const channel = make("span", "channel", video.channel);
  channel.append(icon("verified"));
  byline.append(channel, make("span", "views", video.stats));
  copy.append(make("strong", "feed-title", video.title), byline);
  info.append(avatar(video.channel), copy, icon("more"));
  tile.append(art, info);
  return tile;
}

function renderPreview() {
  const size = device === "auto" ? bestDevice() : device;
  const mode = modes[size];
  for (const button of select("#preview-modes button")) {
    button.setAttribute("aria-pressed", String(button.dataset.device === device));
  }
  const name = device === "auto" ? "Auto · " + mode.name : mode.name;
  get("preview-mode-label").textContent = name + " · Sample feed and viewing stats";
  const screen = make("section", "device-shell " + size);
  const top = make("div", "feed-top");
  top.setAttribute("aria-hidden", "true");
  const emblem = make("span", "feed-logo");
  emblem.append(icon("play"));
  top.append(icon("menu"), emblem, make("strong", "", size === "tv" ? "Gaming" : "Home"));
  const search = make("span", "feed-search", "Search");
  search.append(icon("search"));
  top.append(search, icon("bell"), avatar(sample.channel));
  const grid = make("div", "feed-grid");
  const choices = Array.from({ length: mode.count - 1 }, (_, i) => videos[(offset + i) % videos.length]);
  choices.splice(1, 0, selected);
  for (const video of choices) grid.append(videoTile(video));
  screen.append(top, grid);
  const viewport = get("device-preview");
  viewport.replaceChildren(screen);
  const target = grid.children[1];
  const zoom = get("zoom-feed");
  zoom.hidden = size === "mobile";
  viewport.classList.toggle("enlarged", !zoom.hidden && zoom.getAttribute("aria-pressed") === "true");
  viewport.scrollLeft = target.getBoundingClientRect().left - viewport.getBoundingClientRect().left
    + viewport.scrollLeft - (viewport.clientWidth - target.offsetWidth) / 2;
  // Start just under the sticky header, with the preceding post one scroll away.
  viewport.scrollTop = size === "mobile"
    ? target.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop - top.offsetHeight
    : 0;
}

export function openPreview(item, title, requested = "auto") {
  if (!item) return;
  selected = { ...sample, image: item.image, title, label: item.label };
  device = requested;
  get("zoom-feed").setAttribute("aria-pressed", "false");
  if (!dialog.open) dialog.showModal();
  renderPreview();
}

export function setupFeed(launch, viewImage) {
  get("device-preview").addEventListener("click", event => {
    if (event.target.closest("button.feed-art")) viewImage(selected);
  });
  get("profile").append(avatar(sample.channel));
  document.querySelector(".card-art .duration").textContent = sample.duration;
  document.querySelector(".video-info .views").textContent = sample.stats;
  for (const [key, mode] of Object.entries(modes)) {
    const button = make("button", "", mode.name);
    button.dataset.device = key;
    button.prepend(icon(key));
    get("quick-devices").append(button);
    get("preview-modes").append(button.cloneNode(true));
    button.addEventListener("click", () => launch(key));
  }
  for (const button of select("#preview-modes button")) {
    button.addEventListener("click", () => {
      device = button.dataset.device;
      renderPreview();
    });
  }
  get("shuffle").addEventListener("click", () => {
    offset = (offset + 4) % videos.length;
    renderPreview();
  });
  get("zoom-feed").addEventListener("click", event => {
    const zoom = event.currentTarget;
    zoom.setAttribute("aria-pressed", String(zoom.getAttribute("aria-pressed") !== "true"));
    renderPreview();
  });
  window.addEventListener("resize", () => {
    if (dialog.open) renderPreview();
  });
}
