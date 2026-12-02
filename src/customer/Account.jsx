import { useEffect, useState } from 'react';
import { KeyRound, LogOut, PencilRuler, RefreshCw, ShieldCheck, Clock, Plus, FolderOpen, Hammer, LayoutGrid, ChevronRight, ChevronDown, MessageCircle, Phone } from 'lucide-react';
import { lineChatUrl } from '../lib/line';
import { isStudio, openInStudio, openInRoomPlanner } from '../components/ProjectsModal';
import { baht, daysLabel, formatCode } from '../data';
import { inputCls, btnPrimary, btnGhost, btnAccent, StatusBadge, Spinner } from '../components/ui';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import AccessCard from '../components/AccessCard';
import Payment from './Payment';
import ClaimStatus from './ClaimStatus';

export function CodeLogin({ onSession, onBuy }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSession(code, true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-md mx-auto rounded-3xl bg-white border border-stone-200 p-8 space-y-4">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-stone-900 text-white grid place-items-center mx-auto">
          <KeyRound className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-semibold">เข้าใช้งานด้วยรหัส</h1>
        <p className="text-sm text-stone-500">ใส่รหัส 10 หลักที่ได้รับหลังชำระเงิน หรือสแกน QR เข้าใช้งานด้วยกล้องมือถือ</p>
      </div>
      <form onSubmit={submit} className="space-y-3">
        <input className={`${inputCls} text-center font-mono tracking-[0.2em] uppercase text-lg`} required placeholder="XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)} />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button disabled={busy} className={`${btnPrimary} w-full py-3`}>
          {busy && <Spinner className="w-4 h-4" />} เข้าใช้งาน
        </button>
      </form>
      <p className="text-center text-sm text-stone-500">
        ยังไม่มีรหัส?{' '}
        <button onClick={onBuy} className="text-amber-700 underline">
          ซื้อแพ็กเกจ
        </button>
      </p>
    </div>
  );
}

export default function Account({ session, settings, claims, onSession, onSignOut, onBuy, onForgetClaim, notify }) {
  const [refreshing, setRefreshing] = useState(false);
  const [projects, setProjects] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [opening, setOpening] = useState(null);
  const sessionCode = session?.code;
  useEffect(() => {
    if (!sessionCode) return;
    api.listProjects(sessionCode).then(setProjects).catch(() => setProjects([]));
  }, [sessionCode, session?.projectCount]);
  if (!session)
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 space-y-8">
        {claims.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-semibold">รายการชำระเงินบนเครื่องนี้</h2>
            {claims.map((c) => (
              <div key={c.id} className="rounded-2xl bg-white border border-stone-200 p-5">
                <ClaimStatus claim={c} settings={settings} notify={notify} compact onApproved={(code) => onSession(code)} />
                <button onClick={() => onForgetClaim(c.id)} className="mt-3 text-xs text-stone-400 hover:text-stone-600">
                  ซ่อนรายการนี้
                </button>
              </div>
            ))}
          </section>
        )}
        <CodeLogin onSession={onSession} onBuy={() => onBuy()} />
      </main>
    );

  const { account, payments, projectCount } = session;
  const pending = payments.filter((p) => p.status === 'Pending');
  const openProject = async (p) => {
    setOpening(p.id);
    try {
      const r = await api.getProject(session.code, p.id);
      if (isStudio(r.data)) openInStudio(r);
      else openInRoomPlanner(r);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setOpening(null);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await onSession(session.code);
    } finally {
      setRefreshing(false);
    }
  };
  const attach = (pay) => async (dataUrl) => {
    try {
      await api.attachSlip(session.code, pay.id, dataUrl);
      const v = await api.verifySlip({ id: pay.id, code: session.code });
      await onSession(session.code);
      notify(v?.result === 'approved' ? 'ตรวจสลิปผ่าน — อนุมัติอัตโนมัติแล้ว' : 'แนบสลิปเรียบร้อย');
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  };

  const left = daysLeft(account);
  const total = Math.max(left.days, payments.filter((p) => p.status === 'Approved').reduce((a, p) => Math.max(a, p.days), 1));
  const line = lineChatUrl(settings.lineOaId);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 space-y-5">
      {/* greeting + status */}
      <section className="rounded-3xl bg-stone-900 text-white p-6 sm:p-8 relative overflow-hidden">
        <div className="absolute -top-24 -right-20 w-72 h-72 rounded-full bg-orange-500/30 blur-3xl" />
        <div className="relative flex flex-wrap items-start gap-4 justify-between">
          <div>
            <p className="text-stone-400 text-sm">สวัสดี</p>
            <h1 className="text-2xl sm:text-3xl font-semibold">{account.name}</h1>
            <p className="text-stone-400 text-sm mt-1">{account.phone}{account.lineId ? ` · LINE ${account.lineId}` : ''}</p>
          </div>
          <button onClick={refresh} disabled={refreshing} className="inline-flex items-center gap-1.5 text-xs text-stone-300 hover:text-white rounded-full border border-white/15 px-3 py-1.5">
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /> อัปเดต
          </button>
        </div>
        <div className="relative mt-6 grid sm:grid-cols-[1fr_auto] gap-5 items-end">
          <div>
            {account.active ? (
              <>
                <p className="flex items-center gap-1.5 text-emerald-300 text-sm font-medium"><ShieldCheck className="w-4 h-4" /> ใช้งานได้</p>
                <p className="mt-1"><span className="text-5xl font-semibold">{left.days}</span> <span className="text-stone-300">วัน{left.hours ? ` ${left.hours} ชม.` : ''} ที่เหลือ</span></p>
                <div className="mt-3 h-2 rounded-full bg-white/10 overflow-hidden max-w-sm">
                  <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-500" style={{ width: `${Math.min(100, (left.days / total) * 100 || 4)}%` }} />
                </div>
                <p className="text-xs text-stone-400 mt-2">หมดอายุ {account.expiresAt} น.</p>
              </>
            ) : (
              <>
                <p className="flex items-center gap-1.5 text-amber-300 text-sm font-medium"><Clock className="w-4 h-4" /> {account.expiresAt ? 'หมดอายุแล้ว' : pending.length ? 'รอร้านยืนยันการชำระเงิน' : 'ยังไม่มีวันใช้งาน'}</p>
                <p className="text-stone-300 text-sm mt-1">{pending.length ? 'แนบสลิปด้านล่าง แล้วรอร้านยืนยัน (หน้านี้อัปเดตเอง)' : 'ซื้อแพ็กเกจเพื่อบันทึกแบบและส่งออก PDF / รูป'}</p>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="#studio" className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold text-stone-950 bg-gradient-to-r from-amber-300 via-orange-400 to-rose-400">
              <PencilRuler className="w-4 h-4" /> {projects?.length ? 'ออกแบบต่อ' : 'เริ่มออกแบบ'}
            </a>
            <button onClick={() => onBuy()} className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-sm font-medium bg-white/10 hover:bg-white/20 border border-white/15">
              <Plus className="w-4 h-4" /> {account.active ? 'ซื้อเพิ่มวัน' : 'ซื้อแพ็กเกจ'}
            </button>
          </div>
        </div>
      </section>

      {pending.map((p) => (
        <section key={p.id} className="rounded-3xl bg-white border-2 border-amber-300 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-semibold">รอชำระ · {p.planName} ({daysLabel(p.days)}) · {baht(p.amount)}</p>
            <StatusBadge status={p.status} />
          </div>
          <Payment payment={p} settings={settings} onSlip={attach(p)} />
        </section>
      ))}

      {/* projects */}
      <section className="rounded-3xl bg-white border border-stone-200 p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold flex items-center gap-2"><FolderOpen className="w-5 h-5 text-orange-600" /> แบบของฉัน <span className="text-stone-400 font-normal text-sm">({projectCount})</span></h2>
          <a href="#studio" className="text-sm text-orange-700 hover:underline">+ แบบใหม่</a>
        </div>
        {projects == null ? (
          <div className="py-6 grid place-items-center text-stone-400"><Spinner /></div>
        ) : projects.length === 0 ? (
          <div className="py-6 text-center text-sm text-stone-500">
            ยังไม่มีแบบที่บันทึก — เข้าห้องออกแบบ แล้วกด <b>บันทึก</b> แบบจะมาแสดงที่นี่
          </div>
        ) : (
          <ul className="grid sm:grid-cols-2 gap-2">
            {projects.slice(0, showAll ? 100 : 6).map((p) => {
              const studio = isStudio(p);
              const Icon = studio ? Hammer : LayoutGrid;
              return (
                <li key={p.id}>
                  <button onClick={() => openProject(p)} disabled={opening === p.id} className="w-full text-left flex items-center gap-3 rounded-2xl border border-stone-200 hover:border-orange-400 hover:bg-orange-50/50 p-3 transition">
                    <span className={`w-10 h-10 shrink-0 rounded-xl grid place-items-center ${studio ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'}`}>
                      {opening === p.id ? <Spinner className="w-4 h-4" /> : <Icon className="w-5 h-5" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-medium truncate">{p.name}</span>
                      <span className="block text-xs text-stone-500">{studio ? 'เฟอร์นิเจอร์' : 'ผังห้อง'} · {p.itemCount} ชิ้น · {p.updatedAt}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-stone-400" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {projects?.length > 6 && (
          <button onClick={() => setShowAll((v) => !v)} className="mt-3 text-sm text-stone-500 hover:text-stone-800">{showAll ? 'แสดงน้อยลง' : `ดูทั้งหมด ${projects.length} แบบ`}</button>
        )}
      </section>

      <div className="grid md:grid-cols-2 gap-5 items-start">
        {/* access code */}
        <section className="space-y-2">
          <h2 className="font-semibold px-1">รหัสเข้าใช้งาน (ใช้ได้ทุกเครื่อง)</h2>
          <AccessCard code={session.code} expiresAt={account.active ? account.expiresAt : null} compact />
          <p className="text-xs text-stone-500 px-1">เก็บรหัสนี้ไว้ — ใช้เปิดแบบเดิมบนมือถือ แท็บเล็ต หรือคอมเครื่องอื่น</p>
        </section>

        {/* help */}
        <section className="rounded-3xl bg-white border border-stone-200 p-5 space-y-3">
          <h2 className="font-semibold">ต้องการความช่วยเหลือ?</h2>
          <div className="flex flex-wrap gap-2">
            {line && (
              <a href={line} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-white bg-[#06c755]">
                <MessageCircle className="w-4 h-4" /> ทักร้านทาง LINE
              </a>
            )}
            {settings.phone && (
              <a href={`tel:${settings.phone}`} className={`${btnGhost} py-2`}><Phone className="w-4 h-4" /> โทร {settings.phone}</a>
            )}
          </div>
          <ul className="text-xs text-stone-500 space-y-1 list-disc pl-4">
            <li>ซื้อเพิ่มวัน: วันใช้งานจะต่อจากวันหมดอายุเดิม แบบเดิมอยู่ครบ</li>
            <li>ลืมรหัส: ทักร้านพร้อมชื่อ/เบอร์โทร ร้านส่งรหัสให้ได้</li>
          </ul>
        </section>
      </div>

      {/* history */}
      <details className="rounded-3xl bg-white border border-stone-200 p-5 group">
        <summary className="font-semibold cursor-pointer list-none flex items-center justify-between">
          ประวัติการชำระเงิน <span className="text-sm font-normal text-stone-400">{payments.length} รายการ <ChevronDown className="inline w-4 h-4 group-open:rotate-180 transition" /></span>
        </summary>
        {payments.length === 0 ? (
          <p className="text-sm text-stone-500 mt-3">ยังไม่มีรายการ</p>
        ) : (
          <ul className="divide-y divide-stone-100 text-sm mt-3">
            {payments.map((p) => (
              <li key={p.id} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="flex-1 min-w-[10rem]">
                  <span className="font-medium">{p.planName}</span> <span className="text-stone-400">· {p.createdAt}</span>
                  <span className="block text-xs text-stone-400">{p.id}</span>
                </span>
                <span className="font-medium">{baht(p.amount)}</span>
                <StatusBadge status={p.status} />
              </li>
            ))}
          </ul>
        )}
      </details>

      <div className="flex items-center justify-between gap-3 pt-2">
        <button onClick={onSignOut} className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-rose-600">
          <LogOut className="w-4 h-4" /> ออกจากระบบบนเครื่องนี้
        </button>
        <span className="text-xs text-stone-400">รหัส {formatCode(session.code)}</span>
      </div>
    </main>
  );
}

// Time left on an active account (expiresAt is Bangkok time "YYYY-MM-DD HH:MM")
function daysLeft(account) {
  if (!account.active || !account.expiresAt) return { days: 0, hours: 0 };
  const end = new Date(`${account.expiresAt.replace(' ', 'T')}:00+07:00`).getTime();
  const ms = Math.max(0, end - Date.now());
  return { days: Math.floor(ms / 864e5), hours: Math.floor((ms % 864e5) / 36e5) };
}
