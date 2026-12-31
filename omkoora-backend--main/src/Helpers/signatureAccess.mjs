// من يوقّع، ومن يرى التوقيع، ومن يدير صوره — قرارات محضة: لا قاعدة بيانات.
//
// العميل (2026-12-08): «إعدادات التوقيع والختم… لكل نادٍ وفريق… تحديد التوقيع
// والختم لكل حساب حسب الصلاحيات… ولا يُدرَج التوقيع والختم إلا بعد إدخال الرمز
// الصحيح». فالتوقيع لجهة الإرسال وحدها، ولحسابٍ خوّله مدير الحساب، وبصورٍ
// رُفعت، وبرمزٍ غير مقفل. وصورة التوقيع والختم لا تُعطى إلا لطرفَي رسالةٍ
// موقّعة — المرسل والمستقبِل — داخل خطابها.

import crypto from "crypto";

import { isMessageReceiver, isMessageSender } from "./messageTransactions.mjs";

export const ASSET_KINDS = ["signature", "stamp"];

// صور التوقيع والختم: PNG أو JPEG، وحجمٌ معقول لصورةٍ ممسوحة.
export const ASSET_TYPES = ["PNG", "JPG", "JPEG"];
export const ASSET_MAX_BYTES = 2 * 1024 * 1024;

const CLUB_ROLE = "2";
const TEAM_ROLE = "3";
const CLUB_ADMIN = "1";            // club_management.role: 1 مدير، 2 مشرف
const TEAM_HEAD = "رئيس";          // members.classification لرئيس الفريق
const EDIT_PERMISSIONS = "3";      // permissions.permissions: 3 = «تعديل» الصلاحيات

const csv = (value) => String(value || "").split(",").map((item) => item.trim()).filter(Boolean);

/**
 * يدير «إعدادات التوقيع والختم» (الصور وتخويل الحسابات) من يدير صلاحيات حسابه:
 * مدير النادي أو رئيس الفريق، أو حسابٌ خُوِّل «تعديل» الصلاحيات.
 */
export const canManageSignatures = ({ role, clubManagementRole, classification, permissions } = {}) => {
    const role_ = String(role || "");
    if (role_ === CLUB_ROLE) return String(clubManagementRole || "") === CLUB_ADMIN || csv(permissions).includes(EDIT_PERMISSIONS);
    if (role_ === TEAM_ROLE) return classification === TEAM_HEAD || csv(permissions).includes(EDIT_PERMISSIONS);
    return false;
};

/** الاسم الرباعي مع القبيلة. */
export const personName = (person) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .map((part) => String(part || "").trim()).filter(Boolean).join(" ") || null;

// صفات حسابات الفرق القديمة كُتبت بالإنجليزية؛ تظهر في الخطاب بالعربية.
const TITLES = { manager: "مدير الفريق", president: "رئيس الفريق", secretary: "أمين السر", treasurer: "أمين الصندوق" };

/** صفة الموقّع تحت اسمه في الخطاب. */
export const signerTitle = ({ role, clubManagementRole, classification } = {}) => {
    if (String(role) === CLUB_ROLE) return String(clubManagementRole || "") === CLUB_ADMIN ? "مدير النادي" : "إدارة النادي";
    if (String(role) === TEAM_ROLE) {
        const value = String(classification || "").trim();
        if (!value) return null;
        if (value === TEAM_HEAD) return "رئيس الفريق";
        if (TITLES[value.toLowerCase()]) return TITLES[value.toLowerCase()];
        return /[؀-ۿ]/.test(value) ? value : null;
    }
    return null;
};

/** تخويلٌ في نطاق المستدعي نفسه — حسابٌ انتقل إلى جهةٍ أخرى لا يحمل تخويل القديمة. */
export const grantInScope = (grant, scope) => {
    if (!grant || !scope) return false;
    if (scope.kind === "team") return same(grant.id_team, scope.id_team);
    return same(grant.id_club, scope.id_club) && !grant.id_team;
};

/** الختم يمرّ مع التوقيع: حسابٌ لا يوقّع لا يختم. */
export const normalizeGrant = ({ canSign, canStamp } = {}) => ({
    can_sign: Boolean(canSign),
    can_stamp: Boolean(canSign) && Boolean(canStamp),
});

/** مسودة (messages.is_draft): لا تصل أحداً، ولا تُوقَّع قبل أن تُرسَل. */
export const isDraftMessage = (message) => Boolean(message?.is_draft);

/** نطاق المستدعي: فريقه إن كان حساب فريق، وإلا ناديه. */
export const scopeOf = ({ clubId, teamId } = {}) => {
    if (teamId) return { kind: "team", id_club: clubId || null, id_team: teamId };
    if (clubId) return { kind: "club", id_club: clubId, id_team: null };
    return null;
};

/** شرط القاعدة لصفوف هذا النطاق (الصور والتخويل). */
export const scopeWhere = (scope) => scope?.kind === "team"
    ? { id_team: scope.id_team }
    : { id_club: scope?.id_club ?? null, id_team: null };

const same = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);

/**
 * طرف المستدعي في الرسالة: «sender» أو «receiver» أو null — بقواعد نظام
 * المراسلات نفسها (messageTransactions.mjs): المسودة لا مستقبِل لها.
 *
 * @param {object} message  id_club_sender, id_team_sender, id_team_receiver, id_club_receiver, is_draft
 * @param {object} caller   { clubId, teamId } — teamId لحساب الفريق وحده
 * @param {object} clubs    { senderTeamClub } — نادي الفريق المُرسِل
 */
export const messageParty = (message, caller, clubs = {}) => {
    if (!message || !caller) return null;
    const { clubId, teamId } = caller;
    const who = { kind: teamId ? "team" : clubId ? "club" : null, idClub: clubId || null, idTeam: teamId || null };
    if (!who.kind) return null;
    if (isMessageSender(message, who)) return "sender";
    if (isMessageReceiver(message, who, { senderTeamClub: clubs.senderTeamClub || null })) return "receiver";
    return null;
};

/**
 * بصمة نصّ الرسالة ساعة التوقيع. رسالةٌ عُدّلت بعد توقيعها لا تحمل التوقيع:
 * التوقيع على نصٍّ لم يره الموقّع تزوير.
 */
export const contentHash = (message) => crypto
    .createHash("sha256")
    .update(JSON.stringify([String(message?.subject ?? ""), String(message?.content ?? "")]))
    .digest("hex");

export const isSignatureValid = (signature, message) =>
    Boolean(signature?.content_hash) && signature.content_hash === contentHash(message);

/**
 * لماذا لا يوقّع هذا الحساب هذه الرسالة الآن، أو null.
 *
 * @returns {{code: string, message: string} | null}
 */
export const signBlocker = ({
    party, draft = false, signed, grant, withStamp = false, hasPin, locked, hasSignatureImage, hasStampImage,
} = {}) => {
    if (party !== "sender") return { code: "NOT_SENDER", message: "التوقيع والختم لجهة إرسال الرسالة وحدها" };
    // المسودة لم تصبح خطاباً بعد: تُرسَل أولاً، ثم تُوقَّع.
    if (draft) return { code: "MESSAGE_DRAFT", message: "المسودة لا تُوقَّع — أرسلها أولاً ثم وقّعها" };
    if (signed) return { code: "ALREADY_SIGNED", message: "الرسالة موقّعة من قبل" };
    if (!grant?.can_sign) {
        return { code: "SIGN_NOT_GRANTED", message: "حسابك غير مخوّل بالتوقيع — يخوّله مدير الحساب من «إعدادات التوقيع والختم»" };
    }
    if (withStamp && !grant?.can_stamp) {
        return { code: "STAMP_NOT_GRANTED", message: "حسابك غير مخوّل باستخدام الختم الرسمي" };
    }
    if (!hasSignatureImage) return { code: "NO_SIGNATURE_IMAGE", message: "لم تُرفع صورة التوقيع بعد — من «إعدادات التوقيع والختم»" };
    if (withStamp && !hasStampImage) return { code: "NO_STAMP_IMAGE", message: "لم تُرفع صورة الختم الرسمي بعد" };
    if (!hasPin) return { code: "PIN_NOT_SET", message: "عيّن رمز التوقيع أولاً — من «إعدادات التوقيع والختم»" };
    if (locked) return { code: "PIN_LOCKED", message: "رمز التوقيع مقفل مؤقتاً بعد محاولات خاطئة متكرّرة" };
    return null;
};

/** سبب رفض الصورة المرفوعة، أو null. */
export const assetProblem = ({ kind, filename, size, forUser } = {}) => {
    if (!ASSET_KINDS.includes(kind)) return "نوع الصورة غير معروف: توقيع أو ختم";
    if (kind === "stamp" && forUser) return "الختم الرسمي للجهة كلها، لا لحسابٍ بعينه";
    const ext = String(filename || "").split(".").pop().toUpperCase();
    if (!String(filename || "").includes(".") || !ASSET_TYPES.includes(ext)) return "الصورة PNG أو JPG فقط";
    if (Number(size) > ASSET_MAX_BYTES) return "حجم الصورة أكبر من 2 ميغابايت";
    return null;
};

const AUDIT_ACTIONS = [
    "sign", "sign_minutes", "sign_certificate", "sign_eform", "sign_failed", "pin_locked", "pin_set", "pin_changed", "pin_change_failed",
    "asset_uploaded", "asset_removed", "asset_name_option", "grant_changed",
];

/** سطر سجل الاستخدام كما يُحفظ — بلا رمزٍ ولا كلمة مرور أبداً. */
export const auditRow = ({
    action, actor, scope, idMessage = null, idTargetUser = null, withStamp = null, detail = null, ip = null, userAgent = null,
} = {}) => {
    if (!AUDIT_ACTIONS.includes(action)) throw new Error(`unknown signature audit action: ${action}`);
    return {
        action,
        id_user: actor || null,
        id_target_user: idTargetUser,
        id_message: idMessage,
        id_club: scope?.id_club || null,
        id_team: scope?.id_team || null,
        with_stamp: withStamp === null ? null : Boolean(withStamp),
        detail: detail ? String(detail).slice(0, 255) : null,
        ip: ip ? String(ip).slice(0, 64) : null,
        user_agent: userAgent ? String(userAgent).slice(0, 255) : null,
    };
};

export const AUDIT_LABELS = {
    sign: "توقيع رسالة",
    sign_minutes: "توقيع محضر اجتماع",
    sign_certificate: "توقيع شهادة انتساب",
    sign_eform: "توقيع استمارة طلب",
    sign_failed: "رمز خاطئ عند التوقيع",
    pin_locked: "قفل رمز التوقيع",
    pin_set: "تعيين رمز التوقيع",
    pin_changed: "تغيير رمز التوقيع",
    pin_change_failed: "محاولة خاطئة لتغيير الرمز",
    asset_uploaded: "رفع صورة",
    asset_removed: "حذف صورة",
    asset_name_option: "الاسم والصفة تحت التوقيع",
    grant_changed: "تعديل تخويل حساب",
};
