// «الصورة فيها الاسم والصفة، لا تكتبهما تحتها» (العميل، 2026-12-31) — من الـresolver نفسه.
//
// العميل رفع صورة توقيعٍ فيها أصلاً اسم الرئيس وصفته، والمنصة تكتب تحتها اسم الحساب و«مدير
// النادي». القرار:
//   - خيارٌ على صورة التوقيع نفسها (signature_assets.name_in_image)، مطفأ افتراضياً، عند
//     الرفع وبعده من «إعدادات التوقيع»؛ لمدير التوقيع، ولصاحب التوقيع الشخصي على توقيعه؛
//   - يُقرأ من الصورة التي وُقّع بها المستند: تشغيله يصلح ما صدر قبله، ولا يمسّ signer_name
//     ولا content_hash؛ وما وُقّع بصورةٍ استُبدلت يبقى بخيارها؛
//   - الخطاب والشهادة والمحضر والاستمارة؛ والمستند بلا صورة توقيعٍ ظاهرة لا يحمله أبداً؛
//   - وصفة الموقّع في الخطاب صفة تخويله («الصفة في التوقيع») كالشهادة، لا صفة دوره.
//
//   node tests/test-signature-name-in-image.mjs

import { eFormWorld } from "./support/eFormWorld.mjs";

const W = await eFormWorld();
const { server, seed, ask, check, title, done, PIN, A, DB } = W;
// رقم المعاملة (message_counters) في الذاكرة — eFormWorld يعرف عدّاد الاستمارات وحده.
const formsQuery = DB.query;
let messageSerial = 0, lastInsert = null;
DB.query = async (sql, options) => {
    if (/INSERT INTO message_counters/.test(sql)) { messageSerial += 1; lastInsert = "message"; return []; }
    if (/INSERT INTO/.test(sql)) lastInsert = "other";
    if (/^SELECT LAST_INSERT_ID/.test(sql) && lastInsert === "message") return [{ serial: messageSerial }];
    return formsQuery(sql, options);
};
const { namesUnderSignature, nameInImageOf } = await import("../src/Helpers/signatureNameInImage.mjs");
const { resolvers: minutes } = await import("../src/Graphql/Resolvers/MeetingMinutes.mjs");
const { default: sharp } = await import("sharp");

const ENTITY_SIGNATURE = "asset-5";     // توقيع النادي أ (eFormWorld)
const TEAM_SIGNATURE = "asset-0";       // توقيع الفريق a1
const message = (id, extra = {}) => ({
    id, subject: "خطاب تجريبي", content: "<p>نص الخطاب</p>", id_club_sender: A, id_team_sender: null,
    id_team_receiver: "a1", id_user_sender: "u-manager-a", is_draft: false, reference: `MSG-2026-00000${id.slice(-1)}`,
    createdAt: new Date("2026-12-31T08:00:00Z"), ...extra,
});
const world = () => ({ ...seed(), Message: [message("msg-1"), message("msg-2")] });
const rows = (name) => server.rows(name);

const SETTINGS = "{ signature { id nameInImage } accounts { idUser personalSignature { id nameInImage } } }";
const SET = `mutation ($on: Boolean!, $idUser: ID) { setSignatureNameInImage(nameInImage: $on, idUser: $idUser) ${SETTINGS} }`;
const SIGN = "mutation ($id: ID!, $pin: String!) { signMessage(idMessage: $id, pin: $pin) { senderName senderTitle signerInImage } }";
const LETTER = "query ($id: ID!) { officialLetter(idMessage: $id) { signed signatureValid senderTitle signatureImage signerInImage } }";
const letter = async (id) => (await ask("manager-a", LETTER, { id })).data?.officialLetter;

title("قرار محض");
check("بلا صورة: الاسم والصفة دائماً", namesUnderSignature({ hasImage: false, nameInImage: true }), true);
check("صورةٌ بلا الخيار: يُكتبان", namesUnderSignature({ hasImage: true, nameInImage: false }), true);
check("صورةٌ فيها الاسم والصفة: لا يُكتبان", namesUnderSignature({ hasImage: true, nameInImage: true }), false);

title("الخطاب: الخيار مطفأ افتراضياً، والصفة صفة التخويل");
server.load(world());
{
    const settings = await ask("manager-a", `query { signatureSettings ${SETTINGS} }`);
    check("الإعدادات: الخيار مطفأ", [settings.error, settings.data?.signatureSettings?.signature?.nameInImage], [null, false]);
    const signed = await ask("manager-a", SIGN, { id: "msg-1", pin: PIN });
    const row = rows("MessageSignature")[0];
    check("الخطاب الموقّع بصفة التخويل «رئيس النادي» لا «مدير النادي»",
        [signed.error, row?.signer_title, signed.data?.signMessage?.senderTitle], [null, "رئيس النادي", "رئيس النادي"]);
    check("والاسم والصفة يُكتبان تحت التوقيع", signed.data?.signMessage?.signerInImage, false);
}

title("التوقيع عند الإرسال: الصفة نفسها");
server.load(world());
{
    const SEND = "mutation ($c: contentMessage!, $s: SignOnSend) { createMessage(content: $c, sign: $s) { id } }";
    const sent = await ask("manager-a", SEND, { c: { subject: "خطاب تجريبي", content: "<p>نص</p>", priority: "normal", id_team_receiver: "a1" }, s: { pin: PIN } });
    check("رسالةٌ أُرسلت موقّعة: صفة التخويل", [sent.error, rows("MessageSignature").map((row) => row.signer_title)], [null, ["رئيس النادي"]]);
}
server.load(world());
await ask("manager-a", SIGN, { id: "msg-1", pin: PIN });

title("تشغيل الخيار بعد التوقيع يصلح الخطاب الصادر");
{
    const before = { ...rows("MessageSignature")[0] };
    const turned = await ask("manager-a", SET, { on: true });
    check("يُحفظ على صورة التوقيع الحالية", [turned.error, turned.data?.setSignatureNameInImage?.signature?.nameInImage,
        server.row("SignatureAsset", ENTITY_SIGNATURE)?.name_in_image], [null, true, true]);
    const logged = rows("SignatureAuditLog").filter((row) => row.action === "asset_name_option");
    check("وسطرٌ جديد في سجل التدقيق", logged.length, 1);
    const seen = await letter("msg-1");
    check("الخطاب الصادر قبله: لا اسم ولا صفة تحت الصورة", [seen?.signatureValid, Boolean(seen?.signatureImage), seen?.signerInImage], [true, true, true]);
    const after = rows("MessageSignature")[0];
    check("ولا يُمسّ صفّ التوقيع: الاسم والصفة والبصمة",
        [after.signer_name, after.signer_title, after.content_hash], [before.signer_name, before.signer_title, before.content_hash]);
    check("وخطابٌ لم يُوقَّع بلا صورة: الاسم يُكتب", (await letter("msg-2"))?.signerInImage, false);
    server.row("Message", "msg-1").content = "<p>نصٌّ عُدّل بعد التوقيع</p>";
    check("وخطابٌ عُدّل بعد توقيعه لا صورة عليه: الاسم يُكتب", (await letter("msg-1"))?.signerInImage, false);
    server.row("Message", "msg-1").content = "<p>نص الخطاب</p>";
    const again = await ask("manager-a", SET, { on: true });
    check("وتكراره لا يكتب سطراً ثانياً", [again.error, rows("SignatureAuditLog").filter((row) => row.action === "asset_name_option").length], [null, 1]);
    const off = await ask("manager-a", SET, { on: false });
    check("وإطفاؤه يعيد الاسم والصفة", [off.error, (await letter("msg-1"))?.signerInImage], [null, false]);
}

title("من يغيّره");
server.load(world());
{
    const refused = await ask("helper-a", SET, { on: true });
    check("حسابٌ فرعي في النادي لا يغيّره", [refused.error?.code, server.row("SignatureAsset", ENTITY_SIGNATURE)?.name_in_image ?? false],
        ["SIGNATURE_MANAGE_FORBIDDEN", false]);
    const missing = await ask("manager-a", SET, { on: true, idUser: "u-helper-a" });
    check("وحسابٌ بلا توقيعٍ شخصي: يُطلب رفعه أولاً", missing.error?.code, "SIGNATURE_IMAGE_MISSING");
    const foreign = await ask("manager-a", SET, { on: true, idUser: "u-manager-b" });
    check("ولا حساب نادٍ آخر", foreign.error?.code, "SIGNATURE_ACCOUNT_NOT_IN_SCOPE");
    const team = await ask("coach-a1", SET, { on: true });
    check("والحساب الأساسي للفريق لا يدير صور فريقه (ليس رأس التوقيع)", team.error?.code, "SIGNATURE_MANAGE_FORBIDDEN");
}

title("صورةٌ استُبدلت: الخطاب بخيار صورته");
server.load(world());
{
    await ask("manager-a", SIGN, { id: "msg-1", pin: PIN });
    await ask("manager-a", SET, { on: true });
    const old = server.row("SignatureAsset", ENTITY_SIGNATURE);
    old.deletedAt = new Date();
    server.rows("SignatureAsset").push({ ...old, id: "asset-new", name_in_image: false, deletedAt: null, createdAt: new Date() });
    const settings = await ask("manager-a", `query { signatureSettings ${SETTINGS} }`);
    check("الصورة الجديدة مطفأة", settings.data?.signatureSettings?.signature, { id: "asset-new", nameInImage: false });
    check("والخطاب الموقّع بالقديمة بخيارها", (await letter("msg-1"))?.signerInImage, true);
}

title("الرفع: الخيار مع الصورة، وللتوقيع وحده");
server.load(world());
{
    const png = await sharp({ create: { width: 40, height: 20, channels: 4, background: "#123456" } }).png().toBuffer();
    const UPLOAD = "mutation ($kind: String!, $file: Upload!, $on: Boolean) { uploadSignatureAsset(kind: $kind, file: $file, nameInImage: $on) { signature { nameInImage } } }";
    const up = await ask("manager-a", UPLOAD, { kind: "signature", file: await server.upload("sig.png", png), on: true });
    const created = rows("SignatureAsset").filter((row) => String(row.id).startsWith("new-"));
    check("توقيعٌ رُفع بالخيار", [up.error, up.data?.uploadSignatureAsset?.signature?.nameInImage, created.map((row) => row.name_in_image)], [null, true, [true]]);
    await ask("manager-a", UPLOAD, { kind: "stamp", file: await server.upload("stamp.png", png), on: true });
    const stamp = rows("SignatureAsset").filter((row) => String(row.id).startsWith("new-") && row.kind === "stamp");
    check("والختم لا يحمله", stamp.map((row) => row.name_in_image), [false]);
    await ask("manager-a", UPLOAD, { kind: "signature", file: await server.upload("sig2.png", png) });
    const latest = rows("SignatureAsset").filter((row) => String(row.id).startsWith("new-") && row.kind === "signature" && !row.deletedAt);
    check("وصورةٌ جديدة بلا الخيار مطفأة", latest.map((row) => row.name_in_image), [false]);
}

title("الاستمارة: من صورة التوقيع التي وُقّعت بها");
server.load(world());
{
    const signed = await ask("coach-a1", "mutation ($id: ID!, $pin: String!) { signEForm(id: $id, pin: $pin) { id } }", { id: "ef-rel", pin: PIN });
    const SLOTS = 'query { requestEForms(id_flow: "fl-rel") { status slots { key signed signerTitle signerInImage } } }';
    const slotOf = async () => (await ask("coach-a1", SLOTS)).data?.requestEForms?.find((form) => form.status === "active")
        ?.slots?.find((slot) => slot.key === "team_from");
    check("وُقّعت بصفة التخويل، والخيار مطفأ", [signed.error, (await slotOf())?.signerTitle, (await slotOf())?.signerInImage], [null, "رئيس الفريق", false]);
    server.row("SignatureAsset", TEAM_SIGNATURE).name_in_image = true;
    check("وتشغيله على صورة الفريق يسري عليها", (await slotOf())?.signerInImage, true);
}

title("المحضر: الخانة من صورتها");
{
    const field = (signature) => minutes.MinutesSigner.signerInImage({ __signature: signature });
    check("توقيعٌ بصورةٍ فيها الاسم", await field({ id_signature_asset: TEAM_SIGNATURE }), true);
    check("وبصورة الختم لا يُحسب", await nameInImageOf("asset-1"), false);
    check("وبلا صورة، وبلا توقيع", [await field({ id_signature_asset: null }), await field(undefined)], [false, false]);
}

done();
