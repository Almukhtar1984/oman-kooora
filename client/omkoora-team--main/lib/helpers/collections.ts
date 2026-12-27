// «المدفوعات والمطالبات المالية» (2026-12-27): سجلّ الفريق المالي من مطالباته — قرارات محضة.
//
// كل مطالبةٍ تحمل دافعيها، ومنهم يُبنى السجلّ: من دفع، كم، ومتى، وبأيّ إيصال. والملف
// يُختبر بلا واجهة (tests/unit/collections.test.ts).

export const REASONS = [
    { value: "subscriptions", label: "اشتراكات" },
    { value: "contributions", label: "مساهمات" },
    { value: "support", label: "دعم" },
    { value: "other", label: "أخرى" },
];

export const PAYER_KIND: Record<string, string> = { member: "عضو مسجّل", guest: "غير مسجّل", public: "داعم (رابط عام)" };

// حال الدفعة في السجلّ: paid مالٌ وصل. test تجريبية بلا مال، وreversed استُرجعت — لا تُحسبان،
// وصاحبهما ما زال عليه أن يدفع (مراجعة 2026-12-27).
export type EntryStatus = "paid" | "unpaid" | "test" | "reversed";

export const ENTRY_LABEL: Record<EntryStatus, string> = {
    paid: "مدفوع", unpaid: "غير مدفوع", test: "تجريبي — بلا مال", reversed: "مسترجع",
};
export const ENTRY_COLOR: Record<EntryStatus, string> = { paid: "teal", unpaid: "orange", test: "yellow", reversed: "red" };

export const entryStatus = (payer: any): EntryStatus =>
    payer?.status === "paid" ? (payer.test ? "test" : "paid") : payer?.status === "reversed" ? "reversed" : "unpaid";

export type LedgerEntry = {
    id: string;
    collection: string;
    collectionId: string;
    name: string;
    kind: string;
    amount: number | null;
    status: EntryStatus;
    paidAt: string | null;
    receiptNo: string | null;
    txnId: string | null;
    test: boolean;
    cancelled: boolean;
};

/** كل الدفعات والمستحقّات، الأحدث دفعاً أولاً ثم غير المدفوع. */
export const ledgerOf = (collections: any[] = []): LedgerEntry[] => collections
    .flatMap((collection) => (collection.payers || []).map((payer: any) => ({
        id: payer.id,
        collection: collection.title,
        collectionId: collection.id,
        name: payer.name,
        kind: payer.kind,
        amount: payer.status === "unpaid" ? payer.amount ?? null : Number(payer.paid_amount ?? payer.amount),
        status: entryStatus(payer),
        paidAt: payer.paid_at || null,
        receiptNo: payer.receipt_no || null,
        txnId: payer.gateway_txn_id || null,
        test: Boolean(payer.test),
        cancelled: collection.status === "cancelled",
    })))
    // داعمٌ فتح الرابط المفتوح ولم يدفع ليس «مستحقاً» على أحد.
    .filter((entry) => !(entry.kind === "public" && entry.status === "unpaid"))
    .sort((a, b) => (ORDER[a.status] - ORDER[b.status]) || String(b.paidAt || "").localeCompare(String(a.paidAt || "")));

const ORDER: Record<EntryStatus, number> = { paid: 0, test: 1, reversed: 2, unpaid: 3 };

export type LedgerFilter = { collectionId?: string | null; status?: "all" | "paid" | "unpaid"; search?: string };

export const filterLedger = (entries: LedgerEntry[], { collectionId, status = "all", search = "" }: LedgerFilter) => {
    const query = search.trim();
    return entries.filter((entry) => (!collectionId || entry.collectionId === collectionId)
        && (status === "all" || (status === "paid" ? entry.status === "paid" : entry.status !== "paid"))
        && (!query || `${entry.name} ${entry.receiptNo || ""} ${entry.collection}`.includes(query)));
};

export const ledgerTotals = (entries: LedgerEntry[]) => ({
    paid: round(entries.filter((e) => e.status === "paid").reduce((sum, e) => sum + Number(e.amount || 0), 0)),
    paidCount: entries.filter((e) => e.status === "paid").length,
    // من عليه أن يدفع: كل مسمّى لم يصل ماله — والتجريبي والمسترجَع منهم.
    unpaidCount: entries.filter((e) => e.status !== "paid" && !e.cancelled && e.kind !== "public").length,
    testCount: entries.filter((e) => e.status === "test").length,
});

const round = (value: number) => Math.round(value * 1000) / 1000;

export const money = (value: number | null | undefined) =>
    value === null || value === undefined ? "مبلغ مفتوح" : `${Number(value).toLocaleString("en-US", { maximumFractionDigits: 3 })} ر.ع`;

/** نسبة ما دُفع من المطالبة — بعدد الدافعين المسمَّين، وللمفتوح لا نسبة. */
export const progressPercent = (collection: any) =>
    collection?.payer_count ? Math.round((collection.paid_count / collection.payer_count) * 100) : 0;

const fileName = (team: string) => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return `التحصيلات - ${team || "الفريق"} - ${date}.xlsx`;
};

/** Excel بورقتين: الدفعات والمطالبات، من اليمين إلى اليسار. بلا هاتف. */
export const downloadCollectionsExcel = async (collections: any[], entries: LedgerEntry[], team: string) => {
    const XLSX = await import("xlsx");
    const payments = XLSX.utils.aoa_to_sheet([
        ["الدافع", "النوع", "المطالبة", "المبلغ (ر.ع)", "الحالة", "تاريخ الدفع", "رقم الإيصال", "رقم العملية"],
        ...entries.map((e) => [
            e.name, PAYER_KIND[e.kind] || e.kind, e.collection, e.amount ?? "", ENTRY_LABEL[e.status],
            e.paidAt || "", e.receiptNo || "", e.txnId || "",
        ]),
    ]);
    payments["!cols"] = [{ wch: 28 }, { wch: 14 }, { wch: 30 }, { wch: 12 }, { wch: 14 }, { wch: 18 }, { wch: 22 }, { wch: 16 }];
    const claims = XLSX.utils.aoa_to_sheet([
        ["المطالبة", "السبب", "المبلغ", "الحالة", "الدافعون", "دفعوا", "لم يدفعوا", "المحصّل (ر.ع)", "المتبقّي (ر.ع)"],
        ...collections.map((c) => [
            c.title, c.reason_label, c.open_amount ? "مفتوح" : c.amount, c.status === "cancelled" ? "ملغاة" : "مفتوحة",
            c.payer_count, c.paid_count, c.unpaid_count, c.paid_total, c.remaining_total ?? "",
        ]),
    ]);
    claims["!cols"] = [{ wch: 30 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 14 }, { wch: 14 }];
    const book = XLSX.utils.book_new();
    book.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(book, payments, "الدفعات");
    XLSX.utils.book_append_sheet(book, claims, "المطالبات");
    XLSX.writeFile(book, fileName(team));
};

/** ما يمنع إرسال النموذج — نصٌّ يُعرض، أو null. والخادم يفحص الشيء نفسه. */
export const formProblem = (form: {
    title: string; reason: string; amount: number | "" | null; openAmount: boolean; members: string[];
    guests: { name: string; phone: string }[]; publicLink: boolean;
}) => {
    if (!form.title.trim()) return "اكتب عنوان المطالبة";
    if (!form.reason) return "اختر سبب المطالبة";
    if (form.openAmount && form.reason !== "support") return "المبلغ المفتوح للدعم وحده";
    if (!form.openAmount && !(Number(form.amount) >= 0.1)) return "اكتب المبلغ (0.1 ر.ع على الأقل)";
    if (form.guests.some((g) => !g.name.trim())) return "اكتب اسم كل دافعٍ غير مسجّل، أو احذف سطره";
    if (!form.members.length && !form.guests.length && !form.publicLink) return "اختر الدافعين، أو افتح رابطاً عاماً للداعمين";
    return null;
};
