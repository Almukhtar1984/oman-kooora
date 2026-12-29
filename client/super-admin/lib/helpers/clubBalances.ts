// «أرصدة الأندية» (2026-12-25): قرارات محضة للصفحة، بلا واجهة.
//
// الحساب نفسه في الخادم (Helpers/clubLedger.mjs)، وهو الحَكَم: ما هنا يمنع خطأً
// ظاهراً قبل الإرسال، ويكتب الأرقام كما يقرؤها الناس.

export const BAISA = 1000;

/** المبلغ بالبيسة (عددٌ صحيح): الريال ألف بيسة، وجمع الكسور العشرية يخطئ. */
export const toBaisa = (value: number | string | null | undefined): number => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.round(number * BAISA) : 0;
};

export const fromBaisa = (baisa: number): number => baisa / BAISA;

/** «1,234.500» — الريال ثلاث خانات. */
export const formatAmount = (value: number | null | undefined): string =>
    Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** «1,234.500 ر.ع» */
export const formatOmr = (value: number | null | undefined): string => `${formatAmount(value)} ر.ع`;

/** اليوم بتوقيت عُمان (UTC+4، بلا توقيتٍ صيفي) بصيغة yyyy-MM-dd. */
export const omanToday = (now: number = Date.now()): string =>
    new Date(now + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** «المتبقي كله»: ما يُحوَّل ليصير المتبقي صفراً بعد المخصوم. */
export const wholeBalance = (balance: number, fees: number | null | undefined): number =>
    fromBaisa(Math.max(toBaisa(balance) - toBaisa(fees || 0), 0));

/** ما يبقى للنادي بعد هذا التحويل ومخصومه. */
export const balanceAfter = (balance: number, amount: number | null | undefined, fees: number | null | undefined): number =>
    fromBaisa(toBaisa(balance) - toBaisa(amount || 0) - toBaisa(fees || 0));

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const hasMoreThanThreeDecimals = (value: number) => Math.abs(Math.round(value * BAISA) - value * BAISA) > 1e-6;

/** ما الخطأ في هذا التحويل قبل إرساله؟ null حين يصحّ. نصوصه كنصوص الخادم. */
export const payoutProblem = (
    input: { amount?: number | null; fees?: number | null; transferred_at?: string },
    balance: number,
    today: string = omanToday(),
): string | null => {
    const amount = Number(input.amount || 0);
    const fees = Number(input.fees || 0);
    if (!Number.isFinite(amount) || amount < 0 || hasMoreThanThreeDecimals(amount)) {
        return "المبلغ المحوَّل غير صحيح — بالريال وحتى ثلاث خانات عشرية";
    }
    if (!Number.isFinite(fees) || fees < 0 || hasMoreThanThreeDecimals(fees)) {
        return "المخصوم غير صحيح — بالريال وحتى ثلاث خانات عشرية";
    }
    if (toBaisa(amount) + toBaisa(fees) <= 0) return "أدخل المبلغ المحوَّل أو المخصوم";
    if (toBaisa(amount) + toBaisa(fees) > toBaisa(balance)) {
        return `المتبقي لهذا النادي ${formatOmr(Math.max(balance, 0))} — لا يُسجَّل تحويلٌ ومخصومٌ أكبر منه`;
    }
    const day = String(input.transferred_at || "");
    if (!DAY.test(day)) return "اختر تاريخ التحويل";
    if (day > today) return "تاريخ التحويل بعد اليوم — سجّل التحويل بعد أن يتم";
    return null;
};

/** بحثٌ باسم النادي لا تُفرّقه الهمزات ولا التاء المربوطة. */
export const normalizeArabic = (text: string | null | undefined): string => String(text || "")
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");

export const matchesClub = (name: string | null | undefined, query: string): boolean =>
    !query.trim() || normalizeArabic(name).includes(normalizeArabic(query));

// ── تصدير CSV ─────────────────────────────────────────────────────────────

export interface BalanceRow {
    id_club: string;
    club_name?: string | null;
    ledger: {
        collected: number;
        payments: number;
        transferred: number;
        fees: number;
        balance: number;
        review: number;
        last_payment_at?: string | null;
        last_payout_at?: string | null;
    };
}

/** خليةٌ نصية: بين علامتي تنصيص، وما يبدأ بـ = + - @ لا يقرؤه Excel صيغةً. */
const textCell = (value: string | null | undefined): string => {
    let text = String(value ?? "");
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
};

const amountCell = (value: number) => Number(value || 0).toFixed(3);

/**
 * جدول الأرصدة CSV يفتحه Excel بالعربية: يبدأ بـ BOM (UTF-8)، والأسطر CRLF،
 * والمبالغ أرقامٌ بلا فواصل آلاف حتى يجمعها Excel.
 */
export const balancesCsv = (rows: BalanceRow[], totals?: BalanceRow["ledger"]): string => {
    const header = [
        "النادي", "المحصّل (ر.ع)", "عدد الدفعات", "المحوَّل (ر.ع)", "المخصوم (ر.ع)", "المتبقي (ر.ع)",
        "تحتاج نظراً", "آخر دفعة", "آخر تحويل",
    ];
    const line = (name: string, ledger: BalanceRow["ledger"]) => [
        textCell(name),
        amountCell(ledger.collected),
        String(ledger.payments || 0),
        amountCell(ledger.transferred),
        amountCell(ledger.fees),
        amountCell(ledger.balance),
        String(ledger.review || 0),
        textCell(ledger.last_payment_at || ""),
        textCell(ledger.last_payout_at || ""),
    ].join(",");
    const lines = [header.map(textCell).join(","), ...rows.map((row) => line(row.club_name || `نادي ${row.id_club}`, row.ledger))];
    if (totals) lines.push(line("المجموع", totals));
    return `\uFEFF${lines.join("\r\n")}\r\n`;
};

/** اسم ملف التصدير: أرصدة-الأندية-الحقيقي-2026-12-26.csv */
export const csvFileName = (modeLabel: string, today: string = omanToday()) =>
    `أرصدة-الأندية-${modeLabel}-${today}.csv`;
