// تاريخا الإعارة بعد طلبها (2026-12-29).
//
// ست إعارات على الطريق مضت نهايتها قبل اعتمادها، وثلاث منها تنتهي يوم إرسالها: لو اعتُمدت لعاد
// لاعبها في الجولة الليلية نفسها (loanCleanup). فـ:
//   1) updateLoan («تمديد» النادي): تاريخان قائمان والنهاية بعد البداية، وإعارةٌ لم تُقبل بعد لا
//      تأخذ نهايةً مضت (بتوقيت عُمان) — قبل أي كتابة. والمقبولة تُصحَّح كما شاء طرفاها.
//   2) الاعتماد النهائي لا يمرّ بإعارةٍ بلا نهاية أو نهايتها مضت، والدفع أو الإعفاء المسجّل يبقى.
//   3) الاستمارة الموقّعة تحمل التاريخين: تعديلهما بعد التوقيع يلغيها ويصدر إصداراً جديداً — الآن.
//   4) «تجديد العقد» في الفريق يُحفظ (updateLoan)، والجولة الليلية (loanCleanup) تعمل على النهاية الجديدة.
//
//   node tests/test-loan-dates.mjs

import { eFormWorld } from "./support/eFormWorld.mjs";

const W = await eFormWorld();
const { server, syncFlowForms, seed, context, door, check, title, done, ask, forms, signaturesOf, PIN, tick } = W;
const { muscatDate } = await import("../src/Helpers/omanTime.mjs");
const L = await import("../src/Helpers/loanDates.mjs");
const E = await import("../src/Helpers/eForms.mjs");

const day = (offset) => muscatDate(new Date(Date.now() + offset * 86400000));
const today = day(0);

const UPDATE = `mutation ($id: ID!, $date_start: String, $date_end: String) {
    updateLoan(id: $id, date_start: $date_start, date_end: $date_end) { status } }`;
const ADVANCE = `mutation ($id: ID!, $to: String!) { advanceRequestFlow(id: $id, to: $to) { ok code message flow { stage } } }`;
const SIGN = "mutation ($id: ID!, $pin: String!) { signEForm(id: $id, pin: $pin) { id statusCode } }";
const copy = (row) => JSON.parse(JSON.stringify(row));

// ══ القاعدتان ══
title("القاعدتان");
check("تعديل إعارةٍ لم تُقبل: نهايةٌ مضت تُرفض، واليوم يمرّ", [
    L.loanEditProblem({ status: "waiting_club_to", date_end: day(-1) }, today),
    L.loanEditProblem({ status: "waiting_payment", date_end: today }, today),
    L.loanEditProblem({ status: "accepted", date_end: day(-1) }, today),
], [L.LOAN_END_PASSED_EDIT, null, null]);
check("الاعتماد النهائي: بلا نهاية أو نهايةٌ مضت يُمنع، واليوم يمرّ", [
    L.loanApprovalProblem({ date_end: null }, today)?.code,
    L.loanApprovalProblem({ date_end: day(-1) }, today)?.code,
    L.loanApprovalProblem({ date_end: today }, today),
], ["LOAN_END_MISSING", "LOAN_END_PASSED", null]);
check("ورسالة النهاية التي مضت تقول أين يُعدَّل التاريخ", L.LOAN_END_PASSED_APPROVE,
    "تاريخ نهاية الإعارة مضى — عدّله من صفحة الإعارات ← تمديد، ثم اعتمد");

// ══ 1) updateLoan ══
title("1) updateLoan — «تمديد» النادي");
{
    const refused = async (label, variables, message) => {
        server.load(seed());
        const before = copy(server.row("Transfer", "tr-x"));
        const r = await ask("manager-b", UPDATE, { id: "tr-x", ...variables });
        check(label, [r.error?.message, r.writes, copy(server.row("Transfer", "tr-x"))], [message, [], before]);
    };
    await refused("بلا تاريخين: يُرفض ولا يُكتب شيء", {}, L.LOAN_DATES_MISSING);
    await refused("و\"\" بدل التاريخين: كذلك — كان يُكتب فارغاً فلا يعود اللاعب", { date_start: "", date_end: "" }, L.LOAN_DATES_MISSING);
    await refused("وتاريخٌ لا يُقرأ: كذلك", { date_start: "2027-01-01", date_end: "Invalid Date" }, L.LOAN_DATES_MISSING);
    await refused("ونهايةٌ قبل البداية", { date_start: "2027-03-01", date_end: "2027-02-01" }, L.LOAN_DATES_ORDER);
    await refused("وإعارةٌ لم تُقبل بعد بنهايةٍ مضت (بتوقيت عُمان)", { date_start: day(-60), date_end: day(-1) }, L.LOAN_END_PASSED_EDIT);

    server.load(seed());
    let r = await ask("manager-b", UPDATE, { id: "tr-x", date_start: day(-60), date_end: today });
    check("ونهايتها اليوم تمرّ", [r.error, server.row("Transfer", "tr-x").date_end], [null, today]);
    r = await ask("manager-b", UPDATE, { id: "tr-x", date_start: "2027-01-01T00:00:00.000Z", date_end: "2027-08-31" });
    check("وتُكتب بصيغة اليوم وحده", [r.error, server.row("Transfer", "tr-x").date_start, server.row("Transfer", "tr-x").date_end],
        [null, "2027-01-01", "2027-08-31"]);

    server.load(seed());
    r = await ask("manager-a", UPDATE, { id: "loan-live", date_start: day(-60), date_end: day(-1) });
    check("والمقبولة تُصحَّح بنهايةٍ مضت: إنهاءٌ مبكر يعيد اللاعب في الجولة الليلية", [r.error, server.row("Transfer", "loan-live").date_end], [null, day(-1)]);
    r = await ask("manager-a", UPDATE, { id: "loan-live", date_start: day(-60) });
    check("لكن لا بلا نهاية", r.error?.message, L.LOAN_DATES_MISSING);
}

// ══ 2) الاعتماد النهائي ══
title("2) الاعتماد النهائي لا يمرّ بنهايةٍ غائبة أو مضت — والدفع والإعفاء يبقيان");
{
    // الإعارة tr-x: اتفق الناديان، ودفع الفريق المستقبِل ورفع إيصاله، والطلب «مراجعة المدفوع».
    const load = ({ date_end, waived = false }) => {
        const rows = seed();
        rows.Transfer = rows.Transfer.map((row) => (row.id === "tr-x" ? { ...row, status: "waiting_payment", date_start: day(-60), date_end } : row));
        rows.RequestFlow = rows.RequestFlow.map((row) => (row.id === "fl-x"
            ? { ...row, stage: "paid_review", fee_waived: waived, id_payment: waived ? null : "pay-x" } : row));
        rows.RequestPayment = [
            ...(rows.RequestPayment || []),
            ...(waived ? [] : [{ id: "pay-x", entity_type: "transfer", entity_id: "tr-x", id_club: "club-b", id_team: "b1", fee_type: "loan",
                amount: 10, status: "submitted", receipt: "receipt.pdf" }]),
        ];
        server.load(rows);
    };

    for (const [label, date_end, code] of [["نهايتها مضت", day(-1), "LOAN_END_PASSED"], ["بلا نهاية", null, "LOAN_END_MISSING"]]) {
        for (const waived of [false, true]) {
            load({ date_end, waived });
            const flow = copy(server.row("RequestFlow", "fl-x"));
            const payments = copy(server.rows("RequestPayment"));
            const r = await ask("manager-b", ADVANCE, { id: "fl-x", to: "approved" });
            const answer = r.data?.advanceRequestFlow;
            check(`${label}${waived ? " (مُعفاة)" : " (إيصالها مرفوع)"}: يُمنع الاعتماد برسالته، ولا يُكتب شيء`,
                [answer?.ok, answer?.code, answer?.message, r.writes],
                [false, code, code === "LOAN_END_PASSED" ? L.LOAN_END_PASSED_APPROVE : L.LOAN_END_MISSING_APPROVE, []]);
            check(`${label}${waived ? " (مُعفاة)" : ""}: الطلب «مراجعة المدفوع» بدفعه أو إعفائه كما كان، والإعارة لم تُقبل`,
                [copy(server.row("RequestFlow", "fl-x")), copy(server.rows("RequestPayment")), server.row("Transfer", "tr-x").status],
                [flow, payments, "waiting_payment"]);
        }
    }

    // يُعدَّل التاريخ من «تمديد» ثم يُعتمد: الإيصال يُعتمد معه، واللاعب يُعار.
    load({ date_end: day(-1) });
    let r = await ask("manager-b", UPDATE, { id: "tr-x", date_start: day(-60), date_end: day(-2) });
    check("و«تمديد» نفسه لا يقبل نهايةً مضت بعد اتفاق الناديين", r.error?.message, L.LOAN_END_PASSED_EDIT);
    r = await ask("manager-b", UPDATE, { id: "tr-x", date_start: day(-60), date_end: day(90) });
    check("ويقبل نهايةً قادمة", [r.error, server.row("Transfer", "tr-x").date_end], [null, day(90)]);
    r = await ask("manager-b", ADVANCE, { id: "fl-x", to: "approved" });
    check("ثم يُعتمد: الطلب معتمد، والإيصال معتمد، والإعارة مقبولة", [
        r.data?.advanceRequestFlow?.ok, server.row("RequestFlow", "fl-x").stage, server.row("RequestPayment", "pay-x").status,
        server.row("Transfer", "tr-x").status,
    ], [true, "approved", "accepted", "accepted"]);

    load({ date_end: today, waived: true });
    r = await ask("manager-b", ADVANCE, { id: "fl-x", to: "approved" });
    check("ونهايتها اليوم تُعتمد", [r.data?.advanceRequestFlow?.ok, server.row("RequestFlow", "fl-x").stage], [true, "approved"]);
}

// ══ 3) الاستمارة الموقّعة ══
title("3) الاستمارة الموقّعة بعد تعديل التاريخين");
{
    server.load(seed());
    const first = await syncFlowForms("fl-x");
    check("الإعارة: استمارةٌ تحمل تاريخيها", [first.id, JSON.parse(first.snapshot).startDate, JSON.parse(first.snapshot).endDate],
        ["ef-x", "2027-01-01", "2027-06-30"]);
    const signed = await ask("coach-a1", SIGN, { id: "ef-x", pin: PIN });
    check("ويوقّعها الفريق المُرسِل", [signed.error, signaturesOf("ef-x").length], [null, 1]);
    await tick();
    const before = server.rows("Notification").length;

    const r = await ask("manager-b", UPDATE, { id: "tr-x", date_start: "2027-01-01", date_end: "2027-07-31" });
    await tick();
    // بلا قراءةٍ بعدها: updateLoan نفسه يلغي الموقَّعة ويصدر غيرها.
    const old = server.row("EForm", "ef-x");
    const next = forms("fl-x").find((row) => row.id !== "ef-x");
    check("التعديل يلغي الموقَّعة بسببها في الحال", [r.error, old.status, old.cancel_reason], [null, "cancelled", E.CANCEL_REASONS.changed]);
    check("ويصدر الإصدار 2 بالرقم نفسه وبالنهاية الجديدة، بانتظار التوقيع", [
        next?.version, next?.serial === old.serial, next?.id_previous, JSON.parse(next?.snapshot || "{}").endDate, signaturesOf(next?.id).length,
    ], [2, true, "ef-x", "2027-07-31", 0]);
    const told = server.rows("Notification").slice(before).filter((row) => row.id_team === "a1").map((row) => row.body);
    check("ويُشعر الفريق الذي وقّع", told.some((body) => /تغيّرت بيانات الطلب بعد توقيعكم — صدر الإصدار 2/.test(body)), true);

    await ask("manager-b", UPDATE, { id: "tr-x", date_start: "2027-01-01", date_end: "2027-07-31" });
    check("وتعديلٌ لا يغيّر التاريخين لا يصدر شيئاً", forms("fl-x").length, 2);
}

// ══ 4) «تجديد العقد» في الفريق، ثم الجولة الليلية ══
title("4) التجديد يُحفظ، وloanCleanup يعمل على النهاية الجديدة");
{
    const { cleanUp } = await import("../src/Schedule/loanCleanup.mjs");
    // loan-live: إعارةٌ مقبولة من الفريق أ1 إلى ب1، ولاعبها pl-b1 عند المستعير.
    const running = (date_end) => {
        const rows = seed();
        rows.Transfer = rows.Transfer.map((row) => (row.id === "loan-live" ? { ...row, date_start: day(-60), date_end } : row));
        server.load(rows);
    };
    const returned = () => [Boolean(server.row("Transfer", "loan-live").deletedAt), server.row("Players", "pl-b1").id_team];

    running(day(-1));
    await cleanUp();
    check("بلا تجديد: مضت نهايتها، فيعود اللاعب إلى فريقه الأصلي وتُغلق الإعارة", returned(), [true, "a1"]);

    // ما كانت ترسله «تجديد العقد»: updateTransfer بالنهاية وحدها، بلا قرار — لا يُحفظ شيء.
    running(day(-1));
    const OLD = "mutation ($id: ID!, $content: contentTransfer!) { updateTransfer(id: $id, content: $content) { status } }";
    let r = await ask("coach-a1", OLD, { id: "loan-live", content: { date_end: day(60) } });
    await cleanUp();
    check("قبل الإصلاح: «تجديد العقد» لا يحفظ النهاية، فيعود اللاعب في موعده القديم",
        [r.data?.updateTransfer?.status, ...returned()], [false, true, "a1"]);

    running(day(-1));
    r = await ask("coach-a1", UPDATE, { id: "loan-live", date_start: day(-60), date_end: day(60) });
    check("الفريق الأصلي يجدّد: تُحفظ النهاية الجديدة وبدايتها كما هي",
        [r.error, r.data?.updateLoan?.status, server.row("Transfer", "loan-live").date_start, server.row("Transfer", "loan-live").date_end],
        [null, "true", day(-60), day(60)]);
    await cleanUp();
    check("والجولة الليلية تقرأ النهاية الجديدة: اللاعب باقٍ عند المستعير", returned(), [false, "b1"]);

    r = await ask("manager-b", UPDATE, { id: "loan-live", date_start: day(-60), date_end: day(-1) });
    await cleanUp();
    check("وإن قُدّمت النهاية فمضت: يعود في الجولة التالية", [r.error, ...returned()], [null, true, "a1"]);
}

// ══ الباب ══
// من يغيّر تاريخي إعارةٍ مقبولة اليوم (assertTransferParty): السوبر أدمن، وناديا الإعارة بحساباتهما،
// وفريقاها بحساباتهما — والفريق المستعير منهما. وما سواهم يُرفض.
await door("updateLoan: إعارةٌ مقبولة بين ناديين", UPDATE, { id: "loan-live", date_start: day(-30), date_end: day(90) },
    ["owner", "manager-a", "helper-a", "manager-b", "coach-a1", "helper-a1", "coach-b1"]);

done();
