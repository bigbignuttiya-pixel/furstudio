// Shelves, drawers, rods… of one column with their heights (typed in cm above the inner floor and the room floor)
import { Trash2, Layers, Archive, Shirt, Footprints, ShoppingBasket, GripHorizontal } from 'lucide-react';
import { ELEMENT_KINDS, compartments, elementH, innerHeight, matById } from './model';
import { HeightInput } from './DoorZones';

const ICONS = { shelf: Layers, drawer: Archive, rod: Shirt, shoe: Footprints, basket: ShoppingBasket, pants: GripHorizontal };
const r1 = (n) => Math.round(n * 10) / 10;

export default function ElementList({ piece, materials, ci, update, selectedItem, onSelect }) {
  const c = piece.columns[ci];
  if (!c || !c.items.length) return <p className="text-xs text-stone-500">ช่องว่าง — เพิ่มชั้น ลิ้นชัก หรือราวแขวน</p>;
  const t = matById(materials, piece.carcass).t;
  const floor = (piece.plinth || 0) + t;
  const Hi = innerHeight(piece, materials, ci);
  const setItem = (id, patch) => update((p) => ({ ...p, columns: p.columns.map((x, i) => (i === ci ? { ...x, items: x.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) } : x)) }));
  const remove = (id) => update((p) => ({ ...p, columns: p.columns.map((x, i) => (i === ci ? { ...x, items: x.items.filter((it) => it.id !== id) } : x)) }));
  const doored = (y) => {
    if (piece.doorStyle === 'sliding') return true;
    if (!c.zones) return c.door && c.door !== 'none';
    const shelves = c.items.filter((it) => it.kind === 'shelf').map((it) => it.y).sort((a, b) => a - b);
    const k = shelves.filter((s) => s + t <= y + 0.1).length;
    return (c.zones[k] || 'none') !== 'none';
  };
  // ---- spaces between shelves: equal, or each typed ----
  const shelves = c.items.filter((it) => it.kind === 'shelf').sort((a, b) => a.y - b.y);
  const comps = compartments(piece, materials, ci);
  // stacked drawers / racks at the bottom stay; a shelf lying right on top of them stays too
  const stackTop = c.items.filter((it) => it.kind !== 'shelf' && it.kind !== 'rod').reduce((a, it) => (it.y <= a + 1 ? Math.max(a, it.y + elementH(it, t)) : a), 0);
  const fixed = shelves.filter((sh) => stackTop > 0 && Math.abs(sh.y - stackTop) <= 1.5);
  const free = shelves.filter((sh) => !fixed.includes(sh));
  const equalize = () => {
    const base = fixed.length ? fixed[fixed.length - 1].y + t : stackTop;
    const n = free.length;
    if (!n) return;
    const gap = (Hi - base - n * t) / (n + 1);
    const ys = Object.fromEntries(free.map((sh, k) => [sh.id, r1(base + (k + 1) * gap + k * t)]));
    update((p) => ({ ...p, columns: p.columns.map((x, i) => (i === ci ? { ...x, items: x.items.map((it) => (ys[it.id] != null ? { ...it, y: ys[it.id] } : it)) } : x)) }));
  };
  const setSpace = (z, h) => {
    const sh = shelves[z.k];
    if (!sh) return;
    const next = shelves[z.k + 1];
    const maxY = next ? next.y - t - 5 : Hi - t - 5;
    setItem(sh.id, { y: r1(Math.max(z.lo + 5, Math.min(maxY, z.lo + h))) });
  };

  return (
    <ul className="space-y-1.5">
      {shelves.length > 0 && (
        <li className="rounded-xl border border-orange-200 bg-orange-50/60 p-2 space-y-1.5">
          <div className="flex items-center gap-2">
            <b className="text-xs text-stone-700">ความสูงช่องว่างแต่ละชั้น</b>
            <button onClick={equalize} disabled={!free.length} className="ml-auto rounded-lg bg-stone-900 text-white px-2.5 py-1 text-[11px] disabled:opacity-40">แบ่งช่องเท่ากัน</button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {[...comps].reverse().map((z) => {
              const last = z.k === comps.length - 1;
              return (
                <span key={z.k} className="flex items-center justify-between gap-1 rounded-lg bg-white px-2 py-1 text-[11px] text-stone-500">
                  {last ? 'บนสุด' : z.k === 0 ? 'ล่างสุด' : `ช่อง ${z.k + 1}`}
                  <span className="inline-flex items-center gap-1">
                    <HeightInput value={r1(z.hi - z.lo)} disabled={last} onCommit={(h) => setSpace(z, h)} /> ซม.
                  </span>
                </span>
              );
            })}
          </div>
          <p className="text-[10px] text-stone-400">พิมพ์ความสูงช่องที่ต้องการ (ช่องบนสุดปรับตามที่เหลือ) หรือกด "แบ่งช่องเท่ากัน"</p>
        </li>
      )}
      {[...c.items].sort((a, b) => b.y - a.y).map((it) => {
        const Icon = ICONS[it.kind];
        const max = it.kind === 'rod' ? Hi - 5 : Hi - elementH(it, t);
        const sel = selectedItem === it.id;
        return (
          <li key={it.id} onClick={() => onSelect?.(it.id)} className={`rounded-xl border bg-white p-2 ${sel ? 'border-amber-600' : 'border-stone-200'}`}>
            <div className="flex items-center gap-2 text-[11px] text-stone-500">
              <Icon className="w-4 h-4 text-stone-500 shrink-0" />
              <b className="text-xs text-stone-700">{ELEMENT_KINDS[it.kind].name}</b>
              <span className="ml-auto inline-flex items-center gap-1">
                สูงจากพื้น <HeightInput value={r1(floor + it.y)} onCommit={(v) => setItem(it.id, { y: r1(Math.max(0, Math.min(max, v - floor))) })} /> ซม.
              </span>
              <button onClick={(e) => (e.stopPropagation(), remove(it.id))} className="p-1 text-stone-400 hover:text-rose-600" aria-label="ลบ">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            {it.kind === 'drawer' && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500 pl-6">
                <span className="inline-flex items-center gap-1">
                  สูงลิ้นชัก <HeightInput value={r1(it.h)} onCommit={(v) => setItem(it.id, { h: Math.max(8, Math.min(60, v)) })} /> ซม.
                </span>
                {doored(it.y) && (
                  <label className="inline-flex items-center gap-1 ml-auto">
                    <input type="checkbox" className="accent-orange-600" checked={Boolean(it.outer)} onChange={(e) => setItem(it.id, { outer: e.target.checked })} />
                    มีหน้าลิ้นชักของตัวเอง
                  </label>
                )}
              </div>
            )}
          </li>
        );
      })}
      <p className="text-[10px] text-stone-400">"สูงจากพื้น" วัดจากพื้นห้องถึงใต้ชิ้นนั้น · ลิ้นชักที่มีหน้าของตัวเอง บานจะเริ่มเหนือลิ้นชักให้อัตโนมัติ</p>
    </ul>
  );
}
