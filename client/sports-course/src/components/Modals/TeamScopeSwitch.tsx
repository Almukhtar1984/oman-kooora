import { SegmentedControl } from "@mantine/core";

import { splitTeams, TeamOption, TeamScope } from "../../lib/helpers/teamScope";

type Props = {
    options: TeamOption[];
    idClub: string | null;
    value: TeamScope;
    onChange: (scope: TeamScope) => void;
};

/** «فرق النادي (داخلية)» و«فرق خارجية» — لدورةٍ يملكها نادٍ وحدها. */
export const TeamScopeSwitch = ({ options, idClub, value, onChange }: Props) => {
    if (!idClub) return null;
    const { internal, external } = splitTeams(options, idClub);
    return (
        <SegmentedControl
            fullWidth
            mb="md"
            value={value}
            onChange={(scope) => onChange(scope as TeamScope)}
            data={[
                { value: "internal", label: `فرق النادي (داخلية) — ${internal.length}` },
                { value: "external", label: `فرق خارجية — ${external.length}` },
            ]}
        />
    );
};
