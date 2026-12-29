// البحث في المدفوعات — باسم اللاعب أو رقمه المدني أو الرقم المرجعي للتحويل أو
// الفريق: «هل ممكن بالرقم المدني… في الانتقالات، في الإعارات، في الدفعات، في كل
// شيء» (العميل). وبالرقم المرجعي تُجمع مطالبات الإيصال الواحد معاً.

const fold = (text: unknown) => String(text ?? "")
    // والرقم المدني يُكتب بالأرقام العربية أو الإنجليزية.
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06F0))
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();

export const matchesPayment = (row: any, query: string): boolean => {
    const needle = fold(query);
    if (!needle) return true;
    return [row?.subject, row?.subject_card, row?.reference_number, row?.team?.name, row?.label, row?.note]
        .some((value) => fold(value).includes(needle));
};

/**
 * صاحب المطالبة في سطرٍ واحد (2026-12-29): اسمه الكامل، ورقمه المدني، وعمره — أو تاريخ ميلاده إن
 * لم يُحسب. «مطالبتا عضوية للفريق نفسه بالتاريخ والرقم المرجعي نفسيهما، ولا يُعرف أيّهما لمن».
 * والرقم والعمر يأتيان من الخادم بنطاق البيانات الشخصية: ما لا يحقّ لك يأتي فارغاً فلا يُكتب.
 */
export const paymentSubject = (row: any): string | null => {
    if (!row?.subject) return null;
    const parts = [row.subject];
    if (row.subject_card) parts.push(`الرقم المدني ${row.subject_card}`);
    if (row.subject_age !== null && row.subject_age !== undefined) parts.push(`العمر ${row.subject_age}`);
    else if (row.subject_birth) parts.push(`مواليد ${row.subject_birth}`);
    return parts.join(" · ");
};
