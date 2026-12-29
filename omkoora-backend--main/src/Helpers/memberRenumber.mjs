// إعادة ترقيم أعضاء نادٍ من عضوٍ بعينه — دوالّ محضة يستعملها scripts/renumber-members.mjs.
//
// الحالة التي كُتب لها (نادٍ، 2026-12-29): دفتر النادي الورقي انتهى عند رقمٍ أعطاه بيده،
// والمنصة رقّمت بعده أعضاءً لا يعرف النادي أن لهم أرقاماً (ترحيل 2026-12-15)، ثم أعطت
// من اعتمدهم النادي على المسار أرقاماً بعدهم. فالمطلوب: من العضو الذي يبدأ منه دفتره، يأخذ
// كلٌّ رقمه في الدفتر بترتيب اعتماده النهائي، ويتبع العدّادُ الدفتر.
//
//   list:      من رقمه الحالي ≥ رقم العضو الأول — يأخذون start، start+1، … بترتيب الاعتماد.
//   displaced: من رقمه ≥ displaceFrom وليس في list (من رقّمته المنصة ولا يعرفه النادي)،
//              ويُخرَجون من تسلسل الدفتر: بلا رقم (hold) أو إلى نطاقٍ بعيد (range).
//   counter:   آخر رقمٍ في الدفتر بعد الترقيم — فالعضو التالي يأخذ ما يليه.

const NUMERIC = /^\d{1,9}$/;
export const MAX_NUMBER = 999999; // ستّ خانات (membershipNumber.MAX_NUMBER_DIGITS)

const numberOf = (row) => (NUMERIC.test(String(row?.membership_number ?? "").trim()) ? Number(String(row.membership_number).trim()) : null);
const time = (value) => (value instanceof Date ? value.getTime() : Date.parse(String(value ?? "").replace(" ", "T")));

/**
 * @param {object} input
 * @param {Array}  input.members   كل سجلّات النادي (والمحذوفة: الفهرس الفريد يشملها) — { id, membership_number, createdAt, deletedAt?, left_at? }
 * @param {Map}    input.approvals id العضو ← وقت اعتماده النهائي (أول حدث approved لطلب تسجيله)
 * @param {string} input.startId     العضو الذي يبدأ منه الدفتر
 * @param {number} input.startNumber رقمه في الدفتر
 * @param {number} [input.displaceFrom] أول رقمٍ يُخرَج من الدفتر (افتراضاً startNumber)
 * @param {"hold"|"range"} [input.mode]
 * @param {number} [input.rangeFirst] أول رقمٍ في النطاق البعيد (mode = range)
 * @param {number} input.counter    العدّاد الآن
 * @returns {{ ok: boolean, problems: string[], notes: string[], list: Array, displaced: Array, counter: { old:number, new:number } }}
 */
export const planRenumber = ({ members = [], approvals = new Map(), startId, startNumber, displaceFrom, mode = "hold", rangeFirst, counter = 0 }) => {
    const problems = [];
    const notes = [];
    const from = Number(displaceFrom ?? startNumber);
    const start = members.find((row) => row.id === startId);
    const startOld = numberOf(start);
    if (!start) problems.push("العضو الذي يبدأ منه الدفتر ليس من أعضاء النادي");
    else if (!startOld) problems.push("العضو الذي يبدأ منه الدفتر بلا رقم عضوية");
    if (!Number.isInteger(startNumber) || startNumber < 1 || startNumber > MAX_NUMBER) problems.push("رقم البداية غير صالح");
    if (!Number.isInteger(from) || from < 1) problems.push("أول رقمٍ يُخرَج غير صالح");
    if (from > startNumber) problems.push("أول رقمٍ يُخرَج بعد رقم البداية: أرقامٌ في الدفتر الجديد ستبقى لأصحابها القدامى");
    if (problems.length) return { ok: false, problems, notes, list: [], displaced: [], counter: { old: counter, new: counter } };

    const orderKey = (row) => {
        const approved = approvals.get(row.id);
        return Number.isFinite(time(approved)) ? time(approved) : time(row.createdAt);
    };
    const candidates = members.filter((row) => (numberOf(row) ?? -1) >= startOld)
        .sort((a, b) => orderKey(a) - orderKey(b) || numberOf(a) - numberOf(b) || String(a.id).localeCompare(String(b.id)));

    // من اعتُمد قبل العضو الأول ورقمه بعده: ترتيب الدفتر لا يقبله، فيُوقَف.
    const before = candidates.slice(0, candidates.findIndex((row) => row.id === startId));
    if (before.length) problems.push(`${before.length} عضواً رقمه بعد العضو الأول واعتُمد قبله — راجعهم قبل الترقيم`);
    const withoutApproval = candidates.filter((row) => !Number.isFinite(time(approvals.get(row.id)))).length;
    if (withoutApproval) notes.push(`${withoutApproval} عضواً بلا حدث اعتماد على المسار: رُتّبوا بتاريخ تسجيلهم`);

    const list = candidates.map((row, index) => ({
        id: row.id, old: String(row.membership_number).trim(), new: String(startNumber + index),
        deleted: Boolean(row.deletedAt), left: Boolean(row.left_at),
    }));
    const last = startNumber + list.length - 1;
    if (last > MAX_NUMBER) problems.push("الأرقام الجديدة تتجاوز ستّ خانات");

    const inList = new Set(list.map((item) => item.id));
    const out = members.filter((row) => !inList.has(row.id) && (numberOf(row) ?? -1) >= from)
        .sort((a, b) => numberOf(a) - numberOf(b) || String(a.id).localeCompare(String(b.id)));

    let displaced;
    if (mode === "range") {
        const first = Number(rangeFirst);
        if (!Number.isInteger(first) || first <= last) problems.push("النطاق البعيد يجب أن يبدأ بعد آخر رقمٍ في الدفتر الجديد");
        if (first + out.length - 1 > MAX_NUMBER) problems.push("النطاق البعيد يتجاوز ستّ خانات");
        displaced = out.map((row, index) => ({ id: row.id, old: String(row.membership_number).trim(), new: String(first + index), deleted: Boolean(row.deletedAt), left: Boolean(row.left_at) }));
    } else if (mode === "hold") {
        displaced = out.map((row) => ({ id: row.id, old: String(row.membership_number).trim(), new: null, deleted: Boolean(row.deletedAt), left: Boolean(row.left_at) }));
    } else {
        problems.push("طريقة الإخراج غير معروفة (hold أو range)");
        displaced = [];
    }

    // ما يبقى بلا تغيير لا يصطدم بالجديد: لا رقمٌ باقٍ داخل الدفتر الجديد ولا في النطاق البعيد.
    const moving = new Set([...list, ...displaced].map((item) => item.id));
    const staying = new Set(members.filter((row) => !moving.has(row.id) && numberOf(row) !== null).map((row) => numberOf(row)));
    const clash = [...list, ...displaced].filter((item) => item.new !== null && staying.has(Number(item.new)));
    if (clash.length) problems.push(`${clash.length} رقماً جديداً يحمله عضوٌ باقٍ — لا يُرقَّم`);

    const top = Math.max(0, ...[...staying].filter((n) => n < from));
    if (top > last) notes.push(`أعلى رقمٍ باقٍ قبل ${from} هو ${top}، بعد آخر رقمٍ في الدفتر الجديد`);
    return { ok: !problems.length, problems, notes, list, displaced, counter: { old: Number(counter) || 0, new: Math.max(last, top) } };
};
