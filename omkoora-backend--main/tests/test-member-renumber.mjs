// إعادة ترقيم أعضاء نادٍ ليتبع دفتره الورقي (scripts/renumber-members.mjs)، و«الرقم التالي»،
// وما يحمي ملف Excel بعدها. أرقامٌ مصطنعة بنسق الحالة: دفترٌ يدوي ينتهي عند 10021، ثم أعضاءٌ
// رقّمهم ترحيل 2026-12-15 (لا يعرفهم النادي)، ثم من اعتمدهم النادي على المسار.

import { planRenumber } from "../src/Helpers/memberRenumber.mjs";
import { counterRaiseProblem } from "../src/Helpers/membershipNumber.mjs";
import { planMemberSheet } from "../src/Helpers/memberSheet.mjs";
import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

// الخادم في الذاكرة يُسكت console.log حين يقوم: النتائج تُطبع بما قبله.
const say = console.log.bind(console);
let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; say(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; say(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const row = (id, number, extra = {}) => ({ id, membership_number: number === null ? null : String(number), createdAt: "2026-09-01 10:00:00", ...extra });
const members = [
    ...Array.from({ length: 20 }, (_, i) => row(`hand-${i}`, 10001 + i)),                    // الدفتر اليدوي حتى 10020
    ...Array.from({ length: 30 }, (_, i) => row(`mig-${i}`, 10021 + i, i === 29 ? { deletedAt: "2026-10-01 10:00:00" } : {})), // الترحيل: 10021…10050، وآخرهم محذوف
    row("linked", 10051),
    row("early", 10052),                                                                    // اعتُمد على المسار قبل العضو الأول
    ...Array.from({ length: 10 }, (_, i) => row(`road-${i}`, 10053 + i, { createdAt: "2026-11-20 10:00:00" })), // على المسار: 10053…10062
    row("pending", null, { status: "waiting" }),
];
// اعتمادٌ على المسار — والترتيب بالوقت لا بالرقم: road-3 اعتُمد قبل road-1.
const approved = (minutes) => new Date(Date.UTC(2026, 11, 1, 8, minutes)).toISOString();
const approvals = new Map([
    ["early", approved(0)],
    ...["road-0", "road-2", "road-3", "road-1", "road-4", "road-5", "road-6", "road-7", "road-8", "road-9"].map((id, i) => [id, approved(10 + i)]),
]);
// «early» اعتمده النادي على المسار ورقمه قبل العضو الأول: يُخرَج، فيُقبل إخراجه باسمه هنا (انظر أدناه).
const base = { members, approvals, startId: "road-0", startNumber: 10022, counter: 10062, release: ["early"] };

// ——— الخطة ———
const held = planRenumber(base);
check("تُقبل الخطة", [held.ok, held.problems], [true, []]);
check("من العضو الأول يأخذون أرقام الدفتر بترتيب اعتمادهم", held.list.map((item) => `${item.id}:${item.old}→${item.new}`),
    ["road-0:10053→10022", "road-2:10055→10023", "road-3:10056→10024", "road-1:10054→10025", "road-4:10057→10026",
        "road-5:10058→10027", "road-6:10059→10028", "road-7:10060→10029", "road-8:10061→10030", "road-9:10062→10031"]);
check("ومن رقّمته المنصة ولا يعرفه النادي يخرج من الدفتر بلا رقم — ومعهم المربوط والمعتمد قبله والمحذوف",
    [held.displaced.length, held.displaced.every((item) => item.new === null), held.displaced.map((item) => item.id).filter((id) => !id.startsWith("mig-"))],
    [31, true, ["linked", "early"]]);
check("والمحذوف داخلهم (الفهرس الفريد يشمله)", held.displaced.some((item) => item.id === "mig-29" && item.deleted), true);
check("و10021 يبقى لصاحبه، والدفتر اليدوي لا يُمسّ", [held.displaced.some((item) => item.old === "10021"), held.list.concat(held.displaced).some((item) => item.id.startsWith("hand-"))], [false, false]);
check("والعدّاد يتبع الدفتر: العضو التالي يأخذ 10032", held.counter, { old: 10062, new: 10031 });
check("ومن ينتظر الاعتماد لا يُمسّ", held.list.concat(held.displaced).some((item) => item.id === "pending"), false);

const range = planRenumber({ ...base, mode: "range", rangeFirst: 900001 });
check("أو إلى نطاقٍ بعيد بترتيب أرقامهم القديمة", [range.ok, range.displaced.slice(0, 3).map((item) => `${item.old}→${item.new}`), range.displaced.at(-1).new],
    [true, ["10022→900001", "10023→900002", "10024→900003"], "900031"]);
check("والنطاق البعيد لا يبدأ داخل الدفتر", planRenumber({ ...base, mode: "range", rangeFirst: 10030 }).ok, false);

const with21 = planRenumber({ ...base, displaceFrom: 10021 });
check("ورقمٌ قبل البداية رقّمه الترحيل (10021) يُخرَج إن طُلب", [with21.ok, with21.displaced.length, with21.displaced[0].old], [true, 32, "10021"]);
check("ولا يُخرَج ما بعد البداية دون ما قبلها: أول رقمٍ يُخرَج بعد البداية يُرفض", planRenumber({ ...base, displaceFrom: 10023 }).ok, false);

// اعتُمد قبل العضو الأول ورقمه بعده: الدفتر لا يقبل ترتيبه، فتتوقف الخطة.
const odd = planRenumber({ ...base, approvals: new Map([...approvals, ["road-5", approved(5)]]) });
check("ومن رقمه بعد العضو الأول واعتُمد قبله يوقف الخطة", [odd.ok, odd.problems.length], [false, 1]);
check("وعضوٌ ليس في النادي يوقفها", planRenumber({ ...base, startId: "nobody" }).ok, false);
// عضوٌ أضافه النادي مباشرةً بعد آخر اعتماد (بلا طلب): يُرتَّب بتاريخ تسجيله.
const noApproval = planRenumber({
    ...base,
    members: members.map((m) => (m.id === "road-9" ? { ...m, createdAt: "2026-12-01T09:00:00Z" } : m)),
    approvals: new Map([...approvals].filter(([id]) => id !== "road-9")),
});
check("ومن لا حدث اعتماد له يُرتَّب بتاريخ تسجيله، ويُذكر ذلك", [noApproval.ok, noApproval.notes.length > 0, noApproval.list.at(-1).id], [true, true, "road-9"]);
// سجلٌّ محذوف رقمه بعد العضو الأول، سُجّل قبله بلا اعتماد: لا يُعرف مكانه في الدفتر، فتتوقف الخطة.
const stray = planRenumber({ ...base, members: [...members, row("stray-deleted", 10070, { deletedAt: "2026-10-01 10:00:00" })] });
check("ورقمٌ بعد العضو الأول لا يُعرف مكانه في الدفتر يوقفها", [stray.ok, stray.problems.length], [false, 1]);

// ——— من اعتمده النادي على المسار لا يُخرَج بصمت ———
const { release: _released, ...strict } = base;
const silent = planRenumber(strict);
check("معتمدٌ على المسار يقع فيمن يُخرَجون: تتوقف الخطة وتسمّيه برقمه ووقت اعتماده",
    [silent.ok, silent.problems.length, /early/.test(silent.problems[0]) && /10052/.test(silent.problems[0]) && silent.problems[0].includes(new Date(approved(0)).toISOString().slice(0, 16).replace("T", " "))],
    [false, 1, true]);
check("وتقول كيف: يُثبَّت رقمه أو يُقبل إخراجه باسمه", [/--pin=early:/.test(silent.problems[0]), /--release=early/.test(silent.problems[0])], [true, true]);
check("وفي النطاق البعيد كذلك", planRenumber({ ...strict, mode: "range", rangeFirst: 900001 }).ok, false);
check("ويُقبل إن ثُبّت رقمه", planRenumber({ ...strict, pins: [{ id: "early", number: 10032 }] }).ok, true);
check("أو أُخرج باسمه صراحةً", [held.ok, held.displaced.some((item) => item.id === "early")], [true, true]);
check("وقبول إخراج من ليس منهم لا أثر له، ويُذكر", planRenumber({ ...base, release: ["early", "mig-03"] }).notes.some((n) => /mig-03 لا أثر له/.test(n)), true);

// ——— أرقامٌ مثبّتة من إيصالات النادي تسبق الترتيب ———
const pinnedPlan = planRenumber({ ...base, pins: [{ id: "road-0", number: 10022 }, { id: "early", number: 10023 }] });
check("المثبّتون يأخذون أرقام إيصالاتهم، والباقون بترتيب الاعتماد متخطّين المثبّت",
    [pinnedPlan.ok, pinnedPlan.list.slice(0, 4).map((item) => `${item.id}:${item.new}:${item.how}`)],
    [true, ["road-0:10022:pinned", "early:10023:pinned", "road-2:10024:order", "road-3:10025:order"]]);
check("ومن ثُبّت رقمه لا يُخرَج من الدفتر، والعدّاد بعد آخرهم",
    [pinnedPlan.displaced.some((item) => item.id === "early"), pinnedPlan.displaced.length, pinnedPlan.counter.new], [false, 30, 10032]);
check("ولا يحمل رقمٌ واحد عضوين", planRenumber({ ...base, pins: [{ id: "road-0", number: 10022 }, { id: "early", number: 10022 }] }).problems,
    ["الرقم 10022 مثبّتٌ لعضوين"]);
check("ولا يُثبَّت عضوٌ مرتين", planRenumber({ ...base, pins: [{ id: "road-0", number: 10022 }, { id: "road-0", number: 10030 }] }).ok, false);
const keep21 = planRenumber({ ...base, pins: [{ id: "early", number: 10021 }] });
check("ورقمٌ مثبّت يحمله عضوٌ باقٍ يوقفها ويقول كيف يُحرَّر",
    [keep21.ok, keep21.problems.some((p) => /--displace-from=10021 أو اختر رقماً آخر/.test(p))], [false, true]);
const free21 = planRenumber({ ...base, displaceFrom: 10021, pins: [{ id: "early", number: 10021 }] });
check("وبإخراج صاحبه يُقبل", [free21.ok, free21.displaced.some((item) => item.old === "10021")], [true, true]);
check("ومن ليس عضواً أو لم يُعتمد لا يُثبَّت", [planRenumber({ ...base, pins: [{ id: "nobody", number: 10022 }] }).ok,
    planRenumber({ ...base, pins: [{ id: "pending", number: 10040 }] }).problems.some((p) => /لم يُعتمد/.test(p))], [false, true]);
const fixedOdd = planRenumber({ ...base, approvals: new Map([...approvals, ["road-5", approved(5)]]), pins: [{ id: "road-5", number: 10040 }] });
check("ومن اعتُمد قبل العضو الأول ورقمه بعده يُقبل إن ثُبّت رقمه", [fixedOdd.ok, fixedOdd.list.find((item) => item.id === "road-5").new], [true, "10040"]);

// ——— من لا سجلّ عضوية له يُنشأ سجلّه برقمه (--admit) ———
const admitPlan = planRenumber({ ...base, displaceFrom: 10021, pins: [{ id: "road-0", number: 10022 }], admits: [{ person: "person-x", number: 10021 }] });
check("يُنشأ سجلّه برقمه، والترتيب يتخطّاه، ولا رقم قديم له",
    [admitPlan.ok, admitPlan.list.slice(0, 3).map((item) => `${item.id}:${item.new}:${item.how}:${item.old}`)],
    [true, ["admit:person-x:10021:admitted:null", "road-0:10022:pinned:10053", "road-2:10023:order:10055"]]);
check("ورقمه يحسب في العدّاد", admitPlan.counter.new, 10031);
check("ولا يأخذ رقماً يحمله عضوٌ باقٍ", planRenumber({ ...base, admits: [{ person: "person-x", number: 10021 }] }).problems.some((p) => /10021 يحمله عضوٌ باقٍ/.test(p)), true);
check("ولا رقماً مثبّتاً لغيره", planRenumber({ ...base, pins: [{ id: "road-0", number: 10022 }], admits: [{ person: "person-x", number: 10022 }] }).problems,
    ["الرقم 10022 مثبّتٌ لعضوين"]);
check("ولا يُنشأ مرتين", planRenumber({ ...base, admits: [{ person: "person-x", number: 10040 }, { person: "person-x", number: 10041 }] }).problems.some((p) => /مرتين/.test(p)), true);

// ——— «الرقم التالي» يُرفع ولا يُنزَل ———
check("رفعٌ إلى ما بعد التالي يُقبل", counterRaiseProblem({ last: 10031, next: 10100, taken: [10031] }), null);
check("والإنزال أو البقاء يُرفضان", [Boolean(counterRaiseProblem({ last: 10031, next: 10032 })), Boolean(counterRaiseProblem({ last: 10031, next: 10020 }))], [true, true]);
check("ورقمٌ يحمله عضوٌ (أو قريبٌ منه) يُرفض", Boolean(counterRaiseProblem({ last: 10031, next: 10100, taken: [10150] })), true);
check("وما ليس رقماً صحيحاً من ستّ خانات يُرفض", [Boolean(counterRaiseProblem({ last: 1, next: 1234567 })), Boolean(counterRaiseProblem({ last: 1, next: 10.5 }))], [true, true]);

// ——— ملف Excel بعد إعادة الترقيم ———
const sheetMembers = [
    { id: "m-new", first_name: "عضو", second_name: "جديد", membership_number: "10022", card_number: null, status: "accepted" },
    { id: "m-held-card", first_name: "عضو", second_name: "بطاقته", membership_number: null, card_number: "12345678", status: "accepted" },
    { id: "m-held-plain", first_name: "عضو", second_name: "بلا بطاقة", membership_number: null, card_number: null, status: "accepted" },
];
const former = new Set(["10022", "10100", "10200"]);
const plan = (rows) => planMemberSheet({ rows: rows.map((r, i) => ({ line: i + 2, ...r })), members: sheetMembers, former, held: new Set(["m-held-card", "m-held-plain"]) });

const old = plan([{ name: "عضو بلا بطاقة", number: "10100" }]);
check("ملفٌّ قديم برقمٍ قديم حرّ لا يُنشئ عضواً مكرّراً ولا يرفع العدّاد", [old.create.length, old.update.length, old.issues.some((issue) => /رقمٌ قديم/.test(issue.message))], [0, 0, true]);
const card = plan([{ name: "عضو بطاقته", card: "12345678", number: "10200" }]);
check("وعضوٌ أُخرج بلا رقم لا يأخذ رقمه القديم من ملفٍّ قديم، ولا يُرقَّم تلقائياً", [card.update.length, card.issues.map((issue) => issue.message).some((m) => /حتى يعطيه النادي/.test(m))], [0, true]);
const given = plan([{ name: "عضو بطاقته", card: "12345678", number: "10500" }]);
check("ويأخذ رقماً حرّاً كتبه النادي في الملف", given.update.map((u) => [u.id, u.assignNumber, u.number]), [["m-held-card", true, "10500"]]);
const current = plan([{ name: "عضو جديد", number: "10022" }]);
check("والرقم القديم الذي صار لعضوٍ بعد الترقيم يدلّ عليه كما كان", [current.update.length + current.unchanged, current.create.length], [1, 0]);

// ——— الصلاحية ———
const server = await memoryServer();
const { as } = accessWorld(server);
const raise = "mutation { raiseMembershipCounter(next: 99999) { next } }";
const refusedTeam = await as("coach-a1", raise);
check("حساب الفريق لا يرفع رقم عضوية النادي", [refusedTeam.error?.code, refusedTeam.writes], ["FORBIDDEN", []]);
const refusedOwner = await as("owner", raise);
check("ولا السوبر أدمن من هنا (للنادي وحده)", refusedOwner.error?.code, "FORBIDDEN");
const counterAsTeam = await as("coach-a1", "{ membershipCounter { next } }");
check("ولا يراه حساب الفريق", counterAsTeam.data?.membershipCounter ?? null, null);

say(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
