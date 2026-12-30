import dayjs from "dayjs";
import { MAX_UPLOAD_MB, tooLargeForUpload } from "./uploadLimits";

// مستندات «تسجيل عضو جديد» (العميل، 2026-11-19): «استمارة طلب العضوية، وإذا كان
// أقل من 18 تعهد ولي الأمر — هذا بالنسبة لتسجيل العضوية». والخادم يقرّر الشيء نفسه
// (memberRegistration.mjs)، فلا يصل إلى النادي طلبٌ ناقص.

export const GUARDIAN_AGE = 18;
export const MAX_FILE_MB = MAX_UPLOAD_MB;
export const DOCUMENT_TYPES = ".pdf,.jpg,.jpeg,.png,.doc,.docx";

/** العضو دون 18 سنة يحتاج تعهد ولي الأمر. */
export const needsGuardian = (birth: Date | string | null | undefined, today = new Date()) =>
    Boolean(birth) && dayjs(birth).isValid() && dayjs(today).diff(dayjs(birth), "year") < GUARDIAN_AGE;

// بحدّ الخادم نفسه (عشرة ملايين بايت): 10 × 1024² كان يُمرّ ملفاً يرفضه الخادم.
export const tooBig = (file: File | null | undefined) => tooLargeForUpload(file);
