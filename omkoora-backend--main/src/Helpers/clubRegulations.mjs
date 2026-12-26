// اللوائح والأنظمة (العميل، 2026-12-24): مرجع النادي الموحّد للوائحه وأنظمته وتعليماته.
//
// «بفكرة الاستمارات نفسها»: النادي يضيف لائحةً (عنوان، وصف مختصر، ملف PDF)، يحفظها
// مسودةً أو ينشرها، فتظهر لكل فرقه تطّلع عليها وتحمّل ملفها. وحين يستبدل ملفها يزيد
// رقم إصدارها، وتبقى النسخة السابقة محفوظةً لناديه، وترى الفرق الأخيرة.
//
//   السوبر أدمن (1)   لوائح كل نادٍ: يقرأ ويكتب
//   النادي (2)        لوائح ناديه وحده: يقرأ كلها ويكتب
//   الفريق (3)        ما نشره ناديه وحده: يقرأ ويحمّل، ولا يكتب
//   غيرهم             لا شيء
//
// الملف PDF وحده: الامتداد أولاً، ثم أول الملف نفسه («%PDF-») — ملفٌّ آخر أُعيدت
// تسميته لا يصل إلى الفرق باسم لائحة.

import { promises as fs } from "fs";
import path from "path";

import { ApolloError } from "apollo-server-express";

import { Team } from "../Models/index.mjs";
import { callerClubId, callerTeamId } from "./clubScope.mjs";
import { CLUB, SUPER_ADMIN, TEAM, callerRole, forbid, sameId } from "./accessScope.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import { removeFile, resolvePrivateFilesDir, savePrivateUpload } from "./privateFiles.mjs";
import { fileExtension } from "./Upload.mjs";

export const REGULATION_DRAFT = "draft";
export const REGULATION_PUBLISHED = "published";
export const REGULATION_STATUSES = [REGULATION_DRAFT, REGULATION_PUBLISHED];

export const TITLE_MAX = 255;
export const DESCRIPTION_MAX = 2000;
const NOTICE_MAX = 255;

export const ONLY_PDF_CODE = "ONLY_PDF";
export const ONLY_PDF_MESSAGE = "ملف اللائحة يجب أن يكون PDF — حوّله إلى PDF ثم ارفعه";

const fail = (message, code) => { throw new ApolloError(message, code); };

// ───────────────────────── المحتوى ─────────────────────────

/** العنوان مقصوصاً — أو رفضٌ بالعربية حين يُترك فارغاً. */
export const cleanTitle = (title) => {
    const text = String(title ?? "").trim();
    if (!text) fail("اكتب عنوان اللائحة", "TITLE_REQUIRED");
    if (text.length > TITLE_MAX) fail(`عنوان اللائحة أطول من ${TITLE_MAX} حرفاً`, "TITLE_TOO_LONG");
    return text;
};

/** الوصف المختصر: اختياري، والفارغ لا شيء. */
export const cleanDescription = (description) => {
    const text = String(description ?? "").trim();
    if (text.length > DESCRIPTION_MAX) fail(`الوصف المختصر أطول من ${DESCRIPTION_MAX} حرف`, "DESCRIPTION_TOO_LONG");
    return text || null;
};

export const isPdfName = (filename) => fileExtension(filename) === "PDF";

/** «%PDF-» في أول الملف — والمواصفة تسمح ببضع بايتات قبله، فيُبحث في أول 1024. */
export const looksLikePdf = (head) => Buffer.from(head || []).subarray(0, 1024).includes("%PDF-");

const readHead = async (file) => {
    const handle = await fs.open(file, "r");
    try {
        const buffer = Buffer.alloc(1024);
        const { bytesRead } = await handle.read(buffer, 0, 1024, 0);
        return buffer.subarray(0, bytesRead);
    } finally {
        await handle.close();
    }
};

/**
 * يحفظ ملف اللائحة في المجلد الخاص ويعيد اسمه — PDF وحده.
 *
 * يُفحص الامتداد قبل أن يُكتب شيء، ثم محتوى ما كُتب: ما ليس PDF يُمحى ويُرفض.
 */
export const saveRegulationPdf = async (upload, { dir = resolvePrivateFilesDir() } = {}) => {
    const file = await upload;
    if (!file || typeof file.createReadStream !== "function") fail("أرفق ملف اللائحة (PDF)", "FILE_REQUIRED");
    if (!isPdfName(file.filename)) fail(ONLY_PDF_MESSAGE, ONLY_PDF_CODE);

    let name;
    try {
        name = await savePrivateUpload(file, { allowed: ["PDF"], dir });
    } catch (error) {
        if (error?.extensions?.code === "UNSUPPORTED_FILE_TYPE") fail(ONLY_PDF_MESSAGE, ONLY_PDF_CODE);
        throw error;
    }
    if (!looksLikePdf(await readHead(path.join(dir, name)))) {
        await removeFile(name, { privateDir: dir, publicDir: dir }).catch(() => {});
        fail("الملف المرفوع ليس PDF صالحاً — افتحه وتأكّد منه، ثم ارفعه من جديد", ONLY_PDF_CODE);
    }
    return name;
};

/** الحالة التي يطلبها النادي: «منشورة» أو «مسودة» وحدهما. */
export const cleanStatus = (status) => {
    if (!REGULATION_STATUSES.includes(status)) fail("الحالة إما «منشورة» أو «مسودة»", "INVALID_STATUS");
    return status;
};

// ───────────────────────── القراءة ─────────────────────────

/**
 * ما يقرؤه المستدعي: { idClub, publishedOnly }.
 *
 * النادي وفرقه لا يُسألون عن ناديهم: يُقرأ من حساباتهم. فإن سمّوا نادياً غيره رُفضوا،
 * ولم يُحوَّلوا بصمت إلى ناديهم. والسوبر أدمن يسمّي النادي.
 */
export const regulationsReader = async (context, idClub) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) {
        if (!idClub) forbid("اختر النادي", "CLUB_REQUIRED");
        return { idClub, publishedOnly: false };
    }
    if (role === CLUB) {
        const mine = await callerClubId(context);
        if (!mine) forbid("حسابك غير مرتبط بنادٍ");
        if (idClub && !sameId(idClub, mine)) forbid("هذه لوائح نادٍ آخر");
        return { idClub: mine, publishedOnly: false };
    }
    if (role === TEAM) {
        const idTeam = await callerTeamId(context);
        const team = idTeam ? await Team.findByPk(idTeam) : null;
        if (!team?.id_club) forbid("حسابك غير مرتبط بفريق");
        if (idClub && !sameId(idClub, team.id_club)) forbid("هذه لوائح نادٍ آخر");
        return { idClub: team.id_club, publishedOnly: true };
    }
    return forbid("اللوائح والأنظمة للنادي وفرقه");
};

/** الأحدث أولاً: آخر ما وصل الفرق، ثم آخر ما أُنشئ. */
export const newestFirst = (rows) => [...rows].sort((a, b) => {
    const at = (row) => new Date(row.published_at || row.createdAt || 0).getTime() || 0;
    return at(b) - at(a);
});

// ───────────────────────── الإشعار ─────────────────────────

/** ما يُقال لفرق النادي: نُشرت لائحة، أو وصلت نسخةٌ جديدة من لائحةٍ منشورة. */
export const regulationNotice = (kind, { title, version } = {}) => {
    const name = String(title ?? "").trim();
    const body = kind === "updated"
        ? `حدّث النادي «${name}» — الإصدار ${version}، في «اللوائح والأنظمة»`
        : `نشر النادي «${name}» — في «اللوائح والأنظمة»`;
    return body.length <= NOTICE_MAX ? body : `${body.slice(0, NOTICE_MAX - 1)}…`;
};

/** يُشعر كل فرق النادي — بعد الكتابة، ولا يُسقطها إن تعذّر. */
export const notifyClubTeams = async (idClub, body) => {
    if (!idClub || !body) return 0;
    const teams = await Team.findAll({ where: { id_club: idClub }, attributes: ["id"] });
    await Promise.all(teams.map((team) => CreateDirectNotification({ id_team: team.id, body })));
    return teams.length;
};
