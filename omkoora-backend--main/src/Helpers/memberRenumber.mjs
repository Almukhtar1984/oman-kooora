// إعادة ترقيم أعضاء نادٍ من عضوٍ بعينه — دوالّ محضة يستعملها scripts/renumber-members.mjs.
//
// الحالة التي كُتب لها (نادٍ، 2026-12-29): دفتر النادي الورقي انتهى عند رقمٍ أعطاه بيده،
// والمنصة رقّمت بعده أعضاءً لا يعرف النادي أن لهم أرقاماً (ترحيل 2026-12-15)، ثم أعطت
// من اعتمدهم النادي على المسار أرقاماً بعدهم. فالمطلوب: من العضو الذي يبدأ منه دفتره، يأخذ
// كلٌّ رقمه في الدفتر بترتيب اعتماده النهائي، ويتبع العدّادُ الدفتر.
//
//   pins:      أعضاءٌ أرقامهم مثبّتة (إيصال النادي الورقي) — تسبق الترتيب التلقائي، ولا يحمل
//              رقمٌ واحد عضوين.
//   list:      المثبّتون، ثم من رقمه الحالي ≥ رقم العضو الأول — يأخذون start، start+1، … بترتيب
//              الاعتماد، متخطّين الأرقام المثبّتة.
//   displaced: من رقمه ≥ displaceFrom وليس في list (من رقّمته المنصة ولا يعرفه النادي)،
//              ويُخرَجون من تسلسل الدفتر: بلا رقم (hold) أو إلى نطاقٍ بعيد (range).
//   counter:   آخر رقمٍ في الدفتر بعد الترقيم — فالعضو التالي يأخذ ما يليه.

const NUMERIC = /^\d{1,9}$/;
export const MAX_NUMBER = 999999; // ستّ خانات (membershipNumber.MAX_NUMBER_DIGITS)

const numberOf = (row) => (NUMERIC.test(String(row?.membership_number ?? "").trim()) ? Number(String(row.membership_number).trim()) : null);
// من له رقم عضوية: المعتمد، ومن لا حالة له (سُجّل قبل الاعتماد) — membershipNumber.earnsNumber.
const earned = (row) => row?.status === null || row?.status === undefined || row?.status === "accepted";
const stamp = (value) => (Number.isFinite(time(value)) ? `${new Date(time(value)).toISOString().replace("T", " ").slice(0, 16)} UTC` : "—");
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
 * @param {Array}  [input.pins]    [{ id, number }] أرقامٌ مثبّتة تسبق الترتيب التلقائي
 * @param {Array}  [input.release] معرّفات من اعتمده النادي على المسار ويُقبل إخراجه من الدفتر صراحةً
 * @param {Array}  [input.admits]  [{ person, number }] من يُنشأ له سجلّ عضوية برقمه (people.id) —
 *                                 تحقّق القاعدة (لا سجلّ له، وفي فريقٍ من فرق النادي) في السكربت
 * @param {number} input.counter    العدّاد الآن
 * @returns {{ ok: boolean, problems: string[], notes: string[], list: Array, displaced: Array, counter: { old:number, new:number } }}
 */
export const planRenumber = ({ members = [], approvals = new Map(), startId, startNumber, displaceFrom, mode = "hold", rangeFirst, counter = 0, pins = [], release = [], admits = [] }) => {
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

    // الأرقام المثبّتة (إيصال النادي): عضوٌ واحد برقمٍ واحد، من أعضاء النادي.
    const byId = new Map(members.map((row) => [row.id, row]));
    const pinned = (pins || []).map((pin) => ({ id: String(pin.id), number: Number(pin.number) }));
    const pinnedIds = new Set();
    const pinnedNumbers = new Set();
    pinned.forEach((pin) => {
        if (!byId.has(pin.id)) problems.push(`المثبّت ${pin.id} ليس من أعضاء النادي`);
        else if (!earned(byId.get(pin.id))) problems.push(`المثبّت ${pin.id} لم يُعتمد بعد — رقمه يوم اعتماده`);
        if (!Number.isInteger(pin.number) || pin.number < 1 || pin.number > MAX_NUMBER) problems.push(`رقمٌ مثبّت غير صالح: ${pin.number}`);
        if (pinnedIds.has(pin.id)) problems.push(`العضو ${pin.id} مثبّتٌ مرتين`);
        if (pinnedNumbers.has(pin.number)) problems.push(`الرقم ${pin.number} مثبّتٌ لعضوين`);
        pinnedIds.add(pin.id);
        pinnedNumbers.add(pin.number);
    });
    // من يُنشأ سجلّه برقمه: رقمه كالرقم المثبّت، لا يحمله غيره.
    const admitted = (admits || []).map((admit) => ({ person: String(admit.person), number: Number(admit.number) }));
    const admittedPeople = new Set();
    admitted.forEach((admit) => {
        if (!Number.isInteger(admit.number) || admit.number < 1 || admit.number > MAX_NUMBER) problems.push(`رقمٌ غير صالح لمن يُنشأ سجلّه: ${admit.number}`);
        if (admittedPeople.has(admit.person)) problems.push(`الشخص ${admit.person} يُنشأ سجلّه مرتين`);
        if (pinnedNumbers.has(admit.number)) problems.push(`الرقم ${admit.number} مثبّتٌ لعضوين`);
        admittedPeople.add(admit.person);
        pinnedNumbers.add(admit.number);
    });
    if (problems.length) return { ok: false, problems, notes, list: [], displaced: [], counter: { old: counter, new: counter } };

    const orderKey = (row) => {
        const approved = approvals.get(row.id);
        return Number.isFinite(time(approved)) ? time(approved) : time(row.createdAt);
    };
    const candidates = members.filter((row) => (numberOf(row) ?? -1) >= startOld && !pinnedIds.has(row.id))
        .sort((a, b) => orderKey(a) - orderKey(b) || numberOf(a) - numberOf(b) || String(a.id).localeCompare(String(b.id)));

    // من اعتُمد قبل العضو الأول ورقمه بعده: ترتيب الدفتر لا يقبله، فيُوقَف — إلا أن يُثبَّت رقمه.
    const startKey = orderKey(start);
    const before = candidates.filter((row) => row.id !== startId && orderKey(row) < startKey);
    if (before.length) problems.push(`${before.length} عضواً رقمه بعد العضو الأول واعتُمد قبله — ثبّت أرقامهم أو راجعهم قبل الترقيم`);
    const withoutApproval = candidates.filter((row) => !Number.isFinite(time(approvals.get(row.id)))).length;
    if (withoutApproval) notes.push(`${withoutApproval} عضواً بلا حدث اعتماد على المسار: رُتّبوا بتاريخ تسجيلهم`);

    const entry = (row, number, how) => ({
        id: row.id, old: numberOf(row) === null ? null : String(row.membership_number).trim(), new: String(number), how,
        deleted: Boolean(row.deletedAt), left: Boolean(row.left_at),
    });
    // الترتيب التلقائي يتخطّى الأرقام المثبّتة.
    let next = startNumber;
    const auto = candidates.map((row) => {
        while (pinnedNumbers.has(next)) next += 1;
        return entry(row, next++, "order");
    });
    const created = admitted.map((admit) => ({
        id: `admit:${admit.person}`, person: admit.person, old: null, new: String(admit.number), how: "admitted", deleted: false, left: false,
    }));
    const list = [...pinned.map((pin) => entry(byId.get(pin.id), pin.number, "pinned")), ...created, ...auto]
        .sort((a, b) => Number(a.new) - Number(b.new));
    const last = Math.max(0, ...list.map((item) => Number(item.new)));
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

    // من اعتمده النادي على المسار لا يُخرَج بصمت: يُثبَّت رقمه، أو يُقبل إخراجه باسمه.
    const released = new Set((release || []).map(String));
    const approvedOut = displaced.filter((item) => Number.isFinite(time(approvals.get(item.id))));
    approvedOut.filter((item) => !released.has(item.id)).forEach((item) => {
        problems.push(`اعتمده النادي على المسار ويُخرَج من الدفتر: ${item.id} | رقمه ${item.old} | اعتُمد ${stamp(approvals.get(item.id))} — ثبّت رقمه بـ--pin=${item.id}:<رقم> أو اقبل إخراجه بـ--release=${item.id}`);
    });
    const approvedOutIds = new Set(approvedOut.map((item) => item.id));
    [...released].filter((id) => !approvedOutIds.has(id))
        .forEach((id) => notes.push(`--release=${id} لا أثر له: ليس ممن اعتمدهم النادي ويُخرَجون`));

    // ما يبقى بلا تغيير لا يصطدم بالجديد: لا رقمٌ باقٍ داخل الدفتر الجديد ولا في النطاق البعيد.
    const moving = new Set([...list, ...displaced].map((item) => item.id));
    const staying = new Map(members.filter((row) => !moving.has(row.id) && numberOf(row) !== null).map((row) => [numberOf(row), row.id]));
    [...list, ...displaced].filter((item) => item.new !== null && staying.has(Number(item.new))).forEach((item) => {
        problems.push(`الرقم ${item.new} يحمله عضوٌ باقٍ (${staying.get(Number(item.new))})${item.how === "pinned" || item.how === "admitted" ? ` — أخرجه بـ--displace-from=${item.new} أو اختر رقماً آخر` : ""}`);
    });

    const top = Math.max(0, ...[...staying.keys()].filter((n) => n < from));
    if (top > last) notes.push(`أعلى رقمٍ باقٍ قبل ${from} هو ${top}، بعد آخر رقمٍ في الدفتر الجديد`);
    return { ok: !problems.length, problems, notes, list, displaced, counter: { old: Number(counter) || 0, new: Math.max(last, top) } };
};
