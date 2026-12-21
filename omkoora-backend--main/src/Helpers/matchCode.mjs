// رمز المباراة: بريد حساب مسؤولها وكلمة مروره معاً — يدخل به وحده.
//
// ثمانية أحرف من 31 (بلا 0/O ولا 1/I/L) من مولّدٍ عشوائيّ مشفَّر: نحو 8.5×10¹¹ احتمالاً.
// يستعمله إنشاء المباراة (League.mjs) وسكربت تبديل الرموز.

import { randomBytes } from "crypto";

export const MATCH_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export const generateMatchCode = (length = 8) => {
    const bytes = randomBytes(length);
    let out = "";
    for (let i = 0; i < length; i++) {
        out += MATCH_CODE_ALPHABET[bytes[i] % MATCH_CODE_ALPHABET.length];
    }
    return out;
};

/** البريد المصطنع الذي يدخل به مسؤول المباراة. */
export const matchOfficialEmail = (code) => `match-${String(code).toLowerCase()}@match.omkoora`;
