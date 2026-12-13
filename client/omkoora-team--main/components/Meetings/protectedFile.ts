import { meetingFileUrl } from "../../lib/helpers/meetings";
import { errorText, toast } from "./feedback";

// فتح مرفقٍ محميّ: لا رابط ثابتاً له — يُطلب من الخادم رابطٌ موقّع صالح دقائق، لمن يملك
// الاطلاع وحده. الملف نفسه في اللوحتين.

/** getLink: استعلامٌ كسول يعيد { [field]: { url } }. */
export const openProtectedFile = async (getLink: (options: any) => Promise<any>, field: string, id: string) => {
    // تُفتح النافذة فوراً (قبل انتظار الخادم) كي لا يحجبها المتصفح، ثم يُوضع فيها الرابط.
    const win = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
    try {
        const { data, error } = await getLink({ variables: { id } });
        const path = data?.[field]?.url;
        if (error || !path) throw error || new Error("no link");
        const url = meetingFileUrl(path);
        if (win) win.location.href = url;
        else window.location.assign(url);
    } catch (error) {
        win?.close();
        toast().error(errorText(error, "تعذّر فتح الملف"));
    }
};
