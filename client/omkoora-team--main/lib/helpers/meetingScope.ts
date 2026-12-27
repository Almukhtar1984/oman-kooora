// نطاق الاجتماعات في نافذة «الصلاحيات» (وثيقة الاجتماعات، القسم 16، 2026-12-28).
//
// رموز الاجتماعات (عرض، إضافة، تعديل، حذف، اعتماد) تعمل داخل هذا النطاق. الخادم يقرّر ويرفض
// (Resolvers/Permission.mjs)؛ وهنا ما تعرضه النافذة وما ترسله:
//   ["all"]            — كل الاجتماعات (يُحفظ NULL)، وهو ما كان لكل حساب.
//   type:<id>          — نوع اجتماع.            committee:<id> — لجنة.        committees:all — كل اللجان.
// وقائمةٌ فارغة لا تُرسل: يرفضها الخادم.
// الملف نفسه في لوحتي النادي والفريق.

export const SCOPE_ALL = "all";
export const SCOPE_ALL_COMMITTEES = "committees:all";

export type ScopeOption = { value: string; label: string; group: string };

/** ما يُعرض من المحفوظ: null (كل الاجتماعات) ← ["all"]. */
export const scopeFromStored = (stored?: string[] | null): string[] =>
    (stored === null || stored === undefined ? [SCOPE_ALL] : stored.filter(Boolean));

/**
 * الاختيار التالي: «كل الاجتماعات» لا تُجمع مع غيرها — اختيارها يمسح ما سواها، واختيار غيرها
 * يمسحها. و«كل اللجان» تُغني عن اللجان واحدةً واحدة.
 */
export const nextScope = (previous: string[], next: string[]): string[] => {
    const added = next.filter((value) => !previous.includes(value));
    if (added.includes(SCOPE_ALL)) return [SCOPE_ALL];
    let out = next.filter((value) => value !== SCOPE_ALL);
    if (added.includes(SCOPE_ALL_COMMITTEES)) out = out.filter((value) => !value.startsWith("committee:"));
    else if (added.some((value) => value.startsWith("committee:"))) out = out.filter((value) => value !== SCOPE_ALL_COMMITTEES);
    return out;
};

/** لماذا لا يُحفظ هذا النطاق، أو null. */
export const scopeProblem = (value: string[]): string | null =>
    (value.length ? null : "اختر نطاق الاجتماعات: «كل الاجتماعات»، أو أنواعاً ولجاناً بعينها");

/**
 * خيارات الخانة. نوع «اجتماع لجنة» لا يُعرض نوعاً: اجتماع اللجنة يُطابق بلجنته وحدها. وحساب
 * الفريق أنواعٌ وحدها — اللجان لاجتماعات النادي. وما حُفظ ثم حُذف يبقى ظاهراً «(محذوف)».
 */
export const scopeOptions = (
    types: { id: string; name: string; code?: string | null }[] = [],
    committees: { id: string; name: string }[] = [],
    { team = false, selected = [] as string[] } = {},
): ScopeOption[] => {
    const options: ScopeOption[] = [{ value: SCOPE_ALL, label: "كل الاجتماعات", group: "النطاق" }];
    types.filter((type) => type.code !== "committee")
        .forEach((type) => options.push({ value: `type:${type.id}`, label: type.name, group: "أنواع الاجتماعات" }));
    if (!team) {
        options.push({ value: SCOPE_ALL_COMMITTEES, label: "كل اللجان", group: "اللجان" });
        committees.forEach((committee) => options.push({ value: `committee:${committee.id}`, label: committee.name, group: "اللجان" }));
    }
    selected.filter((value) => !options.some((option) => option.value === value))
        .forEach((value) => options.push({ value, label: "(محذوف)", group: "محذوف" }));
    return options;
};

export const SCOPE_HELP = "رموز الاجتماعات أعلاه تعمل داخل هذا النطاق وحده. اجتماع اللجنة يُطابق بلجنته — اختر اللجان أو «كل اللجان»؛ والاجتماعات السابقة بلا نوع لا يراها الحساب المقيَّد. ومن دُعي إلى اجتماعٍ يراه خارج نطاقه، ورئيس النادي أو الفريق بلا قيد.";
