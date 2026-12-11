import { ActionIcon, Badge, Box, Button, Group, MultiSelect, Paper, Select, SimpleGrid, Stack, Text, TextInput, Tooltip } from "@mantine/core";
import React, { useMemo, useState } from "react";
import { Plus, Trash, UserPlus } from "tabler-icons-react";
import {
    addGuest, DraftParticipant, filterPerson, holderOf, peopleOptions, PersonOption, removeParticipant, ROLE_LABELS,
    setChair, setMembers, setSecretary,
} from "../../lib/helpers/meetings";

// اختيار الرئيس والمقرر والمدعوّين من سجلات النادي أو الفريق نفسها (وثيقة العميل،
// القسمان 4 و17: «إعادة استخدام بيانات الأعضاء… منع تكرار إدخال البيانات») — والضيف
// الخارجي وحده يُكتب اسمه. الملف نفسه في اللوحتين.

type Props = {
    people: PersonOption[];
    value: DraftParticipant[];
    onChange: (next: DraftParticipant[]) => void;
    chairError?: string | null;
    loading?: boolean;
};

const ROLE_COLORS: Record<string, string> = { chair: "indigo", secretary: "cyan", member: "gray", guest: "grape" };

export const ParticipantPicker = ({ people, value, onChange, chairError = null, loading = false }: Props) => {
    const [guestName, setGuestName] = useState("");
    const [guestTitle, setGuestTitle] = useState("");
    const byKey = useMemo(() => new Map(people.map((p) => [p.key, p])), [people]);
    const chair = holderOf(value, "chair");
    const secretary = holderOf(value, "secretary");
    const memberKeys = value.filter((p) => p.role === "member").map((p) => p.key);
    // من سبق اختياره ثم غاب عن القائمة (سجلٌّ تغيّر) يبقى ظاهراً باسمه المحفوظ.
    const known = useMemo(() => {
        const extra = value.filter((p) => p.source !== "guest" && !byKey.has(p.key))
            .map((p) => ({ key: p.key, source: p.source, sourceLabel: p.sourceLabel || "", source_id: p.source_id || "", name: p.name, title: p.title, hasAccount: Boolean(p.hasAccount) }));
        return [...people, ...extra];
    }, [people, value, byKey]);
    const pick = (key: string | null) => (key ? known.find((p) => p.key === key) || null : null);

    const withoutAccount = value.filter((p) => !p.hasAccount).length;

    return (
        <Stack spacing="sm">
            <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                <Select
                    label="رئيس الاجتماع"
                    withAsterisk
                    searchable
                    clearable
                    nothingFound="لا نتائج"
                    placeholder={loading ? "جارٍ التحميل…" : "اختر من سجلات النادي"}
                    data={peopleOptions(known, secretary ? [secretary.key] : [])}
                    filter={(search, item) => filterPerson(search, item)}
                    value={chair?.key || null}
                    onChange={(key) => onChange(setChair(value, pick(key)))}
                    error={chairError}
                    maxDropdownHeight={280}
                    withinPortal
                />
                <Select
                    label="مقرر الاجتماع"
                    searchable
                    clearable
                    nothingFound="لا نتائج"
                    placeholder="يكتب المحضر ويدير الاجتماع"
                    data={peopleOptions(known, chair ? [chair.key] : [])}
                    filter={(search, item) => filterPerson(search, item)}
                    value={secretary?.key || null}
                    onChange={(key) => onChange(setSecretary(value, pick(key)))}
                    maxDropdownHeight={280}
                    withinPortal
                />
            </SimpleGrid>

            <MultiSelect
                label="الأعضاء المدعوّون"
                description="ابحث بالاسم — القائمة من إدارة النادي والفرق والجهاز الفني واللجان والجمعية العمومية"
                searchable
                clearable
                nothingFound="لا نتائج"
                placeholder="اختر الأعضاء"
                data={peopleOptions(known, [chair?.key, secretary?.key].filter(Boolean) as string[])}
                filter={(search, selected, item) => !selected && filterPerson(search, item)}
                value={memberKeys}
                onChange={(keys) => onChange(setMembers(value, keys, known))}
                maxDropdownHeight={300}
                withinPortal
            />

            <Paper withBorder radius="md" p="sm" sx={{ background: "#F9FAFB" }}>
                <Text size="sm" weight={600} mb={6}>ضيف من خارج النادي</Text>
                <Group spacing="xs" align="flex-end" noWrap sx={{ flexWrap: "wrap" }}>
                    <TextInput
                        sx={{ flex: 2, minWidth: 160 }}
                        size="xs"
                        placeholder="اسم الضيف"
                        aria-label="اسم الضيف"
                        value={guestName}
                        maxLength={150}
                        onChange={(event) => setGuestName(event.currentTarget.value)}
                    />
                    <TextInput
                        sx={{ flex: 1, minWidth: 120 }}
                        size="xs"
                        placeholder="الصفة (اختياري)"
                        aria-label="صفة الضيف"
                        value={guestTitle}
                        maxLength={100}
                        onChange={(event) => setGuestTitle(event.currentTarget.value)}
                    />
                    <Button
                        size="xs"
                        variant="light"
                        leftIcon={<UserPlus size={14} />}
                        disabled={!guestName.trim()}
                        onClick={() => { onChange(addGuest(value, guestName, guestTitle)); setGuestName(""); setGuestTitle(""); }}
                    >
                        إضافة ضيف
                    </Button>
                </Group>
            </Paper>

            {value.length ? (
                <Box>
                    <Group position="apart" mb={6}>
                        <Text size="sm" weight={600}>المشاركون ({value.length})</Text>
                        {withoutAccount ? <Text size="xs" color="dimmed">{withoutAccount} بلا حساب في المنصة: يُبلَّغون بغيرها</Text> : null}
                    </Group>
                    <Stack spacing={4}>
                        {value.map((p) => (
                            <Group key={p.key} position="apart" noWrap sx={{ borderBottom: "1px solid #F1F3F5", paddingBottom: 4 }}>
                                <Group spacing={8} noWrap sx={{ minWidth: 0 }}>
                                    <Badge size="sm" radius="sm" color={ROLE_COLORS[p.role]} variant={p.role === "member" ? "outline" : "filled"}>{ROLE_LABELS[p.role]}</Badge>
                                    <Text size="sm" lineClamp={1}>{p.name}</Text>
                                    {p.title ? <Text size="xs" color="dimmed" lineClamp={1}>{p.title}</Text> : null}
                                </Group>
                                <Tooltip label="إزالة">
                                    <ActionIcon size="sm" color="red" variant="subtle" aria-label={`إزالة ${p.name}`} onClick={() => onChange(removeParticipant(value, p.key))}>
                                        <Trash size={14} />
                                    </ActionIcon>
                                </Tooltip>
                            </Group>
                        ))}
                    </Stack>
                </Box>
            ) : (
                <Group spacing={6}><Plus size={14} color="#ADB5BD" /><Text size="sm" color="dimmed">لم يُختر أحد بعد</Text></Group>
            )}
        </Stack>
    );
};

export default ParticipantPicker;
