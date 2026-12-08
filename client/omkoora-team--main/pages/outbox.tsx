import { useRouter } from "next/router";
import { useEffect } from "react";

// الصادر صار تبويباً في «الرسائل» — بمسوداته وأرشيفه (العميل، 2026-12-08).
// الرابط القديم يُحوَّل إليه، كما في لوحة النادي.
export default function Outbox() {
    const router = useRouter();

    useEffect(() => {
        router.replace({ pathname: '/messages', query: { tab: 'outbox' } });
    }, [router]);

    return null;
}
