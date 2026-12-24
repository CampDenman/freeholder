// Copyright (C) 2026 Tony Aly
// SPDX-License-Identifier: Apache-2.0
// The demo's pictures: generated coastal illustrations (C1.38).
//
// The demo used to ship bands of gradient as "photographs", and every hero
// read as a blank placeholder to anyone evaluating the product. Real
// photographs cannot ship here — they would be somebody's copyright and
// megabytes in a repository people fork — so these are drawn: layered
// headlands, water, light and a few figures, generated from code at install
// time. They are original to this repository (Apache-2.0, like the rest of
// it), weigh a few kilobytes as SVG, and still exercise everything that
// matters: sharp rasterises them, the media pipeline builds AVIF and WebP
// renditions at every width, and pages reserve real intrinsic dimensions.

const W = 1600;
const H = 1067;
/**
 * Rasterised at 1200 × 800: wide enough for a wide image block, and small
 * enough that the media pipeline builds its 400 and 800 renditions without
 * the 1600-wide AVIF encode that dominated the playground's hourly reset.
 */
const OUT_W = 1200;
const OUT_H = 800;

/** Deterministic wobble so every ridge is irregular but identical per build. */
function ridge(seed: number, base: number, amplitude: number, steps = 120): string {
  let state = seed;
  const next = () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
  const points: string[] = [`0,${H}`];
  for (let i = 0; i <= steps; i += 1) {
    const x = (W / steps) * i;
    const y = base - Math.sin((i / steps) * Math.PI) * amplitude * 0.6 - (Math.sin(i * 0.17 + seed) * 0.19 + Math.sin(i * 0.43) * 0.05 + next() * 0.09) * amplitude;
    points.push(`${x.toFixed(0)},${y.toFixed(0)}`);
  }
  points.push(`${W},${H}`);
  return points.join(" ");
}

interface Palette {
  skyTop: string;
  skyBottom: string;
  sun: string;
  far: string;
  mid: string;
  near: string;
  water: string;
  shine: string;
}

const DUSK: Palette = {
  skyTop: "#24384d",
  skyBottom: "#e7b98f",
  sun: "#f6d7a8",
  far: "#5d7186",
  mid: "#3a4c60",
  near: "#1d2a37",
  water: "#4f6578",
  shine: "#f3cfa0",
};

const FOG: Palette = {
  skyTop: "#9fb0bb",
  skyBottom: "#e3e8ea",
  sun: "#f4f5f2",
  far: "#b9c5cc",
  mid: "#8a9ca8",
  near: "#4f6170",
  water: "#a9b8c1",
  shine: "#f2f4f3",
};

const DAWN: Palette = {
  skyTop: "#41587a",
  skyBottom: "#f2c6b4",
  sun: "#fde3c8",
  far: "#8a8fae",
  mid: "#5c6589",
  near: "#2c3352",
  water: "#6b7799",
  shine: "#fbd7c0",
};

function landscape(p: Palette, seed: number, extra = "", sunX = 1080, horizon = 690): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT_W}" height="${OUT_H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.skyTop}"/>
      <stop offset="1" stop-color="${p.skyBottom}"/>
    </linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.water}"/>
      <stop offset="1" stop-color="${p.near}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${p.sun}" stop-opacity="0.9"/>
      <stop offset="1" stop-color="${p.sun}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky)"/>
  <circle cx="${sunX}" cy="${horizon - 214}" r="485" fill="url(#glow)"/>
  <circle cx="${sunX}" cy="${horizon - 214}" r="105" fill="${p.sun}"/>
  <polygon points="${ridge(seed, horizon - 40, 160)}" fill="${p.far}" opacity="0.85"/>
  <polygon points="${ridge(seed + 7, horizon + 10, 120)}" fill="${p.mid}"/>
  <rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#sea)"/>
  ${Array.from({ length: 180 }, (_, i) => {
    const depth = (i / 180) ** 1.4;
    const x = sunX + Math.sin(i * 71) * (50 + depth * 240);
    return `<ellipse cx="${x}" cy="${horizon + depth * (H - horizon)}" rx="${8 + (i % 13) * 4}" ry="${1 + depth * 2}" opacity="${0.76 - depth * 0.6}" fill="${p.shine}"/>`;
  }).join("")}
  <path d="M0 720 Q240 766 400 860 T900 1067 H0Z" fill="${p.mid}"/>
  <path d="M0 785 Q250 810 360 937 L730 1067 H0Z" fill="${p.near}"/>
  <g fill="${p.near}">
    ${Array.from({ length: 44 }, (_, i) => {
      const height = (1 - i / 49) * (210 + Math.sin(i * 41) * 118);
      return `<path transform="translate(${i * 13} ${805 + i * i * 0.09}) scale(${height / 100})" d="M0 -100L-9 -61L-5 -64L-16 -30L-10 -33L-23 2H23L10 -35L16 -32L5 -65L9 -62Z"/>`;
    }).join("")}
    <path d="M660 351q26 -7 43 9q14 -23 47 -24q-31 7 -46 34q-18 -17 -44 -19M760 294q15 -6 28 5q10 -16 31 -14q-20 3 -30 21q-14 -11 -29 -12"/>
  </g>
  ${extra}
</svg>`;
}

/** Two figures walking the tideline — the portrait session. */
function figures(colour: string): string {
  const person = (x: number, scale: number) => `
  <g transform="translate(${x} 860) scale(${scale})" fill="${colour}">
    <circle cx="0" cy="-118" r="16"/>
    <path d="M-18,-98 Q0,-108 18,-98 L24,-30 L12,-30 L8,40 L-8,40 L-12,-30 L-24,-30 Z"/>
  </g>`;
  return person(980, 1) + person(1030, 0.92);
}

/** The studio wall: a window onto the strait and prints drying in a row. */
function studio(): string {
  const prints = [0, 1, 2, 3, 4]
    .map((i) => {
      const x = 180 + i * 250;
      const tone = ["#c9b8a3", "#a7b4bf", "#d7c3b0", "#9fb1a5", "#c2c8cf"][i];
      return `<line x1="${x + 90}" y1="210" x2="${x + 90}" y2="250" stroke="#6b5a49" stroke-width="3"/>
  <rect x="${x}" y="250" width="180" height="230" fill="#f6f2ea"/>
  <rect x="${x + 16}" y="266" width="148" height="170" fill="${tone}"/>`;
    })
    .join("\n  ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT_W}" height="${OUT_H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#e9e4da"/>
  <rect y="760" width="${W}" height="${H - 760}" fill="#b49a7c"/>
  <rect y="752" width="${W}" height="10" fill="#8d7458"/>
  <line x1="120" y1="210" x2="1480" y2="210" stroke="#6b5a49" stroke-width="4"/>
  ${prints}
  <rect x="520" y="560" width="560" height="190" fill="#f6f2ea" stroke="#8d7458" stroke-width="10"/>
  <rect x="535" y="575" width="530" height="80" fill="#a9bccb"/>
  <rect x="535" y="655" width="530" height="80" fill="#6f879b"/>
  <line x1="800" y1="575" x2="800" y2="735" stroke="#8d7458" stroke-width="8"/>
</svg>`;
}

/** A wall calendar, open on a coastal month. */
function calendar(): string {
  const days = Array.from({ length: 35 }, (_, i) => {
    const x = 470 + (i % 7) * 96;
    const y = 640 + Math.floor(i / 7) * 62;
    return `<rect x="${x}" y="${y}" width="84" height="50" rx="4" fill="#f1ede5"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT_W}" height="${OUT_H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#d9dfe3"/>
  <rect x="440" y="120" width="720" height="880" rx="10" fill="#fbfaf6"/>
  <svg x="470" y="150" width="660" height="440" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${landscape(DAWN, 23).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>
  ${days}
</svg>`;
}

/** A gift card on a linen ground. */
function giftCard(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT_W}" height="${OUT_H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#e8e1d6"/>
  <g transform="rotate(-6 800 530)">
    <rect x="380" y="290" width="840" height="500" rx="28" fill="#24384d"/>
    <svg x="380" y="290" width="840" height="300" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${landscape(DUSK, 41).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</svg>
    <rect x="440" y="650" width="320" height="22" rx="11" fill="#f6d7a8"/>
    <rect x="440" y="700" width="200" height="16" rx="8" fill="#9fb0bb"/>
  </g>
</svg>`;
}

const repeat = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");

function tabletop(kit: boolean) {
  const lens = (x: number, y: number) => `<g transform="translate(${x} ${y})">
    ${[140,130,117,110,95,72,60,40].map((r,i) => `<circle r="${r}" fill="${[DUSK.near,FOG.mid,DUSK.near,DAWN.mid,DUSK.near,FOG.near,DAWN.near,DUSK.near][i]}"/>`).join("")}
    <ellipse cx="-35" cy="-35" rx="22" ry="11" fill="${FOG.sun}" opacity=".6"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OUT_W}" height="${OUT_H}" viewBox="0 0 1600 1067">
    <defs><linearGradient id="linen" x2="1" y2="1"><stop stop-color="${FOG.sun}"/><stop offset="1" stop-color="${DAWN.skyBottom}"/></linearGradient></defs>
    <rect width="1600" height="1067" fill="url(#linen)"/>
    <g stroke="${DUSK.near}" opacity=".1">${repeat(210,i=>`<path d="M0 ${6*i}h1600M${8*i} 0v1067"/>`)}</g>
    ${kit ? `<path d="M0 0H590L545 357 227 566 0 502Z" fill="${FOG.sun}" stroke="${DUSK.near}" stroke-width="42"/>
    <path d="M380 489L670 1067" stroke="${FOG.near}" stroke-width="25"/>
    <g transform="rotate(-12 970 510)"><rect x="650" y="300" width="640" height="404" rx="40" fill="${DUSK.near}"/>
    <path d="M660 399V310H850L885 215H1070L1110 310H1280V399" fill="${FOG.mid}"/>
    <rect x="701" y="273" width="110" height="44" rx="8" fill="${DAWN.near}"/>${lens(980,516)}</g>${lens(1320,870)}${lens(310,818)}`
    : repeat(3,i=>`<g transform="translate(${80+i*430} ${150+i*78}) rotate(${i*9-10} 270 330)">
    <rect width="553" height="711" fill="${DUSK.near}" opacity=".25"/>
    <rect width="530" height="690" fill="${FOG.sun}" stroke="${DUSK.mid}" stroke-width="27"/>
    <rect x="65" y="72" width="400" height="510" fill="${[DAWN.mid,FOG.water,DUSK.skyBottom][i]}"/>
    <circle cx="345" cy="273" r="54" fill="${DAWN.sun}"/>
    <path d="M65 320L155 244 237 348 465 302V582H65Z" fill="${DUSK.near}"/>
    <path d="M65 395H465V582H65Z" fill="${FOG.mid}"/></g>`)+
    `<g transform="translate(210 947) rotate(-7)"><rect width="788" height="67" fill="${DUSK.shine}"/>${repeat(77,i=>`<path stroke="${DUSK.near}" d="M${10+i*10} 0v${i%5?13:30}"/>`)}</g>`}
    <path d="M0 0H1400L0 480M1600 365V1067H423" fill="${DAWN.near}" opacity=".12"/></svg>`;
}

function sheet(title: string, body: string) {
  const escape = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  const lines = body.match(/.{1,49}(?:\s|$)/g) ?? [];
  return landscape(DAWN, 77, `
    <rect x="95" y="120" width="1410" height="765" fill="${FOG.sun}"/>
    <g fill="${DAWN.near}" font-family="serif">
      <text x="190" y="276" font-size="34" letter-spacing="6">AURORA COAST   /   STUDIO NOTES</text>
      <text x="190" y="410" font-size="60">${escape(title)}</text>
      ${lines.map((line,i)=>`<text x="190" y="${540+68*i}" font-size="40">${escape(line)}</text>`).join("")}
    </g>`);
}

export const ILLUSTRATIONS = {
  sheet,
  framingTable: () => tabletop(false),
  gearKit: () => tabletop(true),
  weddingArch: () => landscape(DUSK, 22, `
    <path d="M390 1067L710 877H1300L1550 1067" fill="${DUSK.near}"/>
    <path d="M765 895V542a245 245 0 0 1 490 0V895" fill="none" stroke="${DAWN.sun}" stroke-width="19"/>
    ${repeat(68,i=>`<g transform="translate(1010 542) rotate(${i*2.72-90})"><ellipse cy="-250" rx="29" ry="10" fill="${i%2?FOG.near:DUSK.mid}"/><circle cy="-${235+i%5*7}" r="${5+i%13}" fill="${i%2?DAWN.skyBottom:FOG.sun}"/></g>`)}
    ${figures(DUSK.near)}<path d="M1013 810L955 897H1060L1047 810Z" fill="${FOG.sun}"/>`, 940),
  tidalPool: () => landscape(DAWN, 47, `
    <path d="M0 781Q1100 982 1600 710V1067H0Z" fill="${DAWN.mid}"/>
    <ellipse cx="782" cy="911" rx="620" ry="102" fill="${DAWN.skyBottom}" stroke="${DAWN.sun}" stroke-width="6"/>
    <path d="M251 864L476 949 770 835 1090 889 1293 853Q800 753 251 864" fill="${DAWN.far}"/>
    <ellipse cx="865" cy="947" rx="70" ry="25" fill="${DAWN.sun}"/>`,865,565),
  cedarForest: () => landscape(FOG, 85, `
    ${repeat(28,i=>`<path d="M${i*61} 0l${33*Math.sin(i)} 1067h${12+i*2}L${i*61+17} 0Z" fill="${DUSK.near}" opacity="${.28+i%5*.15}"/>`)}
    ${repeat(8,i=>`<path d="M${1130+i*45} 0L${i*175-440} 1067h145Z" fill="${DAWN.sun}" opacity=".34"/>`)}
    <path fill="${DUSK.near}" d="M0 790Q840 993 1600 754V1067H0Z"/>${figures(DUSK.near)}`),
  lighthouseDusk: () => landscape(DAWN, 56, `
    <path d="M0 280L1090 405 0 585Z" fill="${DAWN.sun}" opacity=".48"/>
    <path d="M665 1067L952 715 1300 680 1600 850V1067" fill="${DAWN.near}"/>
    <path d="M1020 718L1054 442H1132L1160 718" fill="${FOG.sun}"/>
    <path d="M1042 536H1142L1149 602H1034Z" fill="${DAWN.skyBottom}"/>
    <path d="M1033 456V387L1094 342 1151 387V456Z" fill="${DUSK.near}"/><rect x="1044" y="389" width="95" height="51" fill="${DAWN.sun}"/>`,401),
  harbourBoats: () => landscape(FOG, 33, repeat(7,i=>`<g transform="translate(${420+i*171} ${687+i%3*78}) scale(${.56+i%3*.25})">
    <path d="M-87 0H99L55 32H-48Z" fill="${DUSK.near}"/><path d="M0 -284V0" stroke="${DUSK.mid}" stroke-width="6"/>
    <path d="M-79 -9L-7 -263V-9M7 -223L74 -13H7Z" fill="${FOG.sun}"/>
    ${repeat(16,j=>`<ellipse cy="${43+j*12}" rx="${64-j*3}" ry="3" fill="${FOG.sun}" opacity=".55"/>`)}</g>`),780,620),
  beachWorkshop: () => landscape(DUSK, 65, `
    <path d="M0 852Q830 1067 1600 785V1067H0Z" fill="${DUSK.mid}"/>
    ${repeat(4,i=>`<g transform="translate(${301+i*263} ${945+i%2*39}) scale(${1+i*.1})" fill="${DUSK.near}">
    <circle cx="-39" cy="-157" r="22"/><path d="M-64 -130L-31 -135 13 -104 47 -146 55 -133 17 -82 -23 -92 -20 0H-37L-53 -62 -73 0H-89Z"/>
    <rect x="24" y="-162" width="68" height="36" rx="6"/><path d="M7 0L50 -127 99 0M50 -127V0" fill="none" stroke="${DUSK.near}" stroke-width="7"/></g>`)}`,1270),
  coastline: () => landscape(DUSK, 11),
  portrait: () => landscape(DUSK, 17, figures("#1a2430")),
  studio,
  fog: () => landscape(FOG, 29, `
    <rect width="${W}" height="${H}" fill="${FOG.sun}" opacity=".54"/>
    <path d="M850 720h149l-27 22h-96z M932 710V537l-73 173z M942 710V580l45 130z" fill="${FOG.near}"/>`, 760, 635),
  dawn: () => landscape(DAWN, 5, `
    <path d="M0 980l330 -40 348 -41 122 -58 -52 54 313 -14 -510 80 -188 106H0Z" fill="${DAWN.near}"/>`, 550, 755),
  headland: () => landscape({ ...DUSK, skyBottom: "#c7d3da", sun: "#eef2f3" }, 37, `
    <path d="M1600 296L1320 515 1270 658 967 766 740 807 896 829 1600 770Z" fill="${DUSK.near}"/>
    <path d="M1600 824Q1020 855 860 1067H1600Z" fill="${DUSK.shine}" opacity=".42"/>`, 722, 572),
  calendar,
  giftCard,
};
