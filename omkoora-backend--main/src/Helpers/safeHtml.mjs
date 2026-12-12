// نصٌّ منسّق يكتبه مستخدم ويقرؤه غيره (محضر الاجتماع): يُعاد بناؤه من قائمة وسومٍ
// مسموحة قبل حفظه — لا يُنزع الخطر من النص، بل لا يُكتب إلا المعروف.
//
// المسموح ما يكتبه محرّر اللوحتين (tiptap): فقرات وعناوين وقوائم وتنسيق ومحاذاة
// وروابط http/https/mailto/tel. لا صور ولا نماذج ولا سكربت ولا خاصية سواها.

const ALLOWED = new Set([
    "p", "br", "hr", "h1", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s", "strike", "sub", "sup", "mark",
    "ul", "ol", "li", "blockquote", "code", "pre", "a",
]);
const VOID = new Set(["br", "hr"]);
// يُحذف الوسم ومحتواه معاً: محتواه ليس نصّاً يُقرأ.
const DROP_WITH_CONTENT = new Set([
    "script", "style", "iframe", "frame", "frameset", "object", "embed", "svg", "math", "template", "noscript",
    "head", "title", "textarea", "select", "xmp", "noembed", "noframes", "plaintext",
]);
const ALIGNABLE = new Set(["p", "h1", "h2", "h3", "h4"]);

/**
 * يقرأ الوسم الذي يبدأ عند `at`: { closing, tag, attrs, end } أو null إن لم يكن وسماً.
 * مسحٌ حرفاً حرفاً لا تعبيرٌ نمطي: نصٌّ خبيث طويل لا يوقف الخادم في التراجع.
 */
const readTag = (source, at) => {
    let i = at + 1;
    const closing = source[i] === "/";
    if (closing) i += 1;
    const start = i;
    while (i < source.length && /[a-zA-Z0-9-]/.test(source[i])) i += 1;
    const tag = source.slice(start, i).toLowerCase();
    if (!/^[a-z]/.test(tag)) return null;
    const attrsFrom = i;
    let quote = null;
    for (; i < source.length; i += 1) {
        const ch = source[i];
        if (quote) { if (ch === quote) quote = null; continue; }
        if (ch === '"' || ch === "'") { quote = ch; continue; }
        if (ch === "<") return null;
        if (ch === ">") return { closing, tag, attrs: source.slice(attrsFrom, i), end: i + 1 };
    }
    return null;
};
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const escapeText = (text) => text
    .replace(/&(?!(?:[a-zA-Z][a-zA-Z0-9]{1,31}|#\d{1,7}|#[xX][0-9a-fA-F]{1,6});)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
const escapeAttr = (text) => escapeText(text).replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const decodeEntities = (text) => String(text)
    .replace(/&#x([0-9a-f]{1,6});?/gi, (_, hex) => { try { return String.fromCodePoint(parseInt(hex, 16)); } catch { return ""; } })
    .replace(/&#(\d{1,7});?/g, (_, dec) => { try { return String.fromCodePoint(Number(dec)); } catch { return ""; } })
    .replace(/&nbsp;/gi, " ").replace(/&colon;/gi, ":").replace(/&tab;|&newline;/gi, "")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, "&");

/** رابطٌ يُقبل، أو null. يُفكّ ترميزه أولاً: «java&#115;cript:» ليست رابطاً. */
export const safeHref = (value) => {
    const url = decodeEntities(value ?? "").replace(/[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028-\u202e\ufeff]/g, "");
    return /^(https?:\/\/|mailto:|tel:)/i.test(url) ? url : null;
};

const attributesOf = (tag, source) => {
    const found = {};
    for (const match of source.matchAll(ATTR)) {
        const name = match[1].toLowerCase();
        if (!(name in found)) found[name] = match[2] ?? match[3] ?? match[4] ?? "";
    }
    if (tag === "a") {
        const href = safeHref(found.href);
        return href ? ` href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer"` : "";
    }
    if (ALIGNABLE.has(tag)) {
        const align = /(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:;|$)/i.exec(found.style || "");
        return align ? ` style="text-align: ${align[1].toLowerCase()}"` : "";
    }
    if (tag === "ol" && /^\d{1,4}$/.test(found.start || "")) return ` start="${found.start}"`;
    return "";
};

/** HTML لا يحمل إلا المسموح، ووسومه مغلقةٌ بترتيبها. */
export const sanitizeRichText = (html) => {
    const source = String(html ?? "").replace(/\u0000/g, "");
    // A-Z وحدها: toLowerCase يغيّر طول بعض الحروف فتختلف المواضع.
    const lower = source.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
    const open = [];
    let out = "";
    let i = 0;
    while (i < source.length) {
        const lt = source.indexOf("<", i);
        if (lt === -1) { out += escapeText(source.slice(i)); break; }
        out += escapeText(source.slice(i, lt));

        if (source.startsWith("<!--", lt)) {
            const end = source.indexOf("-->", lt + 4);
            i = end === -1 ? source.length : end + 3;
            continue;
        }
        const found = readTag(source, lt);
        if (!found) { out += "&lt;"; i = lt + 1; continue; }
        i = found.end;
        const { closing, tag } = found;

        if (DROP_WITH_CONTENT.has(tag)) {
            if (closing) continue;
            const end = lower.indexOf(`</${tag}`, i);
            const close = end === -1 ? -1 : source.indexOf(">", end);
            i = close === -1 ? source.length : close + 1;
            continue;
        }
        if (!ALLOWED.has(tag)) continue;
        if (VOID.has(tag)) { if (!closing) out += `<${tag}>`; continue; }
        if (closing) {
            const at = open.lastIndexOf(tag);
            if (at === -1) continue;
            while (open.length > at) out += `</${open.pop()}>`;
            continue;
        }
        out += `<${tag}${attributesOf(tag, found.attrs)}>`;
        open.push(tag);
    }
    while (open.length) out += `</${open.pop()}>`;
    return out;
};

/** النص وحده: للبحث، ولمعرفة أن المحرّر فارغ. */
export const richTextToPlain = (html) => decodeEntities(
    sanitizeRichText(html).replace(/<(?:br|hr|\/p|\/h[1-4]|\/li|\/blockquote|\/pre)[^>]*>/gi, " ").replace(/<[^>]+>/g, ""),
).replace(/\s+/g, " ").trim();
