// "สร้างตู้จากขนาด" — build a cabinet by typing the sizes written on a photo / sketch (no tapping on images)
import { useState } from 'react';
import { Ruler, Wand2 } from 'lucide-react';
import { Modal, ModalHeader, inputCls, btnPrimary } from '../components/ui';
import { autoLayout, newPiece, normalizePiece, uid } from './model';

const PRESETS = [
  { id: 'hang', name: 'บาน + ราวแขวนผ้า', counts: { shelves: 1, rods: 1, drawers: 0 }, door: true },
  { id: 'shelf', name: 'บาน + ชั้นวาง', counts: { shelves: 4, rods: 0, drawers: 0 }, door: true },
  { id: 'mix', name: 'บาน + ลิ้นชัก + ชั้น', counts: { shelves: 3, rods: 0, drawers: 2 }, door: true },
  { id: 'open', name: 'ช่องโล่ง / ชั้นโชว์', counts: { shelves: 4, rods: 0, drawers: 0 }, door: false },
  { id: 'drawers', name: 'ลิ้นชักล่าง + ชั้นโล่งบน', counts: { shelves: 3, rods: 0, drawers: 2 }, door: false },
];
const num = (v) => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export default function QuickBuild({ open, onClose, onCreate, materials }) {
  const [f, setF] = useState({ name: 'ตู้ตามแบบ', widths: '45, 45, 50', H: '240', Hr: '', D: '60' });
  const widths = f.widths.split(/[,\s/+]+/).map(num).filter(Boolean).slice(0, 8);
  const [types, setTypes] = useState(['hang', 'shelf', 'drawers']);
  const W = widths.reduce((a, b) => a + b, 0);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const typeOf = (i) => types[i] || 'shelf';
  const valid = widths.length > 0 && W >= 20 && num(f.H) >= 20 && num(f.D) >= 15;

  const create = () => {
    const H = num(f.H);
    const Hr = num(f.Hr) && num(f.Hr) < H ? num(f.Hr) : 0;
    const doored = widths.map((_, i) => PRESETS.find((p) => p.id === typeOf(i)).door);
    let p = newPiece('box', {
      name: f.name || 'ตู้ตามแบบ',
      W, H, Hr, D: num(f.D), plinth: 8,
      columns: widths.map((w, i) => ({
        id: uid(),
        w,
        // pair neighbouring doors left / right like a double wardrobe
        door: !doored[i] ? 'none' : doored[i - 1] && i % 2 === 1 ? 'right' : 'left',
        items: [],
      })),
    });
    p = normalizePiece(p, materials);
    widths.forEach((_, i) => {
      p = autoLayout(p, materials, i, PRESETS.find((x) => x.id === typeOf(i)).counts);
    });
    onCreate(normalizePiece(p, materials));
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth="max-w-lg">
      <ModalHeader title="สร้างตู้จากขนาด" onClose={onClose} />
      <div className="p-5 space-y-4">
        <p className="text-sm text-stone-500 flex gap-2">
          <Ruler className="w-4 h-4 shrink-0 mt-0.5 text-orange-600" /> พิมพ์ตัวเลขที่เขียนบนรูป / แบบร่าง — ไม่ต้องวัดบนรูป
        </p>
        <label className="block">
          <span className="text-sm font-medium">ความกว้างแต่ละช่อง (ซม.) คั่นด้วยจุลภาค</span>
          <input className={inputCls} value={f.widths} onChange={set('widths')} inputMode="decimal" placeholder="45, 45, 50" />
          <span className="text-xs text-stone-500">{widths.length} ช่อง · กว้างรวม {Math.round(W)} ซม.</span>
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="text-sm font-medium">สูง (ซม.)</span>
            <input className={inputCls} value={f.H} onChange={set('H')} inputMode="decimal" />
          </label>
          <label className="block">
            <span className="text-sm font-medium">สูงด้านขวา</span>
            <input className={inputCls} value={f.Hr} onChange={set('Hr')} inputMode="decimal" placeholder="ถ้าหลังคาเอียง" />
          </label>
          <label className="block">
            <span className="text-sm font-medium">ลึก (ซม.)</span>
            <input className={inputCls} value={f.D} onChange={set('D')} inputMode="decimal" />
          </label>
        </div>
        <div className="space-y-2">
          <span className="text-sm font-medium">แต่ละช่องเป็นแบบไหน</span>
          {widths.map((w, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-sm text-stone-600">ช่อง {i + 1} · {w}</span>
              <select className={`${inputCls} py-2`} value={typeOf(i)} onChange={(e) => setTypes((t) => Object.assign([...t], { [i]: e.target.value }))}>
                {PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
        <label className="block">
          <span className="text-sm font-medium">ชื่อ</span>
          <input className={inputCls} value={f.name} onChange={set('name')} />
        </label>
        <button disabled={!valid} onClick={create} className={`${btnPrimary} w-full py-3`}>
          <Wand2 className="w-4 h-4" /> สร้างตู้
        </button>
        <p className="text-xs text-stone-400">สร้างแล้วปรับต่อได้ทุกอย่าง: สี วัสดุ ชั้น ลิ้นชัก บาน — และดูต้นทุน ใบตัดไม้ได้ทันที</p>
      </div>
    </Modal>
  );
}
