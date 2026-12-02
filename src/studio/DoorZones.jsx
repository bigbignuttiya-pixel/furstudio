// Door per compartment: whole column, or each space between shelves with its own door (or none)
import { compartments } from './model';

const TYPES = [
  ['none', 'ไม่มีบาน'],
  ['left', 'บานซ้าย'],
  ['right', 'บานขวา'],
  ['double', 'บานคู่'],
];

export default function DoorZones({ piece, materials, ci, update, compact }) {
  const c = piece.columns[ci];
  if (!c) return null;
  const comps = compartments(piece, materials, ci);
  const split = Array.isArray(c.zones);
  const setCol = (fn) => update((p) => ({ ...p, columns: p.columns.map((x, i) => (i === ci ? fn(x) : x)) }));
  const toSplit = () => setCol((x) => ({ ...x, zones: comps.map(() => (x.door && x.door !== 'none' && x.door !== 'flip' ? x.door : 'none')) }));
  const toWhole = () =>
    setCol((x) => {
      const first = (x.zones || []).find((d) => d && d !== 'none') || 'none';
      const { zones, ...rest } = x; // eslint-disable-line no-unused-vars
      return { ...rest, door: first };
    });
  const setZone = (k, v) => setCol((x) => ({ ...x, zones: comps.map((_, j) => (j === k ? v : x.zones?.[j] || 'none')) }));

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
            const label = z.k === comps.length - 1 ? 'ชั้นบนสุด' : z.k === 0 ? 'ชั้นล่างสุด' : `ชั้นที่ ${z.k + 1}`;
            return (
              <li key={z.k} className={`rounded-xl border bg-white ${compact ? 'p-1.5' : 'p-2'} ${val !== 'none' ? 'border-orange-300' : 'border-stone-200'}`}>
                <p className="text-[11px] text-stone-500 mb-1">
                  {label} · สูง {Math.round(z.hi - z.lo)} ซม.
                </p>
                <div className="grid grid-cols-4 gap-1">
                  {TYPES.map(([id, name]) => (
                    <button key={id} onClick={() => setZone(z.k, id)} className={`rounded-lg py-1 text-[11px] ${val === id ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}`}>
                      {name}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {split && <p className="text-[11px] text-stone-400">ชั้นแบ่งตามชั้นวางในช่องนี้ — เพิ่ม/ลบชั้นวางแล้วรายการจะเปลี่ยนตาม · ลิ้นชักในชั้นที่ไม่มีบานจะมีหน้าลิ้นชักด้านนอก</p>}
    </div>
  );
}
