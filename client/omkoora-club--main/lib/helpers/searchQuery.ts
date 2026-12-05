// بحث النادي عن شخص أو عضو وهو يكتب (العميل، 2026-12-05: «خليه ريال تايم»).
//
// لوحة المفاتيح العربية تكتب الرقم المدني بأرقام عربية (٢٣٧١٦…)، والمخزَّن
// بأرقام لاتينية: تُوحَّد قبل البحث، وإلا لم يُعثر على أحد.

/** أقلّ ما يُبحث به: حرف واحد يطابق نصف الأسماء. */
export const MIN_SEARCH_LENGTH = 2;

/** مهلة الكتابة قبل البحث (ميلي ثانية): بحث واحد لكل توقّف، لا لكل حرف. */
export const SEARCH_DEBOUNCE_MS = 350;

/** نص البحث كما يُرسل: أرقام لاتينية، ومسافة واحدة بين الكلمات. */
export const normalizeSearchQuery = (raw: string | null | undefined): string =>
    (raw || "")
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))   // ٠-٩
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))   // ۰-۹
        .replace(/\s+/g, " ")
        .trim();

/** يكفي للبحث؟ */
export const isSearchable = (query: string): boolean => query.length >= MIN_SEARCH_LENGTH;
