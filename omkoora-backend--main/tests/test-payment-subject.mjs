// صاحب المطالبة في «المدفوعات» (موظف نادٍ، 2026-12-29).
//
// «مطالبتا عضوية للفريق نفسه بالتاريخ والرقم المرجعي نفسيهما، ولا يُعرف أيّهما لمن»: الواجهة تعرض
// subject وsubject_card، وهما فارغان لمطالبة العضوية (entity_type = assembly) — readPaymentPerson لم
// يقرأ إلا اللاعب. ولا الجهاز الفني في انتقالٍ أو إعارة. الآن الاسم الكامل والرقم المدني وتاريخ الميلاد
// والعمر لكل مطالبةٍ تخصّ شخصاً، والثلاثة الشخصية بنطاق @pii على سجلّه.
//
//   node tests/test-payment-subject.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const A = "club-a", B = "club-b";
const BIRTH = `${new Date().getFullYear() - 16}-03-01`;
const AGE = new Date() < new Date(new Date().getFullYear(), 2, 1) ? 15 : 16;

const extra = () => ({
    Assembly: [
        { id: "as-1", first_name: "عضو", second_name: "أول", third_name: "ثالث", tribe: "الاختبار", card_number: "70000001", date_birth: BIRTH, id_team: "a1", id_club: A, status: "waiting_club" },
        { id: "as-2", first_name: "عضو", second_name: "ثان", third_name: "ثالث", tribe: "الاختبار", card_number: "70000002", date_birth: "1990-05-05", id_team: "a1", id_club: A, status: "waiting_club" },
        // سجلٌّ في نادي ب ومطالبته — خطأً — في نادي أ: يرى النادي المطالبة، لا بيانات الشخص.
        { id: "as-b", first_name: "عضو", second_name: "بعيد", third_name: "", tribe: "الاختبار", card_number: "70000009", date_birth: BIRTH, id_team: "b1", id_club: B, status: "accepted" },
    ],
    Person: [{ id: "tech-a1", first_name: "مدرب", second_name: "أول", third_name: "", tribe: "الاختبار", card_number: "70000003", date_birth: "1985-01-01" }],
    Transfer: [{ id: "tr-tech", id_technical_apparatus: "te-a1", transition_type: "loan", status: "waiting_payment", id_team_from: "a1", id_team_to: "a2", id_club_from: A, id_club_to: A }],
    RequestPayment: [
        // مطالبتا العضوية للفريق نفسه، بالتاريخ والرقم المرجعي نفسيهما.
        { id: "pay-1", entity_type: "assembly", entity_id: "as-1", fee_type: "member_registration_under18", amount: 5, status: "submitted", id_club: A, id_team: "a1", reference_number: "REF-1", createdAt: "2026-12-28" },
        { id: "pay-2", entity_type: "assembly", entity_id: "as-2", fee_type: "member_registration", amount: 5, status: "submitted", id_club: A, id_team: "a1", reference_number: "REF-1", createdAt: "2026-12-28" },
        { id: "pay-tech", entity_type: "transfer", entity_id: "tr-tech", fee_type: "loan", amount: 10, status: "waiting", id_club: A, id_team: "a2" },
        { id: "pay-far", entity_type: "assembly", entity_id: "as-b", fee_type: "member_registration", amount: 5, status: "waiting", id_club: A, id_team: "a1" },
        { id: "pay-team", entity_type: "team", entity_id: "a1", fee_type: "team_registration", amount: 50, status: "waiting", id_club: A, id_team: "a1" },
    ],
});
const { seed, context, check, title, done } = accessWorld(server, extra);
const LIST = `{ requestPayments { id subject subject_card subject_birth subject_age reference_number } }`;
const list = async (who) => {
    server.load(seed());
    const r = await server.ask(context(who), LIST);
    return Object.fromEntries((r.data?.requestPayments || []).map((row) => [row.id, row]));
};
const view = (row) => (row ? [row.subject, row.subject_card, row.subject_birth, row.subject_age] : null);

title("مطالبة العضوية: الاسم الكامل والرقم المدني والميلاد والعمر");
{
    const rows = await list("manager-a");
    check("العضو تحت 18", view(rows["pay-1"]), ["عضو أول ثالث الاختبار", "70000001", BIRTH, AGE]);
    check("والعضو الآخر بالرقم المرجعي نفسه — يُعرف أيّهما لمن", [view(rows["pay-2"]), rows["pay-2"]?.reference_number === rows["pay-1"]?.reference_number],
        [["عضو ثان ثالث الاختبار", "70000002", "1990-05-05", rows["pay-2"]?.subject_age], true]);
    check("والجهاز الفني في إعارة", view(rows["pay-tech"])?.slice(0, 2), ["مدرب أول الاختبار", "70000003"]);
    check("ومطالبة الانتساب بلا شخص", view(rows["pay-team"]), [null, null, null, null]);
    check("وسجلٌّ خارج نطاق النادي: الاسم وحده، والرقم والميلاد والعمر لا (@pii)", view(rows["pay-far"]), ["عضو بعيد الاختبار", null, null, null]);
}

title("والفريق يرى مثلها على مطالباته");
{
    const rows = await list("coach-a1");
    check("الفريق: مطالبتا عضوَيه باسميهما ورقميهما", [view(rows["pay-1"])?.slice(0, 2), view(rows["pay-2"])?.slice(0, 2)],
        [["عضو أول ثالث الاختبار", "70000001"], ["عضو ثان ثالث الاختبار", "70000002"]]);
    check("ولا يرى مطالبات فريقٍ آخر", rows["pay-tech"] ?? null, null);
}

done();
