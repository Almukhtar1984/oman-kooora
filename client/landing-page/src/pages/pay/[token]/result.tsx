import {useRouter} from "next/router";

import {CollectionPay} from "@/component/Pay/CollectionPay";

// صفحة العودة من Paymob: الحال من الخادم وحده، لا مما يُلحقه Paymob بالرابط.
export default function PayResultPage() {
    const {query} = useRouter();
    return <CollectionPay token={typeof query.token === "string" ? query.token : null} result/>;
}
