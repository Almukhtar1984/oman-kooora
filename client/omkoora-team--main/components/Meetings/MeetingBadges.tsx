import { Badge } from "@mantine/core";
import React from "react";
import { ATTENDANCE_COLORS, RESPONSE_COLORS, STATUS_COLORS } from "../../lib/helpers/meetings";

// شارات الاجتماع — الملف نفسه في اللوحتين.

export const ReferenceBadge = ({ reference, legacy }: { reference?: string | null; legacy?: boolean | null }) =>
    legacy
        ? <Badge color="gray" variant="outline" radius="sm">سجل سابق</Badge>
        : reference
            ? <Badge color="indigo" variant="light" radius="sm" sx={{ direction: "ltr", fontFamily: "monospace", letterSpacing: 0.5 }}>{reference}</Badge>
            : null;

export const StatusBadge = ({ status, label }: { status?: string | null; label?: string | null }) =>
    status ? <Badge color={STATUS_COLORS[status] || "gray"} variant="filled" radius="sm">{label || status}</Badge> : null;

export const ResponseBadge = ({ response, label }: { response?: string | null; label?: string | null }) =>
    response ? <Badge color={RESPONSE_COLORS[response] || "gray"} variant="light" radius="sm">{label || response}</Badge> : null;

export const AttendanceBadge = ({ attendance, label }: { attendance?: string | null; label?: string | null }) =>
    attendance ? <Badge color={ATTENDANCE_COLORS[attendance] || "gray"} variant="filled" radius="sm">{label || attendance}</Badge> : null;
