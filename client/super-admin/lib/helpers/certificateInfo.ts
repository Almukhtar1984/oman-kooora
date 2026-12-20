// بيانات شهادة الانتساب في نافذة النادي (العميل، 2026-12-20): ما يُرسل منها وما لا يُرسل.
//
// لا تُرسل إلا حين قُرئت بيانات هذا النادي نفسه وتغيّر منها شيء: «تأكيد» قبل أن تصل
// البيانات كان يمحو ما كتبه النادي. وسنة القرار أربعة أرقام — العربية تُقبل — وغيرها يُرفض
// بسببه ولا يُحفظ فارغاً بصمت. قرارات محضة.

export type CertificateInfo = {
    id_club?: string | null;
    decree_number?: string | null;
    decree_year?: number | null;
    name_en?: string | null;
    directorate_ar?: string | null;
};

export type CertificateFields = {
    decree_number?: string | null;
    decree_year?: string | number | null;
    name_en?: string | null;
    directorate_ar?: string | null;
};

const ARABIC = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";
export const latinDigits = (text: string) => text
    .replace(/[٠-٩]/g, (d) => String(ARABIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN.indexOf(d)));

const clean = (value: unknown) => String(value ?? "").trim();

/**
 * @returns { send: false } — لا شيء يُرسل؛ أو { send: true, content }؛ أو { error } يُعرض والنافذة باقية.
 */
export const certificateInfoChanges = (
    info: CertificateInfo | null | undefined,
    values: CertificateFields,
    idClub: string | null | undefined,
): { send: false } | { send: true; content: Record<string, string | number | null> } | { error: string } => {
    if (!info || !idClub || info.id_club !== idClub) return { send: false };

    const year = latinDigits(clean(values.decree_year));
    if (year && !/^\d{4}$/.test(year)) return { error: "سنة القرار أربعة أرقام، مثل 2022" };

    const content = {
        decree_number: latinDigits(clean(values.decree_number)),
        decree_year: year ? Number(year) : null,
        name_en: clean(values.name_en),
        directorate_ar: clean(values.directorate_ar),
    };
    const changed = content.decree_number !== latinDigits(clean(info.decree_number))
        || content.decree_year !== (info.decree_year ?? null)
        || content.name_en !== clean(info.name_en)
        || content.directorate_ar !== clean(info.directorate_ar);
    return changed ? { send: true, content } : { send: false };
};
