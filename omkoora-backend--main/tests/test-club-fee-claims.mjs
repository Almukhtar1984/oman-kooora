// مطالبة الفرق بالرسوم وسحبها — من الـ resolver نفسه (العميل، 2026-12-20).
//
// «تحديد الكل»: نادٍ يطالب فرقه كلها برسوم الانتساب دفعةً واحدة، ومن عليه المطالبة
// نفسها قائمةً يُتخطّى. و«حذف»: النادي يسحب مطالبةً لم تُدفع — حذفاً ناعماً.
//
// بلا قاعدة بيانات: DB_SYNC مُطفأ، فاستيراد النماذج يعرّفها ولا يتصل، والنماذج
// هنا تُستبدل دوالّها بمخزنٍ في الذاكرة (كما في test-ai-resolver.mjs).
//
//   node tests/test-club-fee-claims.mjs

const { resolvers } = await import("../src/Graphql/Resolvers/ClubFees.mjs");
const { ActionLog, ClubFee, ClubManagement, Members, Notification, RequestFlow, RequestPayment, Team, TeamCertificate } = await import("../src/Models/index.mjs");
const { default: DB } = await import("../src/Config/DBContact.mjs");
const { moduleOfMutation } = await import("../src/Helpers/clubModules.mjs");

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const codeOf = async (fn) => {
    try { await fn(); return "OK"; } catch (error) { return error?.extensions?.code || error?.code || error?.message; }
};
const tick = () => new Promise((resolve) => setImmediate(resolve));

// الإشعار يُحفظ ثم يُدفع عبر المقبس، والمقبس لا يعمل في الاختبار — يُسكت خطؤه وحده.
const quiet = console.error;
console.error = (...args) => { if (!String(args[0]).includes("CreateDirectNotification")) quiet(...args); };

// ── المخزن ──
const CLUB = "club-a", OTHER = "club-b";
const teams = [
    { id: "t1", id_club: CLUB, name: "فريق أ" },
    { id: "t2", id_club: CLUB, name: "فريق ب" },
    { id: "t3", id_club: CLUB, name: "فريق ج" },
    { id: "t9", id_club: OTHER, name: "فريق نادٍ آخر" },
];
let rows = [], notices = [], logs = [], destroyCalls = [], teamReads = [], seq = 0;
const asRow = (data) => ({ ...data, get: () => ({ ...data }) });
const live = () => rows.filter((row) => !row.deletedAt);
const inList = (value, list) => (Array.isArray(list) ? list : [list]).map(String).includes(String(value));

ClubManagement.findOne = async ({ where }) => (where.id_person === "director-a" ? { id_club: CLUB } : null);
Members.findOne = async () => ({ id_team: "t1" });
Team.findByPk = async (id) => teams.find((team) => team.id === id) || null;
Team.findAll = async ({ where, lock, transaction }) => {
    teamReads.push(Boolean(lock && transaction));
    return teams.filter((team) => inList(team.id, where.id));
};
ClubFee.findOne = async () => ({ amount: 25 });
DB.transaction = async (work) => work({ LOCK: { UPDATE: "UPDATE" } });
RequestPayment.findAll = async ({ where }) => live().filter((row) => inList(row.id_team, where.id_team)
    && row.fee_type === where.fee_type && inList(row.status, where.status)).map(asRow);
RequestPayment.create = async (data) => { const row = { id: `p${++seq}`, ...data }; rows.push(row); return asRow(row); };
RequestPayment.findByPk = async (id) => { const row = live().find((r) => r.id === id); return row ? asRow(row) : null; };
RequestPayment.destroy = async (options) => {
    destroyCalls.push(options);
    const hit = live().filter((row) => Object.entries(options.where).every(([key, value]) => (row[key] ?? null) === value));
    hit.forEach((row) => { row.deletedAt = new Date(); });
    return hit.length;
};
Notification.create = async (data) => { notices.push(data); return data; };
ActionLog.create = async (data) => { logs.push(data); return data; };

const director = { isAuth: true, user: { id: "u-a", id_person: "director-a", role: "2" } };
const teamAccount = { isAuth: true, user: { id: "u-t", id_person: "manager-t1", role: "3" } };
const M = resolvers.Mutation;
const NOTE = "رسوم انتساب الفريق للنادي لعام 2027م";
const content = { fee_type: "team_registration", amount: 25, note: ` ${NOTE} ` };
const reset = () => { rows = []; notices = []; logs = []; destroyCalls = []; seq = 0; };

// ── «تحديد الكل» ──
reset();
rows.push({ id: "old", id_club: CLUB, id_team: "t2", fee_type: "team_registration", note: NOTE, status: "waiting", entity_id: null });
const first = await M.createRequestPayments({}, { content, idTeams: ["t1", "t2", "t3", "t1"] }, director);
await tick();
check("طولب من لا مطالبة عليه، مرةً واحدة لكل فريق", first.created.map((p) => p.id_team), ["t1", "t3"]);
check("وتُخطّي من عليه المطالبة نفسها", first.skipped.map((team) => team.id), ["t2"]);
check("والنتيجة جملةٌ تقولهما", first.message,
    "طولب فريقان، وتُخطّي فريق واحد عليه مطالبة قائمة بالرسوم نفسها والبيان نفسه");
check("والبيان يُحفظ بلا مسافات الطرفين، والمبلغ والنوع واحد للجميع",
    first.created.map((p) => [p.note, p.amount, p.fee_type, p.status, p.id_club]),
    [[NOTE, 25, "team_registration", "waiting", CLUB], [NOTE, 25, "team_registration", "waiting", CLUB]]);
check("والاسم الجديد على المطالبة", first.created[0].label, "انتساب فريق للنادي");
check("وصفوف الفرق تُقرأ مقفلةً داخل المعاملة", teamReads, [true]);
check("ولكل فريقٍ طولب إشعارٌ واحد", notices.map((n) => n.id_team), ["t1", "t3"]);
check("يذكر الرسوم والمبلغ والبيان", notices[0].body, `رسوم انتساب فريق للنادي: مطلوب دفع 25 ر.ع — ${NOTE}`);

notices = [];
const again = await M.createRequestPayments({}, { content, idTeams: ["t1", "t2", "t3"] }, director);
await tick();
check("الضغطة الثانية لا تُطالب أحداً مرتين", [again.created.length, again.skipped.length, notices.length], [0, 3, 0]);
check("وتقول لماذا", again.message,
    "لم يُطالَب أي فريق: الفرق المختارة كلها عليها مطالبة قائمة بالرسوم نفسها والبيان نفسه");

const before = rows.length;
check("فريقٌ من نادٍ آخر يُرفض الطلب كله",
    await codeOf(() => M.createRequestPayments({}, { content: { ...content, note: "أخرى" }, idTeams: ["t1", "t9"] }, director)),
    "TEAM_NOT_IN_CLUB");
check("ولا يُنشأ منه شيء", rows.length, before);
check("ولا مطالبة بلا فرق", await codeOf(() => M.createRequestPayments({}, { content, idTeams: [] }, director)), "TEAMS_REQUIRED");
check("والفريق لا يطالب", await codeOf(() => M.createRequestPayments({}, { content, idTeams: ["t1"] }, teamAccount)), "FORBIDDEN_FEES");

notices = [];
await M.createRequestPayments({}, { content: { ...content, note: "ب".repeat(250) }, idTeams: ["t3"] }, director);
await tick();
check("وإشعارٌ ببيانٍ طويل لا يتجاوز عموده (255 حرفاً) فيسقط", notices.map((n) => n.body.length), [255]);

// المطالبة الفردية القديمة تبقى، ويسري عليها منع التكرار.
check("المطالبة الفردية المكررة تُرفض بسببها",
    await codeOf(() => M.createRequestPayment({}, { content: { ...content, id_team: "t1" } }, director)), "PAYMENT_DUPLICATE");
const single = await M.createRequestPayment({}, { content: { ...content, note: "رسوم انتساب 2026م — متأخرة", id_team: "t1" } }, director);
check("وببيانٍ آخر تمرّ", [single.id_team, single.status, single.label], ["t1", "waiting", "انتساب فريق للنادي"]);

// ── سنة الانتساب: المكررة بسنتها لا ببيانها (العميل، 2026-12-20) ──
reset();
rows.push({ id: "old27", id_club: CLUB, id_team: "t1", fee_type: "team_registration", note: NOTE, year: null, status: "waiting", entity_id: null });
const yearly = await M.createRequestPayments({}, { content: { fee_type: "team_registration", amount: 25, note: "بيانٌ آخر", year: 2027 }, idTeams: ["t1", "t2"] }, director);
await tick();
check("مطالبة 2027 القديمة (سنتها في بيانها) تحجب ولو اختلف البيان", [yearly.created.map((p) => p.id_team), yearly.skipped.map((t) => t.id)], [["t2"], ["t1"]]);
check("والجديدة تحمل سنتها", yearly.created.map((p) => p.year), [2027]);
check("والملخص يقول السنة", yearly.message, "طولب فريق واحد، وتُخطّي فريق واحد عليه مطالبة قائمة بالرسوم نفسها لعام 2027");
check("والمطالبة الفردية المكررة تقول السنة", await codeOf(() => M.createRequestPayment({}, { content: { fee_type: "team_registration", id_team: "t2", year: 2027 } }, director)), "PAYMENT_DUPLICATE");
const next = await M.createRequestPayment({}, { content: { fee_type: "team_registration", id_team: "t2", year: 2028, note: NOTE } }, director);
check("وسنةٌ أخرى تمرّ وإن تطابق البيان", [next.year, next.note], [2028, NOTE]);
const loanYear = await M.createRequestPayment({}, { content: { fee_type: "loan", id_team: "t3", year: 2027 } }, director);
check("والسنة لغير الانتساب لا تُحفظ", loanYear.year, null);

// ── الغرامات (العميل، 2026-12-21) ──
//
// بلا سعرٍ محفوظ: ClubFee لا يُقرأ لها ولا يُكتب. ومن دفع غرامةً يُغرَّم ثانيةً للسبب نفسه.
reset();
const storedPrice = ClubFee.findOne;
ClubFee.findOne = async () => { throw new Error("الغرامة لا سعر لها"); };
const REASON = "التأخر عن مباراة الجولة الثالثة";
const fine = { fee_type: "fine", amount: 40, note: ` ${REASON} ` };
check("بلا مبلغٍ أو بصفر تُرفض", [await codeOf(() => M.createRequestPayments({}, { content: { ...fine, amount: undefined }, idTeams: ["t1"] }, director)),
    await codeOf(() => M.createRequestPayments({}, { content: { ...fine, amount: 0 }, idTeams: ["t1"] }, director)),
    await codeOf(() => M.createRequestPayment({}, { content: { ...fine, amount: 0, id_team: "t1" } }, director))], Array(3).fill("FINE_AMOUNT_REQUIRED"));
check("وبلا سببٍ تُرفض", await codeOf(() => M.createRequestPayments({}, { content: { ...fine, note: "  " }, idTeams: ["t1"] }, director)), "FINE_REASON_REQUIRED");
check("ولا تُربط بطلبٍ على المسار", await codeOf(() => M.createRequestPayment({}, { content: { ...fine, id_team: "t1", entity_type: "transfer", entity_id: "tr1" } }, director)), "FINE_NOT_ON_ROAD");
check("ولم يُكتب شيء مما رُفض", rows.length, 0);

const fined = await M.createRequestPayments({}, { content: fine, idTeams: ["t1", "t2"] }, director);
await tick();
check("تُغرَّم عدّة فرق دفعةً واحدة، بلا سعرٍ محفوظ", fined.created.map((p) => [p.id_team, p.label, p.amount, p.note, p.year, p.entity_id]),
    [["t1", "غرامة", 40, REASON, null, null], ["t2", "غرامة", 40, REASON, null, null]]);
check("ويصل كلَّ فريق أنها غرامة وسببها", notices.map((n) => n.body), Array(2).fill(`غرامة: مطلوب دفع 40 ر.ع — سبب الغرامة: ${REASON}`));
const refined = await M.createRequestPayments({}, { content: fine, idTeams: ["t1", "t3"] }, director);
check("ومن عليه الغرامة نفسها لم يدفعها يُتخطّى", [refined.created.map((p) => p.id_team), refined.skipped.map((t) => t.id), refined.message],
    [["t3"], ["t1"], "طولب فريق واحد، وتُخطّي فريق واحد عليه غرامة لم تُدفع للسبب نفسه"]);
rows.find((row) => row.id_team === "t1").status = "submitted";
check("وإيصالها بانتظار الاعتماد: ما زالت قائمة", await codeOf(() => M.createRequestPayment({}, { content: { ...fine, id_team: "t1" } }, director)), "PAYMENT_DUPLICATE");

// اعتماد إيصال الغرامة: لا شهادة انتساب، ولا طلبٌ على المسار يتحرّك.
let certificates = 0, flowReads = 0;
for (const name of ["create", "findOrCreate", "findOne"]) TeamCertificate[name] = async () => { certificates++; return null; };
RequestFlow.findOne = async () => { flowReads++; return null; };
const editable = RequestPayment.findByPk;
RequestPayment.findByPk = async (id) => { const row = rows.find((r) => r.id === id); return { ...row, update: async (changes) => Object.assign(row, changes) }; };
notices = [];
const paidFine = rows.find((row) => row.id_team === "t1");
const settled = await M.decidePayment({}, { id: paidFine.id, status: "accepted", year: 2027, pin: "123456" }, director);
await tick();
check("تُعتمد بلا شهادة ولا حركةٍ على المسار", [paidFine.status, settled.message, certificates, flowReads], ["accepted", null, 0, 0]);
check("ويصل الفريقَ اعتماد غرامته", notices.map((n) => n.body), ["تم اعتماد إيصال غرامة (40 ر.ع)"]);
RequestPayment.findByPk = editable;
const refine = await M.createRequestPayment({}, { content: { ...fine, id_team: "t1" } }, director);
check("والمدفوعة لا تمنع غرامةً ثانية للسبب نفسه", [refine.id_team, refine.label], ["t1", "غرامة"]);
notices = [];
await M.withdrawRequestPayment({}, { id: refine.id, reason: "عُفي عنه" }, director);
await tick();
check("وتُحذف ما لم تُدفع", notices.map((n) => n.body), [`سُحبت مطالبة غرامة (40 ر.ع) فلا يلزمك سدادها — سبب الغرامة: ${REASON} — السبب: عُفي عنه`]);

ClubFee.findOne = storedPrice;
ClubFee.findAll = async () => [];
check("وليست في قائمة الأسعار", (await resolvers.Query.clubFees({}, {}, director)).some((fee) => fee.fee_type === "fine" || fee.label === "غرامات"), false);
check("ولا يُحفظ لها سعر", await codeOf(() => M.saveClubFee({}, { fee_type: "fine", amount: 5 }, director)), "FEE_NOT_PRICED");
for (const model of [ClubFee, RequestPayment]) check(`وعمود ${model.tableName} يقبلها`, model.rawAttributes.fee_type.values.includes("fine"), true);

// ── سحب المطالبة ──
reset();
rows.push(
    { id: "w", id_club: CLUB, id_team: "t1", fee_type: "team_registration", amount: 25, note: NOTE, status: "waiting", entity_id: null },
    { id: "s", id_club: CLUB, id_team: "t2", fee_type: "team_registration", amount: 25, note: NOTE, status: "submitted", entity_id: null },
    { id: "a", id_club: CLUB, id_team: "t3", fee_type: "team_registration", amount: 25, note: NOTE, status: "accepted", entity_id: null },
    { id: "r", id_club: CLUB, id_team: "t3", fee_type: "team_registration", amount: 25, note: "انتساب فريق للنادي", status: "waiting", entity_type: "team", entity_id: "t3" },
    { id: "x", id_club: OTHER, id_team: "t9", fee_type: "team_registration", amount: 25, note: NOTE, status: "waiting", entity_id: null },
);
check("ما رُفع إيصاله لا يُسحب", await codeOf(() => M.withdrawRequestPayment({}, { id: "s" }, director)), "PAYMENT_NOT_WAITING");
check("ولا المعتمد", await codeOf(() => M.withdrawRequestPayment({}, { id: "a" }, director)), "PAYMENT_NOT_WAITING");
check("ولا مطالبة طلبٍ على المسار", await codeOf(() => M.withdrawRequestPayment({}, { id: "r" }, director)), "PAYMENT_ON_ROAD");
check("ولا مطالبة نادٍ آخر", await codeOf(() => M.withdrawRequestPayment({}, { id: "x" }, director)), "FORBIDDEN_PAYMENT_WITHDRAW");
check("ولا يسحبها الفريق", await codeOf(() => M.withdrawRequestPayment({}, { id: "w" }, teamAccount)), "FORBIDDEN_PAYMENT_WITHDRAW");
check("ولم يُحذف شيء مما رُفض", [destroyCalls.length, live().length], [0, 5]);

const done = await M.withdrawRequestPayment({}, { id: "w", reason: " مطالبة مكررة " }, director);
await tick();
check("المنتظرة المستقلة تُسحب", done.status, true);
check("حذفاً ناعماً: النموذج paranoid، ولا force", [RequestPayment.options.paranoid, destroyCalls[0].force ?? false], [true, false]);
check("والحذف مشروطٌ بأنها ما زالت تنتظر الدفع", destroyCalls[0].where, { id: "w", status: "waiting", entity_id: null });
check("فتختفي من القائمة ويبقى صفّها", [live().some((row) => row.id === "w"), rows.some((row) => row.id === "w")], [false, true]);
check("ويُبلَّغ الفريق بما سُحب ولماذا", notices.map((n) => [n.id_team, n.body]),
    [["t1", `سُحبت مطالبة رسوم انتساب فريق للنادي (25 ر.ع) فلا يلزمك سدادها — ${NOTE} — السبب: مطالبة مكررة`]]);
check("ويُكتب سطرٌ في سجل العمليات", logs.map((l) => [l.action_name, l.action_type, l.entity_type, l.entity_id, l.id_club, l.id_team, l.id_user, l.level]),
    [["withdrawRequestPayment", "Delete", "RequestPayment", "w", CLUB, "t1", "u-a", "2"]]);
check("والمسحوبة لا تُسحب مرتين", await codeOf(() => M.withdrawRequestPayment({}, { id: "w" }, director)), "PAYMENT_NOT_FOUND");

// إيصالٌ رُفع بين القراءة والحذف: الشرط في الحذف نفسه يُبقي المطالبة.
reset();
rows.push({ id: "w2", id_club: CLUB, id_team: "t1", fee_type: "team_registration", amount: 25, note: NOTE, status: "waiting", entity_id: null });
const findByPk = RequestPayment.findByPk;
RequestPayment.findByPk = async (id) => { const row = await findByPk(id); rows[0].status = "submitted"; return row; };
check("وإيصالٌ رُفع للتوّ يُبقيها", await codeOf(() => M.withdrawRequestPayment({}, { id: "w2" }, director)), "PAYMENT_NOT_WAITING");
check("فلا إشعار ولا سجلّ", [notices.length, logs.length, live().length], [0, 0, 1]);
RequestPayment.findByPk = findByPk;

// ── أقسام النادي: العمليتان الجديدتان في «الفرق» فيُرفضان لنادٍ أطفأه ──
check("المطالبة الجماعية من قسم الفرق", moduleOfMutation("createRequestPayments"), "teams");
check("والسحب كذلك", moduleOfMutation("withdrawRequestPayment"), "teams");

console.error = quiet;
console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
