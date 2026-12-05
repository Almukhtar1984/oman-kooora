import { Box, Button, Group, Stack, Text, Badge, ScrollArea, Loader, Center, Select, Divider } from "@mantine/core";
import { Check, X, Search, UserPlus } from "tabler-icons-react";
import React, { useEffect, useState } from "react";
import { Notyf } from "notyf";
import { useForm } from "@mantine/form";
import TextInput from "../Input/TextInput";
import Modal, { Props as ModalProps } from "./Modal";
import { useAllTeams, useAttachMemberToTeam, useSearchClubMembers, useSearchPersons } from "../../graphql";
import useStore from "../../store/useStore";

type Props = {
  setSelectedData?: (data: any) => void;
  setOpenAddModal?: (open: boolean) => void;
  // صفحة فريق: يُضمّ العضو الذي لا فريق له إلى هذا الفريق مباشرة.
  team?: { id: string; name: string } | null;
  onAttached?: () => void;
} & ModalProps;

const ROLE_LABEL: Record<string, string> = { player: "لاعب", technical: "جهاز فني", member: "إداري" };

// فريق عضو الجمعية: فريق عضويته، أو حيث هو لاعب أو جهاز أو إداري — أو لا فريق.
// «مفروض يظهر إن هذا تابع لأي فريق أو غير» (العميل، 2026-12-05).
const teamsOfMember = (m: any): string[] => {
  const names = new Set<string>();
  if (m?.team?.name) names.add(m.team.name);
  (m?.affiliations || []).forEach((a: any) => {
    if (a?.team?.name) names.add(`${ROLE_LABEL[a.role] || ""} في ${a.team.name}`.trim());
  });
  return Array.from(names);
};
const isFree = (m: any) => !m?.team?.id && !(m?.affiliations || []).some((a: any) => a?.team?.id);

// Determine a person's category (player / staff / board / team member) for display.
const categoryOf = (p: any) => {
  if (p?.player) return { label: "لاعب", color: "blue", team: p.player?.team?.name };
  if (p?.technicalApparatus) return { label: "جهاز فني", color: "grape", team: p.technicalApparatus?.team?.name };
  if (p?.member) return { label: "عضو فريق", color: "teal", team: p.member?.team?.name };
  if (p?.clubManagement) return { label: "مجلس الإدارة", color: "violet", team: null };
  return { label: "غير مصنّف", color: "gray", team: null };
};

export const SearchAssemblyModal = (props: Props) => {
  const form = useForm({ initialValues: { query: "" } });
  const [searchPersons, { data, loading }] = useSearchPersons();
  const [searchMembers, { data: membersData, loading: loadingMembers, refetch: refetchMembers }] = useSearchClubMembers();
  const [attach, { loading: attaching }] = useAttachMemberToTeam();
  const [getTeams, { data: teamsData }] = useAllTeams();
  const userData = useStore((state: any) => state.userData);
  const [selected, setSelected] = useState<any | null>(null);
  const [targetTeam, setTargetTeam] = useState<Record<string, string | null>>({});

  const results: any[] = data?.searchPersons || [];
  const members: any[] = membersData?.searchClubMembers || [];
  const teamOptions = (teamsData?.allTeam || []).map((t: any) => ({ value: t.id, label: t.name }));

  // قائمة فرق النادي — تلزم فقط حين لا تكون النافذة في صفحة فريق بعينه.
  useEffect(() => {
    if (props.opened && !props.team && members.some(isFree)) {
      getTeams({ variables: { idClub: userData?.person?.clubManagement?.club?.id } });
    }
  }, [props.opened, props.team?.id, members.length]);

  const onFormSubmit = ({ query }: any) => {
    setSelected(null);
    if (query && query.trim() !== "") {
      searchPersons({ variables: { query: query.trim() } });
      searchMembers({ variables: { query: query.trim() } });
    }
  };

  const onAttach = (member: any) => {
    const idTeam = props.team?.id || targetTeam[member.id];
    if (!idTeam) return;
    const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
    attach({ variables: { idAssembly: member.id, idTeam } })
      .then(({ data: res }: any) => {
        notyf.success(res?.attachMemberToTeam?.message || "أُضيف العضو إلى الفريق");
        refetchMembers?.();
        props.onAttached?.();
      })
      .catch((e: any) => notyf.error({ message: e?.graphQLErrors?.[0]?.message || "تعذّر ضمّ العضو", duration: 8000 }));
  };

  const closeModal = () => {
    props.onClose();
    form.reset();
    setSelected(null);
  };

  const openNext = () => {
    if (selected) {
      props.setSelectedData?.({ person: selected });
      props.setOpenAddModal?.(true);
      closeModal();
    }
  };

  return (
    <Modal
      {...props}
      onClose={closeModal}
      footer={
        <Box py={16} px={20} bg="slate.0">
          <Group position="right" spacing="xs">
            <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
            <Button loading={loading} rightIcon={<Search size={15} />} type="submit" form="search_person_form">بحث</Button>
            <Button disabled={!selected} rightIcon={<Check size={15} />} onClick={openNext}>التالي</Button>
          </Group>
        </Box>
      }
    >
      <Box p={20}>
        <form onSubmit={form.onSubmit(onFormSubmit)} id="search_person_form">
          <TextInput
            label="الاسم أو الرقم المدني"
            placeholder="اكتب اسم العضو أو رقمه المدني ثم اضغط بحث"
            withAsterisk
            {...form.getInputProps("query")}
          />
        </form>

        <Text size="xs" color="dimmed" mt={8}>
          يبحث في الجمعية العمومية لناديك، وفي اللاعبين والجهاز الفني ومجلس الإدارة وأعضاء الفرق. عضو الجمعية الذي لا فريق له يُضمّ إلى فريق من هنا؛ وغيره اختره ثم اضغط «التالي» لإضافته للعضوية.
        </Text>

        {members.length > 0 && (
          <Box mt={16}>
            <Text size="sm" weight={700} color="gray.8" mb={6}>في الجمعية العمومية لناديك</Text>
            <Stack spacing={8}>
              {members.map((m: any) => {
                const fullName = [m.first_name, m.second_name, m.third_name, m.tribe].filter(Boolean).join(" ");
                const teams = teamsOfMember(m);
                const free = isFree(m);
                return (
                  <Box key={m.id} sx={({ colors, radius }) => ({ borderRadius: radius.md, padding: "10px 12px", border: "1px solid " + colors.gray[2] })}>
                    <Group position="apart" noWrap>
                      <Box>
                        <Text size="sm" weight={600} color="gray.8" lineClamp={1}>{fullName}</Text>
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
                        {!props.team && (
                          <Select
                            size="xs"
                            placeholder="اختر الفريق"
                            data={teamOptions}
                            searchable
                            value={targetTeam[m.id] || null}
                            onChange={(value) => setTargetTeam((prev) => ({ ...prev, [m.id]: value }))}
                          />
                        )}
                        <Button
                          size="xs"
                          leftIcon={<UserPlus size={14} />}
                          loading={attaching}
                          disabled={!props.team && !targetTeam[m.id]}
                          onClick={() => onAttach(m)}
                        >
                          {props.team ? `ضمّه إلى ${props.team.name}` : "ضمّه إلى الفريق"}
                        </Button>
                      </Group>
                    )}
                  </Box>
                );
              })}
            </Stack>
            <Divider my="md" label="أشخاص في النظام" labelPosition="center" />
          </Box>
        )}

        <Box mt={16}>
          {loading || loadingMembers ? (
            <Center py="lg"><Loader size="sm" color="cyan" /></Center>
          ) : data && results.length === 0 && members.length === 0 ? (
            <Text size="sm" color="gray.5" ta="center" py="lg">لا توجد نتائج مطابقة</Text>
          ) : results.length > 0 ? (
            <>
              <Text size="xs" color="gray.6" mb={6}>{results.length} نتيجة — اختر الشخص:</Text>
              <ScrollArea.Autosize mah={280}>
                <Stack spacing={8}>
                  {results.map((p) => {
                    const cat = categoryOf(p);
                    const isSel = selected?.id === p.id;
                    const fullName = [p.first_name, p.second_name, p.third_name, p.tribe].filter(Boolean).join(" ");
                    return (
                      <Box
                        key={p.id}
                        onClick={() => setSelected(p)}
                        sx={({ colors, radius }) => ({
                          borderRadius: radius.md,
                          cursor: "pointer",
                          padding: "10px 12px",
                          border: "1px solid " + (isSel ? colors.cyan[5] : colors.gray[2]),
                          background: isSel ? colors.cyan[0] : colors.white,
                          "&:hover": { borderColor: colors.cyan[4] },
                        })}
                      >
                        <Group position="apart" noWrap>
                          <Box>
                            <Text size="sm" weight={600} color="gray.8" lineClamp={1}>{fullName}</Text>
                            <Group spacing={8} mt={2}>
                              {p.card_number ? <Text size="xs" color="gray.5">الرقم المدني: {p.card_number}</Text> : null}
                              {cat.team ? <Text size="xs" color="gray.5">· {cat.team}</Text> : null}
                            </Group>
                          </Box>
                          <Group spacing={6} noWrap>
                            <Badge color={cat.color} variant="light" radius="sm">{cat.label}</Badge>
                            {isSel ? <Check size={16} color="#0b7285" /> : null}
                          </Group>
                        </Group>
                      </Box>
                    );
                  })}
                </Stack>
              </ScrollArea.Autosize>
            </>
          ) : null}
        </Box>
      </Box>
    </Modal>
  );
};
