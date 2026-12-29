// مراجعة الاستمارات الموقّعة (جلسة المتابعة، 2026-12-28): خمسة بنود، لكلٍّ اختبارٌ يفشل على
// 09948bb وينجح بعد إصلاحه. يكتفي بما كان في 09948bb (المخطط وsyncFlowForms والصفوف) كي
// يُشغَّل عليه أيضاً.
//
//   1) تغيّرُ ما يظهر في الاستمارة بعد توقيعها يصدر إصداراً جديداً ويُشعر من وقّع — إلا طرفاً
//      كان فارغاً فسُمّي، أو اسم فريقٍ في ملفه. والتوقيع أثناء صدور إصدارٍ جديد يُرفض.
//   2) الإلغاء يلغي النسخة الحيّة، وإعادة الفتح تصدر نسخةً بلا توقيعاتٍ قديمة.
//   3) طلبٌ أُعيد للفريق بين فحص التوقيع ومعاملته لا يُوقَّع.
//   4) من ليس طرفاً في الطلب لا يولّد له استمارةً ولا إشعاراً.
//   5) مزامنتان معاً لا ترسلان الإشعار نفسه مرتين.
//   6) (بعد 8c8fcf2) أزرار المسار نفسها — advanceFlow: الإرجاع للتعديل بعد التوقيع ثم إعادة
//      الإرسال، وإعادة فتح المرفوض نهائياً، والقبول المبدئي الذي يطالب تلقائياً.
//   7) (بعد 7a05e97) العائد إلى ناديه بانتقالٍ دائم يُفتح له طلبه القديم نفسه: موافقة ولي الأمر
//      الموقّعة لعضويته الأولى تُلغى ولو لم يتغيّر حرف، ويصدر إصدارٌ بلا توقيعات إن كان ما زال
//      قاصراً، ولا شيء إن بلغ 18.
//
//   node tests/test-eform-review.mjs

import { eFormWorld } from "./support/eFormWorld.mjs";

const {
    server, DB, syncFlowForms, seed, ask, check, title, done, forms, signaturesOf, PIN, tick, A, B, MINOR_BIRTH,
} = await eFormWorld();
const { advanceFlow, feeTypeOf, openTransferMembership } = await import("../src/Helpers/requestFlowRunner.mjs");
const E = await import("../src/Helpers/eForms.mjs");

const SIGN = "mutation ($id: ID!, $pin: String!) { signEForm(id: $id, pin: $pin) { id statusCode } }";
const live = (idFlow) => forms(idFlow).filter((row) => row.status === "active");
const bodiesTo = (idTeam) => server.rows("Notification").filter((row) => row.id_team === idTeam).map((row) => row.body);
const withStage = (rows, id, stage) => rows.map((flow) => (flow.id === id ? { ...flow, stage } : flow));

// ══ 1 ══
title("1) تغيّر البيانات بعد التوقيع");
{
    server.load(seed());
    const first = await syncFlowForms("fl-in");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    await tick();
    const before = bodiesTo("a1").length;
    server.row("Transfer", "tr-in").date_start = "2027-02-01";
    await syncFlowForms("fl-in");
    await tick();
    const [current] = live("fl-in");
    check("تغيّر ما يظهر فيها: الموقَّعة تُلغى ويصدر إصدارٌ جديد بالرقم نفسه",
        [server.row("EForm", first.id).status, current?.version, current?.serial === first.serial, signaturesOf(current?.id).length], ["cancelled", 2, true, 0]);
    check("ويُشعر من وقّعها مرةً واحدة: «صدر الإصدار 2… بانتظار التوقيع من جديد»", bodiesTo("a1").slice(before), [bodiesTo("a1").slice(before).find((body) => body.includes("صدر الإصدار 2"))].filter(Boolean));
    check("وذلك الإشعار نفسه", bodiesTo("a1").slice(before).length, 1);
}
{
    // فريقٌ مستقبِل لم يُسمَّ بعد، يسمّيه ناديه بعد توقيع المُرسِل.
    server.load({
        ...seed(),
        Transfer: seed().Transfer.map((row) => (row.id === "tr-in" ? { ...row, id_team_to: null } : row)),
        RequestFlow: seed().RequestFlow.map((row) => (row.id === "fl-in" ? { ...row, id_team: null } : row)),
    });
    const first = await syncFlowForms("fl-in");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    server.row("Transfer", "tr-in").id_team_to = "a2";
    server.row("RequestFlow", "fl-in").id_team = "a2";
    await syncFlowForms("fl-in");
    check("فريقٌ مستقبِل كان فارغاً فسُمّي: يُضاف، ولا يُسقط توقيع المُرسِل",
        [forms("fl-in").length, server.row("EForm", first.id).status, server.row("EForm", first.id).id_team_to, signaturesOf(first.id).length], [1, "active", "a2", 1]);
}
{
    server.load(seed());
    const first = await syncFlowForms("fl-in");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    server.row("Team", "a1").name = "الأول بعد التغيير";
    server.row("Club", "club-a").name = "نادي أ الجديد";
    await syncFlowForms("fl-in");
    check("اسم الفريق والنادي في ملفيهما ليس تغيّراً في الطلب", [forms("fl-in").length, server.row("EForm", first.id).status], [1, "active"]);
}
{
    server.load({ ...seed(), RequestFlow: withStage(seed().RequestFlow, "fl-in", "club_processing") });
    const first = await syncFlowForms("fl-in");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    server.row("Transfer", "tr-in").date_start = "2027-03-01";
    const answer = await ask("coach-a2", SIGN, { id: first.id, pin: PIN });
    check("ومن يوقّع نسخةً صدر غيرها أثناء توقيعه يُرفض", [answer.error?.code, signaturesOf(first.id).length], ["EFORM_CANCELLED", 1]);
}

// ══ 2 ══
title("2) الإغلاق وإعادة الفتح");
{
    server.load(seed());
    const first = await syncFlowForms("fl-in");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    server.row("RequestFlow", "fl-in").stage = "cancelled";
    await syncFlowForms("fl-in");
    check("إلغاء الطلب يلغي النسخة الحيّة الموقَّعة", [server.row("EForm", first.id).status, live("fl-in").length], ["cancelled", 0]);
    server.row("RequestFlow", "fl-in").stage = "submitted";
    await syncFlowForms("fl-in");
    const [reopened] = live("fl-in");
    check("وإعادة فتحه تصدر نسخةً جديدة بلا توقيعاتٍ قديمة", [reopened?.version, signaturesOf(reopened?.id).length], [2, 0]);
}
{
    server.load(seed());
    const first = await syncFlowForms("fl-in");
    server.row("RequestFlow", "fl-in").stage = "rejected_final";
    await syncFlowForms("fl-in");
    check("والرفض النهائي يلغيها ولو لم تُوقَّع", server.row("EForm", first.id).status, "cancelled");
}

// ══ 3 ══
title("3) المرحلة تُقرأ داخل معاملة التوقيع");
{
    server.load(seed());
    // انتقالٌ متزامن: الطلب يُعاد للفريق بعد الفحص الأول وقبل أن تبدأ معاملة التوقيع.
    const original = DB.transaction;
    DB.transaction = async (...args) => {
        DB.transaction = original;
        server.row("RequestFlow", "fl-rel").stage = "rejected_initial";
        return original(...args);
    };
    const answer = await ask("coach-a1", SIGN, { id: "ef-rel", pin: PIN });
    DB.transaction = original;
    check("طلبٌ أُعيد للفريق في أثناء التوقيع لا يُوقَّع", [answer.error?.code, signaturesOf("ef-rel").length], ["EFORM_RETURNED", 0]);
}

// ══ 4 ══
title("4) من ليس طرفاً لا يولّد استمارة");
{
    server.load({ ...seed(), EForm: [] });
    const outsider = await ask("coach-b1", `query { requestEForms(id_flow: "fl-in") { id } }`, {});
    await tick();
    check("فريق نادٍ آخر يعرف معرّف الطلب: لا استمارة ولا إشعار", [outsider.data?.requestEForms, server.rows("EForm").length, server.rows("Notification").length], [[], 0, 0]);
    const sister = await ask("coach-a2", `query { requestEForms(id_flow: "fl-rel") { id } }`, {});
    check("ولا الفريق الشقيق في طلبٍ ليس له", [sister.data?.requestEForms, server.rows("EForm").length], [[], 0]);
    server.load({ ...seed(), EForm: [] });
    const party = await ask("coach-a1", `query { requestEForms(id_flow: "fl-in") { id } }`, {});
    check("وطرف الطلب يجدها", [party.data?.requestEForms?.length, forms("fl-in").length], [1, 1]);
}

// ══ 5 ══
title("5) الإشعار مرةً واحدة");
{
    server.load({ ...seed(), EForm: [] });
    await syncFlowForms("fl-in");
    server.row("RequestFlow", "fl-in").stage = "club_processing";
    await Promise.all([syncFlowForms("fl-in"), syncFlowForms("fl-in"), syncFlowForms("fl-in")]);
    await tick();
    check("ثلاث مزامناتٍ معاً تُشعر الفريق المستقبِل مرةً واحدة", bodiesTo("a2").length, 1);
}

// ══ 6 ══
title("6) أزرار المسار نفسها");
const settle = async () => { await tick(); await tick(); };
const move = async (entity_type, entity_id, to, by, reason = null) => {
    const answer = await advanceFlow({ entity_type, entity_id, to, by, reason });
    await settle();
    return answer;
};
{
    // «إرجاع للفريق للتعديل» بعد التوقيع ثم «إعادة إرسال الطلب».
    server.load({ ...seed(), EForm: [] });
    const first = await syncFlowForms("fl-minor");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    const accepted = await move("assembly", "as-minor", "club_processing", "club");
    const returned = await move("assembly", "as-minor", "rejected_initial", "club", "صورة الإقرار غير واضحة");
    check("الإرجاع للتعديل بعد التوقيع يلغي النسخة الموقّعة",
        [accepted.ok, returned.ok, server.row("EForm", first.id).status, /أُعيد الطلب للتعديل/.test(server.row("EForm", first.id).cancel_reason)],
        [true, true, "cancelled", true]);
    const resent = await move("assembly", "as-minor", "submitted", "team");
    const [next] = live("fl-minor");
    check("وإعادة إرساله تصدر النسخة التالية بالرقم نفسه وبلا توقيع",
        [resent.ok, next?.version, next?.serial === first.serial, signaturesOf(next?.id).length], [true, 2, true, 0]);
}
{
    // «رفض نهائي» ثم «إعادة فتح الطلب».
    server.load({ ...seed(), EForm: [] });
    const first = await syncFlowForms("fl-minor");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    const rejected = await move("assembly", "as-minor", "rejected_final", "club", "مستندات ناقصة");
    check("الرفض النهائي يلغي النسخة الموقّعة", [rejected.ok, server.row("EForm", first.id).status], [true, "cancelled"]);
    const reopened = await move("assembly", "as-minor", "submitted", "club", "وصلت المستندات");
    const [next] = live("fl-minor");
    check("وإعادة فتحه بالزر تصدر نسخةً جديدة بلا توقيعاتٍ قديمة",
        [reopened.ok, reopened.reopened, next?.version, signaturesOf(next?.id).length], [true, true, 2, 0]);
}
{
    // «قبول مبدئي» وللنادي سعرٌ لنوعه: يُطالَب فوراً — وخانات «القبول المبدئي» تُفتح.
    const base = seed();
    const feeType = await feeTypeOf(base.RequestFlow.find((row) => row.id === "fl-x"), {
        transfer: base.Transfer.find((row) => row.id === "tr-x"),
    });
    server.load({ ...base, EForm: [], ClubFee: [{ id: "fee-x", id_club: B, fee_type: feeType, amount: 5, active: true }] });
    const first = await syncFlowForms("fl-x");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    const accepted = await move("transfer", "tr-x", "club_processing", "club");
    const form = server.row("EForm", first.id);
    check("القبول المبدئي يطالب تلقائياً والنسخة نفسها تبقى",
        [accepted.ok, Boolean(accepted.autoBilled), server.row("RequestFlow", "fl-x").stage, form.status], [true, true, "awaiting_payment", "active"]);
    const { data } = await ask("manager-b", "query ($id: ID!) { eForm(id: $id) { slots { key open } } }", { id: first.id });
    const opened = Object.fromEntries((data?.eForm?.slots || []).map((slot) => [slot.key, slot.open]));
    check("وتُفتح خانتا الفريق المستقبِل والنادي المُرسِل، وخانة النادي المعتمِد تنتظر الاعتماد",
        [opened.team_to, opened.club_from, opened.club], [true, true, false]);
    check("ويُبلَّغ الفريق المستقبِل مرةً واحدة", bodiesTo("b1").filter((body) => /استمارة/.test(body)).length, 1);
}

// ══ 7 ══
title("7) العائد إلى ناديه بانتقالٍ دائم");
{
    // قاصرٌ عضو في نادي أ (فريق a1)، اعتُمدت عضويته ووقّع استمارته الفريق والنادي، ثم انتقل
    // إلى نادي ب فصار «سابقاً» في أ، ثم عاد إلى a1 نفسه انتقالاً دائماً — والبيانات هي هي.
    const CARD = "70009876";
    const rejoin = async ({ adultOnReturn = false } = {}) => {
        const base = seed();
        base.Assembly = base.Assembly.map((row) => (row.id === "as-minor" ? { ...row, card_number: CARD, status: "accepted" } : row));
        base.Person = [...(base.Person || []), { id: "p-minor", first_name: "صغير", tribe: "التجريبي", card_number: CARD, date_birth: MINOR_BIRTH }];
        base.Players = [...(base.Players || []), { id: "pl-minor", id_team: "b1", id_person: "p-minor", status: "accepted" }];
        server.load({ ...base, EForm: [] });
        const first = await syncFlowForms("fl-minor");
        await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
        server.row("RequestFlow", "fl-minor").stage = "approved";
        await syncFlowForms("fl-minor");
        await ask("manager-a", SIGN, { id: first.id, pin: PIN });
        await settle();
        const before = signaturesOf(first.id).length;

        const member = server.row("Assembly", "as-minor");
        Object.assign(member, { left_at: "2026-06-01", left_to_club: B });
        // بلغ 18 بين عضويتيه (ميلادٌ يجعله راشداً اليوم).
        if (adultOnReturn) member.date_birth = `${new Date().getFullYear() - 18}-01-01`;
        const back = { id: "tr-back", id_player: "pl-minor", transition_type: "transition", status: "accepted",
            id_team_from: "b1", id_team_to: "a1", id_club_from: B, id_club_to: A };
        server.rows("Transfer").push(back);
        const opened = await openTransferMembership(server.row("Transfer", "tr-back"));
        await settle();
        // وقراءة الدرج بعدها (requestEForms يزامن) لا تُحيي القديمة.
        await syncFlowForms("fl-minor");
        return { first, before, opened, old: server.row("EForm", first.id) };
    };

    const { first, before, opened, old } = await rejoin();
    check("عاد إلى طلبه القديم نفسه «مقدّماً»", [opened.ok, opened.reactivated, server.row("RequestFlow", "fl-minor").stage], [true, true, "submitted"]);
    check("والاستمارة الموقّعة من الطرفين لعضويته الأولى تُلغى بسببها، وتبقى بتوقيعَيها",
        [before, old.status, old.cancel_reason, signaturesOf(first.id).length], [2, "cancelled", E.CANCEL_REASONS.rejoined, 2]);
    const next = live("fl-minor").find((row) => row.form_type === "guardian");
    check("ويصدر إصدارٌ جديد بلا توقيعات، بالرقم نفسه", [next?.version, next?.serial === first.serial, signaturesOf(next?.id).length],
        [2, true, 0]);
    // عضويةٌ جديدة: تُفتح لها استمارة طلب العضوية كطلبٍ يُفتح الآن (2026-12-29).
    check("ومعها استمارة طلب العضوية للعضوية الجديدة، بلا توقيعات", live("fl-minor").map((row) => [row.form_type, row.version, signaturesOf(row.id).length])
        .sort(), [["guardian", 2, 0], ["membership", 1, 0]]);
    check("والسبب لا يحمل رقماً مدنياً", String(old.cancel_reason || "").includes(CARD), false);

    const adult = await rejoin({ adultOnReturn: true });
    check("ومن بلغ 18 حين عاد: تُلغى موافقة ولي الأمر ولا يصدر منها شيء — وتصدر استمارة العضوية وحدها",
        [adult.opened.ok, adult.old.status, adult.old.cancel_reason, live("fl-minor").map((row) => row.form_type),
            forms("fl-minor").filter((row) => row.form_type === "guardian").length],
        [true, "cancelled", E.CANCEL_REASONS.rejoined, ["membership"], 1]);
}

done();
