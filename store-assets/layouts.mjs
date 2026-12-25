// Universal Images' own store design (store-listings README §7: every app's
// pictures come from what that app does, so no two look like one template).
//
//   FEATURE_GRAPHICS.crop  Play's 1024×500 card IS a photo, part way through
//                          being cropped: dimmed all over, full colour only
//                          inside the frame. No phone, no app-icon tile.
//
// The photo is drawn (like generate.mjs's samples), so there is nobody in it
// and nothing to clear.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The part that is kept: 4:5, the shape its size label names.
const F = { x: 652, y: 56, w: 300, h: 375 }

const flowers = (n, fx, fy, r, fill) => `<g fill="${fill}">${Array.from({ length: n }, (_, i) => `<circle cx="${(i * fx + 17) % 1024}" cy="${fy + ((i * 37) % 74)}" r="${r + (i % 3)}"/>`).join('')}</g>`
const PHOTO = `
  <rect width="1024" height="500" fill="url(#sky)"/>
  <circle cx="872" cy="126" r="92" fill="url(#glow)"/><circle cx="872" cy="126" r="38" fill="#fff6cf"/>
  <g fill="#fff"><path d="M96 128a30 30 0 0 1 52-20 40 40 0 0 1 74 6 26 26 0 0 1 8 50H104a24 24 0 0 1-8-36Z" opacity=".9"/><path d="M676 150a20 20 0 0 1 34-14 28 28 0 0 1 52 5 18 18 0 0 1 4 35h-86a16 16 0 0 1-4-26Z" opacity=".95"/><path d="M420 92a18 18 0 0 1 32-12 24 24 0 0 1 44 4 15 15 0 0 1 4 30h-76a14 14 0 0 1-4-22Z" opacity=".8"/></g>
  <path d="M0 296C150 214 300 232 452 284S800 196 1024 262V500H0Z" fill="#9ccf6c"/>
  <path d="M0 356C210 300 390 330 560 352S850 292 1024 330V500H0Z" fill="#6fb04a"/>
  <path d="M812 500C800 440 850 420 826 384S806 344 816 330l14 0C822 346 852 356 860 388S850 446 880 500Z" fill="#f0dcae"/>
  <g><path d="M700 330q-6-40 2-70h10q-4 34 2 70Z" fill="#7a4a2a"/><circle cx="706" cy="240" r="42" fill="#3f8a3c"/><circle cx="684" cy="262" r="28" fill="#4c9a45"/><circle cx="732" cy="260" r="30" fill="#347a35"/></g>
  <rect x="780" y="262" width="104" height="72" fill="#d0402f"/><path d="M766 266 832 212 898 266Z" fill="#7d2620"/><rect x="818" y="292" width="26" height="42" fill="#fbeccb"/><rect x="792" y="284" width="18" height="18" fill="#fbeccb"/><rect x="856" y="284" width="18" height="18" fill="#fbeccb"/><rect x="862" y="216" width="14" height="30" fill="#7d2620"/>
  <path d="M0 432C260 392 520 428 760 418S960 404 1024 414V500H0Z" fill="#4b8d33"/>
  ${flowers(64, 97, 424, 4, '#ffd23f')}${flowers(38, 131, 420, 3, '#fff')}${flowers(26, 173, 426, 5, '#f2685c')}`

/** Play's feature graphic: a photo with the crop frame on it. */
function crop(app, t) {
  const { x, y, w, h } = F, L = 34
  const corner = (cx, cy, dx, dy) => `<path d="M${cx + dx * L} ${cy}H${cx}V${cy + dy * L}"/>`
  return `<div class="ui-fg">
    <svg width="1024" height="500" viewBox="0 0 1024 500">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f9be8"/><stop offset=".7" stop-color="#d4ecff"/></linearGradient>
        <radialGradient id="glow"><stop offset="0" stop-color="#fff3b8"/><stop offset="1" stop-color="#fff3b8" stop-opacity="0"/></radialGradient>
        <linearGradient id="dim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0c2233" stop-opacity=".86"/><stop offset=".6" stop-color="#0c2233" stop-opacity=".72"/><stop offset="1" stop-color="#0c2233" stop-opacity=".62"/></linearGradient>
        <clipPath id="keep"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath>
        <g id="photo">${PHOTO}</g>
      </defs>
      <use href="#photo"/><rect width="1024" height="500" fill="url(#dim)"/>
      <g clip-path="url(#keep)"><use href="#photo"/></g>
      <path d="M${x + w / 3} ${y}v${h}M${x + (2 * w) / 3} ${y}v${h}M${x} ${y + h / 3}h${w}M${x} ${y + (2 * h) / 3}h${w}" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#fff" stroke-width="2.5"/>
      <g fill="none" stroke="#fff" stroke-width="9" stroke-linecap="square">${corner(x, y, 1, 1)}${corner(x + w, y, -1, 1)}${corner(x, y + h, 1, -1)}${corner(x + w, y + h, -1, -1)}</g>
    </svg>
    <div class="ui-size" style="left:${x + w / 2}px;top:${y + h + 18}px">${esc(t.size)}</div>
    <div class="ui-text"><div class="ui-head">${t.headline.map((l) => `<div>${esc(l)}</div>`).join('')}</div><div class="ui-sub">${t.sub.map((l) => `<div>${esc(l)}</div>`).join('')}</div></div>
    <div class="ui-name">${esc(app)}</div>
  </div>`
}

export const FEATURE_GRAPHICS = { crop }
