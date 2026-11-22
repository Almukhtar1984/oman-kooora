import React from "react";
import { Badge } from "@mantine/core";
import { ageClassLabel, playerAgeClass } from "../../lib/helpers/ageClass";

// شارة الفئة العمرية — من عمر اللاعب إن عُرف (العميل، 2026-11-22).
const COLORS: Record<string, string> = {
    buds: "cyan", cubs: "teal", juniors: "indigo", youth: "grape", olympic: "orange", firstDegree: "lime",
};

export const AgeClassBadge = ({ player }: { player: any }) => {
    const value = playerAgeClass(player);
    const label = ageClassLabel(value);
    return label ? <Badge color={COLORS[value as string] || "gray"}>{label}</Badge> : null;
};
