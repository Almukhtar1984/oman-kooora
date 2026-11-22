import React from "react";
import { Select, TextInput } from "@mantine/core";
import { AGE_CLASS_OPTIONS, ageClassFromBirth, ageClassLabel } from "../../lib/helpers/ageClass";

// «الفئة العمرية» في نماذج اللاعب: تُحسب من تاريخ الميلاد ولا تُختار
// (العميل، 2026-11-22). القائمة تظهر فقط إن لم يُفهم التاريخ بعد.

type Props = {
    birth: unknown;
    value?: string | null;
    onChange?: (value: string | null) => void;
    error?: React.ReactNode;
};

export const AgeClassField = ({ birth, value, onChange, error }: Props) => {
    const derived = ageClassFromBirth(birth);
    if (derived) {
        return (
            <TextInput
                label="الفئة العمرية"
                value={ageClassLabel(derived)}
                description="تُحسب من تاريخ الميلاد، وتنتقل وحدها كل عام"
                readOnly
            />
        );
    }
    return (
        <Select
            label="الفئة العمرية"
            placeholder="أدخل تاريخ الميلاد أو اختر الفئة"
            description="تُحسب من تاريخ الميلاد حين يُدخل"
            withinPortal
            data={AGE_CLASS_OPTIONS}
            value={AGE_CLASS_OPTIONS.some((o) => o.value === value) ? value : null}
            onChange={(v) => onChange?.(v)}
            error={error}
        />
    );
};

/** ما يُرسل: فئة تاريخ الميلاد إن عُرف، وإلا ما اختير. */
export const ageClassToSend = (birth: unknown, chosen?: string | null) =>
    ageClassFromBirth(birth) || chosen || undefined;
