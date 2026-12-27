// «فرق النادي» و«فرق خارجية» في نوافذ اختيار فرق الدورة (العميل، 2026-12-27).
//
// كانت قائمة «اختر الفريق» تعرض فرق كل الأندية مختلطة. دورة النادي تختار أولاً من فرقه،
// وفرق الأندية الأخرى في تبويبٍ ثانٍ. والدورة بلا نادٍ (حساب الدوري أو السوبر أدمن)
// تبقى قائمةً واحدة كما كانت.

export type TeamScope = "internal" | "external";

export type TeamOption = { value: string; label: string; idClub: string | null };

const CATEGORY = ["الدرجة الاولى", "الدرجة الثاني", "الدرجة الثالثة"];

/** «الفريق (النادي - الدرجة)» لكل فريق، ومعه ناديه للفرز. */
export const teamOptions = (teams: any[] | null | undefined): TeamOption[] => (teams || []).map((team: any) => {
    const suffix = [team?.club?.name, CATEGORY[(team?.category ?? 0) - 1]].filter(Boolean).join(" - ");
    return { value: team.id, label: suffix ? `${team.name} (${suffix})` : team.name, idClub: team?.club?.id ?? null };
});

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** المجموعة الافتراضية للصف رقم index: A ثم B… بالتناوب — كما يفعل الخادم في الدعوة الجماعية. */
export const defaultGroup = (index: number, numberGroups: any) =>
    LETTERS[index % Math.min(Math.max(Number(numberGroups) || 1, 1), LETTERS.length)];

/**
 * «تحديد كل فرق النادي»: فرق نادي الدورة التي لم تُدعَ ولم تُختر بعد، موزّعةً على الصفوف
 * الفارغة. وما لم يجد صفّاً يُعاد عدداً — أو يُلحق صفوفاً حين لا حدّ لعدد فرق الدورة.
 */
export const fillClubTeams = (
    rows: { id_team?: string; group?: string }[],
    options: TeamOption[],
    idClub: string | null,
    { invited = [], numberGroups = 0, unlimited = false }: { invited?: string[]; numberGroups?: any; unlimited?: boolean } = {},
) => {
    const taken = new Set([...invited, ...rows.map((row) => row.id_team).filter(Boolean)] as string[]);
    const free = splitTeams(options, idClub).internal.filter((option) => !taken.has(option.value));
    const next = rows.map((row) => ({ ...row }));
    let used = 0;
    next.forEach((row, index) => {
        if (row.id_team || used >= free.length) return;
        row.id_team = free[used++].value;
        if (!row.group) row.group = defaultGroup(index, numberGroups);
    });
    while (unlimited && used < free.length) {
        next.push({ id_team: free[used++].value, group: defaultGroup(next.length, numberGroups) });
    }
    return { rows: next, filled: used, left: free.length - used };
};

/** نادي الدورة — أو null لدورةٍ لا يملكها نادٍ. */
export const leagueClubId = (league: any): string | null => league?.club?.id ?? null;

/** فرق نادي الدورة وفرق الأندية الأخرى. */
export const splitTeams = (options: TeamOption[], idClub: string | null) => ({
    internal: options.filter((option) => idClub && option.idClub === idClub),
    external: options.filter((option) => !idClub || option.idClub !== idClub),
});

/**
 * ما يُعرض في قائمة صفٍّ واحد: فرق التبويب المختار، ومعها الفريق المختار في هذا الصف إن
 * كان من التبويب الآخر — فلا يفقد الصف اسم فريقه حين يتبدّل التبويب.
 */
export const optionsFor = (options: TeamOption[], idClub: string | null, scope: TeamScope, selected?: string | null) => {
    if (!idClub) return options.map(({ value, label }) => ({ value, label }));
    const shown = splitTeams(options, idClub)[scope];
    const chosen = selected ? options.find((option) => option.value === selected) : undefined;
    const list = chosen && !shown.includes(chosen) ? [chosen, ...shown] : shown;
    return list.map(({ value, label }) => ({ value, label }));
};
