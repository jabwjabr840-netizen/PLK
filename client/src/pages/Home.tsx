import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Activity, AlertTriangle, CalendarClock, Check, ChevronLeft, CirclePause, Copy, KeyRound, LoaderCircle, LogOut, MonitorSmartphone, Plus, Search, ShieldCheck, Trash2, UnlockKeyhole, X, Zap } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

type KeyRow = inferRouterOutputs<AppRouter>["keys"]["list"][number];
type Category = KeyRow["category"];
type StatusFilter = "all" | "active" | "paused" | "expired" | "revoked";
const categoryLabel: Record<Category, string> = { software: "برنامج", game: "لعبة", vpn: "VPN", api: "API" };
const categoryIcon: Record<Category, string> = { software: "◈", game: "♟", vpn: "⌁", api: "⌘" };
const fmtDate = (value: Date | string | null) => value ? new Intl.DateTimeFormat("ar", { day: "numeric", month: "short", year: "numeric" }).format(new Date(value)) : "بلا انتهاء";
const isExpired = (row: KeyRow) => row.expiresAt !== null && new Date(row.expiresAt).getTime() <= Date.now();
const remainingDays = (value: Date | string | null) => value ? Math.ceil((new Date(value).getTime() - Date.now()) / 86400000) : null;

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="key-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="key-modal" role="dialog" aria-modal="true" aria-label={title}><button className="key-modal-close" onClick={onClose} aria-label="إغلاق"><X size={18} /></button><p className="key-eyebrow">مساحة مفاتيحك</p><h2>{title}</h2>{children}</section></div>;
}

export default function Home() {
  const auth = useAuth();
  const utils = trpc.useUtils();
  const query = trpc.keys.list.useQuery(undefined, { enabled: auth.isAuthenticated, refetchOnWindowFocus: true });
  const rows = query.data ?? [];
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [deviceTarget, setDeviceTarget] = useState<KeyRow | null>(null);
  const [newKey, setNewKey] = useState<{ value: string; name: string } | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("software");
  const [duration, setDuration] = useState("30");
  const [maxDevices, setMaxDevices] = useState(1);
  const [usedDevices, setUsedDevices] = useState(0);
  const [notes, setNotes] = useState("");
  const [editMax, setEditMax] = useState(1);
  const [editUsed, setEditUsed] = useState(0);

  const invalidate = async () => { await utils.keys.list.invalidate(); };
  const create = trpc.keys.create.useMutation({ onSuccess: async (result) => { await invalidate(); setCreateOpen(false); setNewKey({ value: result.keyValue, name }); setName(""); setNotes(""); toast.success("تم إنشاء المفتاح وحفظه في قاعدة البيانات"); }, onError: (error) => toast.error(error.message) });
  const setStatus = trpc.keys.setStatus.useMutation({ onSuccess: async () => { await invalidate(); toast.success("تم تحديث حالة المفتاح"); }, onError: (error) => toast.error(error.message) });
  const updateDevices = trpc.keys.updateDevices.useMutation({ onSuccess: async () => { await invalidate(); setDeviceTarget(null); toast.success("تم تحديث عدد الأجهزة"); }, onError: (error) => toast.error(error.message) });
  const remove = trpc.keys.delete.useMutation({ onSuccess: async () => { await invalidate(); toast.success("تم حذف المفتاح"); }, onError: (error) => toast.error(error.message) });

  const activeCount = rows.filter((row) => row.status === "active" && !isExpired(row)).length;
  const expiredCount = rows.filter(isExpired).length;
  const pausedCount = rows.filter((row) => row.status === "paused").length;
  const deviceCount = rows.reduce((sum, row) => sum + row.usedDevices, 0);
  const filtered = useMemo(() => rows.filter((row) => {
    const q = search.trim().toLowerCase();
    const matchesSearch = row.name.toLowerCase().includes(q) || categoryLabel[row.category].toLowerCase().includes(q) || String(row.id).includes(q);
    const matchesFilter = filter === "all" || (filter === "expired" ? isExpired(row) : row.status === filter);
    return matchesSearch && matchesFilter;
  }), [rows, search, filter]);

  const createKey = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (usedDevices > maxDevices) return toast.error("عدد الأجهزة الحالية يتجاوز الحد المسموح");
    create.mutate({ name, category, durationDays: duration === "never" ? null : Number(duration), maxDevices, usedDevices, notes: notes || null });
  };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast.success("تم نسخ المفتاح"); } catch { toast.error("تعذر النسخ من المتصفح"); } };
  const copySaved = async (row: KeyRow) => { try { const value = await utils.keys.getValue.fetch({ id: row.id }); await copy(value.keyValue); } catch { toast.error("تعذر جلب المفتاح"); } };
  const openDevices = (row: KeyRow) => { setDeviceTarget(row); setEditMax(row.maxDevices); setEditUsed(row.usedDevices); };
  const deleteKey = (row: KeyRow) => { if (window.confirm(`حذف المفتاح «${row.name}» نهائيًا؟`)) remove.mutate({ id: row.id }); };
  const closeCreate = () => { setCreateOpen(false); setName(""); setNotes(""); };

  if (auth.loading) return <main className="key-loading" dir="rtl"><LoaderCircle className="key-spin" size={28} /> جارٍ تحميل مساحة العمل…</main>;
  if (!auth.isAuthenticated) return <main className="key-login" dir="rtl"><div className="key-login-brand"><span className="key-logo"><KeyRound size={23} /></span><div><b>مِفتاح</b><small>إدارة مفاتيح الوصول</small></div></div><section className="key-login-card"><div className="key-login-emblem"><KeyRound size={30} /></div><p className="key-eyebrow">لوحة إدارة خاصة</p><h1>مفاتيحك في مكان واحد.</h1><p>أنشئ مفاتيح الوصول، نظّم صلاحيتها وأجهزتها، وتابع حالتها بسهولة.</p><button className="key-primary key-wide" onClick={() => startLogin()}>تسجيل الدخول <ChevronLeft size={17} /></button><small className="key-login-foot"><ShieldCheck size={14} /> كل مستخدم يرى مفاتيحه فقط.</small></section></main>;

  return <div className="key-app" dir="rtl">
    <header className="key-topbar"><div className="key-brand"><span className="key-logo"><KeyRound size={22} /></span><div><b>مِفتاح</b><small>لوحة إدارة المفاتيح</small></div></div><nav className="key-nav"><a className="selected" href="#overview"><Activity size={16} /> نظرة عامة</a><a href="#keys"><KeyRound size={16} /> قائمة المفاتيح</a></nav><div className="key-profile"><span className="key-avatar">{(auth.user?.name ?? "م").slice(0, 1)}</span><span>{auth.user?.name ?? "حسابي"}</span><button className="key-logout" title="تسجيل الخروج" onClick={() => void auth.logout()}><LogOut size={17} /></button></div></header>
    <main className="key-main">
      <section className="key-hero" id="overview"><div className="key-hero-copy"><span className="key-hero-label"><Zap size={14} /> مركز المفاتيح</span><h1>إدارة ذكية، وصول أسهل.</h1><p>أنشئ مفاتيحك وتابع صلاحيتها والأجهزة المرتبطة بها من لوحة واحدة.</p></div><button className="key-hero-button" onClick={() => setCreateOpen(true)}><Plus size={18} /> إنشاء مفتاح جديد</button><div className="key-hero-decoration"><KeyRound size={90} /></div></section>
      <section className="key-stats" aria-label="ملخص المفاتيح">
        <article className="key-stat"><div className="key-stat-head"><span>إجمالي المفاتيح</span><i className="stat-blue"><KeyRound size={19} /></i></div><b>{query.isLoading ? "—" : rows.length}</b><small>مفتاح مسجل</small></article>
        <article className="key-stat"><div className="key-stat-head"><span>مفاتيح نشطة</span><i className="stat-green"><Check size={19} /></i></div><b>{query.isLoading ? "—" : activeCount}</b><small>جاهزة للاستخدام</small></article>
        <article className="key-stat"><div className="key-stat-head"><span>منتهية الصلاحية</span><i className="stat-red"><CalendarClock size={19} /></i></div><b>{query.isLoading ? "—" : expiredCount}</b><small>تحتاج إلى تجديد</small></article>
        <article className="key-stat"><div className="key-stat-head"><span>أجهزة مستخدمة</span><i className="stat-cyan"><MonitorSmartphone size={19} /></i></div><b>{query.isLoading ? "—" : deviceCount}</b><small>{pausedCount} مفتاح موقوف مؤقتًا</small></article>
      </section>

      <section className="key-section" id="keys"><div className="key-section-head"><div><p className="key-eyebrow">مركز التحكم</p><h2>قائمة المفاتيح</h2><p>اعثر على مفاتيحك، راجع استخدامها، وحدّث حالتها.</p></div><button className="key-outline" onClick={() => void query.refetch()} disabled={query.isFetching}><Activity size={16} className={query.isFetching ? "key-spin" : ""} /> تحديث</button></div>
        <div className="key-toolbar"><div className="key-filters">{(["all", "active", "paused", "expired", "revoked"] as StatusFilter[]).map((item) => <button key={item} className={filter === item ? "filter-active" : ""} onClick={() => setFilter(item)}>{({ all: "الكل", active: "نشط", paused: "موقوف", expired: "منتهي", revoked: "ملغى" } as const)[item]}</button>)}</div><label className="key-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن مفتاح أو نوع…" /></label></div>
        {query.isError && <div className="key-error"><AlertTriangle size={17} /> تعذر تحميل المفاتيح. <button onClick={() => void query.refetch()}>أعد المحاولة</button></div>}
        {query.isLoading ? <div className="key-empty"><LoaderCircle className="key-spin" /> جارٍ تحميل القائمة…</div> : rows.length === 0 ? <div className="key-empty"><span className="key-empty-icon"><KeyRound size={28} /></span><h3>ابدأ بإنشاء أول مفتاح</h3><p>أضف مفتاح وصول جديدًا، وحدد نوعه ومدته وعدد الأجهزة المسموح بها.</p><button className="key-primary" onClick={() => setCreateOpen(true)}><Plus size={17} /> إنشاء مفتاح</button></div> : filtered.length === 0 ? <div className="key-empty compact-empty">لا توجد نتائج مطابقة لبحثك.</div> : <div className="key-table-wrap"><table className="key-table"><thead><tr><th>اسم المفتاح</th><th>الفئة</th><th>الأجهزة المستخدمة</th><th>تاريخ الانتهاء</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>{filtered.map((row) => {
          const expired = isExpired(row); const days = remainingDays(row.expiresAt); const state = expired ? "expired" : row.status;
          return <tr key={row.id} className={expired ? "row-expired" : ""}><td><div className="key-name-cell"><span className="key-type-icon">{categoryIcon[row.category]}</span><div><b>{row.name}</b><small>مفتاح #{String(row.id).padStart(5, "0")}</small></div></div></td><td><span className="key-category">{categoryLabel[row.category]}</span></td><td><div className="device-meter"><div className="device-meter-track"><span style={{ width: `${Math.min(100, (row.usedDevices / row.maxDevices) * 100)}%` }} /></div><small>{row.usedDevices} / {row.maxDevices}</small></div></td><td><div className="expiry-cell"><b>{fmtDate(row.expiresAt)}</b>{days !== null && <small className={days <= 7 ? "expiry-soon" : ""}>{days < 0 ? "انتهى منذ " + Math.abs(days) + " يوم" : days === 0 ? "ينتهي اليوم" : `متبقي ${days} يوم`}</small>}</div></td><td><span className={`key-status status-${state}`}><i />{({ active: "نشط", paused: "موقوف", expired: "منتهي", revoked: "ملغى" } as const)[state]}</span></td><td><div className="key-actions"><button title="نسخ قيمة المفتاح" onClick={() => void copySaved(row)}><Copy size={15} /><span>نسخ</span></button><button title="إدارة الأجهزة" onClick={() => openDevices(row)}><MonitorSmartphone size={15} /><span>الأجهزة</span></button><button title={row.status === "active" ? "إيقاف المفتاح" : "تفعيل المفتاح"} onClick={() => setStatus.mutate({ id: row.id, status: row.status === "active" ? "paused" : "active" })}>{row.status === "active" ? <CirclePause size={15} /> : <UnlockKeyhole size={15} />}<span>{row.status === "active" ? "إيقاف" : "تفعيل"}</span></button><button className="danger-action" title="حذف المفتاح" onClick={() => deleteKey(row)}><Trash2 size={15} /></button></div></td></tr>;
        })}</tbody></table></div>}
        <div className="key-section-foot"><ShieldCheck size={15} /> المفاتيح تُخزّن لحسابك وتظهر قيمتها عند طلب النسخ فقط. إدارة الأجهزة هنا يدوية؛ ربط التحقق بمنتج خارجي يحتاج تكاملًا.</div>
      </section>
      <footer className="key-footer"><span>مِفتاح <i>•</i> إدارة مفاتيحك ببساطة</span><span>قائمة مفاتيح مرتبطة بحسابك</span></footer>
    </main>

    {createOpen && <Modal title="إنشاء مفتاح جديد" onClose={closeCreate}><form className="key-form" onSubmit={createKey}><label>اسم المفتاح<input autoFocus required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: اشتراك فريق التطوير" /></label><div className="key-form-row"><label>نوع المفتاح<select value={category} onChange={(e) => setCategory(e.target.value as Category)}><option value="software">برنامج / تطبيق</option><option value="game">لعبة</option><option value="vpn">VPN</option><option value="api">API</option></select></label><label>مدة الصلاحية<select value={duration} onChange={(e) => setDuration(e.target.value)}><option value="7">٧ أيام</option><option value="30">٣٠ يومًا</option><option value="90">٩٠ يومًا</option><option value="365">سنة</option><option value="3650">١٠ سنوات</option><option value="never">دون انتهاء</option></select></label></div><div className="key-form-row"><label>حد الأجهزة<input type="number" min={1} max={10000} value={maxDevices} onChange={(e) => setMaxDevices(Number(e.target.value))} /></label><label>أجهزة مستخدمة<input type="number" min={0} max={maxDevices} value={usedDevices} onChange={(e) => setUsedDevices(Number(e.target.value))} /></label></div><label>ملاحظات (اختياري)<textarea rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="تفاصيل داخلية عن المفتاح" /></label><div className="key-form-hint"><ShieldCheck size={15} /> يُنشأ رمز عشوائي فريد ويُحفظ تلقائيًا في قاعدة البيانات.</div><button className="key-primary key-wide" type="submit" disabled={create.isPending}>{create.isPending ? <><LoaderCircle className="key-spin" size={17} /> جارٍ الإنشاء…</> : <><KeyRound size={17} /> إنشاء وحفظ المفتاح</>}</button></form></Modal>}
    {newKey && <Modal title="تم إنشاء المفتاح" onClose={() => setNewKey(null)}><p className="key-modal-copy">احتفظ بنسخة من المفتاح. يمكنك نسخه مرة أخرى من قائمة المفاتيح.</p><div className="generated-key" dir="ltr">{newKey.value}</div><button className="key-primary key-wide" onClick={() => void copy(newKey.value)}><Copy size={16} /> نسخ المفتاح</button><button className="key-secondary key-wide" onClick={() => setNewKey(null)}>تم</button></Modal>}
    {deviceTarget && <Modal title={`إدارة أجهزة ${deviceTarget.name}`} onClose={() => setDeviceTarget(null)}><p className="key-modal-copy">سجّل عدد الأجهزة المستخدمة وحدّث الحد الأقصى يدويًا.</p><form className="key-form" onSubmit={(event) => { event.preventDefault(); updateDevices.mutate({ id: deviceTarget.id, maxDevices: editMax, usedDevices: editUsed }); }}><div className="key-form-row"><label>الحد الأقصى<input type="number" min={1} max={10000} value={editMax} onChange={(e) => setEditMax(Number(e.target.value))} /></label><label>الأجهزة الحالية<input type="number" min={0} max={editMax} value={editUsed} onChange={(e) => setEditUsed(Number(e.target.value))} /></label></div><button className="key-primary key-wide" disabled={updateDevices.isPending}>{updateDevices.isPending ? "جارٍ الحفظ…" : "حفظ التغييرات"}</button></form></Modal>}
  </div>;
}
