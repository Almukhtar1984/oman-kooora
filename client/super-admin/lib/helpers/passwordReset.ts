// «نسيت كلمة المرور» و«تغيير كلمة المرور»: ما يُقال للمستخدم حين لا ينجح الطلب.

const FALLBACK = "تعذّر تنفيذ الطلب. تأكد من اتصالك وحاول مرة أخرى.";
const LINK_EXPIRED = "انتهت صلاحية هذا الرابط أو استُعمل من قبل. اطلب رابطاً جديداً.";

// أخطاءٌ يكتب الخادم نصّها بالعربية، ويشرح فيها ما العمل.
const SERVER_WORDED = [
    "MAIL_ADDRESS_NOT_REAL", "MAIL_NOT_CONFIGURED", "MAIL_NOT_SENT", "TOO_MANY_ATTEMPTS", "PASSWORD_TOO_SHORT",
];

export const resetErrorMessage = (err: any): string => {
    const error = err?.graphQLErrors?.[0];
    if (!error) return FALLBACK;
    const code = error.extensions?.code;
    if (code === "USER_NOT_EXIST") return "لا يوجد حساب بهذا البريد الإلكتروني.";
    if (code === "RESET_LINK_USED" || /token invalid/i.test(error.message || "")) return LINK_EXPIRED;
    if (SERVER_WORDED.includes(code) && error.message) return error.message;
    return FALLBACK;
};

/** ما يمنع كلمة المرور الجديدة، أو null. */
export const newPasswordProblem = (password?: string, confirmPassword?: string): string | null => {
    if (!password || password.length < 6) return "كلمة المرور الجديدة ستة أحرف على الأقل.";
    if (password !== confirmPassword) return "كلمتا المرور غير متطابقتين.";
    return null;
};
