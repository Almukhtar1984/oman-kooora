import { useState } from "react";
import { Notyf } from "notyf";
import { AllMessageReceiver, TeamPendingRequests, useMarkMessageRead, useSetMessageStatus } from "../../graphql";
import { messageStatusLabel } from "../../lib/helpers/messages";

// القراءة وحالة المعاملة من صندوق الوارد (العميل، 2026-12-08). كلتاهما تُنزل
// عدّاد «الطلبات»، فيُعاد سؤاله معهما.
const REFRESH = [AllMessageReceiver, TeamPendingRequests];

export const useMessageTransaction = () => {
    const [markMessageRead] = useMarkMessageRead();
    const [setMessageStatus] = useSetMessageStatus();
    const [saving, setSaving] = useState(false);

    const markRead = (id: string) => {
        if (!id) return;
        markMessageRead({ variables: { id }, refetchQueries: REFRESH }).catch(() => {});
    };

    const setStatus = (id: string, status: string) => {
        if (!id || !status) return;
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setSaving(true);
        setMessageStatus({ variables: { id, status }, refetchQueries: REFRESH })
            .then(() => notyf.success(`حالة المعاملة: ${messageStatusLabel(status)}`))
            .catch((error: any) => notyf.error(error?.graphQLErrors?.[0]?.message || "تعذّر تغيير حالة المعاملة"))
            .finally(() => setSaving(false));
    };

    return { markRead, setStatus, saving };
};
