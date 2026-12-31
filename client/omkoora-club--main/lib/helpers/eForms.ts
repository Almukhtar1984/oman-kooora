// الاستمارات الإلكترونية — تُختار الاستمارة واللاعب، فتمتلئ.
//
// كانت الاستمارة ملف Word يُنزَّل ويُملأ باليد: الاسم والرقم المدني والهاتف
// والفريق، في كل مرة. والعميل (اجتماع 2026-10-30): «فقط يختار بيانات اللاعب
// وينزل كامل الاستمارة… أربع استمارات: انتقال، إعارة، استقالة، ولي الأمر…
// تكون موجود فيها اللوغو والشعار». وقال إنه سيرسل نماذج موحّدة، فهذه نسخةٌ أولى
// على هيئة الخطاب الرسمي الذي عرضه (استمارة استقالة نادي الرستاق) — والنصوص
// في جدولٍ واحد هنا، فتعديلها حين تصل النماذج سطرٌ لا شاشة.
//
// والاستمارة المحفوظة الموقّعة (العميل، 2026-12-20): تُولَّد من طلب المسار ويحفظها الخادم
// لقطةً بأسماء EFormData، ويوقّع مفوَّض كل جهةٍ خانتها. والنص هنا قالبٌ مسمّى (v1)، منفصلٌ
// عن التوقيع: خانة التوقيع تُعرف بمفتاحها لا بنصّها — فتُستبدل النصوص حين تصل نماذج العميل
// الموحّدة قالباً جديداً، وتبقى الموقَّعة تُقرأ بقالبها.
//
// قرارات محضة: البيانات تدخل، والاستمارة — نصّاً وجداول ثم صفحة طباعة — تخرج.

import dayjs from "dayjs";

import { MEMBERSHIP_FORM_TEXT, MembershipFormText } from "./membershipFormText";

// membership: «استمارة طلب العضوية» (2026-12-29) — تُولَّد من طلب «تسجيل عضو جديد» وحده، فليست
// في FORM_TYPES (منشئ الاستمارات للاعبين). ونصّها في membershipFormText.ts.
export type EFormType = "transfer" | "loan" | "resignation" | "guardian" | "membership";

export type EFormPerson = {
    first_name?: string | null;
    second_name?: string | null;
    third_name?: string | null;
    tribe?: string | null;
    card_number?: string | null;
    phone?: string | null;
    date_birth?: string | null;
};

export type EFormData = {
    player?: { person?: EFormPerson | null; team?: { name?: string | null } | null } | null;
    club?: { name?: string | null; logo?: string | null } | null;
    team?: { name?: string | null; logo?: string | null } | null;
    // انتقال وإعارة
    toTeam?: string;
    toClub?: string;
    startDate?: string | null;
    endDate?: string | null;
    // استقالة
    reason?: string;
    // ولي الأمر
    guardianName?: string;
    guardianCard?: string;
    guardianPhone?: string;
    guardianRelation?: string;
    season?: string;
    // استمارة العضوية: ما تزيده على بيانات الشخص.
    member?: { gender?: string | null } | null;
    // تاريخ الاستمارة
    date?: string | null;
};

export const FORM_TYPES: { type: EFormType; label: string; hint: string }[] = [
    { type: "transfer", label: "استمارة انتقال", hint: "انتقال لاعب من فريقه إلى فريق آخر" },
    { type: "loan", label: "استمارة إعارة", hint: "إعارة لاعب لمدة محدّدة" },
    { type: "resignation", label: "استمارة استقالة", hint: "استقالة لاعب من عضوية فريقه" },
    { type: "guardian", label: "موافقة ولي الأمر", hint: "موافقة ولي أمر اللاعب القاصر" },
];

// ترتيب استمارات الطلب الواحد: استمارة العضوية أولاً ثم موافقة ولي الأمر (Helpers/eForms.mjs: FORM_ORDER).
export const FORM_ORDER: EFormType[] = ["membership", "guardian", "transfer", "loan", "resignation"];
export const byFormOrder = (a?: string | null, b?: string | null) =>
    FORM_ORDER.indexOf(a as EFormType) - FORM_ORDER.indexOf(b as EFormType);

export const fullName = (person?: EFormPerson | null) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .map((part) => String(part || "").trim()).filter(Boolean).join(" ");

// خانةٌ لا قيمة لها تبقى نقاطاً يُكتب عليها باليد — كما في الاستمارة الورقية.
const BLANK = "…………………………";
const or = (value?: string | null) => (String(value ?? "").trim() || BLANK);
const day = (value?: string | null) => (value && dayjs(value).isValid() ? dayjs(value).format("YYYY/MM/DD") : BLANK);

// خانة توقيع: باليد (اللاعب، ولي الأمر) أو إلكترونية بمفتاح خانتها في الخادم
// (Helpers/eForms.mjs: team_from، team_to، club_from، club).
export type EFormSlotKey = "hand" | "team_from" | "team_to" | "club_from" | "club";
export type EFormSlot = { key: EFormSlotKey; label: string };

export type EForm = {
    title: string;
    to: string;
    subject: string;
    paragraphs: string[];
    sections: { title: string; rows: [string, string][] }[];
    /** أسماء الخانات بترتيبها — كما كانت. */
    signatures: string[];
    slots: EFormSlot[];
};

const withSlots = (form: Omit<EForm, "signatures">): EForm => ({ ...form, signatures: form.slots.map((slot) => slot.label) });
const hand = (label: string): EFormSlot => ({ key: "hand", label });

const GENDERS: Record<string, string> = { male: "ذكر", female: "أنثى" };

/** «استمارة طلب العضوية» بنصٍّ من membershipFormText.ts. */
const buildMembership = (data: EFormData, text: MembershipFormText): EForm => {
    const person = data.player?.person;
    const club = or(data.club?.name);
    const team = or(data.team?.name || data.player?.team?.name);
    const { fields } = text;
    return withSlots({
        title: text.title,
        to: text.to(club),
        subject: text.subject,
        paragraphs: text.paragraphs({ club, team }),
        sections: [{
            title: text.section,
            rows: [
                [fields.first_name, or(person?.first_name)],
                [fields.second_name, or(person?.second_name)],
                [fields.third_name, or(person?.third_name)],
                [fields.tribe, or(person?.tribe)],
                [fields.card_number, or(person?.card_number)],
                [fields.date_birth, day(person?.date_birth)],
                [fields.gender, or(GENDERS[String(data.member?.gender || "")] || null)],
                [fields.phone, or(person?.phone)],
                [fields.team, team],
            ],
        }],
        slots: [hand(text.hand), { key: "team_from", label: text.team_from }, { key: "club", label: text.club }],
    });
};

/** الاستمارة نصّاً وجداول — بلا صفحة بعد. texts: نصوص القالب (v1 افتراضاً). */
export const buildEForm = (
    type: EFormType, data: EFormData, texts: { membership: MembershipFormText } = { membership: MEMBERSHIP_FORM_TEXT.v1 },
): EForm => {
    const person = data.player?.person;
    const name = or(fullName(person));
    const club = or(data.club?.name);
    const team = or(data.team?.name || data.player?.team?.name);

    const player: [string, string][] = [
        ["الاسم الرباعي مع القبيلة", name],
        ["الرقم المدني", or(person?.card_number)],
        ["تاريخ الميلاد", day(person?.date_birth)],
        ["رقم الهاتف", or(person?.phone)],
        ["الفريق الحالي", team],
    ];

    switch (type) {
        case "membership":
            return buildMembership(data, texts.membership);
        case "transfer":
            return withSlots({
                title: "استمارة انتقال لاعب",
                to: `إلى رئيس ${club} المحترم`,
                subject: "طلب انتقال لاعب",
                paragraphs: [
                    `يتقدّم ${team} بطلب انتقال اللاعب الموضّحة بياناته أدناه إلى ${or(data.toTeam)}`
                    + `${data.toClub ? ` التابع لـ${data.toClub}` : ""}، اعتباراً من ${day(data.startDate)}.`,
                    "ونقرّ بأن البيانات الواردة صحيحة، وأن الطلب لا يُعتمد إلا بموافقة النادي وسداد رسومه.",
                ],
                sections: [
                    { title: "أولاً: بيانات اللاعب", rows: player },
                    {
                        title: "ثانياً: بيانات الانتقال",
                        rows: [
                            ["من فريق", team],
                            ["إلى فريق", or(data.toTeam)],
                            ["النادي المستقبِل", or(data.toClub)],
                            ["تاريخ الانتقال", day(data.startDate)],
                        ],
                    },
                ],
                slots: [
                    hand("توقيع اللاعب"),
                    { key: "team_from", label: "رئيس الفريق المُرسِل" },
                    { key: "team_to", label: "رئيس الفريق المستقبِل" },
                    // وبين ناديين: النادي المُرسِل يعتمد أيضاً.
                    ...(data.toClub ? [{ key: "club_from" as const, label: "اعتماد النادي المُرسِل" }] : []),
                    { key: "club", label: "اعتماد النادي والختم" },
                ],
            });
        case "loan":
            return withSlots({
                title: "استمارة إعارة لاعب",
                to: `إلى رئيس ${club} المحترم`,
                subject: "طلب إعارة لاعب",
                paragraphs: [
                    `يتقدّم ${team} بطلب إعارة اللاعب الموضّحة بياناته أدناه إلى ${or(data.toTeam)}`
                    + `${data.toClub ? ` التابع لـ${data.toClub}` : ""}، للفترة من ${day(data.startDate)} إلى ${day(data.endDate)}،`
                    + " ويعود اللاعب إلى فريقه بانقضائها.",
                    "ونقرّ بأن البيانات الواردة صحيحة، وأن الطلب لا يُعتمد إلا بموافقة النادي وسداد رسومه.",
                ],
                sections: [
                    { title: "أولاً: بيانات اللاعب", rows: player },
                    {
                        title: "ثانياً: بيانات الإعارة",
                        rows: [
                            ["الفريق المُعير", team],
                            ["الفريق المستعير", or(data.toTeam)],
                            ["النادي المستعير", or(data.toClub)],
                            ["بداية الإعارة", day(data.startDate)],
                            ["نهاية الإعارة", day(data.endDate)],
                        ],
                    },
                ],
                slots: [
                    hand("توقيع اللاعب"),
                    { key: "team_from", label: "رئيس الفريق المُعير" },
                    { key: "team_to", label: "رئيس الفريق المستعير" },
                    ...(data.toClub ? [{ key: "club_from" as const, label: "اعتماد النادي المُعير" }] : []),
                    { key: "club", label: "اعتماد النادي والختم" },
                ],
            });
        case "resignation":
            return withSlots({
                title: "استمارة استقالة",
                to: `إلى رئيس ${team} المحترم`,
                subject: "طلب استقالة من عضوية الفريق",
                paragraphs: [
                    `أتقدّم إليكم بطلب استقالتي من عضوية ${team}، وذلك للأسباب الآتية: ${or(data.reason)}.`,
                    `وأقرّ بأن البيانات الواردة أدناه صحيحة، وأطلب النظر في استقالتي وفق اللوائح المنظّمة للعلاقة بين ${club} والفرق الأهلية.`,
                ],
                sections: [{ title: "أولاً: بيانات العضو", rows: player }],
                slots: [hand("توقيع العضو"), { key: "team_from", label: "رئيس الفريق" }, { key: "club", label: "اعتماد النادي والختم" }],
            });
        case "guardian":
        default:
            return withSlots({
                title: "موافقة ولي الأمر",
                to: `إلى رئيس ${club} المحترم`,
                subject: "إقرار وموافقة ولي أمر لاعب",
                paragraphs: [
                    `أنا الموقّع أدناه ${or(data.guardianName)}، ولي أمر اللاعب ${name}`
                    + ` (صلة القرابة: ${or(data.guardianRelation)})، أوافق على تسجيله ومشاركته في ${team}`
                    + ` التابع لـ${club} للموسم الرياضي ${or(data.season)}.`,
                    "وأتعهّد بمتابعة التزامه بلوائح النادي والفريق، وأقرّ بصحّة البيانات الواردة أدناه.",
                ],
                sections: [
                    { title: "أولاً: بيانات اللاعب", rows: player },
                    {
                        title: "ثانياً: بيانات ولي الأمر",
                        rows: [
                            ["اسم ولي الأمر", or(data.guardianName)],
                            ["صلة القرابة", or(data.guardianRelation)],
                            ["الرقم المدني", or(data.guardianCard)],
                            ["رقم الهاتف", or(data.guardianPhone)],
                        ],
                    },
                ],
                slots: [hand("توقيع ولي الأمر"), { key: "team_from", label: "رئيس الفريق" }, { key: "club", label: "اعتماد النادي والختم" }],
            });
    }
};

const escapeHtml = (text: string) => String(text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ——— الاستمارة المحفوظة الموقّعة ———

/** توقيع خانةٍ كما يعيده الخادم (EFormSlot). */
export type SignedSlot = {
    key: string;
    signed?: boolean | null;
    valid?: boolean | null;
    party?: string | null;
    signerName?: string | null;
    signerTitle?: string | null;
    signedAt?: string | null;
    withStamp?: boolean | null;
    signatureImage?: string | null;
    stampImage?: string | null;
    /** صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها (العميل، 2026-12-31). */
    signerInImage?: boolean | null;
};

export type SavedDoc = {
    serial?: string | null;
    version?: number | null;
    /** «ملغاة» أو «معاينة» فوق النص، أو لا شيء. */
    watermark?: string | null;
    slots?: SignedSlot[] | null;
};

// الصورة كلها base64 لا بادئتها وحدها: قيمةٌ تحمل علامة اقتباس لا تخرج من سمة src.
const isImageDataUrl = (value?: string | null) => /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/]+=*$/.test(String(value || ""));

/** هل يُطبع توقيع الخانة؟ موقّعة، وعلى نصّ الاستمارة، وصورتها وصلت. */
export const showsSlotSignature = (slot?: SignedSlot | null) =>
    Boolean(slot?.signed) && slot?.valid !== false && isImageDataUrl(slot?.signatureImage);

/** لون حال الاستمارة المحفوظة (statusCode من الخادم). */
export const EFORM_STATUS_COLORS: Record<string, string> = {
    complete: "teal", awaiting: "orange", partial: "blue", pending: "gray", returned: "yellow", closed: "gray", cancelled: "red",
};

/** اسم الحال القصير على الشارة؛ والنص الكامل (statusLabel) سطرٌ تحتها. */
export const EFORM_STATUS_BADGES: Record<string, string> = {
    complete: "مكتملة التوقيع", awaiting: "بانتظار التوقيع", partial: "موقّعة جزئياً", pending: "بانتظار التوقيع",
    returned: "أُعيد للتعديل", closed: "أُغلق الطلب", cancelled: "ملغاة",
};

/** ما يُكتب فوق نص الاستمارة المحفوظة: «ملغاة» وحدها — والناقصة تُطبع بخطوطها الفارغة. */
export const savedWatermark = (status?: string | null) => (status === "cancelled" ? "ملغاة" : null);

/**
 * القوالب بأسمائها: v1 هذا الملف. وقالبٌ لا يُعرف يُقرأ بـ v1 — أقرب ما يكون.
 * نصّ استمارة العضوية الجديد حين يصل: v2: (type, data) => buildEForm(type, data, { membership: MEMBERSHIP_FORM_TEXT.v2 })
 * (membershipFormText.ts يشرح الخطوات الثلاث).
 */
export const EFORM_TEMPLATES: Record<string, (type: EFormType, data: EFormData) => EForm> = {
    v1: (type, data) => buildEForm(type, data, { membership: MEMBERSHIP_FORM_TEXT.v1 }),
};

/** الاستمارة المحفوظة نصّاً بقالبها من لقطتها. */
export const buildSavedEForm = (template: string | null | undefined, type: EFormType, snapshot: string | null | undefined) => {
    let data: EFormData = {};
    try { data = JSON.parse(snapshot || "{}") || {}; } catch { data = {}; }
    return { form: (EFORM_TEMPLATES[template || "v1"] || EFORM_TEMPLATES.v1)(type, data), data };
};

/**
 * صفحة الاستمارة: خطابٌ رسمي على A4 — شعار النادي يميناً وشعار الفريق يساراً،
 * ثم الموضوع والنصّ والجداول وخانات التوقيع. والمحفوظة (doc) برقمها وتوقيعاتها.
 */
export const eFormHtml = (form: EForm, data: EFormData, logos: { club?: string | null; team?: string | null } = {}, doc: SavedDoc = {}) => {
    const logo = (src?: string | null, alt = "") =>
        src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">` : `<span class="logo-blank"></span>`;
    const signedOf = (key: string) => (doc.slots || []).find((slot) => slot.key === key) || null;
    const signBlock = (slot: EFormSlot) => {
        const signed = slot.key === "hand" ? null : signedOf(slot.key);
        if (signed && showsSlotSignature(signed)) {
            const stamp = signed.withStamp && isImageDataUrl(signed.stampImage)
                ? `<img class="stamp" src="${signed.stampImage}" alt="الختم">` : "";
            // صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها، وتبقى الجهة (2026-12-31).
            const names = !signed.signerInImage;
            return `
        <div class="sign signed">
            <div class="mark">${stamp}<img class="signature" src="${signed.signatureImage}" alt="التوقيع"></div>
            <span>${escapeHtml(slot.label)}</span>
            ${names && signed.signerName ? `<b>${escapeHtml(signed.signerName)}</b>` : ""}
            ${names && signed.signerTitle
                ? `<small>${escapeHtml(signed.signerTitle)}${signed.party ? ` — ${escapeHtml(signed.party)}` : ""}</small>`
                : !names && signed.party ? `<small>${escapeHtml(signed.party)}</small>` : ""}
            ${signed.signedAt ? `<small>${escapeHtml(String(signed.signedAt).slice(0, 10))}</small>` : ""}
        </div>`;
        }
        return `
        <div class="sign"><div class="line"></div><span>${escapeHtml(slot.label)}</span>${signed?.party ? `<small>${escapeHtml(signed.party)}</small>` : ""}</div>`;
    };
    const number = doc.serial
        ? `${escapeHtml(doc.serial)}${doc.version && doc.version > 1 ? ` — الإصدار ${doc.version}` : ""}`
        : "……………";
    const sections = form.sections.map((section) => `
        <h3>${escapeHtml(section.title)}</h3>
        <table>${section.rows.map(([label, value]) => `
            <tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`).join("")}
        </table>`).join("");
    const signatures = form.slots.map(signBlock).join("");

    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${escapeHtml(form.title)} — ${escapeHtml(fullName(data.player?.person) || "")}</title>
<style>
    @page { size: A4; margin: 14mm 16mm; }
    * { box-sizing: border-box; }
    body { font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; color: #111827; margin: 0 auto; padding: 24px; max-width: 820px; line-height: 1.9; font-size: 14px; }
    @media print { body { padding: 0; max-width: none; } }
    .head { display: grid; grid-template-columns: 90px 1fr 90px; align-items: center; gap: 12px; border-bottom: 2px solid #1d4ed8; padding-bottom: 10px; }
    .head img, .logo-blank { width: 80px; height: 80px; object-fit: contain; display: block; }
    .head .club { text-align: center; }
    .head .club strong { display: block; font-size: 20px; color: #1d4ed8; }
    .head .club span { font-size: 13px; color: #4b5563; }
    .meta { display: flex; justify-content: space-between; font-size: 12px; color: #4b5563; margin: 10px 0 18px; }
    .to { font-weight: 700; margin: 0; }
    .greet { margin: 0 0 8px; }
    h2 { text-align: center; font-size: 17px; margin: 14px 0; text-decoration: underline; text-underline-offset: 6px; }
    p { margin: 0 0 10px; text-align: justify; }
    h3 { font-size: 15px; margin: 18px 0 6px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d1d5db; padding: 6px 10px; text-align: right; vertical-align: top; }
    th { width: 34%; background: #f3f4f6; font-weight: 600; }
    .signs { display: grid; grid-template-columns: repeat(${Math.min(form.slots.length, 4)}, 1fr); gap: 18px; margin-top: 44px; }
    .sign { text-align: center; font-size: 12px; color: #374151; display: flex; flex-direction: column; align-items: center; gap: 2px; }
    .sign .line { border-bottom: 1px dotted #6b7280; height: 44px; margin-bottom: 6px; align-self: stretch; }
    .sign small { color: #6b7280; font-size: 11px; }
    .sign .mark { position: relative; height: 70px; width: 140px; display: flex; align-items: center; justify-content: center; }
    .sign .mark .signature { max-height: 60px; max-width: 140px; position: relative; z-index: 2; }
    .sign .mark .stamp { position: absolute; inset: 0; margin: auto; max-height: 70px; max-width: 90px; opacity: .75; z-index: 1; }
    .watermark { position: fixed; top: 40%; left: 0; right: 0; text-align: center; font-size: 64px; font-weight: 800; color: rgba(220, 38, 38, .14); transform: rotate(-18deg); pointer-events: none; }
</style>
</head>
<body>
<div class="head">
    ${logo(logos.club, data.club?.name || "")}
    <div class="club"><strong>${escapeHtml(data.club?.name || "النادي")}</strong><span>${escapeHtml(form.title)}</span></div>
    ${logo(logos.team, data.team?.name || "")}
</div>
${doc.watermark ? `<div class="watermark">${escapeHtml(doc.watermark)}</div>` : ""}
<div class="meta"><span>التاريخ: ${escapeHtml(day(data.date || dayjs().format("YYYY-MM-DD")))}</span><span>الرقم: ${number}</span></div>
<p class="to">${escapeHtml(form.to)}</p>
<p class="greet">السلام عليكم ورحمة الله وبركاته،،</p>
<h2>الموضوع: ${escapeHtml(form.subject)}</h2>
${form.paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("")}
${sections}
<div class="signs">${signatures}</div>
</body>
</html>`;
};
