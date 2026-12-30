import { useRef, useState } from "react";
import { useApolloClient } from "@apollo/client";
import { Notyf } from "notyf";
import { useUploadPlayersSheet } from "../../graphql";

// ملف اللاعبين في خطوتين (2026-12-30): يُختار الملف فتُعرض معاينته (dryRun)، ثم «تأكيد» يكتب
// الخطة نفسها. وضغطتان على «تأكيد» لا ترسلان مرّتين (والخادم يقفل الفريق كذلك).

export type PlayersImport = ReturnType<typeof usePlayersImport>;

export const usePlayersImport = (teamId?: string | null) => {
    const [upload, { loading }] = useUploadPlayersSheet();
    const client = useApolloClient();
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<any | null>(null);
    const [result, setResult] = useState<any | null>(null);
    const [dateOrder, setDateOrderState] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const busy = useRef(false);

    const reset = () => { setFile(null); setPreview(null); setResult(null); setDateOrderState(null); setError(null); };

    const send = async (chosen: File, dryRun: boolean, order: string | null) => {
        if (busy.current) return null;
        setError(null);
        if (!teamId) { setError("اختر الفريق أولاً"); return null; }
        busy.current = true;
        try {
            const res = await upload({ variables: { teamId, file: chosen, dryRun, dateOrder: order } });
            return res?.data?.uploadPlayersSheet ?? null;
        } catch (e: any) {
            setError(e?.graphQLErrors?.[0]?.message || "تعذّر رفع الملف — تحقق من اتصالك وحاول مرة أخرى");
            return null;
        } finally {
            busy.current = false;
        }
    };

    /** ملفٌ جديد: معاينته فوراً. */
    const choose = async (chosen?: File | null) => {
        reset();
        if (!chosen) return;
        setFile(chosen);
        const plan = await send(chosen, true, null);
        if (plan) setPreview(plan);
    };

    /** ترتيب التاريخ المختار: تُعاد المعاينة به. */
    const setDateOrder = async (order: string) => {
        setDateOrderState(order);
        if (!file) return;
        const plan = await send(file, true, order);
        if (plan) setPreview(plan);
    };

    const needsOrder = Boolean(preview?.dateOrderNeeded) && !dateOrder;
    const canConfirm = Boolean(file && preview && !result && !loading && !needsOrder
        && ((preview.toCreate || 0) + (preview.birthUpdated || 0) > 0));

    const confirm = async () => {
        if (!file || !canConfirm) return;
        const done = await send(file, false, dateOrder);
        if (!done) return;
        setResult(done);
        // قائمة لاعبي النادي في الذاكرة تُرمى، فتظهر صفحة الفريق بالجدد.
        client.cache.evict({ id: "ROOT_QUERY", fieldName: "allPlayersClub" });
        client.cache.gc();
        new Notyf({ position: { x: "right", y: "bottom" } }).success(`تمت إضافة ${done.created ?? 0} لاعب`);
    };

    return { file, preview, result, dateOrder, error, loading, needsOrder, canConfirm, choose, setDateOrder, confirm, reset };
};
