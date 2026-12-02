// Doors per compartment: one door for the whole column, or each space between shelves with its own door.
// Each space shows its height above the floor and its height; the height can be typed (moves the shelf above),
// and shelves / drawers can be added inside a space (its door stays).
import { useEffect, useState } from 'react';
import { compartments, matById, uid } from './model';

const TYPES = [
  ['none', 'ไม่มีบาน'],
  ['left', 'บานซ้าย'],
  ['right', 'บานขวา'],
  ['double', 'บานคู่'],
];
const r1 = (n) => Math.round(n * 10) / 10;

export function HeightInput({ value, onCommit, disabled }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const n = Number(text);
    if (Number.isFinite(n) && n > 0) onCommit(n);
    else setText(String(value));
  };
  return (
    <input
      className="w-16 rounded-md border border-stone-300 px-1.5 py-0.5 text-[11px] text-right disabled:bg-stone-100 disabled:text-stone-400"
      inputMode="decimal"
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (commit(), e.currentTarget.blur())}
    />
  );
}

export default function DoorZones({ piece, materials, ci, update, compact }) {
  const c = piece.columns[ci];
  if (!c) return null;
  const t = matById(materials, piece.carcass).t;
  const floor = (piece.plinth || 0) + t; // inner floor above the room floor
  const comps = compartments(piece, materials, ci);
  const split = Array.isArray(c.zones);
  const shelves = c.items.filter((it) => it.kind === 'shelf').sort((a, b) => a.y - b.y);
  const setCol = (fn) => update((p) => ({ ...p, columns: p.columns.map((x, i) => (i === ci ? fn(x) : x)) }));
  const toSplit = () => setCol((x) => ({ ...x, zones: comps.map(() => (x.door && x.door !== 'none' && x.door !== 'flip' ? x.door : 'none')) }));
  const toWhole = () =>
    setCol((x) => {
      const first = (x.zones || []).find((d) => d && d !== 'none') || 'none';
      const { zones, ...rest } = x; // eslint-disable-line no-unused-vars
      return { ...rest, door: first };
    });
  const setZone = (k, v) => setCol((x) => ({ ...x, zones: comps.map((_, j) => (j === k ? v : x.zones?.[j] || 'none')) }));

  // height of space k = distance to the shelf above it; typing a new height moves that shelf
  const setHeight = (z, h) => {
    const shelf = shelves[z.k];
    if (!shelf) return;
    const next = shelves[z.k + 1];
    const maxY = (next ? next.y - t - 5 : comps[comps.length - 1].hi - t - 5);
    const y = r1(Math.max(z.lo + 5, Math.min(maxY, z.lo + h)));
    setCol((x) => ({ ...x, items: x.items.map((it) => (it.id === shelf.id ? { ...it, y } : it)) }));
  };
  // add a shelf (splits the space; both halves keep its door) or a drawer at the bottom of the space
  const addIn = (z, kind) =>
    setCol((x) => {
      if (kind === 'shelf') {
        const y = r1(z.lo + (z.hi - z.lo) / 2 - t / 2);
        const zones = x.zones ? [...x.zones.slice(0, z.k + 1), x.zones[z.k] || 'none', ...x.zones.slice(z.k + 1)] : x.zones;
        return { ...x, zones, items: [...x.items, { id: uid(), kind: 'shelf', y }] };
      }
      const used = x.items.filter((it) => it.kind === 'drawer' && it.y >= z.lo - 0.1 && it.y < z.hi).reduce((a, it) => Math.max(a, it.y + it.h + 0.5), z.lo);
      const h = Math.min(20, r1(z.hi - used - 0.5));
      if (h < 8) return x;
      return { ...x, items: [...x.items, { id: uid(), kind: 'drawer', y: r1(used), h, outer: true }] };
    });
  const inside = (z) => {
    const its = c.items.filter((it) => it.kind !== 'shelf' && it.y >= z.lo - 0.1 && it.y < z.hi);
    const n = (k) => its.filter((it) => it.kind === k).length;
    return [n('drawer') && `ลิ้นชัก ${n('drawer')}`, n('rod') && `ราว ${n('rod')}`, n('shoe') && `ชั้นรองเท้า ${n('shoe')}`, n('basket') && `ตะกร้า ${n('basket')}`, n('pants') && 'ราวกางเกง'].filter(Boolean).join(' · ');
  };

  return (
    <div className="space-y-2">
      <div className="flex rounded-xl bg-stone-100 p-1 gap-1 text-xs">
        <button onClick={toWhole} className={`flex-1 rounded-lg px-2 py-1.5 font-medium ${!split ? 'bg-white shadow text-stone-900' : 'text-stone-500'}`}>บานเดียวทั้งช่อง</button>
        <button onClick={toSplit} className={`flex-1 rounded-lg px-2 py-1.5 font-medium ${split ? 'bg-white shadow text-stone-900' : 'text-stone-500'}`}>แยกบานทีละชั้น</button>
      </div>
      {split && (
        <ul className="space-y-1.5">
          {[...comps].reverse().map((z) => {
            const val = c.zones?.[z.k] || 'none';
            const last = z.k === comps.length - 1;
            const label = last ? 'ชั้นบนสุด' : z.k === 0 ? 'ชั้นล่างสุด' : `ชั้นที่ ${z.k + 1}`;
            const what = inside(z);
            return (
              <li key={z.k} className={`rounded-xl border bg-white ${compact ? 'p-1.5' : 'p-2'} ${val !== 'none' ? 'border-orange-300' : 'border-stone-200'}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-500 mb-1">
                  <b className="text-stone-700">{label}</b>
                  <span>สูงจากพื้น {Math.round(floor + z.lo)} ซม.</span>
                  <span className="ml-auto inline-flex items-center gap-1">
                    สูง <HeightInput value={r1(z.hi - z.lo)} disabled={last} onCommit={(h) => setHeight(z, h)} /> ซม.
                  </span>
                </div>
                {what && <p className="text-[10px] text-stone-400 mb-1">ภายใน: {what}</p>}
                <div className="grid grid-cols-4 gap-1">
                  {TYPES.map(([id, name]) => (
                    <button key={id} onClick={() => setZone(z.k, id)} className={`rounded-lg py-1 text-[11px] ${val === id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}>
                      {name}
                    </button>
                  ))}
                </div>
                <div className="mt-1 flex gap-1">
                  <button onClick={() => addIn(z, 'shelf')} disabled={z.hi - z.lo < 20} className="flex-1 rounded-lg border border-dashed border-stone-300 py-1 text-[11px] text-stone-600 hover:border-orange-400 disabled:opacity-40">+ ชั้นวาง</button>
                  <button onClick={() => addIn(z, 'drawer')} disabled={z.hi - z.lo < 10} className="flex-1 rounded-lg border border-dashed border-stone-300 py-1 text-[11px] text-stone-600 hover:border-orange-400 disabled:opacity-40">+ ลิ้นชัก</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {split && <p className="text-[11px] text-stone-400">พิมพ์ "สูง" เพื่อปรับขนาดบาน (ชั้นวางด้านบนเลื่อนตาม) · ชั้นบนสุดปรับด้วยความสูงตู้ · ลิ้นชักในชั้นที่มีบานจะอยู่หลังบาน</p>}
    </div>
  );
}
