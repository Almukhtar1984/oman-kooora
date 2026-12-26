import { EntityPaymentAccount } from "../components/OnlinePayment/EntityPaymentAccount";

// «الدفع الإلكتروني» — حساب النادي في Paymob، يربطه مدير النادي وحده (2026-12-27).
export default function OnlinePayment() {
    return <EntityPaymentAccount />;
}
