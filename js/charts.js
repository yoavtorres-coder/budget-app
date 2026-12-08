// גרפים ב-SVG טהור – בלי ספריות, מהיר ועובד גם בלי אינטרנט.

/** עוגת דונאט. segments: [{value, color}] */
export function donut(segments, { center = '', sub = '' } = {}) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  const R = 80, C = 2 * Math.PI * R, W = 30;
  const gap = segments.length > 1 ? 2.5 : 0;
  let offset = 0;
  const arcs = segments.map((s, i) => {
    const len = (s.value / total) * C;
    const dash = Math.max(len - gap, 0.5);
    const el = `<circle class="arc" style="--i:${i}" r="${R}" cx="110" cy="110" fill="none" stroke="${s.color}"
      stroke-width="${W}" stroke-dasharray="${dash} ${C - dash}" stroke-dashoffset="${-offset}"/>`;
    offset += len;
    return el;
  }).join('');
  return `<svg class="donut" viewBox="0 0 220 220" role="img" aria-label="${sub} ${center}">
    <g transform="rotate(-90 110 110)">
      <circle r="${R}" cx="110" cy="110" fill="none" stroke="var(--track)" stroke-width="${W}"/>${arcs}
    </g>
    <text x="110" y="108" text-anchor="middle" class="donut-center">${center}</text>
    <text x="110" y="132" text-anchor="middle" class="donut-sub">${sub}</text>
  </svg>`;
}

// ערך עליון "עגול" לציר, כך שארבעת קווי העזר יהיו מספרים נקיים
const niceMax = (v) => {
  const step = v / 4;
  const p = 10 ** Math.floor(Math.log10(step));
  for (const m of [1, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= step) return m * p * 4;
  return 40 * p;
};
const compact = (v) =>
  v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 || v % 1000 === 0 ? 0 : 1)}K` : String(Math.round(v));

/** גרף עמודות הכנסות מול הוצאות. data: [{label, income, expense, current}] – מהישן לחדש. מצויר מימין לשמאל. */
export function bars(data) {
  const W = 640, H = 250, top = 14, bottom = 36, left = 10, right = 46;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => [d.income, d.expense])));
  const plotW = W - left - right, plotH = H - top - bottom;
  const gw = plotW / data.length, bw = Math.min(24, gw * 0.3);
  const y = (v) => top + plotH - (v / max) * plotH;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max * i) / 4, yy = y(v);
    grid += `<line x1="${left}" x2="${W - right}" y1="${yy}" y2="${yy}" class="grid"/>
      <text x="${W - right + 8}" y="${yy + 4}" class="axis">₪${compact(v)}</text>`;
  }
  const bar = (x, v, cls) => {
    const h = Math.max((v / max) * plotH, v > 0 ? 3 : 0);
    return `<rect class="bar ${cls}" x="${x}" y="${top + plotH - h}" width="${bw}" height="${h}" rx="6">
      <title>₪${Math.round(v).toLocaleString('he-IL')}</title></rect>`;
  };
  const groups = data.map((d, i) => {
    const cx = W - right - gw * (i + 0.5);
    return `<g>${d.current ? `<rect x="${cx - gw / 2 + 4}" y="${top}" width="${gw - 8}" height="${plotH}" rx="10" class="cur-bg"/>` : ''}
      ${bar(cx + 2, d.income, 'inc')}${bar(cx - bw - 2, d.expense, 'exp')}
      <text x="${cx}" y="${H - 12}" text-anchor="middle" class="axis ${d.current ? 'cur' : ''}">${d.label}</text></g>`;
  }).join('');
  return `<svg class="bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="הכנסות מול הוצאות">${grid}${groups}</svg>`;
}
