// قواعد حسابات الدخول نفسها: بريدٌ لا يتكرر، وسوبر أدمن لا يختفي، ورمزٌ لا يُقرأ.
//
// من يحقّ له أن يمسّ الحساب في accessScope.mjs؛ وهنا ما يصحّ أن يُكتب فيه بعد ذلك.

import sequelize from "sequelize";

import { User } from "../Models/index.mjs";
import { SUPER_ADMIN, callerRole, forbid, sameId } from "./accessScope.mjs";

const { Op } = sequelize;

/** أدوار الحسابات كما في User.mjs. */
export const ACCOUNT_ROLES = ["1", "2", "3", "4", "5", "6", "7", "8"];

const clean = (email) => String(email ?? "").trim();
const sameEmail = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();

/**
 * ما يُكتب في بريد الحساب: لا شيء إن تُرك فارغاً أو أُعيد كما هو، والجديد إن كان حرّاً.
 *
 * عمود البريد بلا فهرسٍ فريد، والدخول يختار الأحدث من المتشابهين: فبريدٌ يُكتب في
 * حسابين يُدخِل صاحبه إلى حساب غيره أو يمنعه من حسابه. والبريد المُعاد كما هو لا
 * يُسأل عنه، فالنماذج ترسله مع كل حفظ.
 *
 * @throws {ApolloError} EMAIL_ALREADY_EXIST
 */
export const accountEmailPatch = async (email, account) => {
    const next = clean(email);
    if (!next || sameEmail(next, account?.email)) return {};
    const taken = await User.findOne({
        where: { email: next, ...(account?.id ? { id: { [Op.ne]: account.id } } : {}) },
    });
    if (taken) forbid("هذا البريد مستعمل لحسابٍ آخر", "EMAIL_ALREADY_EXIST");
    return { email: next };
};

/** المنصة لا تبقى بلا سوبر أدمن: لا يُحذف آخرهم ولا يُوقف ولا يُنزع دوره. */
export const assertNotLastSuperAdmin = async (account) => {
    if (String(account?.role) !== SUPER_ADMIN) return;
    const others = await User.count({
        where: { role: SUPER_ADMIN, activation: true, id: { [Op.ne]: account.id } },
    });
    if (!others) forbid("هذا آخر حساب سوبر أدمن — أضف غيره أولاً", "LAST_SUPER_ADMIN");
};

/**
 * بريد حساب مسؤول المباراة (match-<الرمز>@…) هو رمز دخوله وكلمة مروره معاً، فلا يُقرأ
 * من قائمةٍ ولا من سجلّ. يراه السوبر أدمن وصاحبه؛ والنادي ومسؤول الدوري يقرآن الرمز
 * من مباراتهم (Match.code).
 */
export const hiddenAccountEmail = (context, account) =>
    /^match-.+@match\.omkoora$/i.test(clean(account?.email))
    && callerRole(context) !== SUPER_ADMIN
    && !sameId(context?.user?.id, account?.id);

/**
 * بريد حساب شخصٍ وكلمة مروره حين يُحفظان من سجلّه (إداري النادي، مدير الفريق).
 *
 * السجلّ يدلّ على شخص، والشخص قد يحمل حساباً آخر: فلا يُغيَّر من سجلّ عضوٍ في فريق
 * إلا حساب فريق، ومن سجلّ إداريٍّ إلا حساب نادٍ. والحفظ الذي لا يغيّر شيئاً منهما يمرّ.
 *
 * @returns {{ account: object|null, patch: { email?: string, password?: string } }}
 *          كلمة المرور كما كُتبت — يجزّئها المستدعي عند الحفظ.
 */
export const credentialsPatch = async (idPerson, role, { email, password } = {}) => {
    const accounts = idPerson ? await User.findAll({ where: { id_person: idPerson } }) : [];
    if (!accounts.length) return { account: null, patch: {} };
    const account = accounts.find((row) => String(row.role) === role) || null;
    const patch = {
        ...(await accountEmailPatch(email, account || accounts[0])),
        ...(password ? { password } : {}),
    };
    if (!account && Object.keys(patch).length) {
        forbid("حساب هذا الشخص من نوعٍ آخر — بريده وكلمة مروره لا يُغيَّران من هنا");
    }
    return { account, patch };
};
