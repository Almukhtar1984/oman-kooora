// شهادة انتساب الفريق للنادي — قرارات محضة: لا قاعدة بيانات.
//
// العميل (2026-12-20): «بعد أن يدفع الفريق رسوم الانتساب ويعتمدها النادي، تظهر في صفحة
// الفريق شهادة انتساب… النموذج واحد لكل الأندية، يختلف فيه شعار النادي ورقم قرار
// الإشهار… وعليها توقيع رئيس النادي وختمه إلكترونياً».
//
// النص منقولٌ حرفياً من نموذج العميل، والمتغيّر فيه ما بين القوسين وحده. والترويسة
// اليسرى بالإنجليزية لا تُطبع إلا لنادٍ كتب اسمه بالإنجليزية.

import crypto from "crypto";

import { claimYearOf } from "./clubFees.mjs";
import { muscatDate } from "./omanTime.mjs";

export const DOC_TYPE = "team_certificate";

export const CERTIFICATE_PENDING = "pending";      // بانتظار التوقيع — لا يراها الفريق
export const CERTIFICATE_ISSUED = "issued";        // صادرة — يراها الفريق ويطبعها
export const CERTIFICATE_CANCELLED = "cancelled";  // ملغاة بسببٍ مكتوب — يبقى صفّها

/** ما يُعدّ شهادةً حيّة: واحدةٌ لكل فريق في كل سنة. والملغاة لا تُعدّ. */
export const LIVE_STATUSES = [CERTIFICATE_PENDING, CERTIFICATE_ISSUED];

export const STATUS_LABELS = {
    [CERTIFICATE_PENDING]: "بانتظار التوقيع",
    [CERTIFICATE_ISSUED]: "صادرة",
    [CERTIFICATE_CANCELLED]: "ملغاة",
};

const trim = (value) => String(value ?? "").trim();

const toAsciiDigits = (text) => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

// ——— المحافظة وسطرا الإدارة ———

/** المحافظات الإحدى عشرة بأسمائها الإنجليزية الرسمية. */
export const GOVERNORATES_EN = {
    "مسقط": "Muscat",
    "ظفار": "Dhofar",
    "مسندم": "Musandam",
    "البريمي": "Al Buraimi",
    "الداخلية": "Ad Dakhiliyah",
    "شمال الباطنة": "North Al Batinah",
    "جنوب الباطنة": "South Al Batinah",
    "شمال الشرقية": "North Ash Sharqiyah",
    "جنوب الشرقية": "South Ash Sharqiyah",
    "الظاهرة": "Ad Dhahirah",
    "الوسطى": "Al Wusta",
};

const bareGovernorate = (value) => trim(value).replace(/^محافظة\s+/, "").replace(/\s+/g, " ");

/**
 * محافظة النادي: ما في «المحافظة» (governorate) إن كان محافظةً معروفة، وإلا mohafada،
 * وإلا ما كُتب أيّاً كان.
 */
export const governorateOf = (club) => {
    const candidates = [club?.governorate, club?.mohafada].map(bareGovernorate).filter(Boolean);
    return candidates.find((name) => GOVERNORATES_EN[name]) || candidates[0] || null;
};

export const governorateEn = (name) => GOVERNORATES_EN[bareGovernorate(name)] || null;

const DIRECTORATE_AR = "إدارة الثقافة والرياضة والشباب";
const DIRECTORATE_EN = "Directorate of Culture, Sports and Youth";

/** «إدارة الثقافة والرياضة والشباب بمحافظة {المحافظة}» — المقترح حين لا يكتبه النادي. */
export const defaultDirectorateAr = (club) => {
    const gov = governorateOf(club);
    return gov ? `${DIRECTORATE_AR} بمحافظة ${gov}` : DIRECTORATE_AR;
};

/** سطر الإدارة العربي: ما كتبه النادي، وإلا المشتق من محافظته. */
export const directorateArOf = (club) => trim(club?.directorate_ar) || defaultDirectorateAr(club);

/** «Directorate of Culture, Sports and Youth – {Governorate} Governorate» */
export const directorateEnOf = (club) => {
    const en = governorateEn(governorateOf(club));
    return en ? `${DIRECTORATE_EN} – ${en} Governorate` : DIRECTORATE_EN;
};

// ——— قرار الإشهار ———

/** «218 / 2022م» — أو null حين ينقص الرقم أو السنة. */
export const decreeTextOf = (club) => {
    const number = toAsciiDigits(trim(club?.decree_number));
    const year = Number(club?.decree_year);
    if (!number || !Number.isInteger(year) || year <= 0) return null;
    return `${number} / ${year}م`;
};

export const DATA_MISSING_CODE = "CERTIFICATE_DATA_MISSING";
export const DATA_MISSING_MESSAGE = "أكمل بيانات الإشهار — رقم القرار الوزاري وسنته — من «بيانات الشهادة» قبل التوقيع";

/** لماذا لا تُوقَّع شهادات هذا النادي الآن، أو null. */
export const certificateDataProblem = (club) => {
    if (!club) return "النادي غير موجود";
    return decreeTextOf(club) ? null : DATA_MISSING_MESSAGE;
};

/**
 * بيانات الشهادة كما يحفظها النادي أو السوبر أدمن: { ok, values } أو { ok:false, message }.
 * الحقل الذي لا يُرسل لا يُمسّ، والفارغ يُمحى.
 */
export const normalizeCertificateInfo = (content = {}, { now = new Date() } = {}) => {
    const values = {};
    if ("decree_number" in content) {
        const number = toAsciiDigits(trim(content.decree_number)).replace(/\s*\/\s*/g, "/");
        if (number && !/^[0-9A-Za-z/-]{1,30}$/.test(number)) {
            return { ok: false, message: "رقم القرار أرقامٌ فقط، مثل 218" };
        }
        values.decree_number = number || null;
    }
    if ("decree_year" in content) {
        const raw = toAsciiDigits(trim(content.decree_year));
        const year = raw ? Number(raw) : null;
        const latest = new Date(now).getFullYear() + 1;
        if (raw && (!Number.isInteger(year) || year < 1970 || year > latest)) {
            return { ok: false, message: "سنة القرار غير صحيحة" };
        }
        values.decree_year = year;
    }
    if ("name_en" in content) {
        const name = trim(content.name_en).replace(/\s+/g, " ");
        if (/[؀-ۿ]/.test(name)) return { ok: false, message: "اكتب اسم النادي بالحروف الإنجليزية" };
        if (name.length > 255) return { ok: false, message: "الاسم بالإنجليزية طويلٌ جداً" };
        values.name_en = name || null;
    }
    if ("directorate_ar" in content) {
        const line = trim(content.directorate_ar).replace(/\s+/g, " ");
        if (line.length > 255) return { ok: false, message: "سطر الإدارة طويلٌ جداً" };
        values.directorate_ar = line || null;
    }
    return { ok: true, values };
};

// ——— صفة الموقّع ———

/** اسم النادي كما يُكتب بعد الصفة: «نادي دماء والطائيين» — ويُضاف «نادي» إن لم يبدأ بها. */
export const clubNameForTitle = (name) => {
    const club = trim(name);
    if (!club) return null;
    return /^(نادي|النادي)\s/.test(club) ? club.replace(/^النادي\s/, "نادي ") : `نادي ${club}`;
};

/**
 * الصفة كما تُطبع على الشهادة: «النادي» فيها اسم النادي — «رئيس النادي» ←
 * «رئيس نادي دماء والطائيين».
 */
export const certificateSignerTitle = (title, clubName) => {
    const value = trim(title);
    if (!value) return null;
    const club = clubNameForTitle(clubName);
    if (!club) return value;
    return value.replace(/(^|[\s(،,])النادي(?=$|[\s)،,.])/g, (match, before) => `${before}${club}`);
};

/** «الصفة في التوقيع» كما تُحفظ: نصٌّ حرّ حتى مئة حرف، والفارغ null. */
export const normalizeSignerTitle = (value) => {
    const title = trim(value).replace(/\s+/g, " ");
    return title ? title.slice(0, 100) : null;
};

export const SIGNER_TITLE_SUGGESTIONS = ["رئيس النادي", "نائب رئيس النادي", "أمين السر"];

// ——— النص ———

/** «شهادة انتساب {اسم الفريق}» */
export const certificateTitle = (teamName) => `شهادة انتساب ${trim(teamName)}`.trim();

/** النص بنصّ نموذج العميل، والمتغيّر ما بين القوسين وحده. */
export const certificateBody = ({ decreeText, clubName, year }) =>
    `استناداً إلى القرار الوزاري رقم ${decreeText || "…"} بإشهار ${trim(clubName)} واعتماد نظامه الأساسي، `
    + "وإلى اللائحة التنظيمية المنظمة للعمل بين النادي والفرق الرياضية التابعة للنادي، "
    + `وإيماءً للطلب المقدم من الفريق بطلب انتسابه للنادي لهذا العام ${year}م، `
    + `يسرنا إفادتكم باعتماد طلب انتساب الفريق لهذا العام ${year}م `
    + `بداية من تاريخ صدور هذا الإقرار ولغاية 31 ديسمبر ${year}م. `
    + "راجين من الله لكم دوام التوفيق والسداد";

/** AFF-2027-0001 — لكل نادٍ في كل سنة. */
export const certificateSerial = (year, number) => `AFF-${year}-${String(number).padStart(4, "0")}`;

// ——— اللقطة والتوقيع ———

/**
 * ما يُثبَّت في الشهادة ساعة توقيعها — ولا يتغيّر بعدها مهما عُدّلت بيانات النادي.
 * سطر الإدارة الإنجليزي لا يُثبَّت لنادٍ بلا اسمٍ إنجليزي: تُطبع ترويسته العربية وحدها.
 */
export const certificateSnapshot = ({ club, team, signerName, signerTitle, now = new Date() }) => {
    const nameEn = trim(club?.name_en) || null;
    return {
        club_name: trim(club?.name) || null,
        club_name_en: nameEn,
        club_logo: club?.logo || null,
        team_name: trim(team?.name) || null,
        decree_text: decreeTextOf(club),
        directorate_ar: directorateArOf(club),
        directorate_en: nameEn ? directorateEnOf(club) : null,
        signer_name: trim(signerName) || null,
        signer_title: certificateSignerTitle(signerTitle, club?.name),
        issued_at: now,
        issued_on: muscatDate(now),
    };
};

const SIGNED_FIELDS = [
    "id", "id_club", "id_team", "year", "serial", "club_name", "club_name_en", "club_logo", "team_name",
    "decree_text", "directorate_ar", "directorate_en", "signer_name", "signer_title", "issued_on",
];

/** بصمة ما وُقّع عليه: شهادةٌ عُدّل صفّها بعد التوقيع لا يظهر عليها التوقيع. */
export const certificateHash = (certificate) => crypto
    .createHash("sha256")
    .update(JSON.stringify(SIGNED_FIELDS.map((field) => {
        const value = certificate?.[field];
        if (value === null || value === undefined) return null;
        if (value instanceof Date) return value.toISOString().slice(0, 10);
        return String(value);
    })))
    .digest("hex");

// ——— من يرى ماذا ———

/** الفريق لا يرى إلا ما صدر: الصادرة، والملغاة بعد صدورها (ليعرف أنها أُلغيت). */
export const visibleToTeam = (certificate) => Boolean(certificate) && (
    certificate.status === CERTIFICATE_ISSUED
    || (certificate.status === CERTIFICATE_CANCELLED && Boolean(certificate.issued_at))
);

/**
 * من يقرأ هذه الشهادة: النادي صاحبها كلها، والفريق صاحبها ما صدر منها. وصورتا التوقيع
 * والختم لهما وحدهما (كما في الخطاب الرسمي).
 */
export const canReadCertificate = (certificate, { role, clubId, teamId } = {}) => {
    if (!certificate) return false;
    if (String(role) === "2") return Boolean(clubId) && String(clubId) === String(certificate.id_club);
    if (String(role) === "3") {
        return Boolean(teamId) && String(teamId) === String(certificate.id_team) && visibleToTeam(certificate);
    }
    return false;
};

/** لماذا لا تُلغى هذه الشهادة الآن، أو null. */
export const cancelProblem = (certificate, reason) => {
    if (!certificate) return { code: "CERTIFICATE_NOT_FOUND", message: "الشهادة غير موجودة" };
    if (certificate.status === CERTIFICATE_CANCELLED) {
        return { code: "CERTIFICATE_CANCELLED", message: "الشهادة ملغاة من قبل" };
    }
    if (!trim(reason)) return { code: "REASON_REQUIRED", message: "اكتب سبب الإلغاء — يصل إلى الفريق" };
    return null;
};

/** إشعار الفريق بصدور شهادته. */
export const issuedNotice = (year) => `صدرت شهادة انتساب فريقك لعام ${year} — اطبعها من الصفحة الرئيسية`;

/** إشعار الفريق بإلغاء شهادته الصادرة. */
export const cancelledNotice = (year, reason) =>
    `أُلغيت شهادة انتساب فريقك لعام ${year}${trim(reason) ? ` — السبب: ${trim(reason)}` : ""}`.slice(0, 255);

// ——— إصدار شهادةٍ لم تُنشأ أو أُلغيت ———
//
// الشهادة تُنشأ عند اعتماد الإيصال أو الاعتماد النهائي، ولا يتكرر أيٌّ منهما: فريقٌ اعتُمد
// إيصاله قبل وجود الشهادات، أو أُلغيت شهادته الخاطئة، يُصدر له النادي شهادته من هنا —
// بشرط أن يكون له ما يستحقها لتلك السنة، وألّا تكون له شهادةٌ حيّة فيها.

/**
 * ما يستحق شهادةً ولا شهادة حيّة له: { id_team, year, source, id_payment, id_flow, fee_waived }.
 *
 * @param {object[]} claims  مطالبات «انتساب فريق للنادي» المعتمدة: سنتها من عمودها، وإلا من بيانها.
 * @param {object[]} flows   انتسابٌ معتمد على المسار: { id, id_team, year, fee_waived, id_payment } (السنة محسوبة).
 * @param {object[]} live    شهادات الفرق: ما كان حيّاً منها (منتظرة أو صادرة) يُسقط ما يقابله.
 * @param {number|null} minYear  لا يُقترح ما قبلها (السنوات المنقضية).
 */
export const certificateCandidates = ({ claims = [], flows = [], live = [], minYear = null } = {}) => {
    const taken = new Set((live || [])
        .filter((row) => LIVE_STATUSES.includes(row.status))
        .map((row) => `${row.id_team}:${row.year}`));
    const found = new Map();
    const add = (entry) => {
        if (!entry.id_team || !Number.isInteger(entry.year)) return;
        if (minYear && entry.year < minYear) return;
        const key = `${entry.id_team}:${entry.year}`;
        if (taken.has(key) || found.has(key)) return;
        found.set(key, entry);
    };
    for (const claim of claims || []) {
        if (claim?.status !== "accepted") continue;
        add({ id_team: String(claim.id_team), year: claimYearOf(claim), source: "payment", id_payment: claim.id, id_flow: null, fee_waived: false });
    }
    for (const flow of flows || []) {
        add({ id_team: String(flow.id_team), year: flow.year, source: "road", id_payment: flow.id_payment || null, id_flow: flow.id, fee_waived: Boolean(flow.fee_waived) });
    }
    return [...found.values()].sort((a, b) => b.year - a.year || a.id_team.localeCompare(b.id_team));
};
