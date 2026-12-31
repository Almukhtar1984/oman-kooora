// التوقيع والختم والخطاب الرسمي (العميل، 2026-12-08).
//
// «استخدام التوقيع أو الختم يحتاج رمزاً من ستة أرقام… لا أحد يقرؤه… حماية من
// المحاولات الخاطئة… تسجيل كل استخدام… حماية الصور من التنزيل… والخطاب يظهر
// فيه الشعاران ورقم المعاملة وتاريخها والتوقيع والختم بعد الرمز الصحيح».
//
//   node tests/test-signatures.mjs

import fs from "fs";
import os from "os";
import path from "path";
import { Readable } from "stream";
import { fileURLToPath } from "url";
import Sequelize from "sequelize";

import {
    afterFailure, afterSuccess, hashPin, LOCK_STEPS_MS, lockState, MAX_FAILED, normalizePin, pinProblem, verifyPin,
    wrongPinMessage,
} from "../src/Helpers/signaturePin.mjs";
import {
    assetProblem, auditRow, canManageSignatures, contentHash, grantInScope, isDraftMessage, isSignatureValid,
    messageParty, normalizeGrant, personName, scopeOf, scopeWhere, signBlocker, signerTitle,
} from "../src/Helpers/signatureAccess.mjs";
import { buildOfficialLetter, muscatDay, recipientOf, transactionRefOf } from "../src/Helpers/officialLetter.mjs";
import { MODULE_MUTATIONS, SHARED_MODULE_MUTATIONS, modulesOfMutation } from "../src/Helpers/clubModules.mjs";
import { UPLOADS_DIR } from "../src/Helpers/Upload.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const here = path.dirname(fileURLToPath(import.meta.url));

// ---- الرمز --------------------------------------------------------------------

check("الأرقام العربية تُقرأ", normalizePin("٣٨٢ ٩١٧"), "382917");
check("والهندية", normalizePin("۳۸۲۹۱۷"), "382917");
check("رمز صالح", pinProblem("382917"), null);
check("وبالأرقام العربية", pinProblem("٣٨٢٩١٧"), null);
check("خمسة أرقام تُرفض", Boolean(pinProblem("38291")), true);
check("سبعة تُرفض", Boolean(pinProblem("3829170")), true);
check("حروف تُرفض", Boolean(pinProblem("38a917")), true);
check("فارغ يُرفض", Boolean(pinProblem("")), true);
check("رقم مكرّر يُرفض", Boolean(pinProblem("777777")), true);
check("تسلسل صاعد يُرفض", Boolean(pinProblem("123456")), true);
check("وتسلسل نازل", Boolean(pinProblem("987654")), true);
check("وتسلسل من الصفر", Boolean(pinProblem("012345")), true);

const hash = await hashPin("٣٨٢٩١٧");
check("التجزئة bcrypt لا الرمز", hash.startsWith("$2") && !hash.includes("382917"), true);
check("والتجزئة بملحٍ مختلف كل مرة", hash !== await hashPin("382917"), true);
check("الرمز الصحيح يُقبل", await verifyPin("382917", hash), true);
check("وبالأرقام العربية", await verifyPin("٣٨٢٩١٧", hash), true);
check("الخاطئ يُرفض", await verifyPin("382918", hash), false);
check("وبلا تجزئة يُرفض", await verifyPin("382917", null), false);
check("ورسالة الخطأ تقول ما بقي", wrongPinMessage(2).includes("2"), true);

// ---- القفل --------------------------------------------------------------------

const now = Date.parse("2026-12-08T10:00:00Z");
let record = { failed_count: 0, lock_count: 0, locked_until: null };
for (let i = 1; i < MAX_FAILED; i++) {
    record = afterFailure(record, now);
    check(`محاولة خاطئة ${i}: لا قفل، بقي ${MAX_FAILED - i}`, [record.locked, record.remaining], [false, MAX_FAILED - i]);
}
record = afterFailure(record, now);
check("الخامسة تقفل ربع ساعة", [record.locked, record.locked_until.getTime() - now], [true, LOCK_STEPS_MS[0]]);
check("والقفل قائم قبل انقضائه", lockState(record, now + 60_000).locked, true);
check("والرمز الصحيح لا يُجرَّب وهو مقفل", signBlocker({
    party: "sender", grant: { can_sign: true }, hasPin: true, locked: true, hasSignatureImage: true,
})?.code, "PIN_LOCKED");
const later = now + LOCK_STEPS_MS[0] + 1;
check("بعد انقضائه: خمس محاولات من جديد", lockState(record, later), { locked: false, until: null, remaining: MAX_FAILED });
for (let i = 0; i < MAX_FAILED; i++) record = afterFailure(record, later);
check("القفل الثاني ساعة", record.locked_until.getTime() - later, LOCK_STEPS_MS[1]);
const later2 = later + LOCK_STEPS_MS[1] + 1;
for (let i = 0; i < MAX_FAILED; i++) record = afterFailure(record, later2);
check("الثالث يوم", record.locked_until.getTime() - later2, LOCK_STEPS_MS[2]);
const later3 = later2 + LOCK_STEPS_MS[2] + 1;
for (let i = 0; i < MAX_FAILED; i++) record = afterFailure(record, later3);
check("وما بعده يبقى يوماً", record.locked_until.getTime() - later3, LOCK_STEPS_MS[2]);
check("الرمز الصحيح يصفّر العدّادات", afterSuccess(), { failed_count: 0, lock_count: 0, locked_until: null });
check("لا سجلّ = خمس محاولات", lockState(null, now), { locked: false, until: null, remaining: MAX_FAILED });

// ---- من يدير، ومن يوقّع، ومن يرى ---------------------------------------------------

check("مدير النادي يدير", canManageSignatures({ role: "2", clubManagementRole: "1" }), true);
check("مشرف النادي لا يدير", canManageSignatures({ role: "2", clubManagementRole: "2", permissions: "1,2" }), false);
check("ومشرفٌ يعدّل الصلاحيات يدير", canManageSignatures({ role: "2", clubManagementRole: "2", permissions: "1,2,3" }), true);
check("رئيس الفريق يدير", canManageSignatures({ role: "3", classification: "رئيس" }), true);
check("وحساب الفريق بالصلاحيات الكاملة", canManageSignatures({ role: "3", classification: "manager", permissions: "1,2,3,4" }), true);
check("وعضوٌ بلا صلاحيات لا يدير", canManageSignatures({ role: "3", classification: "عضو", permissions: "1" }), false);
check("والسوبر أدمن لا نطاق له هنا", canManageSignatures({ role: "1" }), false);

const club = scopeOf({ clubId: "C1" });
const team = scopeOf({ clubId: "C1", teamId: "T1" });
check("نطاق النادي", club, { kind: "club", id_club: "C1", id_team: null });
check("نطاق الفريق", team, { kind: "team", id_club: "C1", id_team: "T1" });
check("بلا نادٍ ولا فريق لا نطاق", scopeOf({}), null);
check("صور النادي لا تختلط بصور فرقه", scopeWhere(club), { id_club: "C1", id_team: null });
check("وصور الفريق بفريقه", scopeWhere(team), { id_team: "T1" });

const clubToAll = { id_club_sender: "C1", id_team_sender: null, id_team_receiver: null };
const clubToT2 = { id_club_sender: "C1", id_team_sender: null, id_team_receiver: "T2" };
const teamToClub = { id_club_sender: null, id_team_sender: "T1", id_team_receiver: null };
const teamToTeam = { id_club_sender: null, id_team_sender: "T1", id_team_receiver: "T2" };
const clubCaller = { clubId: "C1" };
const t1 = { clubId: "C1", teamId: "T1" };
const t2 = { clubId: "C1", teamId: "T2" };
const otherClub = { clubId: "C9" };
check("النادي مرسل رسالته", messageParty(clubToAll, clubCaller), "sender");
check("وفرقه مستقبِلة رسالته العامة", messageParty(clubToAll, t1), "receiver");
check("ورسالته لفريقٍ بعينه لفريقه وحده", [messageParty(clubToT2, t2), messageParty(clubToT2, t1)], ["receiver", null]);
check("الفريق مرسل رسالته", messageParty(teamToClub, t1), "sender");
check("وناديه مستقبِلها", messageParty(teamToClub, clubCaller, { senderTeamClub: "C1" }), "receiver");
check("ونادٍ آخر لا شأن له", messageParty(teamToClub, otherClub, { senderTeamClub: "C1" }), null);
check("فريق إلى فريق: المرسل والمستقبِل", [messageParty(teamToTeam, t1), messageParty(teamToTeam, t2)], ["sender", "receiver"]);
check("والنادي لا يرى رسالة فريقٍ إلى فريق", messageParty(teamToTeam, clubCaller, { senderTeamClub: "C1" }), null);
check("وبلا مستدعٍ لا طرف", messageParty(clubToAll, null), null);
check("المسودة تُعرف بـis_draft", [isDraftMessage({ is_draft: true }), isDraftMessage({ is_draft: false }), isDraftMessage({})], [true, false, false]);
check("ولا تُعرف بغيره", isDraftMessage({ status: "draft" }), false);
const clubDraft = { ...clubToAll, is_draft: true };
check("مسودة النادي لمُرسِلها", messageParty(clubDraft, clubCaller), "sender");
check("ولا تصل فرقه", messageParty(clubDraft, t1), null);
const teamDraft = { ...teamToClub, is_draft: true };
check("ومسودة الفريق لا تصل ناديه", messageParty(teamDraft, clubCaller, { senderTeamClub: "C1" }), null);

const ready = { party: "sender", grant: { can_sign: true, can_stamp: true }, hasPin: true, locked: false, hasSignatureImage: true, hasStampImage: true };
check("كل الشروط: يوقّع", signBlocker(ready), null);
check("ومع الختم", signBlocker({ ...ready, withStamp: true }), null);
check("المستقبِل لا يوقّع", signBlocker({ ...ready, party: "receiver" })?.code, "NOT_SENDER");
check("ولا من لا طرف له", signBlocker({ ...ready, party: null })?.code, "NOT_SENDER");
check("ولا رسالةٌ موقّعة مرتين", signBlocker({ ...ready, signed: true })?.code, "ALREADY_SIGNED");
check("ولا مسودةٌ أبداً", signBlocker({ ...ready, draft: true })?.code, "MESSAGE_DRAFT");
check("ولو بكل الشروط الأخرى", signBlocker({ ...ready, draft: true, withStamp: true })?.code, "MESSAGE_DRAFT");
check("ولا حسابٌ غير مخوّل", signBlocker({ ...ready, grant: null })?.code, "SIGN_NOT_GRANTED");
check("والختم بتخويله", signBlocker({ ...ready, withStamp: true, grant: { can_sign: true } })?.code, "STAMP_NOT_GRANTED");
check("ولا توقيع بلا صورة", signBlocker({ ...ready, hasSignatureImage: false })?.code, "NO_SIGNATURE_IMAGE");
check("ولا ختم بلا صورته", signBlocker({ ...ready, withStamp: true, hasStampImage: false })?.code, "NO_STAMP_IMAGE");
check("ولا بلا رمز", signBlocker({ ...ready, hasPin: false })?.code, "PIN_NOT_SET");

check("الختم يمرّ مع التوقيع", normalizeGrant({ canSign: false, canStamp: true }), { can_sign: false, can_stamp: false });
check("والتوقيع وحده جائز", normalizeGrant({ canSign: true, canStamp: false }), { can_sign: true, can_stamp: false });
check("تخويل الفريق لفريقه", [grantInScope({ id_team: "T1" }, team), grantInScope({ id_team: "T2" }, team)], [true, false]);
check("وتخويل النادي لا يعبر إلى فريق", [grantInScope({ id_club: "C1", id_team: null }, club), grantInScope({ id_club: "C1", id_team: "T1" }, club)], [true, false]);

const message = { subject: "طلب", content: "<p>نص الخطاب</p>" };
const signature = { content_hash: contentHash(message) };
check("التوقيع على النص نفسه صحيح", isSignatureValid(signature, message), true);
check("والنص المعدّل بعده لا يحمله", isSignatureValid(signature, { ...message, content: "<p>نص آخر</p>" }), false);
check("ولا الموضوع المعدّل", isSignatureValid(signature, { ...message, subject: "طلب آخر" }), false);

check("صورة PNG مقبولة", assetProblem({ kind: "signature", filename: "s.png", size: 1000 }), null);
check("وJPG", assetProblem({ kind: "stamp", filename: "s.JPG", size: 1000 }), null);
check("وPDF تُرفض", Boolean(assetProblem({ kind: "signature", filename: "s.pdf", size: 1000 })), true);
check("وSVG تُرفض", Boolean(assetProblem({ kind: "signature", filename: "s.svg", size: 1000 })), true);
check("والكبيرة تُرفض", Boolean(assetProblem({ kind: "signature", filename: "s.png", size: 3 * 1024 * 1024 })), true);
check("والختم لا يكون لحساب", Boolean(assetProblem({ kind: "stamp", filename: "s.png", size: 10, forUser: true })), true);
check("ونوعٌ غريب يُرفض", Boolean(assetProblem({ kind: "logo", filename: "s.png", size: 10 })), true);

const row = auditRow({ action: "sign", actor: "U1", scope: team, idMessage: "M1", withStamp: true, ip: "1.2.3.4", userAgent: "x".repeat(400) });
check("سطر السجل", [row.action, row.id_user, row.id_team, row.id_message, row.with_stamp, row.user_agent.length], ["sign", "U1", "T1", "M1", true, 255]);
check("لا رمز في سطر السجل", Object.keys(row).some((key) => /pin|password/i.test(key)), false);
let threw = false;
try { auditRow({ action: "read_pin" }); } catch { threw = true; }
check("وإجراءٌ غير معروف يُرفض", threw, true);

check("الاسم الرباعي", personName({ first_name: "سالم", second_name: "خالد", third_name: "", tribe: "العامري" }), "سالم خالد العامري");
check("صفة مدير النادي", signerTitle({ role: "2", clubManagementRole: "1" }), "مدير النادي");
check("وصفة الفريق بالعربية", [signerTitle({ role: "3", classification: "manager" }), signerTitle({ role: "3", classification: "رئيس" })], ["مدير الفريق", "رئيس الفريق"]);

// ---- الخطاب --------------------------------------------------------------------

check("التاريخ بتوقيت مسقط", muscatDay("2026-12-08T21:30:00Z"), "2026-12-09");
check("رقم المعاملة من reference", [transactionRefOf({ reference: "MSG-2026-000123" }), transactionRefOf({})], ["MSG-2026-000123", null]);
check("ولا تخمين بأسماء أخرى", transactionRefOf({ reference_number: "X-1", transaction_number: "X-2" }), null);

const ROSTAQ = { name: "نادي التجربة", logo: "club.png" };
const YOUTH = { name: "فريق الأمل", logo: "team.png" };
check("مستلم رسالة الفريق: رئيس ناديه", recipientOf({ teamSender: YOUTH, senderTeamClub: ROSTAQ }).line, "الفاضل/ رئيس نادي التجربة المحترم");
check("ومستلم رسالة النادي العامة: فرقه", recipientOf({ clubSender: ROSTAQ }).name, "جميع فرق نادي التجربة");
check("ومستلم الفريق المحدّد", recipientOf({ clubSender: ROSTAQ, teamReceiver: YOUTH }).name, "فريق الأمل");
// «في عُمان نسمّيه الفاضل… والمحترم بمسافة» (العميل، 2026-12-10).
check("المفرد «الفاضل/» و«المحترم» منفصلة", (({ to, courtesy }) => [to, courtesy])(recipientOf({ teamSender: YOUTH, senderTeamClub: ROSTAQ })),
    ["الفاضل/ رئيس نادي التجربة", "المحترم"]);
check("والجمع «الأفاضل/» و«المحترمين»", (({ to, courtesy }) => [to, courtesy])(recipientOf({ clubSender: ROSTAQ, teamReceiver: YOUTH })),
    ["الأفاضل/ فريق الأمل", "المحترمين"]);

const base = { id: "M1", subject: "طلب انضمام", content: "<p>نص</p>", createdAt: "2026-12-08T08:00:00Z", reference: "MSG-2026-000015" };
const unsigned = buildOfficialLetter({ message: base, teamSender: YOUTH, senderTeamClub: ROSTAQ });
check("ورق النادي وشعار الفريق", [unsigned.clubName, unsigned.clubLogo, unsigned.teamName, unsigned.teamLogo], ["نادي التجربة", "club.png", "فريق الأمل", "team.png"]);
check("رقم المعاملة وتاريخها", [unsigned.reference, unsigned.date], ["MSG-2026-000015", "2026-12-08"]);
check("غير الموقّع بلا صور", [unsigned.signed, unsigned.signatureImage, unsigned.stampImage], [false, null, null]);

const sigRow = { signer_name: "سالم العامري", signer_title: "رئيس الفريق", with_stamp: true, createdAt: "2026-12-08T09:00:00Z" };
const images = { signature: "data:image/png;base64,AAA", stamp: "data:image/png;base64,BBB" };
const signed = buildOfficialLetter({ message: base, teamSender: YOUTH, senderTeamClub: ROSTAQ, signature: sigRow, valid: true, images });
check("الموقّع: الصورتان واسم الموقّع", [signed.signatureValid, signed.signatureImage, signed.stampImage, signed.senderName], [true, images.signature, images.stamp, "سالم العامري"]);
const noStamp = buildOfficialLetter({ message: base, teamSender: YOUTH, signature: { ...sigRow, with_stamp: false }, valid: true, images });
check("بلا ختم: التوقيع وحده", [noStamp.signatureImage, noStamp.stampImage], [images.signature, null]);
const edited = buildOfficialLetter({ message: base, teamSender: YOUTH, signature: sigRow, valid: false, images });
check("المعدّل بعد التوقيع: لا صور", [edited.signed, edited.signatureValid, edited.signatureImage, edited.stampImage], [true, false, null, null]);
check("واسم المرسل حين لا توقيع", buildOfficialLetter({ message: base, clubSender: ROSTAQ, senderName: "خالد" }).senderName, "خالد");

// ---- الخزنة ---------------------------------------------------------------------

process.env.SIGNATURES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "sig-vault-"));
const vault = await import("../src/Helpers/signatureVault.mjs");
check("الخزنة خارج مجلد الرفع العام", vault.isInside(vault.resolveVaultDir(), UPLOADS_DIR), false);
check("والافتراضي كذلك", vault.isInside(vault.resolveVaultDir(""), UPLOADS_DIR), false);
let refused = false;
try { vault.resolveVaultDir(path.join(UPLOADS_DIR, "signatures")); } catch { refused = true; }
check("ومجلدٌ داخل /images يُرفض", refused, true);
check("أسماء الملفات: UUID.png وحده", [
    vault.isVaultFileName("0b6e7c43-6a8e-4a5d-9d38-0f0c4a2f7b11.png"),
    vault.isVaultFileName("../../.env"),
    vault.isVaultFileName("0b6e7c43-6a8e-4a5d-9d38-0f0c4a2f7b11.png/../x"),
], [true, false, false]);

const { default: sharp } = await import("sharp");
const png = await sharp({ create: { width: 300, height: 120, channels: 4, background: { r: 20, g: 40, b: 160, alpha: 0.8 } } }).png().toBuffer();
const fakeUpload = (buffer, filename) => Promise.resolve({ filename, createReadStream: () => Readable.from([buffer]) });

const stored = await vault.storeAsset(fakeUpload(png, "sig.png"), { kind: "signature" });
const storedPath = path.join(process.env.SIGNATURES_DIR, stored.file);
check("الصورة تُحفظ في الخزنة باسمٍ جديد", [vault.isVaultFileName(stored.file), fs.existsSync(storedPath)], [true, true]);
check("ولصاحب الخادم وحده (0600)", (fs.statSync(storedPath).mode & 0o777).toString(8), "600");
const full = await vault.assetDataUrl(stored.file);
check("الخطاب الموقّع يحمل الصورة data URL", full.startsWith("data:image/png;base64,"), true);
const preview = await vault.assetPreviewDataUrl(stored.file);
check("والمعاينة JPEG مصغّرة مخطّطة لا الصورة نفسها", [preview.startsWith("data:image/jpeg;base64,"), preview !== full], [true, true]);
const previewMeta = await sharp(Buffer.from(preview.split(",")[1], "base64")).metadata();
check("والمعاينة أصغر من 220 بكسل", previewMeta.width <= 220, true);

let rejected = null;
try { await vault.storeAsset(fakeUpload(Buffer.from("not an image at all"), "fake.png"), { kind: "signature" }); }
catch (error) { rejected = error.code; }
check("ملفٌ ليس صورة يُرفض وإن سُمّي png", rejected, "INVALID_SIGNATURE_IMAGE");
rejected = null;
try { await vault.storeAsset(fakeUpload(Buffer.alloc(3 * 1024 * 1024, 1), "big.png"), { kind: "signature" }); }
catch (error) { rejected = error.code; }
check("والكبير يُرفض قبل أن يُكتب", rejected, "ASSET_TOO_LARGE");
check("ولا تُقرأ الخزنة باسمٍ مسرّب", await vault.assetDataUrl("../../package.json"), null);
fs.rmSync(process.env.SIGNATURES_DIR, { recursive: true, force: true });

// ---- المخطط والنماذج والترحيل -----------------------------------------------------

const backend = path.join(here, "..");
const schemaText = fs.readFileSync(path.join(backend, "src/Graphql/Schemas/Signature.mjs"), "utf8");
check("المخطط لا يعيد الرمز ولا تجزئته", /pin_hash|pinHash|\bpin\s*:\s*String/.test(schemaText.replace(/signMessage\([^)]*\)/, "")), false);
const rootsOf = (kind) => (schemaText.match(new RegExp(`extend type ${kind} \\{([\\s\\S]*?)\\n    \\}`))?.[1] || "")
    .split("\n").filter((line) => /^\s+\w+\s*[(:]/.test(line));
check("كل استعلامٍ وعمليةٍ للتوقيع يحتاج حساباً (@auth)",
    [...rootsOf("Query"), ...rootsOf("Mutation")].every((line) => line.includes("@auth(requires: user)")), true);
check("وعددها 2 + 6", [rootsOf("Query").length, rootsOf("Mutation").length], [2, 6]);
check("صورتا التوقيع والختم والمعاينة @pii", ["signatureImage:  String @pii", "stampImage:      String @pii", "preview:    String @pii"]
    .every((field) => schemaText.includes(field)), true);
// توقيع الرسالة في «المراسلات» وحدها؛ وإعدادات التوقيع تخدم شهادات الانتساب أيضاً
// (العميل، 2026-12-20)، فيكفيها «المراسلات» أو «الفرق».
check("توقيع الرسالة في قسم المراسلات", MODULE_MUTATIONS.messages.includes("signMessage"), true);
const SETTINGS_MUTATIONS = ["uploadSignatureAsset", "removeSignatureAsset", "setSignatureNameInImage", "setSignatureGrant", "setSignaturePin"];
check("وإعدادات التوقيع يكفيها «المراسلات» أو «الفرق»",
    SETTINGS_MUTATIONS.map((name) => modulesOfMutation(name)), SETTINGS_MUTATIONS.map(() => ["messages", "teams"]));
check("ولا تتبع قسماً واحداً", SETTINGS_MUTATIONS.some((name) => Object.values(MODULE_MUTATIONS).flat().includes(name)), false);
check("وتوقيع الشهادات للفرق وحدها (كصفحتها)", [SHARED_MODULE_MUTATIONS[0].names.includes("signTeamCertificates"), MODULE_MUTATIONS.teams.includes("signTeamCertificates")], [false, true]);

const appSource = fs.readFileSync(path.join(backend, "src/app.mjs"), "utf8");
check("/images لا يخدم الخزنة", /private_uploads|SIGNATURES_DIR/.test(appSource), false);

// النشر ينسخ الشيفرة بـrsync --delete: الخزنة الافتراضية داخل مجلد الخادم، فإن لم
// تُستثنَ مُحيت صور التوقيع والختم كلها مع كل نشر.
const deployScript = path.join(backend, "../deploy/new-server/omk-deploy.sh");
if (fs.existsSync(deployScript)) {
    const deploy = fs.readFileSync(deployScript, "utf8");
    const rsyncLine = deploy.split("\n").find((line) => line.includes("--exclude='uploads'")) || "";
    check("النشر لا يمحو الخزنة (rsync --delete)", rsyncLine.includes("--exclude='private_uploads'"), true);
    check("ولا ينسخها إلى أرشيف الرجوع", /--exclude=\.\/private_uploads/.test(deploy), true);
}

const sql = fs.readFileSync(path.join(backend, "deploy/sql/2026-12-09_signatures_stamps.sql"), "utf8");
check("الترحيل إضافي: لا حذف ولا تعديل صفوف", /\b(DROP|DELETE|UPDATE|TRUNCATE)\b/i.test(sql.replace(/--.*$/gm, "")), false);
check("ولا يمسّ جدول messages", /ALTER\s+TABLE\s+messages/i.test(sql), false);

const db = new Sequelize("mysql://u:p@127.0.0.1:1/x", { logging: false });
// أعمدةٌ أضافتها ترحيلاتٌ لاحقة: «الصفة في التوقيع» (2026-12-20_team_certificates.sql)، و«الصورة
// فيها الاسم والصفة» (2026-12-31_signature_name_in_image.sql).
const certificatesSql = ["2026-12-20_team_certificates.sql", "2026-12-31_signature_name_in_image.sql"]
    .map((file) => fs.readFileSync(path.join(backend, "deploy/sql", file), "utf8")).join("\n");
const addedTo = (table) => [...certificatesSql.matchAll(new RegExp(`ALTER TABLE ${table} ADD COLUMN (\\w+)`, "g"))].map((m) => m[1]);
const columnsOf = (table) => {
    const body = sql.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\(([\\s\\S]*?)\\) ENGINE`))?.[1] || "";
    return body.split("\n").map((line) => line.trim())
        .filter((line) => line && !line.startsWith("--") && !/^(PRIMARY|UNIQUE|KEY)\b/.test(line))
        .map((line) => line.split(/\s+/)[0]).concat(addedTo(table)).sort();
};
for (const [file, table] of [
    ["SignatureAsset", "signature_assets"], ["SignatureGrant", "signature_grants"], ["SignaturePin", "signature_pins"],
    ["MessageSignature", "message_signatures"], ["SignatureAuditLog", "signature_audit_logs"],
]) {
    const { default: define } = await import(`../src/Models/${file}.mjs`);
    const model = define(db, Sequelize);
    check(`النموذج ${file} يطابق جدول ${table}`, Object.keys(model.rawAttributes).sort(), columnsOf(table));
    check(`واسم جدوله ${table}`, model.getTableName(), table);
}
const { default: definePin } = await import("../src/Models/SignaturePin.mjs");
const PinModel = definePin(db, Sequelize);
check("التجزئة خارج الاستعلام العادي", PinModel._scope?.attributes?.exclude, ["pin_hash"]);
await db.close();

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
