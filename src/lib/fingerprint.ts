/**
 * Content fingerprint: what the photo looked like when it was taken, coarse enough to survive messengers
 * (resize, JPEG) and fine enough to show where it was edited afterwards.
 *
 * The fingerprint is, per cell of a GRID-wide grid, the mean brightness and the detail (how much the cell's four
 * quarters differ — smoothing or erasing removes it), plus the mean colour (Cb, Cr) on a grid half as fine. It is stored on the server encrypted with a key only the photo itself carries (see registry.ts).
 *
 * Comparing: the received photo is mapped onto the original grid (any resize, a crop, 90° turns), a global
 * brightness/contrast fit absorbs what messengers and screens do to the whole photo, and every cell that is still
 * off by more than compression can explain is an edit.
 */

const GRID = 128; // brightness cells along the long side
const CGRID = 64; // colour cells along the long side
const MAGIC = 0x4e465032; // "NFP2"

export type Fingerprint = {
  w: number;
  h: number;
  time: number; // capture time, unix seconds
  gw: number;
  gh: number;
  y: Uint8Array;
  d: Uint8Array; // detail ×4, clamped to 255
  cw: number;
  ch: number;
  cb: Uint8Array;
  cr: Uint8Array;
};

type Planes = { w: number; h: number; Y: Float64Array; Cb: Float64Array; Cr: Float64Array };

/** Summed-area tables of Y, Cb, Cr ((w+1)×(h+1)) — any rectangle's mean in O(1). */
function planes(img: ImageData): Planes {
  const { width: w, height: h, data: px } = img;
  const W = w + 1;
  const Y = new Float64Array(W * (h + 1));
  const Cb = new Float64Array(W * (h + 1));
  const Cr = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let sy = 0;
    let sb = 0;
    let sr = 0;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const r = px[o];
      const g = px[o + 1];
      const b = px[o + 2];
      sy += 0.299 * r + 0.587 * g + 0.114 * b;
      sb += -0.1687 * r - 0.3313 * g + 0.5 * b;
      sr += 0.5 * r - 0.4187 * g - 0.0813 * b;
      const i = (y + 1) * W + x + 1;
      Y[i] = Y[i - W] + sy;
      Cb[i] = Cb[i - W] + sb;
      Cr[i] = Cr[i - W] + sr;
    }
  }
  return { w, h, Y, Cb, Cr };
}

/** Mean over [x0,x1)×[y0,y1) (fractional edges are rounded; callers keep rects ≥ a few px). */
function rectMean(t: Float64Array, W: number, x0: number, y0: number, x1: number, y1: number) {
  const a = Math.round(x0);
  const b = Math.round(y0);
  const c = Math.max(a + 1, Math.round(x1));
  const d = Math.max(b + 1, Math.round(y1));
  return (t[d * W + c] - t[b * W + c] - t[d * W + a] + t[b * W + a]) / ((c - a) * (d - b));
}

/** Detail of a rect: mean absolute difference of its four quarters' means from their average. */
function detail(t: Float64Array, W: number, x0: number, y0: number, x1: number, y1: number) {
  const xm = (x0 + x1) / 2;
  const ym = (y0 + y1) / 2;
  const q = [
    rectMean(t, W, x0, y0, xm, ym),
    rectMean(t, W, xm, y0, x1, ym),
    rectMean(t, W, x0, ym, xm, y1),
    rectMean(t, W, xm, ym, x1, y1),
  ];
  const m = (q[0] + q[1] + q[2] + q[3]) / 4;
  return (Math.abs(q[0] - m) + Math.abs(q[1] - m) + Math.abs(q[2] - m) + Math.abs(q[3] - m)) / 4;
}

const gridSize = (w: number, h: number, n: number) =>
  w >= h ? { gw: n, gh: Math.max(1, Math.round((n * h) / w)) } : { gw: Math.max(1, Math.round((n * w) / h)), gh: n };

export function makeFingerprint(img: ImageData, time: Date): Fingerprint {
  const p = planes(img);
  const { w, h } = p;
  const W = w + 1;
  const { gw, gh } = gridSize(w, h, GRID);
  const { gw: cw, gh: ch } = gridSize(w, h, CGRID);
  const y = new Uint8Array(gw * gh);
  const d = new Uint8Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      y[j * gw + i] = rectMean(p.Y, W, (i * w) / gw, (j * h) / gh, ((i + 1) * w) / gw, ((j + 1) * h) / gh);
      d[j * gw + i] = Math.min(255, 4 * detail(p.Y, W, (i * w) / gw, (j * h) / gh, ((i + 1) * w) / gw, ((j + 1) * h) / gh));
    }
  const cb = new Uint8Array(cw * ch);
  const cr = new Uint8Array(cw * ch);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      const r = [(i * w) / cw, (j * h) / ch, ((i + 1) * w) / cw, ((j + 1) * h) / ch] as const;
      cb[j * cw + i] = 128 + rectMean(p.Cb, W, ...r);
      cr[j * cw + i] = 128 + rectMean(p.Cr, W, ...r);
    }
  return { w, h, time: Math.floor(time.getTime() / 1000), gw, gh, y, d, cw, ch, cb, cr };
}

export function encodeFingerprint(f: Fingerprint): Uint8Array {
  const head = 4 + 2 + 2 + 4 + 2 + 2;
  const out = new Uint8Array(head + 2 * f.y.length + f.cb.length + f.cr.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC);
  dv.setUint16(4, f.w);
  dv.setUint16(6, f.h);
  dv.setUint32(8, f.time);
  out[12] = f.gw;
  out[13] = f.gh;
  out[14] = f.cw;
  out[15] = f.ch;
  out.set(f.y, head);
  out.set(f.d, head + f.y.length);
  out.set(f.cb, head + 2 * f.y.length);
  out.set(f.cr, head + 2 * f.y.length + f.cb.length);
  return out;
}

export function decodeFingerprint(b: Uint8Array): Fingerprint | null {
  if (b.length < 16) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (dv.getUint32(0) !== MAGIC) return null;
  const [gw, gh, cw, ch] = [b[12], b[13], b[14], b[15]];
  const n = gw * gh;
  const c = cw * ch;
  if (b.length !== 16 + 2 * n + 2 * c) return null;
  return {
    w: dv.getUint16(4),
    h: dv.getUint16(6),
    time: dv.getUint32(8),
    gw,
    gh,
    y: b.slice(16, 16 + n),
    d: b.slice(16 + n, 16 + 2 * n),
    cw,
    ch,
    cb: b.slice(16 + 2 * n, 16 + 2 * n + c),
    cr: b.slice(16 + 2 * n + c),
  };
}

// ── comparison ───────────────────────────────────────────────────────────────────────────────────────

/** Received photo turned by r × 90° clockwise (so it can be laid onto the original's orientation). */
function rotated(img: ImageData, r: number): ImageData {
  if (!r) return img;
  const { width: w, height: h, data } = img;
  const W = r % 2 ? h : w;
  const H = r % 2 ? w : h;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let nx = x;
      let ny = y;
      if (r === 1) [nx, ny] = [h - 1 - y, x];
      else if (r === 2) [nx, ny] = [w - 1 - x, h - 1 - y];
      else if (r === 3) [nx, ny] = [y, w - 1 - x];
      const s = (y * w + x) * 4;
      const d = (ny * W + nx) * 4;
      out[d] = data[s];
      out[d + 1] = data[s + 1];
      out[d + 2] = data[s + 2];
      out[d + 3] = 255;
    }
  return { width: W, height: H, data: out, colorSpace: "srgb" } as ImageData;
}

/**
 * Placement of the received photo on the original: original px (x, y) ↦ received px ((x − ox)·s, (y − oy)·sy).
 * m: border (received px) where cells aren't judged — on a crop the cut and its JPEG ringing would look like edits.
 */
type Place = { s: number; sy: number; ox: number; oy: number; m: number };

/** Received-image means over every original cell that lies inside the received photo (NaN outside). */
function sample(p: Planes, t: Float64Array, ow: number, oh: number, gw: number, gh: number, pl: Place) {
  const W = p.w + 1;
  const out = new Float64Array(gw * gh).fill(NaN);
  for (let j = 0; j < gh; j++) {
    const y0 = ((j * oh) / gh - pl.oy) * pl.sy;
    const y1 = (((j + 1) * oh) / gh - pl.oy) * pl.sy;
    if (y0 < pl.m - 0.5 || y1 > p.h - pl.m + 0.5) continue;
    for (let i = 0; i < gw; i++) {
      const x0 = ((i * ow) / gw - pl.ox) * pl.s;
      const x1 = (((i + 1) * ow) / gw - pl.ox) * pl.s;
      if (x0 < pl.m - 0.5 || x1 > p.w - pl.m + 0.5) continue;
      out[j * gw + i] = rectMean(t, W, Math.max(0, x0), Math.max(0, y0), Math.min(p.w, x1), Math.min(p.h, y1));
    }
  }
  return out;
}

/** Detail (×4, like the fingerprint) of the received photo over every original cell inside it. */
function sampleDetail(p: Planes, ow: number, oh: number, gw: number, gh: number, pl: Place) {
  const W = p.w + 1;
  const out = new Float64Array(gw * gh).fill(NaN);
  for (let j = 0; j < gh; j++) {
    const y0 = ((j * oh) / gh - pl.oy) * pl.sy;
    const y1 = (((j + 1) * oh) / gh - pl.oy) * pl.sy;
    if (y0 < pl.m - 0.5 || y1 > p.h - pl.m + 0.5) continue;
    for (let i = 0; i < gw; i++) {
      const x0 = ((i * ow) / gw - pl.ox) * pl.s;
      const x1 = (((i + 1) * ow) / gw - pl.ox) * pl.s;
      if (x0 < pl.m - 0.5 || x1 > p.w - pl.m + 0.5) continue;
      out[j * gw + i] = 4 * detail(p.Y, W, Math.max(0, x0), Math.max(0, y0), Math.min(p.w, x1), Math.min(p.h, y1));
    }
  }
  return out;
}

/** Median of received/original detail over textured cells: how much the copy softened detail overall. */
function fitScale(o: Uint8Array, r: Float64Array) {
  const q: number[] = [];
  for (let i = 0; i < r.length; i++) if (!Number.isNaN(r[i]) && o[i] >= 8) q.push(r[i] / o[i]);
  q.sort((a, b) => a - b);
  return q.length ? q[Math.floor(q.length / 2)] : 1;
}

/** Least-squares a·o + b ≈ r over the valid cells, refitted without the worst 15% (edits mustn't skew it). */
function fit(o: Uint8Array, r: Float64Array) {
  let use = Array.from(r.keys()).filter((i) => !Number.isNaN(r[i]));
  let a = 1;
  let b = 0;
  for (let pass = 0; pass < 2; pass++) {
    let so = 0;
    let sr = 0;
    let soo = 0;
    let sor = 0;
    for (const i of use) {
      so += o[i];
      sr += r[i];
      soo += o[i] * o[i];
      sor += o[i] * r[i];
    }
    const n = use.length || 1;
    const den = soo - (so * so) / n;
    a = den > 1e-6 ? (sor - (so * sr) / n) / den : 1;
    b = (sr - a * so) / n;
    if (pass === 0) {
      const err = use.map((i) => Math.abs(r[i] - (a * o[i] + b)));
      const cut = [...err].sort((x, y) => x - y)[Math.floor(err.length * 0.85)] ?? Infinity;
      use = use.filter((_, k) => err[k] <= cut);
    }
  }
  return { a, b };
}

/** Mean absolute misfit over valid cells — the alignment score (lower is better). */
function misfit(o: Uint8Array, r: Float64Array) {
  const { a, b } = fit(o, r);
  let s = 0;
  let n = 0;
  for (let i = 0; i < r.length; i++)
    if (!Number.isNaN(r[i])) {
      s += Math.abs(r[i] - (a * o[i] + b));
      n++;
    }
  return n >= 16 ? s / n : Infinity;
}

/** Local contrast of the original grid: how much a slightly misplaced cell may legitimately differ. */
function texture(g: Uint8Array, gw: number, gh: number) {
  const t = new Float64Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const v = g[j * gw + i];
      let m = 0;
      if (i > 0) m = Math.max(m, Math.abs(v - g[j * gw + i - 1]));
      if (i < gw - 1) m = Math.max(m, Math.abs(v - g[j * gw + i + 1]));
      if (j > 0) m = Math.max(m, Math.abs(v - g[(j - 1) * gw + i]));
      if (j < gh - 1) m = Math.max(m, Math.abs(v - g[(j + 1) * gw + i]));
      t[j * gw + i] = m;
    }
  return t;
}

export type Tamper = {
  /** Edited cells as rectangles in received-image pixels. */
  rects: { x: number; y: number; w: number; h: number }[];
  /** Share of the compared area that was edited, 0…1. */
  fraction: number;
  /** Share of the original photo still present in the received one (crop), 0…1. */
  coverage: number;
};

/**
 * Lays the received photo onto the fingerprint and returns where it differs. `tile` is the tile size the
 * pattern detector measured in the received photo (px), which gives the scale when the photo was cropped.
 * null: the received photo couldn't be placed on the original at all.
 */
export function compare(fp: Fingerprint, img: ImageData, tile: number): Tamper | null {
  const T0 = Math.max(fp.w, fp.h) / 8; // tile size in the original (cell = long side / 256, tile = 32 cells)
  let best: { r: number; p: Planes; pl: Place; score: number } | null = null;
  for (let r = 0; r < 4; r++) {
    const rimg = rotated(img, r);
    const { width: rw, height: rh } = rimg;
    const sTile = tile / T0;
    const sameShape = Math.abs(rw / rh - fp.w / fp.h) < 0.015 * (fp.w / fp.h);
    const fitsInside = rw / sTile <= fp.w * 1.03 && rh / sTile <= fp.h * 1.03;
    if (!sameShape && !fitsInside) continue; // this turn can't hold the original
    const p = planes(rimg);
    const score_ = (c: Place) => misfit(fp.y, sample(p, p.Y, fp.w, fp.h, fp.gw, fp.gh, c));
    let pl: Place = { s: rw / fp.w, sy: rh / fp.h, ox: 0, oy: 0, m: 0 };
    let score = sameShape ? score_(pl) : Infinity;
    // Not the whole photo at the size the pattern says: a crop. Search where it sits in the original, coarse
    // (one cell) then fine (down to ⅛ cell, and the scale by 0.2%).
    if (fitsInside && Math.abs(rw / fp.w / sTile - 1) > 0.02) {
      const cell = fp.w / fp.gw;
      const rangeX = Math.max(0, fp.w - rw / sTile);
      const rangeY = Math.max(0, fp.h - rh / sTile);
      let cpl: Place = { s: sTile, sy: sTile, ox: 0, oy: 0, m: 3 };
      let cs = Infinity;
      const step0 = Math.max(cell, Math.sqrt((rangeX / cell + 1) * (rangeY / cell + 1)) > 60 ? cell * 2 : cell);
      for (let oy = 0; oy <= rangeY + 1e-6; oy += step0)
        for (let ox = 0; ox <= rangeX + 1e-6; ox += step0) {
          const c = { s: sTile, sy: sTile, ox, oy, m: 3 };
          const m = score_(c);
          if (m < cs) [cs, cpl] = [m, c];
        }
      for (const [step, dsc] of [
        [step0 / 2, 0.002],
        [step0 / 4, 0.002],
        [step0 / 8, 0.001],
        [step0 / 16, 0.0005],
        [step0 / 32, 0.00025],
        [step0 / 64, 0.00025],
      ]) {
        let moved = true;
        while (moved) {
          moved = false;
          for (const [dx, dy, ds] of [
            [step, 0, 0],
            [-step, 0, 0],
            [0, step, 0],
            [0, -step, 0],
            [0, 0, dsc],
            [0, 0, -dsc],
          ]) {
            const sc = cpl.s * (1 + ds);
            const c = { s: sc, sy: sc, ox: cpl.ox + dx, oy: cpl.oy + dy, m: 3 };
            const m = score_(c);
            if (m < cs) {
              [cs, cpl] = [m, c];
              moved = true;
            }
          }
        }
      }
      if (cs < score) [score, pl] = [cs, cpl];
    }
    if (!best || score < best.score) best = { r, p, pl, score };
  }
  if (!best || !Number.isFinite(best.score)) return null;

  const { r, p, pl } = best;
  const flag = new Float64Array(fp.gw * fp.gh); // per brightness cell: misfit / tolerance
  const slack = pl.m ? 1.3 : 1; // a crop is placed by search, so it sits a little less exactly
  const check = (o: Uint8Array, plane: Float64Array, gw: number, gh: number, base: number) => {
    const rs = sample(p, plane, fp.w, fp.h, gw, gh, pl);
    const { a, b } = fit(o, rs);
    const tex = texture(o, gw, gh);
    const out = new Float64Array(gw * gh).fill(NaN);
    for (let i = 0; i < rs.length; i++)
      if (!Number.isNaN(rs[i])) out[i] = Math.abs(rs[i] - (a * o[i] + b)) / (slack * (base + 0.35 * tex[i]));
    return out;
  };
  // Colour is stored with +128; the fit's offset absorbs that.
  const ey = check(fp.y, p.Y, fp.gw, fp.gh, 6);
  // Detail: only a loss counts (smoothing, erasing, pasting something flat). Compression and downscaling soften
  // detail evenly, which the fit absorbs; a gain is already caught by brightness.
  const rd = sampleDetail(p, fp.w, fp.h, fp.gw, fp.gh, pl);
  const da = fitScale(fp.d, rd);
  // Below ~8 px per cell, downscaling itself wipes fine detail unevenly: detail can't be judged any more.
  const cellPx = (pl.s * fp.w) / fp.gw;
  const ed = new Float64Array(fp.gw * fp.gh).fill(cellPx < 8 ? 0 : NaN);
  for (let i = 0; i < rd.length && cellPx >= 8; i++) {
    const want = da * fp.d[i];
    ed[i] = Number.isNaN(rd[i]) ? NaN : Math.max(0, want - rd[i]) / (slack * (12 + 0.55 * want));
  }
  const ecb = check(fp.cb, p.Cb, fp.cw, fp.ch, 5);
  const ecr = check(fp.cr, p.Cr, fp.cw, fp.ch, 5);
  let compared = 0;
  for (let j = 0; j < fp.gh; j++)
    for (let i = 0; i < fp.gw; i++) {
      const k = j * fp.gw + i;
      if (Number.isNaN(ey[k])) {
        flag[k] = NaN;
        continue;
      }
      compared++;
      const ci = Math.min(fp.cw - 1, Math.floor((i * fp.cw) / fp.gw));
      const cj = Math.min(fp.ch - 1, Math.floor((j * fp.ch) / fp.gh));
      const c = cj * fp.cw + ci;
      flag[k] = Math.max(ey[k], Number.isNaN(ed[k]) ? 0 : ed[k], Number.isNaN(ecb[c]) ? 0 : ecb[c], Number.isNaN(ecr[c]) ? 0 : ecr[c]);
    }
  // An edit: a cell far off on its own (≥ 2× tolerance), or two touching cells that are both off.
  const edited = new Uint8Array(fp.gw * fp.gh);
  const at = (i: number, j: number) => (i >= 0 && j >= 0 && i < fp.gw && j < fp.gh ? flag[j * fp.gw + i] : NaN);
  for (let j = 0; j < fp.gh; j++)
    for (let i = 0; i < fp.gw; i++) {
      const f = at(i, j);
      if (!(f > 1)) continue;
      const nb = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)].some((v) => v > 1);
      if (f >= 2 || nb) edited[j * fp.gw + i] = 1;
    }
  // Back to received-image pixels (undo the turn applied for comparison).
  const rects: Tamper["rects"] = [];
  let n = 0;
  const RW = img.width;
  const RH = img.height;
  for (let j = 0; j < fp.gh; j++)
    for (let i = 0; i < fp.gw; i++) {
      if (!edited[j * fp.gw + i]) continue;
      n++;
      const x0 = ((i * fp.w) / fp.gw - pl.ox) * pl.s;
      const y0 = ((j * fp.h) / fp.gh - pl.oy) * pl.sy;
      const x1 = (((i + 1) * fp.w) / fp.gw - pl.ox) * pl.s;
      const y1 = (((j + 1) * fp.h) / fp.gh - pl.oy) * pl.sy;
      // (x, y) in the turned image → original received image: inverse of `rotated`.
      const pts = [
        [x0, y0],
        [x1, y1],
      ].map(([x, y]) => {
        const W = r % 2 ? RH : RW;
        const H = r % 2 ? RW : RH;
        if (r === 1) return [y, W - x];
        if (r === 2) return [W - x, H - y];
        if (r === 3) return [H - y, x];
        return [x, y];
      });
      const xs = pts.map((q) => q[0]);
      const ys = pts.map((q) => q[1]);
      rects.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.abs(xs[1] - xs[0]), h: Math.abs(ys[1] - ys[0]) });
    }
  return { rects, fraction: compared ? n / compared : 0, coverage: compared / (fp.gw * fp.gh) };
}
