import { useRouter } from "next/router";
import { useEffect } from "react";

// الوارد صار تبويباً في «الرسائل» — برقم المعاملة وحالتها والبحث والفلترة
// (العميل، 2026-12-08). الرابط القديم يُحوَّل إليه، كما في لوحة النادي.
export default function Inbox() {
    const router = useRouter();

    useEffect(() => {
        router.replace({ pathname: '/messages', query: { tab: 'inbox' } });
    }, [router]);

    return null;
}
