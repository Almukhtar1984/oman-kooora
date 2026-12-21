import { Box, Button, Group, Stack, Text, Badge, ScrollArea, Loader, Center, Divider } from "@mantine/core";
import { Check, X } from "tabler-icons-react";
import React, { useEffect, useState } from "react";
import { useDebouncedValue } from "@mantine/hooks";
import TextInput from "../Input/TextInput";
import Modal, { Props as ModalProps } from "./Modal";
import { useSearchClubMembers, useSearchPersons } from "../../graphql";
import { ClubMemberResults, fullNameOf } from "../Search/ClubMemberResults";
import { SEARCH_DEBOUNCE_MS, isSearchable, normalizeSearchQuery } from "../../lib/helpers/searchQuery";

type Props = {
  setSelectedData?: (data: any) => void;
  setOpenAddModal?: (open: boolean) => void;
  // صفحة فريق: يُضمّ العضو الذي لا فريق له إلى هذا الفريق مباشرة.
  team?: { id: string; name: string } | null;
  onAttached?: () => void;
} & ModalProps;

// Determine a person's category (player / staff / board / team member) for display.
const categoryOf = (p: any) => {
  if (p?.player) return { label: "لاعب", color: "blue", team: p.player?.team?.name };
  if (p?.technicalApparatus) return { label: "جهاز فني", color: "grape", team: p.technicalApparatus?.team?.name };
  if (p?.member) return { label: "عضو فريق", color: "teal", team: p.member?.team?.name };
  if (p?.clubManagement) return { label: "مجلس الإدارة", color: "violet", team: null };
  return { label: "غير مصنّف", color: "gray", team: null };
};

export const SearchAssemblyModal = (props: Props) => {
  const [query, setQuery] = useState("");
  const [debounced] = useDebouncedValue(normalizeSearchQuery(query), SEARCH_DEBOUNCE_MS);
  const [searchPersons, { data, loading }] = useSearchPersons();
  const [searchMembers, { data: membersData, loading: loadingMembers, refetch: refetchMembers }] = useSearchClubMembers();
  const [selected, setSelected] = useState<any | null>(null);

  // يبحث وهو يكتب: بحث واحد عند كل توقّف عن الكتابة.
  const active = isSearchable(debounced);
  useEffect(() => {
    if (!props.opened || !active) return;
    setSelected(null);
    searchPersons({ variables: { query: debounced } });
    searchMembers({ variables: { query: debounced } });
  }, [debounced, props.opened]);

  const results: any[] = active ? data?.searchPersons || [] : [];
  const members: any[] = active ? membersData?.searchClubMembers || [] : [];
  const searching = active && (loading || loadingMembers);

  const closeModal = () => {
    props.onClose();
    setQuery("");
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
            <Button disabled={!selected} rightIcon={<Check size={15} />} onClick={openNext}>التالي</Button>
          </Group>
        </Box>
      }
    >
      <Box p={20}>
        <TextInput
          label="الاسم أو الرقم المدني"
          placeholder="اكتب اسم العضو أو رقمه المدني — تظهر النتائج وأنت تكتب"
          withAsterisk
          data-autofocus
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          rightSection={searching ? <Loader size="xs" color="cyan" /> : null}
        />

        <Text size="xs" color="dimmed" mt={8}>
          يبحث في الجمعية العمومية لناديك، وفي اللاعبين والجهاز الفني ومجلس الإدارة وأعضاء الفرق. عضو الجمعية الذي لا فريق له يُضمّ إلى فريق من هنا؛ وغيره اختره ثم اضغط «التالي» لإضافته للعضوية.
        </Text>

        {members.length > 0 && (
          <Box mt={16}>
            <ClubMemberResults
              members={members}
              team={props.team}
              onAttached={() => { refetchMembers?.(); props.onAttached?.(); }}
            />
            <Divider my="md" label="أشخاص في النظام" labelPosition="center" />
          </Box>
        )}

        <Box mt={16}>
          {searching && !results.length && !members.length ? (
            <Center py="lg"><Loader size="sm" color="cyan" /></Center>
          ) : active && data && !searching && results.length === 0 && members.length === 0 ? (
            <Text size="sm" color="gray.5" ta="center" py="lg">لا توجد نتائج مطابقة</Text>
          ) : results.length > 0 ? (
            <>
              <Text size="xs" color="gray.6" mb={6}>{results.length} نتيجة — اختر الشخص:</Text>
              <ScrollArea.Autosize mah={280}>
                <Stack spacing={8}>
                  {results.map((p) => {
                    const cat = categoryOf(p);
                    const isSel = selected?.id === p.id;
                    const fullName = fullNameOf(p);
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
                              {p.card_number || p.card_last4 ? <Text size="xs" color="gray.5">الرقم المدني: {p.card_number || `••••${p.card_last4}`}</Text> : null}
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
