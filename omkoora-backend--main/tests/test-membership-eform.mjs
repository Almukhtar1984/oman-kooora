// «استمارة طلب العضوية» الإلكترونية — المرحلة 1 (المالك، 2026-12-29).
//
//   1) القرارات: النوع وخاناته، ولا أثر رجعي، والإشعار المجموع، والجنس في اللقطة.
//   2) طلبٌ يُفتح الآن: الراشد استمارة العضوية وحدها، والقاصر معها موافقة ولي الأمر — برقمين،
//      وجرسٌ واحد للفريق.
//   3) لا أثر رجعي: الطلب القائم قبلها لا تُولَّد له ولا يُشعَر به، ولو انتقل أو قُرئ.
//   4) التوقيع: الفريق عند التقديم والنادي عند الاعتماد؛ وغير الموقّعة لا توقف الطلب.
//   5) تغيّر البيانات بعد التوقيع: إصدارٌ جديد لكلٍّ بالرقم نفسه، وجرسٌ واحد لمن وقّعهما؛ والجنس
//      يمسّ استمارة العضوية وحدها.
//   6) الإرجاع للتعديل ثم إعادة الإرسال: تصدر الاستمارتان من جديد.
//   7) خيار النادي «يقبل الإلكترونية بدل الورقة»: من يقرؤه ومن يكتبه، وأثره في المستندات.
//
//   node tests/test-membership-eform.mjs

import { eFormWorld } from "./support/eFormWorld.mjs";

const {
    server, DB, syncAll, openFlow, seed, ask, check, title, done, forms, signaturesOf, PIN, tick, A, B, MINOR_BIRTH,
} = await eFormWorld();
const E = await import("../src/Helpers/eForms.mjs");
const { advanceFlow } = await import("../src/Helpers/requestFlowRunner.mjs");
const { documentsProblem } = await import("../src/Helpers/memberRegistration.mjs");
const { memberFile } = await import("../src/Helpers/requestFile.mjs");

// رقم العضوية عند الاعتماد (membership_counters) — عدّادٌ في الذاكرة، وما عداه لعالم الاستمارات.
const counters = new Map();
const worldQuery = DB.query;
DB.query = async (sql, options = {}) => {
    const { replacements = {} } = options;
    if (/INSERT INTO membership_counters/.test(sql)) { counters.set(replacements.club, counters.get(replacements.club) || 0); return []; }
    if (/SELECT last_number FROM membership_counters/.test(sql)) return [{ last_number: counters.get(replacements.club) || 0 }];
    if (/MAX\(CAST\(membership_number/.test(sql)) return [{ top: 0 }];
    if (/UPDATE membership_counters SET last_number/.test(sql)) { counters.set(replacements.club, Number(replacements.next)); return []; }
    return worldQuery(sql, options);
};

const SIGN = "mutation ($id: ID!, $pin: String!) { signEForm(id: $id, pin: $pin) { id statusCode } }";
const settle = async () => { await tick(); await tick(); };
const live = (idFlow) => forms(idFlow).filter((row) => row.status === "active");
const ofType = (idFlow, type) => live(idFlow).find((row) => row.form_type === type) || null;
const bells = (idTeam) => server.rows("Notification").filter((row) => row.id_team === idTeam).map((row) => row.body);
const flowOf = (idEntity) => server.rows("RequestFlow").find((row) => row.entity_id === idEntity) || null;

// عضوٌ يسجّله الفريق الآن — كما يفتحه registerMember.
let seq = 0;
const openMember = async ({ birth, gender = "male" } = {}) => {
    seq += 1;
    const id = `as-new-${seq}`;
    server.rows("Assembly").push({
        id, id_team: "a1", id_club: A, first_name: "جديد", second_name: "تجريبي", tribe: "التجريبي", date_birth: birth,
        card_number: `c-new-${seq}`, phone: "92000000", gender, status: "waiting_club",
    });
    await openFlow({ request_type: "member_registration", entity_type: "assembly", entity_id: id, id_club: A, id_team: "a1", actor: "team" });
    await settle();
    return flowOf(id);
};
const move = async (idFlow, to, by, reason = null) => {
    const flow = flowOf(server.row("RequestFlow", idFlow).entity_id);
    const answer = await advanceFlow({ entity_type: flow.entity_type, entity_id: flow.entity_id, to, by, reason });
    await settle();
    return answer;
};

// ══ 1 ══
title("1) القرارات");
check("استمارة العضوية: الفريق عند التقديم، والنادي عند الاعتماد",
    E.slotsOf({ form_type: "membership", id_team_from: "a1", id_club: A }).map((slot) => [slot.key, slot.opens]),
    [["team_from", "submitted"], ["club", "approved"]]);
check("ولا أثر رجعي: أول إصدارٍ منها حين يُفتح الطلب وحده — وغيرها كما نُشر",
    [E.mayIssueFirst("membership"), E.mayIssueFirst("membership", { opening: true }), E.mayIssueFirst("guardian")], [false, true, true]);
check("وقالبها باسمه، يُبدَّل حين يصل نموذج العميل المعتمد", [E.templateOf("membership"), E.templateOf("guardian")], ["v1", "v1"]);
// نسخة Sequelize: حقولها مُحصِّلاتٌ على النموذج لا خصائص يُنشر بها الكائن.
const modelLike = (fields) => Object.create(fields);
check("وجرس الاستمارة الواحدة يسمّيها من نسخةٍ كنسخة القاعدة", E.awaitingNoticeOf([modelLike({ form_type: "membership", serial: "EF-1" })], "عضو"),
    "استمارة طلب العضوية EF-1 — عضو: بانتظار توقيع المفوَّض من جهتكم");
check("ورسالة الإصدار الجديد كذلك", E.reissuedNoticeOf([modelLike({ form_type: "membership", serial: "EF-1", version: 2 })]).startsWith("استمارة طلب العضوية EF-1"), true);
check("جرسٌ واحد لاستمارتين، بالمثنّى",
    E.awaitingNoticeOf([{ form_type: "membership", serial: "EF-1" }, { form_type: "guardian", serial: "EF-2" }], "عضو").startsWith("استمارتان — عضو"), true);
const signedSnap = JSON.stringify({ player: { person: { first_name: "س" } }, member: { gender: "male" }, date: "2026-12-29" });
check("وتغيّر الجنس بعد التوقيع تغيّرٌ فيها",
    E.requestChange({ snapshot: signedSnap }, { snapshot: { player: { person: { first_name: "س" } }, member: { gender: "female" }, date: "2026-12-29" } }).changed, true);
check("ولقطةٌ قديمة بلا member تساوي حيّةً بلا member (موافقة ولي الأمر لا تُلغى بالنشر)",
    E.requestChange({ snapshot: JSON.stringify({ player: { person: { first_name: "س" } }, date: "d" }) },
        { snapshot: { player: { person: { first_name: "س" } }, date: "d" } }).changed, false);

// ══ 2 ══
title("2) طلبٌ يُفتح الآن");
{
    server.load({ ...seed(), EForm: [] });
    const adult = await openMember({ birth: "1990-01-01", gender: "female" });
    const form = ofType(adult.id, "membership");
    check("الراشد: استمارة طلب العضوية وحدها، إصدار 1 بالقالب v1",
        [live(adult.id).map((row) => row.form_type), form?.version, form?.template, /^EF-\d{4}-\d{4}$/.test(form?.serial || "")],
        [["membership"], 1, "v1", true]);
    check("ولقطتها تحمل الجنس من الطلب", JSON.parse(form.snapshot).member, { gender: "female" });
    check("والفريق يُشعَر بها مرةً واحدة", bells("a1").filter((body) => body.includes("استمارة طلب العضوية")).length, 1);

    const before = bells("a1").length;
    const minor = await openMember({ birth: MINOR_BIRTH });
    const pair = live(minor.id).map((row) => row.form_type).sort();
    check("القاصر: استمارة العضوية وموافقة ولي الأمر معاً", pair, ["guardian", "membership"]);
    check("ولكلٍّ رقمه وإصداره الأول", [ofType(minor.id, "membership").serial !== ofType(minor.id, "guardian").serial,
        ofType(minor.id, "membership").version, ofType(minor.id, "guardian").version], [true, 1, 1]);
    const fresh = bells("a1").slice(before);
    check("وجرسٌ واحد للفريق يسمّي الاستمارتين", [fresh.length, /^استمارتان/.test(fresh[0] || ""),
        fresh[0]?.includes("استمارة طلب العضوية"), fresh[0]?.includes("موافقة ولي الأمر")], [1, true, true, true]);
    check("ولا رقم مدني في الجرس", fresh.some((body) => body.includes("c-new-")), false);

    const { data } = await ask("coach-a1", "query ($id: ID!) { requestEForms(id_flow: $id) { form_type form_label statusCode } }", { id: minor.id });
    check("ودرج الطلب يعرضهما", (data?.requestEForms || []).map((row) => row.form_label).sort(), ["استمارة طلب العضوية", "موافقة ولي الأمر"]);
    const awaiting = await ask("coach-a1", "{ myEForms(awaiting: true) { id_flow form_type } }");
    check("و«بانتظار توقيعي» فيه الاستمارتان", (awaiting.data?.myEForms || []).filter((row) => row.id_flow === minor.id).length, 2);
}

// ══ 3 ══
title("3) لا أثر رجعي");
{
    server.load({ ...seed(), EForm: [] });
    const quiet = server.rows("Notification").length;
    check("طلب الراشد القائم قبلها: لا استمارة إذا قُرئ", [(await syncAll("fl-adult")).length, forms("fl-adult").length], [0, 0]);
    await move("fl-adult", "club_processing", "club");
    check("ولا إذا انتقل", forms("fl-adult").length, 0);
    await syncAll("fl-minor");
    check("وطلب القاصر القائم: موافقة ولي الأمر كما نُشرت، بلا استمارة عضوية",
        forms("fl-minor").map((row) => row.form_type), ["guardian"]);
    check("ولا جرس لاستمارة عضوية", server.rows("Notification").slice(quiet).some((row) => row.body.includes("استمارة طلب العضوية")), false);
}

// ══ 4 ══
title("4) التوقيع والاعتماد");
{
    server.load({ ...seed(), EForm: [] });
    const adult = await openMember({ birth: "1990-01-01" });
    const form = ofType(adult.id, "membership");
    const team = await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    check("يوقّعها مفوَّض الفريق عند التقديم", [team.error?.code ?? null, signaturesOf(form.id).length], [null, 1]);
    const early = await ask("manager-a", SIGN, { id: form.id, pin: PIN });
    check("وخانة النادي تُفتح عند الاعتماد النهائي", early.error?.code, "EFORM_NOT_YET");

    const unsigned = await openMember({ birth: "1990-01-01" });
    const steps = [
        await move(unsigned.id, "club_processing", "club"),
        await move(unsigned.id, "paid_review", "club", "إعفاء"),
        await move(unsigned.id, "approved", "club"),
    ];
    check("وغير الموقّعة لا توقف الطلب: يُعتمد بلا توقيع", [steps.map((step) => step.ok), server.row("RequestFlow", unsigned.id).stage],
        [[true, true, true], "approved"]);
    const after = ofType(unsigned.id, "membership");
    check("وتبقى حيّةً بانتظار توقيعَي الفريق والنادي", [after?.status, E.parseNotified(after?.notified).sort()], ["active", ["club", "team_from"]]);
}

// ══ 5 ══
title("5) تغيّر البيانات بعد التوقيع");
{
    server.load({ ...seed(), EForm: [] });
    const minor = await openMember({ birth: MINOR_BIRTH });
    const first = { membership: ofType(minor.id, "membership"), guardian: ofType(minor.id, "guardian") };
    for (const form of Object.values(first)) await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    const before = bells("a1").length;
    server.row("Assembly", flowOf(server.row("RequestFlow", minor.id).entity_id).entity_id).first_name = "مصحّح";
    await syncAll(minor.id);
    await settle();
    const next = { membership: ofType(minor.id, "membership"), guardian: ofType(minor.id, "guardian") };
    check("الاسم تغيّر: تُلغى الاثنتان ويصدر لكلٍّ إصدار 2 برقمه",
        [server.row("EForm", first.membership.id).status, server.row("EForm", first.guardian.id).status,
            next.membership?.version, next.guardian?.version,
            next.membership?.serial === first.membership.serial, next.guardian?.serial === first.guardian.serial],
        ["cancelled", "cancelled", 2, 2, true, true]);
    const fresh = bells("a1").slice(before);
    check("وجرسٌ واحد لمن وقّعهما يسمّيهما", [fresh.length, /^تغيّرت بيانات الطلب/.test(fresh[0] || ""),
        fresh[0]?.includes("استمارة طلب العضوية") && fresh[0]?.includes("موافقة ولي الأمر")], [1, true, true]);

    for (const form of Object.values(next)) await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    server.row("Assembly", server.row("RequestFlow", minor.id).entity_id).gender = "female";
    await syncAll(minor.id);
    check("والجنس يمسّ استمارة العضوية وحدها", [ofType(minor.id, "membership")?.version, ofType(minor.id, "guardian")?.id === next.guardian.id],
        [3, true]);
}

// ══ 6 ══
title("6) الإرجاع للتعديل وإعادة الإرسال");
{
    server.load({ ...seed(), EForm: [] });
    const minor = await openMember({ birth: MINOR_BIRTH });
    const signed = live(minor.id);
    for (const form of signed) await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    await move(minor.id, "club_processing", "club");
    const returned = await move(minor.id, "rejected_initial", "club", "صورة الإقرار غير واضحة");
    check("الإرجاع يلغي الموقّعتين", [returned.ok, signed.map((form) => server.row("EForm", form.id).status)], [true, ["cancelled", "cancelled"]]);
    const resent = await move(minor.id, "submitted", "team");
    check("وإعادة الإرسال تصدر الاثنتين من جديد بلا توقيع",
        [resent.ok, live(minor.id).map((row) => [row.form_type, row.version, signaturesOf(row.id).length]).sort()],
        [true, [["guardian", 2, 0], ["membership", 2, 0]]]);
}

// ══ 7 ══
title("7) خيار النادي: الإلكترونية بدل الورقة");
{
    server.load({ ...seed(), EForm: [] });
    const READ = "{ memberEFormAccepted }";
    const SET = "mutation ($v: Boolean!, $club: ID) { setMemberEFormAccepted(accepted: $v, idClub: $club) }";
    check("لا افتراضاً: الورقة مطلوبة كما كانت", (await ask("coach-a1", READ)).data?.memberEFormAccepted, false);
    const set = await ask("manager-a", SET, { v: true });
    check("النادي يختاره", [set.error, set.data?.setMemberEFormAccepted], [null, true]);
    check("وفرقه تقرؤه", (await ask("coach-a1", READ)).data?.memberEFormAccepted, true);
    check("والنادي الآخر على حاله", (await ask("manager-b", READ)).data?.memberEFormAccepted, false);
    const byTeam = await ask("coach-a1", SET, { v: false });
    check("والفريق لا يكتبه", [byTeam.error?.code, (await ask("coach-a1", READ)).data?.memberEFormAccepted], ["FORBIDDEN_ROLE", true]);
    const elsewhere = await ask("manager-a", SET, { v: true, club: B });
    check("ولا يكتب نادٍ خيار نادٍ غيره (idClub للسوبر أدمن وحده)", [elsewhere.error, (await ask("manager-b", READ)).data?.memberEFormAccepted], [null, false]);
    const owner = await ask("owner", SET, { v: true, club: B });
    check("والسوبر أدمن يسمّي النادي", [owner.error, (await ask("manager-b", READ)).data?.memberEFormAccepted], [null, true]);

    const papers = { date_birth: "1990-01-01", membership_form: null };
    check("تسجيل العضو بلا الورقة: مطلوبة افتراضاً، ولا تُطلب إن قبل النادي الإلكترونية",
        [/استمارة طلب العضوية/.test(documentsProblem(papers) || ""), documentsProblem({ ...papers, eformAccepted: true })], [true, null]);
    check("وموافقة ولي الأمر الورقية تبقى مطلوبة للقاصر",
        /تعهد ولي الأمر/.test(documentsProblem({ date_birth: MINOR_BIRTH, membership_form: null, eformAccepted: true }) || ""), true);
    const member = { first_name: "س", tribe: "ت", card_number: "c-1", phone: "9", date_birth: "1990-01-01", personal_picture: "p.png" };
    check("وملف الطلب لا يعدّها ناقصة حين يقبل النادي الإلكترونية",
        [memberFile(member).missing.includes("استمارة طلب العضوية"), memberFile(member, { eformAccepted: true }).missing.includes("استمارة طلب العضوية")],
        [true, false]);
}

done();
