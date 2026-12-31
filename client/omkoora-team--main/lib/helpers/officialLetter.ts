// الخطاب الرسمي — صفحة A4 على ورق النادي، للمعاينة والطباعة.
//
// العميل (2026-12-08): «الخطاب الرسمي يظهر فيه شعار النادي في الأعلى، وشعار
// الفريق حين يكون فريقٌ من فرق النادي طرفاً، واسم النادي والفريق، ورقم المعاملة
// وتاريخها، وبيانات المستلم، والموضوع والنص، وأسفل اليسار اسم المرسل، ثم التوقيع
// والختم المخزّنان بعد إدخال الرمز الصحيح»، و«زر طباعة بتنسيقٍ رسمي يحفظ
// الشعارين والتوقيع والختم ورقم المعاملة وتاريخها».
//
// البيانات من الخادم (officialLetter): صورتا التوقيع والختم لا تصلان إلا لرسالةٍ
// وُقّعت برمزها، فالخطاب غير الموقّع لا يحملهما أبداً.
//
// قرارات محضة إلا printHtmlDocument. الملف نفسه في لوحتَي النادي والفريق.

export type OfficialLetterData = {
    id?: string | null;
    reference?: string | null;
    date?: string | null;
    subject?: string | null;
    bodyHtml?: string | null;
    clubName?: string | null;
    clubLogo?: string | null;
    teamName?: string | null;
    teamLogo?: string | null;
    senderParty?: string | null;
    recipientName?: string | null;
    recipientLine?: string | null;
    /** «الفاضل/ رئيس …» و«المحترم» — بمسافةٍ بينهما (العميل، 2026-12-10). */
    recipientTo?: string | null;
    recipientCourtesy?: string | null;
    senderName?: string | null;
    senderTitle?: string | null;
    signed?: boolean | null;
    signatureValid?: boolean | null;
    signedAt?: string | null;
    withStamp?: boolean | null;
    signatureImage?: string | null;
    stampImage?: string | null;
    /** صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها (العميل، 2026-12-31). */
    signerInImage?: boolean | null;
    party?: string | null;
    canSign?: boolean | null;
    canStamp?: boolean | null;
    signBlocker?: string | null;
};

export type LetterOptions = {
    /** يحوّل اسم ملف الشعار إلى رابطه. */
    logoUrl?: (name: string) => string;
    /** صور المرفقات الممسوحة — كلٌّ في صفحةٍ بعد الخطاب. */
    attachments?: string[];
    /** حجم خط النص بالنقطة كما في Word: 14 أو 16 أو 18 (LETTER_FONT_SIZES). */
    fontSize?: number;
};

// حجم الخط (العميل، 2026-12-31: «إذا أمكن الخط يكون أكبر شوية، 16 أو 18»): بالنقطة كما في
// Word لا بالبكسل — 14px كان أصغر من 11pt. الافتراضي 16، ويُختار مع زر الطباعة ويتذكّره المتصفح.
export const LETTER_FONT_SIZES = [14, 16, 18] as const;
export const DEFAULT_LETTER_FONT_SIZE = 16;
const FONT_SIZE_KEY = "omk.letterFontSize";

/** حجمٌ من الثلاثة، وإلا الافتراضي. */
export const letterFontSize = (value?: unknown) => {
    const size = Number(value);
    return (LETTER_FONT_SIZES as readonly number[]).includes(size) ? size : DEFAULT_LETTER_FONT_SIZE;
};

/** الحجم المحفوظ في هذا المتصفح، وإلا الافتراضي. */
export const readLetterFontSize = () => {
    try {
        return letterFontSize(typeof window === "undefined" ? null : window.localStorage.getItem(FONT_SIZE_KEY));
    } catch {
        return DEFAULT_LETTER_FONT_SIZE;
    }
};

export const saveLetterFontSize = (value: unknown) => {
    const size = letterFontSize(value);
    try {
        if (typeof window !== "undefined") window.localStorage.setItem(FONT_SIZE_KEY, String(size));
    } catch {
        // متصفحٌ يمنع التخزين: يبقى الاختيار لهذه الصفحة وحدها.
    }
    return size;
};

const escapeHtml = (text: unknown) => String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// صورة التوقيع والختم: data URL لصورةٍ نقطية فقط — لا شيء غيرها يدخل الصفحة.
const isImageDataUrl = (value?: string | null) => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(value || ""));

const DANGEROUS = "script|style|iframe|frame|frameset|object|embed|link|meta|base|form|svg|math|template|noscript";

/**
 * نصّ الرسالة HTML كتبه طرفٌ آخر: يُنزع منه ما يُنفَّذ قبل أن يدخل الصفحة.
 * والصفحة نفسها في إطارٍ معزول بلا سكربتات — هذا حزامٌ فوق الحزام.
 */
export const sanitizeLetterHtml = (html?: string | null) => String(html || "")
    .replace(new RegExp(`<\\s*(${DANGEROUS})\\b[\\s\\S]*?(<\\s*\\/\\s*\\1\\s*>|$)`, "gi"), "")
    .replace(new RegExp(`<\\s*\\/?\\s*(${DANGEROUS}|input|button|textarea|select)\\b[^>]*>`, "gi"), "")
    .replace(/\s(on[a-z]+|srcdoc)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    // المحاذاة والتظليل من المحرّر تبقى؛ ما يجلب رابطاً من الخارج يُنزع.
    .replace(/\sstyle\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (attr) => (/url\s*\(|expression\s*\(|@import/i.test(attr) ? "" : attr))
    .replace(/\s(href|src|xlink:href|action|formaction|background)\s*=\s*(["']?)\s*(javascript|vbscript|data):[^"'\s>]*/gi, " $1=$2#");

/** 2026-12-08 ← 2026/12/08 كما يُكتب في الخطابات. */
export const letterDate = (value?: string | null) => {
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[1]}/${match[2]}/${match[3]}` : (value ? String(value) : "");
};

/** هل يُدرج التوقيع؟ موقّعة، وعلى نصّها الحالي، وصورة التوقيع وصلت. */
export const showsSignature = (letter: OfficialLetterData) =>
    Boolean(letter.signed && letter.signatureValid && isImageDataUrl(letter.signatureImage));

export const showsStamp = (letter: OfficialLetterData) =>
    showsSignature(letter) && Boolean(letter.withStamp) && isImageDataUrl(letter.stampImage);

/**
 * هل يُكتب الاسم والصفة تحت التوقيع؟ نعم، إلا صورة توقيعٍ ظاهرة فيها الاسم والصفة («الصورة فيها
 * الاسم والصفة» في إعدادات التوقيع — العميل، 2026-12-31). وبلا صورةٍ يُكتبان دائماً.
 */
export const showsSignerNames = (letter: OfficialLetterData) => !(showsSignature(letter) && Boolean(letter.signerInImage));

/** الخطاب صفحةً كاملة. */
export const officialLetterHtml = (letter: OfficialLetterData, options: LetterOptions = {}) => {
    const url = (name?: string | null) => (name ? (options.logoUrl ? options.logoUrl(name) : name) : "");
    const logo = (name?: string | null, alt = "") => {
        const src = url(name);
        return src ? `<img class="logo" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">` : `<span class="logo logo-blank"></span>`;
    };

    const meta = [
        letter.reference ? `<span>رقم المعاملة: <b><bdi>${escapeHtml(letter.reference)}</bdi></b></span>` : "",
        letter.date ? `<span>التاريخ: <b><bdi>${escapeHtml(letterDate(letter.date))}</bdi></b></span>` : "",
    ].filter(Boolean).join("");

    const signature = showsSignature(letter);
    const stamp = showsStamp(letter);
    const names = showsSignerNames(letter);
    const name = names ? (letter.senderName || letter.senderParty || "") : "";
    const title = names && letter.senderName ? letter.senderTitle : null;
    const attachments = (options.attachments || []).filter(Boolean);
    // كل الأحجام من حجم النص: الموضوع أكبر بنقطتين، واسم النادي بأربع، والصفة والتاريخ أصغر.
    const pt = letterFontSize(options.fontSize);

    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${escapeHtml(letter.subject || "خطاب رسمي")}${letter.reference ? ` — ${escapeHtml(letter.reference)}` : ""}</title>
<style>
    @page { size: A4; margin: 14mm 16mm 16mm; }
    * { box-sizing: border-box; }
    body { font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; color: #111827; background: #fff; margin: 0 auto; padding: 24px; max-width: 820px; line-height: 1.8; font-size: ${pt}pt; }
    @media print { body { padding: 0; max-width: none; } }
    .head { display: grid; grid-template-columns: 96px 1fr 96px; align-items: center; gap: 12px; padding-bottom: 10px; border-bottom: 3px double #1e3a8a; }
    .logo { width: 86px; height: 86px; object-fit: contain; display: block; }
    .names { text-align: center; }
    .names strong { display: block; font-size: ${pt + 4}pt; color: #1e3a8a; }
    .names span { display: block; font-size: ${pt}pt; color: #374151; margin-top: 2px; }
    .meta { display: flex; justify-content: space-between; gap: 16px; font-size: ${pt - 2}pt; color: #374151; margin: 10px 0 22px; min-height: 8px; }
    .meta b { color: #111827; font-weight: 700; }
    .to { font-weight: 700; margin: 0 0 4px; }
    /* «المحترم» بعد مسافةٍ من الاسم، كما في الخطابات العُمانية. */
    .to .courtesy { margin-inline-start: 3.5em; }
    .greet { margin: 0 0 12px; }
    .subject { text-align: center; font-size: ${pt + 2}pt; margin: 16px 0; break-after: avoid; page-break-after: avoid; }
    .subject span { border-bottom: 1.5px solid #111827; padding-bottom: 2px; }
    .body { text-align: justify; }
    .body p { margin: 0 0 10px; orphans: 3; widows: 3; }
    .body img { max-width: 100%; }
    .closing { margin-top: 18px; }
    /* الخاتمة والتوقيع كتلةٌ واحدة: خطابٌ طويل ينتقل إلى الصفحة الثانية ولا ينقسم توقيعه عنها. */
    .end { break-inside: avoid; page-break-inside: avoid; }
    /* أسفل اليسار: في الصفحة العربية نهاية السطر يسارها. */
    .sign-row { display: flex; justify-content: flex-end; margin-top: 26px; break-inside: avoid; page-break-inside: avoid; }
    /* من الأعلى: الختم، ثم التوقيع، ثم الاسم والصفة (العميل، 2026-12-10: «أول ختم،
       بعد التوقيع، بعد الاسم»). */
    .sign { width: 300px; text-align: center; }
    .sign .stamp { display: block; width: 120px; height: 120px; margin: 0 auto 2px; object-fit: contain; }
    .sign .signature { display: block; max-width: 210px; max-height: 84px; margin: 0 auto 4px; object-fit: contain; }
    .sign .name { font-weight: 700; }
    .sign .title { font-size: ${pt - 2}pt; color: #4b5563; }
    .sign .line { border-bottom: 1px dotted #6b7280; height: 58px; margin: 4px 28px 0; }
    .sign .hint { font-size: 9pt; color: #9ca3af; margin: 4px 0 6px; }
    .attachment { page-break-before: always; text-align: center; }
    .attachment img { max-width: 100%; max-height: 250mm; object-fit: contain; }
    .attachment .caption { font-size: 9pt; color: #868e96; margin-bottom: 6px; }
</style>
</head>
<body>
<div class="head">
    ${logo(letter.clubLogo, letter.clubName || "")}
    <div class="names">
        <strong>${escapeHtml(letter.clubName || "")}</strong>
        ${letter.teamName ? `<span>${escapeHtml(letter.teamName)}</span>` : ""}
    </div>
    ${logo(letter.teamLogo, letter.teamName || "")}
</div>
<div class="meta">${meta}</div>
${letter.recipientTo
    ? `<p class="to"><span>${escapeHtml(letter.recipientTo)}</span>${letter.recipientCourtesy ? `<span class="courtesy">${escapeHtml(letter.recipientCourtesy)}</span>` : ""}</p>`
    : letter.recipientLine ? `<p class="to">${escapeHtml(letter.recipientLine)}</p>` : ""}
<p class="greet">السلام عليكم ورحمة الله وبركاته، وبعد،،</p>
<h2 class="subject"><span>الموضوع: ${escapeHtml(letter.subject || "")}</span></h2>
<div class="body">${sanitizeLetterHtml(letter.bodyHtml)}</div>
<div class="end">
<p class="closing">وتفضّلوا بقبول فائق الاحترام والتقدير،،</p>
<div class="sign-row">
    <div class="sign">
        ${stamp ? `<img class="stamp" src="${letter.stampImage}" alt="الختم الرسمي">` : ""}
        ${signature
            ? `<img class="signature" src="${letter.signatureImage}" alt="التوقيع">`
            : `<div class="line"></div><div class="hint">التوقيع</div>`}
        ${name ? `<div class="name">${escapeHtml(name)}</div>` : ""}
        ${title ? `<div class="title">${escapeHtml(title)}</div>` : ""}
    </div>
</div>
</div>
${attachments.map((src, i) => `
<div class="attachment">
    <div class="caption">مرفق ${i + 1} من ${attachments.length}</div>
    <img src="${escapeHtml(src)}" alt="مرفق ${i + 1}">
</div>`).join("")}
</body>
</html>`;
};

/** الإطار المعزول: لا سكربت يعمل فيه، ويُطبع من الصفحة الأم. */
export const LETTER_SANDBOX = "allow-same-origin allow-modals";

/**
 * يطبع الصفحة من إطارٍ مخفي معزول — لا نافذة منبثقة يمنعها المتصفح، ولا سكربت
 * من نصّ الرسالة يعمل. يعيد false حين لا متصفح.
 */
export function printHtmlDocument(html: string): boolean {
    if (typeof document === "undefined") return false;
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", LETTER_SANDBOX);
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:0;border:0;";
    const cleanup = () => frame.parentNode && frame.parentNode.removeChild(frame);
    frame.onload = () => {
        const win = frame.contentWindow;
        if (!win) return cleanup();
        win.addEventListener?.("afterprint", () => setTimeout(cleanup, 0));
        win.focus();
        win.print();
        // متصفحٌ لا يرسل afterprint لا يترك الإطار معلّقاً.
        setTimeout(cleanup, 60_000);
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
    return true;
}
