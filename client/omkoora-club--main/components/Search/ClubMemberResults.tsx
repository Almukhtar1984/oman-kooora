import { Badge, Box, Button, Group, Select, Stack, Text } from "@mantine/core";
import { UserPlus } from "tabler-icons-react";
import React, { useEffect, useState } from "react";
import { Notyf } from "notyf";
import { useAllTeams, useAttachMemberToTeam } from "../../graphql";
import useStore from "../../store/useStore";

// أعضاء الجمعية العمومية للنادي في نتائج البحث — في «إضافة عضو موجود» وفي بحث
// الشريط العلوي معاً، حتى لا يجد النادي العضو في نافذة ويفقده في الأخرى.
//
// العضو قد يبقى في الجمعية وقد حُذف سجلّه من اللاعبين (حذف النادي لاعبي فريقٍ
// كاملٍ مثلاً): البحث في سجلّ الأشخاص وحده لا يجده، والجمعية تجده.

const ROLE_LABEL: Record<string, string> = { player: "لاعب", technical: "جهاز فني", member: "إداري" };

// فريق عضو الجمعية: فريق عضويته، أو حيث هو لاعب أو جهاز أو إداري — أو لا فريق.
// «مفروض يظهر إن هذا تابع لأي فريق أو غير» (العميل، 2026-12-05).
export const teamsOfMember = (m: any): string[] => {
    const names: string[] = [];
    const add = (name: string) => { if (name && !names.includes(name)) names.push(name); };
    if (m?.team?.name) add(m.team.name);
    (m?.affiliations || []).forEach((a: any) => {
        if (a?.team?.name) add(`${ROLE_LABEL[a.role] || ""} في ${a.team.name}`.trim());
    });
    return names;
};

export const isFreeMember = (m: any): boolean =>
    !m?.team?.id && !(m?.affiliations || []).some((a: any) => a?.team?.id);

export const fullNameOf = (p: any): string =>
    [p?.first_name, p?.second_name, p?.third_name, p?.tribe].filter(Boolean).join(" ");

type Props = {
    members: any[];
    // صفحة فريق: يُضمّ العضو إلى هذا الفريق مباشرة؛ وإلا يختار النادي الفريق.
    team?: { id: string; name: string } | null;
    onAttached?: () => void;
};

export const ClubMemberResults = ({ members, team, onAttached }: Props) => {
    const userData = useStore((state: any) => state.userData);
    const idClub = userData?.person?.clubManagement?.club?.id;
    const [attach, { loading: attaching }] = useAttachMemberToTeam();
    const [getTeams, { data: teamsData }] = useAllTeams();
    const [targetTeam, setTargetTeam] = useState<Record<string, string | null>>({});
    const [attachingId, setAttachingId] = useState<string | null>(null);

    const anyFree = members.some(isFreeMember);
    const teamOptions = (teamsData?.allTeam || []).map((t: any) => ({ value: t.id, label: t.name }));

    // قائمة فرق النادي — تلزم فقط حين يوجد عضو بلا فريق ولا فريق محدّد مسبقاً.
    useEffect(() => {
        if (!team && anyFree && idClub) getTeams({ variables: { idClub } });
    }, [team?.id, anyFree, idClub]);

    const onAttach = (member: any) => {
        const idTeam = team?.id || targetTeam[member.id];
        if (!idTeam) return;
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setAttachingId(member.id);
        attach({ variables: { idAssembly: member.id, idTeam } })
            .then(({ data: res }: any) => {
                notyf.success(res?.attachMemberToTeam?.message || "أُضيف العضو إلى الفريق");
                onAttached?.();
            })
            .catch((e: any) => notyf.error({ message: e?.graphQLErrors?.[0]?.message || "تعذّر ضمّ العضو", duration: 8000 }))
            .finally(() => setAttachingId(null));
    };

    if (!members.length) return null;

    return (
        <Box>
            <Text size="sm" weight={700} color="gray.8" mb={6}>في الجمعية العمومية لناديك</Text>
            <Stack spacing={8}>
                {members.map((m: any) => {
                    const teams = teamsOfMember(m);
                    const free = isFreeMember(m);
                    return (
                        <Box key={m.id} sx={({ colors, radius }) => ({ borderRadius: radius.md, padding: "10px 12px", border: "1px solid " + colors.gray[2] })}>
                            <Group position="apart" noWrap>
                                <Box>
                                    <Text size="sm" weight={600} color="gray.8" lineClamp={1}>{fullNameOf(m)}</Text>
                                    <Group spacing={8} mt={2}>
                                        {m.card_number ? <Text size="xs" color="gray.5">الرقم المدني: {m.card_number}</Text> : null}
                                        {m.membership_number ? <Text size="xs" color="gray.5">· رقم العضوية: {m.membership_number}</Text> : null}
                                    </Group>
                                </Box>
                                {free
                                    ? <Badge color="orange" variant="light" radius="sm">غير مسجّل في فريق</Badge>
                                    : <Badge color="teal" variant="light" radius="sm">{teams.join("، ")}</Badge>}
                            </Group>
                            {free && (
                                <Group spacing={8} mt={8} position="right">
                                    {!team && (
                                        <Select
                                            size="xs"
                                            withinPortal
                                            placeholder="اختر الفريق"
                                            data={teamOptions}
                                            searchable
                                            nothingFound="لا توجد فرق"
                                            value={targetTeam[m.id] || null}
                                            onChange={(value) => setTargetTeam((prev) => ({ ...prev, [m.id]: value }))}
                                        />
                                    )}
                                    <Button
                                        size="xs"
                                        leftIcon={<UserPlus size={14} />}
                                        loading={attaching && attachingId === m.id}
                                        disabled={!team && !targetTeam[m.id]}
                                        onClick={() => onAttach(m)}
                                    >
                                        {team ? `ضمّه إلى ${team.name}` : "ضمّه إلى الفريق"}
                                    </Button>
                                </Group>
                            )}
                        </Box>
                    );
                })}
            </Stack>
        </Box>
    );
};
