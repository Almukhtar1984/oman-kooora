// مطالبةٌ دُفعت عبر البوابة (2026-12-21) — الملف نفسه في لوحتي النادي والفريق.

/** دفعةٌ إلكترونية وصل مالُها: لا إيصال فيها يُرفع ولا يُردّ. */
export const isPaidOnline = (row: any): boolean => row?.payment_method === "online";

/** دفعةٌ من الوضع التجريبي: لا مال فيها. */
export const isTestPayment = (row: any): boolean => row?.payment_method === "online_test";

export const isGatewayPayment = (row: any): boolean => isPaidOnline(row) || isTestPayment(row);
