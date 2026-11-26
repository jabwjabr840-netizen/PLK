import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, LockKeyhole, Globe2, Plus, Search, Bell, Download, RefreshCw, CheckCircle2, Clock3, AlertTriangle, ChevronLeft, Copy, Settings2, LogOut, ArrowUpLeft, Activity, KeyRound, Server, X, LoaderCircle } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

type RouterOutput = inferRouterOutputs<AppRouter>;
type CertificateRow = RouterOutput["certificates"]["list"][number];

type DialogMode = "create" | "renew";

const formatDate = (date: Date | string | null) => date
  ? new Intl.DateTimeFormat("ar", { day: "numeric", month: "short", year: "numeric" }).format(new Date(date))
  : "—";

const daysLeft = (date: Date | string | null) => date
  ? Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000)
  : null;

const statusCopy: Record<CertificateRow["status"], { label: string; className: string }> = {
  issued: { label: "صادرة وفعّالة", className: "status-issued" },
  pending_dns: { label: "بانتظار DNS", className: "status-pending" },
  validating: { label: "قيد التحقق", className: "status-validating" },
  failed: { label: "تعذر الإصدار", className: "status-failed" },
};

function LogoMark() {
  return <div className="brand-mark"><ShieldCheck size={24} strokeWidth={2.2} /><span /></div>;
}

function Modal({ children, onClose, title, eyebrow }: { children: React.ReactNode; onClose: () => void; title: string; eyebrow?: string }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
      <button className="icon-button modal-close" type="button" aria-label="إغلاق" onClick={onClose}><X size={18} /></button>
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h2>{title}</h2>
      {children}
    </section>
  </div>;
}

export default function Home() {
  const auth = useAuth();
  const utils = trpc.useUtils();
  const recordsQuery = trpc.certificates.list.useQuery(undefined, {
    enabled: auth.isAuthenticated,
    refetchOnWindowFocus: true,
  });
  const records = recordsQuery.data ?? [];
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [selected, setSelected] = useState<CertificateRow | null>(null);
  const [preferenceTarget, setPreferenceTarget] = useState<CertificateRow | null>(null);
  const [formDomain, setFormDomain] = useState("");
  const [formEmail, setFormEmail] = useState(auth.user?.email ?? "");
  const [alertDays, setAlertDays] = useState(14);
  const [renewalLeadDays, setRenewalLeadDays] = useState(30);
  const [confirmOwnership, setConfirmOwnership] = useState(false);
  const [prefAlertDays, setPrefAlertDays] = useState(14);
  const [prefRenewalDays, setPrefRenewalDays] = useState(30);

  const createOrder = trpc.certificates.createOrder.useMutation({
    onSuccess: async (order) => {
      await utils.certificates.list.invalidate();
      setDialog(null);
      setConfirmOwnership(false);
      setSelected(records.find((item) => item.id === order.id) ?? {
        id: order.id,
        domain: order.domain,
        contactEmail: formEmail,
        status: "pending_dns",
        issuer: "Let's Encrypt",
        challengeName: order.challengeName,
        challengeValue: order.challengeValue,
        issuedAt: null,
        expiresAt: null,
        alertDays,
        renewalLeadDays,
        errorMessage: null,
        createdAt: new Date(),
      } as CertificateRow);
      toast.success("بدأ طلب الشهادة لدى Let’s Encrypt");
    },
    onError: (error) => toast.error(error.message),
  });
  const verifyDns = trpc.certificates.verifyDns.useMutation({
    onSuccess: async () => {
      await utils.certificates.list.invalidate();
      setSelected(null);
      toast.success("تم إرسال إثبات DNS. يمكنك متابعة حالة الإصدار.");
    },
    onError: (error) => toast.error(error.message),
  });
  const refreshOrder = trpc.certificates.refresh.useMutation({
    onSuccess: async (result) => {
      await utils.certificates.list.invalidate();
      if (result.status === "issued") toast.success("وصلت الشهادة من جهة الإصدار وأصبحت جاهزة للتنزيل.");
      else if (result.status === "failed") toast.error(result.errorMessage ?? "تعذر إصدار الشهادة.");
      else toast.info("لا يزال التحقق جاريًا لدى جهة الإصدار.");
    },
    onError: (error) => toast.error(error.message),
  });
  const updatePreferences = trpc.certificates.updatePreferences.useMutation({
    onSuccess: async () => {
      await utils.certificates.list.invalidate();
      setPreferenceTarget(null);
      toast.success("تم حفظ إعدادات المراقبة.");
    },
    onError: (error) => toast.error(error.message),
  });

  const filtered = useMemo(() => records.filter((record) =>
    record.domain.toLowerCase().includes(search.trim().toLowerCase()),
  ), [records, search]);
  const issuedCount = records.filter((record) => record.status === "issued").length;
  const pendingCount = records.filter((record) => record.status === "pending_dns" || record.status === "validating").length;
  const attentionCount = records.filter((record) => {
    const left = daysLeft(record.expiresAt);
    return record.status === "failed" || (record.status === "issued" && left !== null && left <= Math.max(record.alertDays, record.renewalLeadDays));
  }).length;

  const openCreate = (mode: DialogMode, record?: CertificateRow) => {
    setDialog(mode);
    setFormDomain(record?.domain ?? "");
    setFormEmail(record?.contactEmail ?? auth.user?.email ?? "");
    setAlertDays(record?.alertDays ?? 14);
    setRenewalLeadDays(record?.renewalLeadDays ?? 30);
    setConfirmOwnership(false);
  };

  const downloadPem = async (record: CertificateRow) => {
    try {
      const bundle = await utils.certificates.downloadBundle.fetch({ id: record.id });
      const content = `${bundle.certificatePem.trim()}\n\n${bundle.privateKeyPem.trim()}\n`;
      const url = URL.createObjectURL(new Blob([content], { type: "application/x-pem-file" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${record.domain}-certificate-and-key.pem`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("تم تنزيل ملف PEM. احفظه في مكان آمن على خادمك.");
    } catch {
      toast.error("تعذر تنزيل ملفات الشهادة.");
    }
  };

  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`تم نسخ ${label}`);
    } catch {
      toast.error("تعذر النسخ من المتصفح.");
    }
  };

  const submitCreate = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!confirmOwnership) return toast.error("أكد ملكيتك للنطاق قبل بدء الإصدار.");
    createOrder.mutate({ domain: formDomain, contactEmail: formEmail, alertDays, renewalLeadDays });
  };

  const openPreferences = (record: CertificateRow) => {
    setPreferenceTarget(record);
    setPrefAlertDays(record.alertDays);
    setPrefRenewalDays(record.renewalLeadDays);
  };

  if (auth.loading) return <div className="loading-screen"><LoaderCircle className="spin" size={30} /><span>جارٍ تحميل جلسة الدخول…</span></div>;

  if (!auth.isAuthenticated) return <main className="login-screen" dir="rtl">
    <div className="login-top"><div className="brand-lockup"><LogoMark /><div><b>سِتر</b><small>إدارة شهادات TLS</small></div></div><span className="secure-caption"><LockKeyhole size={14} /> اتصال محمي</span></div>
    <section className="login-card">
      <div className="login-icon"><ShieldCheck size={31} /></div>
      <p className="eyebrow">مساحة إدارة خاصة</p>
      <h1>حماية النطاقات تبدأ من هنا.</h1>
      <p>سجّل الدخول لإدارة طلبات الشهادات وسجلات DNS وإعدادات التجديد الخاصة بك.</p>
      <button className="primary-button wide-button" onClick={() => startLogin()}>الدخول باستخدام Manus <ArrowUpLeft size={17} /></button>
      <div className="login-foot"><LockKeyhole size={14} /> بيانات كل حساب معزولة ولا يراها سوى مالكها.</div>
    </section>
    <div className="login-bottom">سِتر <span>•</span> إدارة موثوقة لشهادات TLS</div>
  </main>;

  return <div className="app-shell" dir="rtl">
    <aside className="sidebar">
      <div className="brand-lockup"><LogoMark /><div><b>سِتر</b><small>مركز شهادات TLS</small></div></div>
      <div className="workspace-switch"><div className="workspace-avatar">{(auth.user?.name ?? "م").slice(0, 1)}</div><div className="workspace-name"><b>{auth.user?.name ?? "مساحة العمل"}</b><small>مساحة شخصية</small></div><ChevronLeft size={15} /></div>
      <div className="side-label">المساحة</div>
      <nav className="side-nav" aria-label="التنقل الرئيسي">
        <a className="side-link active" href="#overview"><Activity size={17} /> نظرة عامة <span className="nav-active-dot" /></a>
        <a className="side-link" href="#certificates"><ShieldCheck size={17} /> الشهادات <span className="nav-count">{records.length}</span></a>
        <a className="side-link" href="#workflow"><Settings2 size={17} /> إعداد الإصدار</a>
      </nav>
      <div className="sidebar-bottom">
        <div className="sidebar-secure"><span><LockKeyhole size={15} /></span><div><b>المفاتيح مشفّرة</b><small>تشفير AES-256-GCM</small></div></div>
        <button className="side-link logout-link" onClick={() => void auth.logout()}><LogOut size={17} /> تسجيل الخروج</button>
      </div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <div className="breadcrumbs"><span>مساحة العمل</span><ChevronLeft size={14} /><b>نظرة عامة</b></div>
        <div className="topbar-actions"><span className="environment-pill"><span className="live-dot" /> إنتاج حقيقي</span><span className="topbar-divider" /><div className="avatar">{(auth.user?.name ?? "م").slice(0, 1)}</div><span className="topbar-user">{auth.user?.name ?? "المستخدم"}</span></div>
      </header>

      <div className="content-wrap">
        <section className="welcome-row" id="overview">
          <div><p className="eyebrow">{new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}</p><h1>كل شهادة تحت المراقبة.</h1><p className="welcome-subtitle">تابع صلاحية نطاقاتك وأكمل التحقق قبل انتهاء الشهادات.</p></div>
          <button className="primary-button" onClick={() => openCreate("create")}><Plus size={17} /> إصدار شهادة</button>
        </section>

        <section className="stats-grid" aria-label="ملخص الشهادات">
          <article className="stat-card stat-card-primary"><div className="stat-top"><span>شهادات فعّالة</span><span className="stat-icon green-icon"><ShieldCheck size={17} /></span></div><div className="stat-number">{recordsQuery.isLoading ? "—" : issuedCount}<small> / {records.length} إجمالي</small></div><div className="stat-foot"><span className="mini-status-dot green-dot" /> صادرة من Let’s Encrypt</div></article>
          <article className="stat-card"><div className="stat-top"><span>تحتاج متابعة</span><span className="stat-icon amber-icon"><AlertTriangle size={17} /></span></div><div className="stat-number">{recordsQuery.isLoading ? "—" : attentionCount}</div><div className="stat-foot">داخل نافذة التنبيه أو التجديد</div></article>
          <article className="stat-card"><div className="stat-top"><span>طلبات جارية</span><span className="stat-icon blue-icon"><Clock3 size={17} /></span></div><div className="stat-number">{recordsQuery.isLoading ? "—" : pendingCount}</div><div className="stat-foot">تنتظر DNS أو نتيجة جهة الإصدار</div></article>
          <article className="stat-card"><div className="stat-top"><span>أمان المفاتيح</span><span className="stat-icon green-icon"><KeyRound size={17} /></span></div><div className="stat-number stat-word">AES-256</div><div className="stat-foot"><span className="mini-status-dot green-dot" /> تخزين مشفّر على الخادم</div></article>
        </section>

        <section className="certificate-section" id="certificates">
          <div className="section-heading"><div><p className="eyebrow">قائمة الأصول</p><h2>الشهادات والنطاقات</h2><p>السجلات الحقيقية المرتبطة بحسابك فقط.</p></div><button className="secondary-button" onClick={() => void recordsQuery.refetch()} disabled={recordsQuery.isFetching}><RefreshCw size={15} className={recordsQuery.isFetching ? "spin" : ""} /> تحديث القائمة</button></div>
          <div className="table-toolbar"><div className="table-count"><b>{records.length}</b> شهادة مسجلة</div><label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن نطاق…" /></label></div>
          {recordsQuery.isError ? <div className="notice notice-error"><AlertTriangle size={17} /> تعذر تحميل سجلات الشهادات. <button onClick={() => void recordsQuery.refetch()}>أعد المحاولة</button></div> : null}
          {!recordsQuery.isLoading && records.length === 0 ? <div className="empty-state"><div className="empty-icon"><Globe2 size={26} /></div><h3>لم تُضف أي نطاق بعد</h3><p>ابدأ بإضافة نطاق تملكه. سنطلب منك إثبات الملكية عبر سجل DNS قبل إصدار شهادة موثوقة.</p><button className="primary-button" onClick={() => openCreate("create")}><Plus size={16} /> ابدأ بإضافة نطاق</button></div> : null}
          {records.length > 0 ? <div className="table-frame"><table className="certificate-table"><thead><tr><th>النطاق</th><th>الحالة</th><th>الجهة المصدرة</th><th>تاريخ الانتهاء</th><th>المتبقي</th><th aria-label="الإجراءات" /></tr></thead><tbody>{filtered.map((record) => {
            const left = daysLeft(record.expiresAt);
            const status = statusCopy[record.status];
            return <tr key={record.id}>
              <td><div className="domain-cell"><div className="domain-icon"><Globe2 size={16} /></div><div><b>{record.domain}</b><small>{record.status === "issued" ? "شهادة TLS • سجل آمن" : `أُضيف ${formatDate(record.createdAt)}`}</small></div></div></td>
              <td><span className={`status-pill ${status.className}`}><i />{status.label}</span></td>
              <td><span className="issuer-cell"><span className="issuer-mark">L</span> {record.issuer}</span></td>
              <td><span className="date-cell">{formatDate(record.expiresAt)}</span></td>
              <td>{left === null ? <span className="muted-cell">—</span> : <span className={`days-cell ${left <= Math.max(record.alertDays, record.renewalLeadDays) ? "days-alert" : ""}`}>{left <= 0 ? "منتهية" : `${left} يوم`}</span>}</td>
              <td><div className="row-actions">
                {record.status === "pending_dns" && <button className="table-action" title="عرض تعليمات DNS" onClick={() => setSelected(record)}><Globe2 size={15} /> DNS</button>}
                {record.status === "validating" && <button className="table-action" title="فحص حالة الإصدار" disabled={refreshOrder.isPending} onClick={() => refreshOrder.mutate({ id: record.id })}><RefreshCw size={15} /> فحص</button>}
                {record.status === "failed" && <button className="table-action" onClick={() => openCreate("renew", record)}><RefreshCw size={15} /> إعادة الطلب</button>}
                {record.status === "issued" && left !== null && left <= record.renewalLeadDays && <button className="table-action" onClick={() => openCreate("renew", record)}><RefreshCw size={15} /> بدء التجديد</button>}
                {record.status === "issued" && <button className="table-action" title="تنزيل ملفات PEM" onClick={() => void downloadPem(record)}><Download size={15} /> PEM</button>}
                {record.status === "issued" && <button className="icon-button" title="إعدادات المراقبة" onClick={() => openPreferences(record)}><Settings2 size={16} /></button>}
              </div></td>
            </tr>;
          })}</tbody></table>{filtered.length === 0 && <div className="filter-empty">لا توجد نطاقات تطابق بحثك.</div>}</div> : null}
          <div className="table-footnote"><LockKeyhole size={14} /> بيانات الشهادة ومفاتيحها الخاصة لا تظهر إلا لمالك الحساب.</div>
        </section>

        <section className="lower-grid" id="workflow">
          <article className="workflow-card"><div className="card-heading"><span className="card-icon"><Activity size={18} /></span><div><h3>كيف يعمل الإصدار؟</h3><p>تحقق ملكية النطاق شرط أساسي من جهة الشهادات.</p></div></div><div className="workflow-steps"><div className="workflow-step"><span>١</span><div><b>أنشئ طلب ACME</b><small>نرسل طلبًا حقيقيًا إلى Let’s Encrypt.</small></div></div><div className="workflow-step"><span>٢</span><div><b>أضف سجل DNS</b><small>أضف TXT الذي يظهر في تفاصيل الطلب.</small></div></div><div className="workflow-step"><span>٣</span><div><b>تحقق واستلم PEM</b><small>نحفظ تاريخ الصلاحية الفعلي بعد الإصدار.</small></div></div></div></article>
          <article className="validity-card"><div className="validity-top"><span className="validity-icon"><Bell size={18} /></span><span className="small-kicker">تنبيه صلاحية</span></div><h3>المدة تتبع جهة الإصدار.</h3><p>لا يمكن فرض مدة مصطنعة على شهادة عامة. اضبط حد التنبيه وموعد بدء التجديد لكل شهادة من إعداداتها.</p><div className="validity-tags"><span><CheckCircle2 size={14} /> تاريخ انتهاء موثّق</span><span><Clock3 size={14} /> تذكير قابل للضبط</span></div></article>
        </section>

        <footer className="page-footer"><span>سِتر <span className="footer-dot">•</span> إدارة آمنة لشهادات TLS</span><span><span className="live-dot" /> متصل بجهة الإصدار: Let’s Encrypt</span></footer>
      </div>
    </main>

    {dialog && <Modal eyebrow={dialog === "renew" ? "طلب شهادة جديد" : "طلب إصدار موثوق"} title={dialog === "renew" ? "إعادة إصدار النطاق" : "إضافة نطاق جديد"} onClose={() => setDialog(null)}>
      <form className="form-stack" onSubmit={submitCreate}>
        <label className="field-label">اسم النطاق<input required autoFocus dir="ltr" placeholder="example.com" value={formDomain} onChange={(event) => setFormDomain(event.target.value)} /></label>
        <p className="field-hint">أدخل نطاقًا عامًا تملكه. لا نقبل localhost أو عناوين IP.</p>
        <label className="field-label">بريد التواصل لدى جهة الإصدار<input required type="email" dir="ltr" placeholder="admin@example.com" value={formEmail} onChange={(event) => setFormEmail(event.target.value)} /></label>
        <div className="form-two-col"><label className="field-label">التنبيه قبل الانتهاء<select value={alertDays} onChange={(event) => setAlertDays(Number(event.target.value))}><option value={7}>٧ أيام</option><option value={14}>١٤ يومًا</option><option value={21}>٢١ يومًا</option><option value={30}>٣٠ يومًا</option><option value={45}>٤٥ يومًا</option><option value={60}>٦٠ يومًا</option></select></label><label className="field-label">نافذة التجديد<select value={renewalLeadDays} onChange={(event) => setRenewalLeadDays(Number(event.target.value))}><option value={7}>قبل ٧ أيام</option><option value={14}>قبل ١٤ يومًا</option><option value={30}>قبل ٣٠ يومًا</option><option value={45}>قبل ٤٥ يومًا</option><option value={60}>قبل ٦٠ يومًا</option></select></label></div>
        <div className="duration-note"><Clock3 size={15} /><span>هذه إعدادات التنبيه والتجديد؛ مدة الشهادة الفعلية تحددها Let’s Encrypt.</span></div>
        <label className="consent-check"><input type="checkbox" checked={confirmOwnership} onChange={(event) => setConfirmOwnership(event.target.checked)} /><span>أؤكد أنني أملك هذا النطاق أو مخول بإدارته، وأوافق على شروط جهة الإصدار.</span></label>
        <button className="primary-button wide-button" type="submit" disabled={createOrder.isPending || !confirmOwnership}>{createOrder.isPending ? <><LoaderCircle className="spin" size={17} /> جارٍ التواصل مع Let’s Encrypt…</> : <><ShieldCheck size={17} /> بدء طلب ACME الحقيقي</>}</button>
        <p className="modal-safe-note"><LockKeyhole size={13} /> لا تُصدر شهادة إلا بعد إضافة سجل TXT والتحقق منه.</p>
      </form>
    </Modal>}

    {selected && <Modal eyebrow="إثبات ملكية DNS-01" title={`أكمل إعداد ${selected.domain}`} onClose={() => setSelected(null)}>
      <p className="modal-intro">أضف سجل TXT التالي في إعدادات DNS لدى مزود النطاق، ثم انتظر انتشاره قبل التحقق.</p>
      <div className="dns-record-card"><div className="dns-meta"><span>النوع</span><b>TXT</b><span>الاسم / المضيف</span></div><div className="copy-value-row"><code dir="ltr">{selected.challengeName}</code><button className="copy-button" onClick={() => void copyText(selected.challengeName ?? "", "اسم السجل")}><Copy size={15} /> نسخ</button></div><div className="dns-meta value-meta"><span>القيمة</span></div><div className="copy-value-row"><code className="dns-long-value" dir="ltr">{selected.challengeValue}</code><button className="copy-button" onClick={() => void copyText(selected.challengeValue ?? "", "قيمة TXT")}><Copy size={15} /> نسخ</button></div><div className="dns-meta"><span>TTL</span><b>تلقائي أو ٣٠٠ ثانية</b></div></div>
      <div className="notice notice-info"><Globe2 size={16} /> لا تحذف السجل حتى يكتمل التحقق. قد يستغرق انتشار DNS بعض الوقت.</div>
      <button className="primary-button wide-button" disabled={verifyDns.isPending} onClick={() => verifyDns.mutate({ id: selected.id })}>{verifyDns.isPending ? <><LoaderCircle className="spin" size={17} /> جارٍ فحص DNS…</> : <><CheckCircle2 size={17} /> تحقق من سجل DNS وأرسل إلى ACME</>}</button>
      <p className="modal-safe-note"><Server size={13} /> لن نطلب كلمة مرور لوحة DNS؛ أنت تضيف السجل بنفسك.</p>
    </Modal>}

    {preferenceTarget && <Modal eyebrow="المراقبة والتجديد" title={preferenceTarget.domain} onClose={() => setPreferenceTarget(null)}>
      <p className="modal-intro">حدد متى تعتبر هذه الشهادة بحاجة إلى متابعة. هذه التفضيلات لا تغيّر المدة الصادرة من Let’s Encrypt.</p>
      <div className="form-stack"><label className="field-label">أظهر تنبيهًا عند بقاء<select value={prefAlertDays} onChange={(event) => setPrefAlertDays(Number(event.target.value))}><option value={7}>٧ أيام أو أقل</option><option value={14}>١٤ يومًا أو أقل</option><option value={21}>٢١ يومًا أو أقل</option><option value={30}>٣٠ يومًا أو أقل</option><option value={45}>٤٥ يومًا أو أقل</option><option value={60}>٦٠ يومًا أو أقل</option></select></label><label className="field-label">ابدأ نافذة التجديد قبل<select value={prefRenewalDays} onChange={(event) => setPrefRenewalDays(Number(event.target.value))}><option value={7}>٧ أيام من الانتهاء</option><option value={14}>١٤ يومًا من الانتهاء</option><option value={30}>٣٠ يومًا من الانتهاء</option><option value={45}>٤٥ يومًا من الانتهاء</option><option value={60}>٦٠ يومًا من الانتهاء</option></select></label><button className="primary-button wide-button" disabled={updatePreferences.isPending} onClick={() => updatePreferences.mutate({ id: preferenceTarget.id, alertDays: prefAlertDays, renewalLeadDays: prefRenewalDays })}>{updatePreferences.isPending ? "جارٍ الحفظ…" : "حفظ إعدادات المراقبة"}</button></div>
    </Modal>}
  </div>;
}
