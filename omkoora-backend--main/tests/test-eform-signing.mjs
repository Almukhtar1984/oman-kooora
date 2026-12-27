// الاستمارات الإلكترونية الموقّعة (العميل، 2026-12-20، الطلب 6): التوليد من الطلب، والخانات،
// ومن يقرأ ومن يوقّع، والتجميد والإصدار الجديد، والإشعار.
//
// العالم نفسه الذي في test-access-scope.mjs (support/accessWorld.mjs): ناديان وفرقهما وثمانية
// عشر سائلاً. والقاعدة:
//   - تُولَّد الاستمارة من طلب المسار: انتقال، إعارة، استقالة، وولي الأمر لمن دون 18؛
//   - لا يراها إلا أطراف الطلب، ولا يوقّع خانةً إلا مفوَّض جهتها برمزه حين تُفتح؛
//   - التوقيع لا يوقف طلباً؛ وطلبٌ أُعيد للتعديل بعد التوقيع يأخذ إصداراً جديداً.
//
//   node tests/test-eform-signing.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.SIGNATURES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "omk-eform-vault-"));

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const { hashPin } = await import("../src/Helpers/signaturePin.mjs");
const { default: DB } = await import("../src/Config/DBContact.mjs");
const { syncFlowForms } = await import("../src/Helpers/eFormDocuments.mjs");
const { openFlow } = await import("../src/Helpers/requestFlowRunner.mjs");
const E = await import("../src/Helpers/eForms.mjs");

// الرقم التسلسلي من meeting_counters — عدّادٌ في الذاكرة.
const counters = new Map();
let lastSerial = 0;
DB.query = async (sql, { replacements } = {}) => {
    if (/INSERT INTO meeting_counters/.test(sql)) {
        const key = replacements.join("|");
        lastSerial = (counters.get(key) || 0) + 1;
        counters.set(key, lastSerial);
        return [];
    }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial: lastSerial }];
    throw new Error(`unexpected query: ${sql}`);
};

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const vault = (name) => { fs.writeFileSync(path.join(process.env.SIGNATURES_DIR, name), PNG); return name; };
const PIN = "135790";
const PIN_HASH = await hashPin(PIN);
const NOW = new Date();
const MINOR_BIRTH = `${NOW.getFullYear() - 12}-03-01`;
const A = "club-a", B = "club-b";
const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

// المرحلة التي تكون فيها طلبات الأبواب: تُغيَّر بين باب وآخر.
const stage = { x: "submitted", rel: "submitted" };

const signers = ["u-coach-a1", "u-coach-a2", "u-manager-a", "u-manager-b", "u-coach-b1"];
const extra = () => ({
    Person: [{ id: "player-a1", first_name: "لاعب", second_name: "أول", third_name: "ثان", tribe: "التجريبي", card_number: "c-1", phone: "90000001", date_birth: "2001-05-05" }],
    Transfer: [
        { id: "tr-in", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_from", id_team_from: "a1", id_team_to: "a2", id_club_from: A, id_club_to: A, date_start: "2027-01-01" },
        { id: "tr-x", id_player: "pl-a1", transition_type: "loan", status: "waiting_club_to", id_team_from: "a1", id_team_to: "b1", id_club_from: A, id_club_to: B, date_start: "2027-01-01", date_end: "2027-06-30" },
    ],
    PlayerRelease: [{ id: "rel-a1", id_player: "pl-a1", id_team: "a1", id_club: A, reason: "الدراسة", status: "waiting" }],
    Assembly: [
        { id: "as-minor", id_team: "a1", id_club: A, first_name: "صغير", tribe: "التجريبي", date_birth: MINOR_BIRTH, card_number: "m-1", phone: "91000001" },
        { id: "as-adult", id_team: "a1", id_club: A, first_name: "كبير", tribe: "التجريبي", date_birth: "1990-01-01", card_number: "m-2", phone: "91000002" },
    ],
    RequestFlow: [
        { id: "fl-in", request_type: "transfer", entity_type: "transfer", entity_id: "tr-in", id_club: A, id_team: "a2", stage: "submitted", createdAt: NOW },
        { id: "fl-x", request_type: "loan", entity_type: "transfer", entity_id: "tr-x", id_club: B, id_team: "b1", stage: stage.x, createdAt: NOW },
        { id: "fl-rel", request_type: "player_release", entity_type: "player_release", entity_id: "rel-a1", id_club: A, id_team: "a1", stage: stage.rel, createdAt: NOW },
        { id: "fl-minor", request_type: "member_registration", entity_type: "assembly", entity_id: "as-minor", id_club: A, id_team: "a1", stage: "submitted", createdAt: NOW },
        { id: "fl-adult", request_type: "member_registration", entity_type: "assembly", entity_id: "as-adult", id_club: A, id_team: "a1", stage: "submitted", createdAt: NOW },
    ],
    SignatureGrant: [
        { id: "g-coach-a1", id_user: "u-coach-a1", id_team: "a1", id_club: A, can_sign: true, can_stamp: true, signer_title: "رئيس الفريق" },
        { id: "g-coach-a2", id_user: "u-coach-a2", id_team: "a2", id_club: A, can_sign: true, can_stamp: false },
        { id: "g-manager-a", id_user: "u-manager-a", id_club: A, id_team: null, can_sign: true, can_stamp: true, signer_title: "رئيس النادي" },
        { id: "g-manager-b", id_user: "u-manager-b", id_club: B, id_team: null, can_sign: true, can_stamp: true },
        { id: "g-coach-b1", id_user: "u-coach-b1", id_team: "b1", id_club: B, can_sign: true, can_stamp: true },
    ],
    SignaturePin: signers.map((id_user) => ({
        id: `pin-${id_user}`, id_user, pin_hash: PIN_HASH, failed_count: 0, lock_count: 0, locked_until: null, pin_changed_at: NOW,
    })),
    SignatureAsset: [
        ["a1", A, "signature"], ["a1", A, "stamp"], ["a2", A, "signature"], ["b1", B, "signature"], ["b1", B, "stamp"],
        [null, A, "signature"], [null, A, "stamp"], [null, B, "signature"], [null, B, "stamp"],
    ].map(([id_team, id_club, kind], index) => ({
        id: `asset-${index}`, kind, id_team, id_club: id_team ? null : id_club, id_user: null,
        file: vault(`${String(index).padStart(8, "0")}-1111-4111-8111-111111111111.png`), createdAt: NOW,
    })),
    EForm: [
        { id: "ef-rel", id_flow: "fl-rel", form_type: "resignation", template: "v1", serial: "EF-2026-0099", version: 1, status: "active", snapshot: "{}", id_team_from: "a1", id_team_to: null, id_club_from: A, id_club: A, notified: "team_from" },
        { id: "ef-x", id_flow: "fl-x", form_type: "loan", template: "v1", serial: "EF-2026-0098", version: 1, status: "active", snapshot: "{}", id_team_from: "a1", id_team_to: "b1", id_club_from: A, id_club: B, notified: "team_from,team_to,club_from,club" },
    ],
});
const { seed, context, as, door, WHO, check, title, done } = accessWorld(server, extra);
const ask = (who, source, variables) => server.ask(context(who), source, variables);
const forms = (idFlow) => server.rows("EForm").filter((row) => row.id_flow === idFlow);
const signaturesOf = (idForm) => server.rows("DocumentSignature").filter((row) => row.doc_id === idForm);
const notices = () => server.rows("Notification").map((row) => row.id_team || row.id_club);

// ══ القرارات ══
title("القرارات");
check("لكل طلبٍ استمارته", ["transfer", "loan", "player_release", "player_registration", "team_registration"].map((type) => E.formTypeFor(type)),
    ["transfer", "loan", "resignation", null, null]);
check("وولي الأمر لمن دون 18 وحده", [E.formTypeFor("member_registration", { birth: MINOR_BIRTH }), E.formTypeFor("member_registration", { birth: "1990-01-01" })], ["guardian", null]);
check("الانتقال الداخلي: نادٍ واحد يعتمد", E.slotsOf({ form_type: "transfer", id_team_from: "a1", id_team_to: "a2", id_club_from: A, id_club: A }).map((s) => s.key), ["team_from", "team_to", "club"]);
check("وبين ناديين: خانةٌ للنادي المُرسِل", E.slotsOf({ form_type: "loan", id_team_from: "a1", id_team_to: "b1", id_club_from: A, id_club: B }).map((s) => [s.key, s.opens]),
    [["team_from", "submitted"], ["team_to", "agreed"], ["club_from", "agreed"], ["club", "approved"]]);
check("والاستقالة: الفريق ثم النادي", E.slotsOf({ form_type: "resignation", id_team_from: "a1", id_club: A }).map((s) => s.key), ["team_from", "club"]);
check("الرقم EF-السنة-أربع خانات", E.eFormSerial(2027, 7), "EF-2027-0007");
check("والبصمة لا تتأثّر بترتيب المفاتيح", E.formHash({ snapshot: '{"a":1,"b":2}', serial: "x" }), E.formHash({ snapshot: '{"b":2,"a":1}', serial: "x" }));
check("وتتغيّر بتغيّر البيانات", E.formHash({ snapshot: '{"a":1}' }) === E.formHash({ snapshot: '{"a":2}' }), false);

// ══ التوليد من الطلب ══
title("التوليد من الطلب");
server.load(seed());
{
    const form = await syncFlowForms("fl-in");
    const snap = JSON.parse(form.snapshot);
    check("الانتقال الداخلي: استمارة انتقال مرقّمة", [form.form_type, form.version, form.status, /^EF-\d{4}-0001$/.test(form.serial)], ["transfer", 1, "active", true]);
    check("وأطرافها من الطلب", [form.id_team_from, form.id_team_to, form.id_club_from, form.id_club], ["a1", "a2", A, A]);
    check("ولقطتها بأسماء القالب", [snap.player.person.first_name, snap.player.person.card_number, snap.team.name, snap.toTeam, snap.toClub, snap.startDate],
        ["لاعب", "c-1", "الأول", "الثاني", null, "2027-01-01"]);
    await tick();
    check("ويُشعر الفريق المُرسِل وحده: خانته مفتوحة وفيه مفوَّض", notices(), ["a1"]);
    await syncFlowForms("fl-in");
    await tick();
    check("ومرةً واحدة", notices(), ["a1"]);
    check("واستمارة واحدة للطلب مهما تكرّر", forms("fl-in").length, 1);

    const x = await syncFlowForms("fl-x");
    check("بين ناديين: النادي المعتمِد هو المستقبِل، والمُرسِل طرف", [x.form_type, x.id_club_from, x.id_club, JSON.parse(x.snapshot).toClub], ["loan", A, B, "نادي ب"]);
    const minor = await syncFlowForms("fl-minor");
    check("تسجيل عضوٍ دون 18: موافقة ولي الأمر", [minor?.form_type, JSON.parse(minor.snapshot).player.person.first_name], ["guardian", "صغير"]);
    check("والراشد بلا استمارة", [await syncFlowForms("fl-adult"), forms("fl-adult").length], [null, 0]);
}

// ══ من يقرأ ══
title("من يقرأ");
{
    const READ = `query ($id: ID!) { eForm(id: $id) { id serial slots { key party signed } } }`;
    const readers = ["owner", "manager-a", "helper-a", "manager-b", "coach-a1", "helper-a1", "coach-b1"];
    for (const [who, name] of Object.entries(WHO)) {
        const answer = await as(who, READ, { id: "ef-x" });
        if (readers.includes(who)) check(`الإعارة بين ناديين: يقرؤها ${name}`, [answer.error, answer.data?.eForm?.id], [null, "ef-x"]);
        else check(`ولا يقرؤها ${name}`, [Boolean(answer.error), answer.data?.eForm ?? null], [true, null]);
    }
    const coachA2 = await as("coach-a2", `{ myEForms { id } }`, {});
    check("والفريق الشقيق لا يجدها في استماراته", (coachA2.data?.myEForms || []).map((row) => row.id).includes("ef-x"), false);
    const coachB1 = await as("coach-b1", `{ myEForms { id } }`, {});
    check("والفريق المستقبِل يجدها", coachB1.data.myEForms.map((row) => row.id), ["ef-x"]);
    const clubB = await as("manager-b", `{ myEForms { id } }`, {});
    check("والنادي المعتمِد كذلك", clubB.data.myEForms.map((row) => row.id), ["ef-x"]);
    const lost = await as("league-a", `{ myEForms { id } }`, {});
    check("ومن ليس نادياً ولا فريقاً يُرفض", Boolean(lost.error), true);
}

// ══ من يوقّع ══
const SIGN = "mutation ($id: ID!, $pin: String!) { signEForm(id: $id, pin: $pin) { id statusCode } }";
await door("signEForm: الاستقالة عند التقديم — الفريق وحده", SIGN, { id: "ef-rel", pin: PIN }, ["coach-a1"]);
await door("signEForm: الإعارة بين ناديين عند التقديم", SIGN, { id: "ef-x", pin: PIN }, ["coach-a1"]);
stage.x = "club_processing";
await door("signEForm: وحين يتّفق الناديان", SIGN, { id: "ef-x", pin: PIN }, ["coach-a1", "coach-b1", "manager-a"]);
stage.x = "approved";
await door("signEForm: وعند الاعتماد النهائي", SIGN, { id: "ef-x", pin: PIN }, ["coach-a1", "coach-b1", "manager-a", "manager-b"]);
stage.x = "submitted";

title("لماذا لا يوقّع");
{
    const reason = async (who, variables) => {
        const answer = await as(who, SIGN, variables);
        return [answer.error?.code, answer.writes];
    };
    check("حسابٌ في الفريق بلا تخويل", await reason("helper-a1", { id: "ef-rel", pin: PIN }), ["SIGN_NOT_GRANTED", []]);
    check("والنادي قبل الاعتماد النهائي", await reason("manager-a", { id: "ef-rel", pin: PIN }), ["EFORM_NOT_YET", []]);
    check("والسوبر أدمن لا جهة له يوقّع باسمها", await reason("owner", { id: "ef-rel", pin: PIN }), ["EFORM_NOT_PARTY", []]);
    const wrong = await as("coach-a1", SIGN, { id: "ef-rel", pin: "000000" });
    check("والرمز الخاطئ يُرفض ولا يُوقَّع", [wrong.error?.code, wrong.writes.some(([name]) => name === "DocumentSignature.create")], ["WRONG_PIN", false]);
    stage.rel = "rejected_initial";
    check("وطلبٌ أُعيد للتعديل يُوقَّع بعد إعادة إرساله", await reason("coach-a1", { id: "ef-rel", pin: PIN }), ["EFORM_RETURNED", []]);
    stage.rel = "cancelled";
    check("وطلبٌ ملغى لا تُوقَّع استمارته", await reason("coach-a1", { id: "ef-rel", pin: PIN }), ["EFORM_CLOSED", []]);
    stage.rel = "submitted";
}

// ══ الطريق كاملاً: انتقال داخلي ══
title("الانتقال الداخلي من التقديم إلى الاعتماد");
{
    server.load(seed());
    const form = await syncFlowForms("fl-in");
    const signed = await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    const row = server.row("EForm", form.id);
    const [signature] = signaturesOf(form.id);
    check("الفريق المُرسِل يوقّع، وتُجمَّد الاستمارة", [signed.error, Boolean(row.frozen_at), signed.data.signEForm.statusCode], [null, true, "partial"]);
    check("باسمه وصفته وختم فريقه، على نصّها", [signature.signer_name, signature.signer_title, signature.with_stamp, signature.id_team, signature.content_hash === E.formHash(row)],
        ["coach-a1", "رئيس الفريق", true, "a1", true]);
    check("ومرةً واحدة", (await ask("coach-a1", SIGN, { id: form.id, pin: PIN })).error?.code, "EFORM_ALREADY_SIGNED");
    check("والمستقبِل قبل قبول النادي", (await ask("coach-a2", SIGN, { id: form.id, pin: PIN })).error?.code, "EFORM_NOT_YET");

    server.row("RequestFlow", "fl-in").stage = "club_processing";
    await syncFlowForms("fl-in");
    await tick();
    check("القبول المبدئي يفتح خانة المستقبِل ويُشعره", notices().filter((id) => id === "a2").length, 1);
    const second = await ask("coach-a2", SIGN, { id: form.id, pin: PIN });
    check("فيوقّع بلا ختم: لم يُخوَّل به", [second.error, signaturesOf(form.id).find((s) => s.id_team === "a2")?.with_stamp], [null, false]);

    server.row("RequestFlow", "fl-in").stage = "approved";
    await syncFlowForms("fl-in");
    await tick();
    check("والاعتماد النهائي يفتح خانة النادي ويُشعره", notices().filter((id) => id === A).length, 1);
    const club = await ask("manager-a", SIGN, { id: form.id, pin: PIN });
    check("فيوقّع ويختم، وتكتمل", [club.error, club.data.signEForm.statusCode], [null, "complete"]);

    const view = await ask("coach-a1", `query ($id: ID!) { eForm(id: $id) { statusLabel slots { key signed valid signerTitle withStamp signatureImage stampImage } } }`, { id: form.id });
    const slots = view.data.eForm.slots;
    check("الخانات الثلاث موقّعة وصحيحة", slots.map((s) => [s.key, s.signed, s.valid]), [["team_from", true, true], ["team_to", true, true], ["club", true, true]]);
    check("وصفة النادي من تخويله", slots[2].signerTitle, "رئيس النادي");
    check("والصور data URL لأطرافها", [slots[0].signatureImage?.startsWith("data:image/png"), slots[0].stampImage?.startsWith("data:image/png"), slots[1].stampImage], [true, true, null]);
    check("وسجل التدقيق لكل توقيع", server.rows("SignatureAuditLog").filter((log) => log.action === "sign_eform").length, 3);
}

// ══ الإعادة للتعديل بعد التوقيع ══
title("بيانات الطلب بعد التوقيع");
{
    server.load(seed());
    const first = await syncFlowForms("fl-rel");
    server.row("PlayerRelease", "rel-a1").reason = "السفر";
    await syncFlowForms("fl-rel");
    check("قبل التوقيع تتبع اللقطة الطلب", [forms("fl-rel").length, JSON.parse(server.row("EForm", first.id).snapshot).reason], [1, "السفر"]);

    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    await tick();
    const before = server.rows("Notification").length;
    server.row("Club", A).logo = "new-logo.png";
    await syncFlowForms("fl-rel");
    check("ما لا يظهر فيها (الشعار) لا يمسّ الموقَّعة", [forms("fl-rel").length, server.row("EForm", first.id).status], [1, "active"]);

    server.row("PlayerRelease", "rel-a1").reason = "العمل";
    const next = await syncFlowForms("fl-rel");
    await tick();
    check("وتغيّرُ ما يظهر فيها يلغي الموقَّعة بسببٍ آلي", [server.row("EForm", first.id).status, server.row("EForm", first.id).cancel_reason],
        ["cancelled", E.CANCEL_REASONS.changed]);
    check("ويصدر إصدارٌ جديد بالرقم نفسه وبياناته، بانتظار التوقيع", [next.version, next.serial === first.serial, next.id_previous === first.id, JSON.parse(next.snapshot).reason, signaturesOf(next.id).length],
        [2, true, true, "العمل", 0]);
    const told = server.rows("Notification").slice(before).filter((row) => row.id_team === "a1").map((row) => row.body);
    check("ويُشعر من وقّع، بلا رقمٍ مدني", [told.some((body) => /تغيّرت بيانات الطلب بعد توقيعكم — صدر الإصدار 2/.test(body)), told.some((body) => body.includes("c-1"))], [true, false]);
    const old = await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    check("والملغاة لا تُوقَّع، ويُقال لماذا", [old.error?.code, old.error?.message], ["EFORM_CANCELLED", E.CANCEL_REASONS.changed]);
    const list = await ask("coach-a1", `query { requestEForms(id_flow: "fl-rel") { version status statusCode } }`, {});
    check("وتبقى في سجلّ الطلب، الأحدث أولاً", list.data.requestEForms.map((row) => [row.version, row.status]), [[2, "active"], [1, "cancelled"]]);

    server.row("Person", "player-a1").card_number = "c-9";
    const viaPrint = await ask("manager-a", `query ($id: ID!) { eForm(id: $id) { status } }`, { id: next.id });
    check("وفتح النسخة نفسها يعرض حالها الآن: الرقم المدني تغيّر", viaPrint.data.eForm.status, "active");
}
{
    server.load(seed());
    const first = await syncFlowForms("fl-rel");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    server.row("Person", "player-a1").card_number = "c-9";
    const viaPrint = await ask("manager-a", `query ($id: ID!) { eForm(id: $id) { status statusLabel } }`, { id: first.id });
    check("موقَّعةٌ تغيّر رقمها المدني: من يفتحها يجدها ملغاة", [viaPrint.data.eForm.status, viaPrint.data.eForm.statusLabel], ["cancelled", E.CANCEL_REASONS.changed]);
}

title("الإعادة للتعديل، والإغلاق، وإعادة الفتح");
{
    server.load(seed());
    const first = await syncFlowForms("fl-rel");
    await ask("coach-a1", SIGN, { id: first.id, pin: PIN });
    server.row("RequestFlow", "fl-rel").stage = "rejected_initial";
    await syncFlowForms("fl-rel");
    check("أُعيد الطلب للتعديل: الموقَّعة تُلغى بسببها", [server.row("EForm", first.id).status, server.row("EForm", first.id).cancel_reason], ["cancelled", E.CANCEL_REASONS.returned]);
    check("ولا يصدر غيرها قبل إعادة الإرسال", forms("fl-rel").length, 1);
    server.row("PlayerRelease", "rel-a1").reason = "العمل";
    server.row("RequestFlow", "fl-rel").stage = "submitted";
    const next = await syncFlowForms("fl-rel");
    check("وعند إعادة إرساله إصدارٌ جديد بالرقم نفسه وبياناته الجديدة", [next.version, next.serial === first.serial, JSON.parse(next.snapshot).reason], [2, true, "العمل"]);

    server.row("RequestFlow", "fl-rel").stage = "rejected_initial";
    await syncFlowForms("fl-rel");
    check("وغير الموقَّعة تبقى عند الإعادة ولا تُلغى", server.row("EForm", next.id).status, "active");

    server.row("RequestFlow", "fl-rel").stage = "cancelled";
    await syncFlowForms("fl-rel");
    check("أُلغي الطلب: الاستمارة تُلغى", [server.row("EForm", next.id).status, server.row("EForm", next.id).cancel_reason], ["cancelled", E.CANCEL_REASONS.cancelled]);
    check("ولا يصدر لملغى شيء", forms("fl-rel").length, 2);

    // «إعادة فتح» الملغى (feat/club-requests): المرحلة وحدها تكفي، أيّاً كان الحدث.
    server.row("RequestFlow", "fl-rel").stage = "club_processing";
    const reopened = await syncFlowForms("fl-rel");
    check("وإعادة فتحه تصدر إصداراً جديداً بالرقم نفسه", [reopened.version, reopened.status, reopened.serial === first.serial], [3, "active", true]);

    server.row("RequestFlow", "fl-rel").stage = "rejected_final";
    await syncFlowForms("fl-rel");
    check("والرفض النهائي يلغيها كذلك", [server.row("EForm", reopened.id).status, server.row("EForm", reopened.id).cancel_reason], ["cancelled", E.CANCEL_REASONS.rejected]);
}

title("الاعتماد النهائي يثبّتها");
{
    server.load(seed());
    const form = await syncFlowForms("fl-in");
    await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    server.row("RequestFlow", "fl-in").stage = "approved";
    await syncFlowForms("fl-in");
    server.row("Person", "player-a1").phone = "99999999";
    await syncFlowForms("fl-in");
    check("ما يتغيّر في بيانات الشخص بعد الاعتماد لا يمسّ مستنداً اعتُمد", [forms("fl-in").length, server.row("EForm", form.id).status], [1, "active"]);
    const atApproval = await syncFlowForms("fl-in", { moved: true });
    check("ولحظة الاعتماد نفسها تُقارَن: لا يوقّع النادي غير ما اعتمده", [server.row("EForm", form.id).status, atApproval.version, JSON.parse(atApproval.snapshot).player.person.phone], ["cancelled", 2, "99999999"]);
}

title("الطلبات المفتوحة قبل النشر، والمطالبة التلقائية");
{
    // طلبٌ مفتوح قبل النشر: لا استمارة له بعد.
    server.load({ ...seed(), EForm: [], RequestFlow: seed().RequestFlow.map((flow) => (flow.id === "fl-x" ? { ...flow, stage: "awaiting_payment" } : flow)) });
    const form = await syncFlowForms("fl-x", { moved: true });
    await tick();
    check("طلبٌ مفتوح بلا استمارة: تصدر عند أول انتقالٍ له", [form.form_type, form.version, forms("fl-x").length], ["loan", 1, 1]);
    check("وخانات ما مضى من مراحله مفتوحة", E.slotsOf(form).map((slot) => [slot.key, E.slotOpen(slot, "awaiting_payment")]),
        [["team_from", true], ["team_to", true], ["club_from", true], ["club", false]]);
    check("ويُشعَر أصحابها", notices().sort(), [A, "a1", "b1"].sort());
    server.load({ ...seed(), RequestFlow: seed().RequestFlow.map((flow) => (flow.id === "fl-x" ? { ...flow, stage: "approved" } : flow)), EForm: [] });
    check("والمنتهي لا يصدر له شيء", [await syncFlowForms("fl-x", { moved: true }), forms("fl-x").length], [null, 0]);
}

title("الرقم المدني لا يخرج من الاستمارة");
{
    server.load(seed());
    const form = await syncFlowForms("fl-rel");
    await ask("coach-a1", SIGN, { id: form.id, pin: PIN });
    server.row("PlayerRelease", "rel-a1").reason = "تغيّر";
    await syncFlowForms("fl-rel");
    await tick();
    const texts = [
        ...server.rows("Notification").map((row) => row.body),
        ...server.rows("SignatureAuditLog").map((row) => row.detail),
        ...server.rows("ActionLog").map((row) => JSON.stringify(row)),
    ];
    check("لا في الإشعارات ولا في سجل التوقيع ولا في سجل العمليات", texts.filter((text) => String(text || "").includes("c-1")), []);
    const refused = await as("coach-a2", SIGN, { id: "ef-rel", pin: PIN });
    check("ولا في رسائل الخطأ", String(refused.error?.message || "").includes("c-1"), false);
}

// ══ التوقيع لا يوقف طلباً ══
title("بلا مفوَّض توقيع");
{
    server.load(seed());
    for (const grant of server.rows("SignatureGrant")) grant.can_sign = false;
    await syncFlowForms("fl-in");
    await tick();
    check("لا إشعار بلا جدوى", notices(), []);
    const blocked = await ask("coach-a1", `query { requestEForms(id_flow: "fl-in") { statusLabel canSign signBlocker } }`, {});
    check("والاستمارة بانتظار التوقيع وتقول لماذا", [blocked.data.requestEForms[0].statusLabel, blocked.data.requestEForms[0].canSign, /غير مخوّل/.test(blocked.data.requestEForms[0].signBlocker)],
        ["بانتظار توقيع: رئيس الفريق المُرسِل", false, true]);
    const { advanceFlow } = await import("../src/Helpers/requestFlowRunner.mjs");
    const moved = await advanceFlow({ flow: await server.models.RequestFlow.findByPk("fl-in"), to: "club_processing", by: "club" });
    check("والطلب يمضي على طريقه كما هو", [moved.ok, server.row("RequestFlow", "fl-in").stage], [true, "club_processing"]);
}

// ══ الربط بالطريق ══
title("الربط بمسار الطلب");
{
    server.load({ ...seed(), PlayerRelease: [...seed().PlayerRelease, { id: "rel-new", id_player: "pl-a2", id_team: "a2", id_club: A, reason: "ظروف", status: "waiting" }] });
    const flow = await openFlow({ request_type: "player_release", entity_type: "player_release", entity_id: "rel-new", id_club: A, id_team: "a2", actor: "team" });
    await tick();
    const [form] = forms(flow.id);
    check("فتح الطلب يولّد استمارته", [form?.form_type, form?.id_team_from, form?.status], ["resignation", "a2", "active"]);
}

// ══ قسم «الفرق» مُطفأ ══
title("قسم «الفرق» مُطفأ");
{
    server.load({ ...seed(), Club: seed().Club.map((club) => (club.id === A ? { ...club, disabled_modules: '["teams","members"]' } : club)) });
    const refused = await ask("coach-a1", SIGN, { id: "ef-rel", pin: PIN });
    check("لا توقيع في قسمٍ مُطفأ", [refused.error?.code, refused.writes], ["MODULE_DISABLED", []]);
}

fs.rmSync(process.env.SIGNATURES_DIR, { recursive: true, force: true });
done();
