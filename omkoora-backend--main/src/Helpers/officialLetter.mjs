// الخطاب الرسمي: بيانات الرسالة كما تُطبع على ورق النادي.
//
// العميل (2026-12-08): «الخطاب الرسمي يظهر فيه شعار النادي في الأعلى، وشعار
// الفريق حين يكون فريقٌ من فرق النادي طرفاً، واسم النادي والفريق، ورقم المعاملة
// وتاريخها، وبيانات المستلم، والموضوع والنص، وأسفل اليسار اسم المرسل، ثم التوقيع
// والختم المخزّنان — لا يُدرجان إلا بعد الرمز الصحيح».
//
// قرارات محضة: الصفوف تدخل، والخطاب يخرج. والصفحة نفسها تُرسم في الواجهة
// (lib/helpers/officialLetter.ts).

/**
 * رقم المعاملة إن كان للرسالة رقم. جلسةٌ أخرى تضيف هذا العمود
 * (2026-12-09_message_transactions.sql) واسمه لم يُثبَّت بعد، فيُقرأ أيّ الأسماء
 * وُجد — وحين يُثبَّت يُكتفى به.
 */
export const transactionRefOf = (message) => {
    const value = message?.reference_number ?? message?.transaction_number ?? message?.reference ?? message?.ref_number;
    const text = String(value ?? "").trim();
    return text || null;
};

/** اليوم بتوقيت مسقط YYYY-MM-DD — منتصف ليل UTC ليس منتصف ليل عُمان. */
export const muscatDay = (value) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Muscat", year: "numeric", month: "2-digit", day: "2-digit" })
        .format(date);
};

/** تاريخ الخطاب: تاريخ الإرسال إن وُجد، وإلا تاريخ الإنشاء. */
export const letterDateOf = (message) => muscatDay(message?.sent_at ?? message?.createdAt);

/** المستلم كما يُكتب في رأس الخطاب. */
export const recipientOf = ({ clubSender, teamSender, teamReceiver, clubReceiver, senderTeamClub } = {}) => {
    if (teamReceiver?.name) return { name: teamReceiver.name, line: `السادة/ ${teamReceiver.name} المحترمين` };
    if (clubReceiver?.name) return { name: clubReceiver.name, line: `السيد/ رئيس ${clubReceiver.name} المحترم` };
    if (clubSender?.name && !teamSender) {
        return { name: `جميع فرق ${clubSender.name}`, line: `السادة/ جميع فرق ${clubSender.name} المحترمين` };
    }
    if (teamSender && senderTeamClub?.name) {
        return { name: senderTeamClub.name, line: `السيد/ رئيس ${senderTeamClub.name} المحترم` };
    }
    return { name: null, line: null };
};

/**
 * الخطاب كاملاً.
 *
 * @param {object} input
 * @param {object} input.message         id, subject, content, createdAt (ورقم المعاملة إن وُجد)
 * @param {object} [input.clubSender]    {name, logo}
 * @param {object} [input.teamSender]
 * @param {object} [input.teamReceiver]
 * @param {object} [input.clubReceiver]
 * @param {object} [input.senderTeamClub] نادي الفريق المُرسِل
 * @param {object} [input.signature]     صفّ message_signatures
 * @param {boolean} [input.valid]        التوقيع على النصّ الحالي نفسه
 * @param {object} [input.images]        {signature, stamp} — data URL، لطرفٍ مخوَّل وحده
 * @param {string} [input.senderName]    اسم الحساب المرسل إن عُرف
 */
export const buildOfficialLetter = ({
    message, clubSender = null, teamSender = null, teamReceiver = null, clubReceiver = null, senderTeamClub = null,
    signature = null, valid = false, images = {}, senderName = null,
} = {}) => {
    // ورق النادي: شعاره يميناً، وشعار الفريق الطرف — المرسل أو المستقبِل — يساراً.
    const club = clubSender || senderTeamClub || clubReceiver || null;
    const team = teamSender || teamReceiver || null;
    const recipient = recipientOf({ clubSender, teamSender, teamReceiver, clubReceiver, senderTeamClub });
    const signed = Boolean(signature);
    const shown = signed && valid;

    return {
        id: message?.id ?? null,
        reference: transactionRefOf(message),
        date: letterDateOf(message),
        subject: message?.subject ?? "",
        bodyHtml: message?.content ?? "",
        clubName: club?.name ?? null,
        clubLogo: club?.logo ?? null,
        teamName: team?.name ?? null,
        teamLogo: team?.logo ?? null,
        senderParty: teamSender?.name || clubSender?.name || null,
        recipientName: recipient.name,
        recipientLine: recipient.line,
        // أسفل اليسار: من وقّع، وإلا الحساب المرسل.
        senderName: (signed ? signature.signer_name : null) || senderName || null,
        senderTitle: (signed ? signature.signer_title : null) || null,
        signed,
        signatureValid: shown,
        signedAt: signed ? (signature.createdAt ?? signature.signed_at ?? null) : null,
        withStamp: Boolean(signed && signature.with_stamp),
        // الصورتان لا تخرجان إلا مع توقيعٍ صحيح على النصّ الحالي.
        signatureImage: shown ? (images.signature || null) : null,
        stampImage: shown && signature.with_stamp ? (images.stamp || null) : null,
    };
};
