import { EntityPaymentAccount } from "../components/OnlinePayment/EntityPaymentAccount";

// «الدفع الإلكتروني» — حساب الفريق في Paymob، يربطه رئيس الفريق وحده (2026-12-27) — حين يُفعَّل «ربط حسابات الفرق» (2026-12-29).
export default function OnlinePayment() {
    return <EntityPaymentAccount />;
}
