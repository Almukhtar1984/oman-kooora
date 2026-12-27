import { MultiSelect } from "@mantine/core";
import React from "react";

import { useMeetingCommittees, useMeetingTypes } from "../../graphql";
import { SCOPE_HELP, nextScope, scopeOptions, scopeProblem } from "../../lib/helpers/meetingScope";

// «نطاق الاجتماعات» تحت رموز الاجتماعات في نافذة الصلاحيات (القسم 16، 2026-12-28).
// الملف نفسه في لوحتي النادي والفريق؛ والفريق أنواعٌ وحدها.

type Props = {
    value: string[];
    onChange: (value: string[]) => void;
    team?: boolean;
    disabled?: boolean;
    showError?: boolean;
};

export const MeetingScopeField = ({ value, onChange, team = false, disabled = false, showError = false }: Props) => {
    const { data: typesData } = useMeetingTypes(false);
    const { data: committeesData } = useMeetingCommittees(team);
    const data = scopeOptions(typesData?.meetingTypes || [], team ? [] : committeesData?.meetingCommittees || [], { team, selected: value });
    return (
        <MultiSelect
            label="نطاق الاجتماعات"
            description={SCOPE_HELP}
            data={data}
            value={value}
            onChange={(next) => onChange(nextScope(value, next))}
            error={showError ? scopeProblem(value) : null}
            disabled={disabled}
            searchable
            nothingFound="لا خيار"
            aria-label="نطاق الاجتماعات"
        />
    );
};

export default MeetingScopeField;
