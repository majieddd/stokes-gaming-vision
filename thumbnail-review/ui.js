export const get = id => document.getElementById(id);
export const select = selector => [...document.querySelectorAll(selector)];
export function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

const symbols = {
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-2c0-5 14-5 14 0v2M16 5a3 3 0 0 1 0 6m2 3c3 .6 4 2 4 4v2"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-.7 6M20 4v6h-6"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M3 16v4h18v-4"/>',
  cards: '<rect x="6" y="5" width="13" height="16" rx="2" transform="rotate(11 12 13)"/><path d="M4 16 2 5a2 2 0 0 1 1.5-2.3L14 1"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  link: '<path d="m9 15 6-6m-5-3 2-2a5.65 5.65 0 0 1 8 8l-2 2m-4 4-2 2a5.65 5.65 0 0 1-8-8l2-2"/>',
  film: '<rect x="2" y="5" width="20" height="14" rx="3"/><path fill="currentColor" stroke="none" d="M10 8.5v7l6-3.5z"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  saved: '<path d="M7 18H6a4 4 0 0 1-.4-8 6.5 6.5 0 0 1 12.8-1.4A4.75 4.75 0 0 1 19 18h-1M9 15l2.5 2.5L16 13"/>',
  question: '<path d="M8 8a4 4 0 1 1 6 3.5c-1.5.8-2 1.6-2 3M12 19h.01"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.4 9a2.7 2.7 0 1 1 4 2.4c-1.2.7-1.4 1-1.4 2M12 17h.01"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  verified: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="m12 1 3 2 3.5.5 1.2 3.3L22 9.5l-.7 3.3.2 3.4-3 2-1.8 3.1-3.4-.1L10 23l-2.7-2.3-3.3-1-.7-3.5L1 13.6l1-3.4.3-3.4 3.2-1.5 2.2-2.8 3.2.1zM10 17l8-8-1.5-1.5-6.5 6.4-2.9-2.8-1.5 1.5z"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  check: '<path d="m4.5 12 5 5 10-10"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  undo: '<path d="M9 4 3 10l6 6M4 10h10a6 6 0 0 1 6 6v3"/>',
  comment: '<path d="M6 19h12a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v15z"/>',
  print: '<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM17 11h1"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 4V3H3v12h1"/>',
  mobile: '<rect x="6" y="2" width="12" height="20" rx="2.4"/><path d="M11 19h2"/>',
  tablet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M11 18h2"/>',
  desktop: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  tv: '<rect x="1.5" y="4" width="21" height="14" rx="1.8"/><path d="m7 18-2 3m12-3 2 3"/>',
  external: '<path d="M6 18 18 6M6 6h12v12"/>',
  arrow: '<path d="m10 6 6 6-6 6"/>',
  shuffle: '<path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3.5-1.3 5-3.1M14 9c1.5-2 2.6-3 5-3h2m-3-3 3 3-3 3"/>',
  search: '<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  home: '<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/>',
  play: '<path fill="currentColor" stroke="none" d="M6 3v18l15-9z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  bell: '<path d="M5 11a7 7 0 0 1 14 0l2 6H3zM10 20q2 2 4 0"/>'
};

export function icon(name) {
  const el = make("i", "icon");
  el.setAttribute("aria-hidden", "true");
  // Only fixed symbols from the local icon set enter this markup.
  el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' + symbols[name] + '</svg>';
  return el;
}

export function thumbnailImage(item, fallback, lazy = false) {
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
