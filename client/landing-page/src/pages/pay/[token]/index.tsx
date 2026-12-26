import {useRouter} from "next/router";

import {CollectionPay} from "@/component/Pay/CollectionPay";

// omkooora.com/pay/<الرابط> — رابط دفعٍ أرسله الفريق (2026-12-27).
export default function PayPage() {
    const {query} = useRouter();
    return <CollectionPay token={typeof query.token === "string" ? query.token : null}/>;
}
