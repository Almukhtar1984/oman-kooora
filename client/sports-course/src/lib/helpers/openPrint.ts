import useStore from "../../store/useStore";
import { apiBaseUrl, printUrl } from "../config";

// تطبيق الطباعة بلا دخول خاص به: يُفتح برمزٍ قصير العمر (printToken، ربع ساعة) في
// الرابط، فيقرأ به البيانات المحمية — الأرقام المدنية وتواريخ الميلاد في قوائم
// المسابقة وبطاقاتها لا تُعطى لمتصفّح بلا توكن (2026-12-08). مثل openPrint في لوحتي
// النادي والفريق.

const PRINT_TOKEN_QUERY = "query PrintToken { printToken }";

async function fetchPrintToken(): Promise<string | null> {
    try {
        const auth = (useStore.getState() as any)?.token;
        if (!auth) return null;
        const res = await fetch(`${apiBaseUrl}/graphql`, {
            method: "POST",
            credentials: "include",
            headers: {
                "Content-Type": "application/json",
                "x-apollo-operation-name": "PrintToken",
                "apollo-require-preflight": "true",
                authorization: auth,
            },
            body: JSON.stringify({ query: PRINT_TOKEN_QUERY }),
        });
        const json = await res.json();
        return json?.data?.printToken ?? null;
    } catch {
        return null;
    }
}

/** رابط الطباعة لمسارٍ، بالرمز إن وُجد. */
export const printLink = (path: string, token: string | null): string => {
    const normalized = path.startsWith("/") ? path : `/${path}`;
    if (!token) return `${printUrl}/#${normalized}`;
    const sep = normalized.includes("?") ? "&" : "?";
    return `${printUrl}/#${normalized}${sep}token=${encodeURIComponent(token)}`;
};

/**
 * يفتح الطباعة على `path` (مثل "/league-list/12") في تبويب جديد برمزٍ جديد.
 * إن تعذّر الرمز تُفتح بلا رمز: ما كان عامّاً يُطبع، والبيانات الشخصية تبقى فارغة.
 */
export async function openPrint(path: string): Promise<void> {
    if (typeof window === "undefined") return;
    // يُفتح التبويب في لحظة النقر نفسها كي لا يحجبه المتصفح نافذةً منبثقة.
    const win = window.open("", "_blank");
    if (win) win.opener = null;

    const url = printLink(path, await fetchPrintToken());
    if (win) win.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
}
