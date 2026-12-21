import { Alert, Badge, Box, Button, Center, Col, Divider, Grid, Group, Image, Loader, ScrollArea, Select, Text, Stack, TextInput } from "@mantine/core";
import {AlertTriangle, ArrowRight, Check, InfoCircle, Search, X} from "tabler-icons-react";
import React, {useEffect, useMemo, useState} from "react";
import { useDebouncedValue } from "@mantine/hooks";
import Modal, { Props as ModalProps } from "./Modal";
import {useAllTeams, useAssociatePlayer, useGetPerson, useSearchClubMembers, useSearchPersons} from "../../graphql";
import useStore from "../../store/useStore";
import {Notyf} from "notyf";
import { ClubMemberResults, fullNameOf } from "../Search/ClubMemberResults";
import { SEARCH_DEBOUNCE_MS, isSearchable, normalizeSearchQuery } from "../../lib/helpers/searchQuery";

// بحث الشريط العلوي في لوحة النادي.
//
// كان يطلب الرقم المدني كاملاً ويقرأ سجلّ الأشخاص وحده: عضو الجمعية العمومية
// الذي حُذف سجلّه من اللاعبين لا يظهر، ولا شيء يقول «لا نتائج» (العميل،
// 2026-12-05). صار يبحث وهو يكتب، بالاسم أو الرقم المدني، في جمعية النادي وفي
// سجلّ الأشخاص معاً؛ واختيار شخص يفتح بطاقته كما كانت.

const personKind = (p: any) =>
    p?.member ? "عضو فريق"
        : p?.player ? "لاعب"
            : p?.technicalApparatus ? "جهاز فني"
                : p?.clubManagement ? "مجلس الإدارة"
                    : "غير مصنّف";

const personTeam = (p: any) =>
    p?.member?.team?.name || p?.player?.team?.name || p?.technicalApparatus?.team?.name || "";


type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

export const SearchPerson = (props: Props) => {
    const userData = useStore((state: any) => state.userData);
    const [query, setQuery] = useState("");
    const [debounced] = useDebouncedValue(normalizeSearchQuery(query), SEARCH_DEBOUNCE_MS);
    const [loading, setLoading] = useState(false);
    const [person, setPerson] = useState<any>(null);
    const [getPerson, {data, error}] = useGetPerson();
    const [searchPersons, {data: personsData, loading: loadingPersons}] = useSearchPersons();
    const [searchMembers, {data: membersData, loading: loadingMembers, refetch: refetchMembers}] = useSearchClubMembers();

    // A person the club finds by civil number is often already in the system but
    // attached to nothing — "مسجّل سابقاً" with no way forward. The club can now
    // pick one of its own teams and put them on it.
    const idClub = userData?.person?.clubManagement?.club?.id;
    const [getAllTeam, {data: dataAllTeams}] = useAllTeams();
    const [associatePlayer] = useAssociatePlayer();
    const [teamId, setTeamId] = useState<string | null>(null);
    const [attaching, setAttaching] = useState(false);

    useEffect(() => {
        if (idClub) getAllTeam({variables: {idClub}});
    }, [idClub]);

    const clubTeams = useMemo(
        () => (dataAllTeams?.allTeam || []).map((t: any) => ({label: t.name, value: t.id})),
        [dataAllTeams]
    );

    // Only a player record that hangs on no team can be attached from here.
    const attachable = Boolean(person?.player?.id && !person?.player?.team);

    // Which record the result is really about, in the same order the fields below
    // read it. Team names repeat across clubs (فريق الجزيرة exists in three), so
    // the club this team belongs to decides what the searching club may do, and
    // it has to be said out loud: a registration in the wrong same-named team
    // looks exactly like a correct one until the club name is read.
    const record = person?.member || person?.player || person?.technicalApparatus || null;
    const recordTeam = record?.team || null;
    const recordClubId = recordTeam?.club?.id || null;
    const recordClubName = recordTeam?.club?.name || "";
    const inAnotherClub = Boolean(recordClubId && idClub && recordClubId !== idClub);
    const statusLabel = ({
        accepted: "معتمد",
        waiting: "بانتظار اعتماد الفريق",
        waiting_club: "بانتظار اعتماد النادي",
        rejected: "مرفوض",
        suspended: "موقوف",
    } as Record<string, string>)[record?.status || ""] || "";

    const handleAttach = () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        if (!teamId) { notyf.error("اختر الفريق أولاً"); return; }
        setAttaching(true);
        associatePlayer({
            variables: {id_player: person?.player?.id, id_team: teamId},
            onCompleted: () => {
                setAttaching(false);
                notyf.success("تم ضمّ اللاعب إلى الفريق");
                closeModal();
            },
            onError: () => {
                setAttaching(false);
                notyf.error("تعذّر ضمّ اللاعب");
            },
        });
    };

    useEffect(() => {
        // بطاقة فارغة لا تمحو الشخص الذي اختاره النادي من النتائج.
        if (data?.person) {
            setPerson(data.person)
        }
    }, [data])

    // يبحث وهو يكتب: بحث واحد عند كل توقّف عن الكتابة.
    const active = isSearchable(debounced);
    useEffect(() => {
        if (!props.opened || !active) return;
        setPerson(null);
        searchPersons({ variables: { query: debounced } });
        searchMembers({ variables: { query: debounced } });
    }, [debounced, props.opened]);

    const people: any[] = active ? personsData?.searchPersons || [] : [];
    const members: any[] = active ? membersData?.searchClubMembers || [] : [];
    const searching = active && (loadingPersons || loadingMembers);
    const searched = active && !searching && Boolean(personsData || membersData);

    // بطاقة الشخص الكاملة (ناديه وفريقه وحالته) تُقرأ برقمه المدني عند اختياره.
    const openPerson = (p: any) => {
        if (!p?.card_number) { setPerson(p); return; }
        setLoading(true);
        getPerson({
            variables: { cardNumber: p.card_number },
            fetchPolicy: "network-only",
            onCompleted: (res: any) => {
                setLoading(false);
                setPerson(res?.person || p);
            },
            onError: () => {
                setLoading(false);
                setPerson(p);
            },
        });
    };

    const closeModal = () => {
        setLoading(false)
        setTeamId(null)
        setPerson(null)
        setQuery("")
        props.onClose();
    };

    
    return (
        <Modal
            size="lg"
            {...props} onClose={closeModal}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                    </Group>
                </Box>
            }
        >
            <Box sx={({ colors }) => ({padding: 20})}>
                    <Grid gutter={20}>
                        <Col span={12} >
                            <TextInput
                                placeholder="اكتب الاسم أو الرقم المدني — تظهر النتائج وأنت تكتب"
                                w={"100%"}
                                data-autofocus
                                icon={<Search size={18} />}
                                rightSection={searching || loading ? <Loader size="xs" color="cyan" /> : null}
                                value={query}
                                onChange={(event) => setQuery(event.currentTarget.value)}
                            />
                        </Col>
                        {person
                            ? <Col span={12} >
                                {active && (people.length > 0 || members.length > 0) && (
                                    <Button variant="subtle" size="xs" mb={8} px={4} leftIcon={<ArrowRight size={14} />} onClick={() => setPerson(null)}>
                                        رجوع إلى النتائج
                                    </Button>
                                )}
                                <Box>
                                    <Grid gutter={20}>
                                        <Col span={3} >
                                            {person?.personal_picture
                                                ? <Image src={`${process.env.NEXT_PUBLIC_UPLOAD_URL}/images/${person?.personal_picture}`} alt="" />
                                                : <Image src={"/profile-blank.jpg"} alt="" />
                                            }
                                        </Col>
                                        <Col span={8} >
                                            <Stack spacing={8}>
                                                <Group w={"100%"} noWrap={true}>
                                                    <Text color="gray.7" fw={"bold"} size={"sm"}>الاسم الكامل :</Text>
                                                    <Text color="gray.7" size={"sm"}>{`${person?.first_name} ${person?.second_name} ${person?.third_name} ${person?.tribe}`}</Text>
                                                </Group>
                                                <Group w={"100%"} noWrap={true}>
                                                    <Text color="gray.7" fw={"bold"} size={"sm"}>رقم الهاتف :</Text>
                                                    <Text color="gray.7" size={"sm"}>{person?.phone}</Text>
                                                </Group>
                                                <Group w={"100%"} noWrap={true}>
                                                    <Text color="gray.7" fw={"bold"} size={"sm"}>الرقم المدني :</Text>
                                                    <Text color="gray.7" size={"sm"}>{person?.card_number}</Text>
                                                </Group>
                                                <Group w={"100%"} noWrap={true}>
                                                    <Text color="gray.7" fw={"bold"} size={"sm"}>تاريخ الميلاد :</Text>
                                                    <Text color="gray.7" size={"sm"}>{person?.date_birth}</Text>
                                                </Group>
                                                <Group w={"100%"} noWrap={true}>
                                                <Text color="gray.7" fw={"bold"} size={"sm"}>نوع الشخص :</Text>
                                                <Text color="gray.7" size={"sm"}>{
                                                    person?.member ? "عضو مجلس ادارة"
                                                        : person?.player ? "لاعب"
                                                            : person?.technicalApparatus ? "تقني فني"
                                                            : ""
                                                }</Text>
                                            </Group>
                                            </Stack>
                                        </Col>

                                        <Col span={6} >
                                            <Group w={"100%"} noWrap={true}>
                                                <Text color="gray.7" fw={"bold"} size={"sm"}>النادي :</Text>
                                                <Text color={inAnotherClub ? "red.7" : "gray.7"} fw={inAnotherClub ? 600 : 400} size={"sm"}>
                                                    {recordClubName}
                                                </Text>
                                                {inAnotherClub && <Badge color="red" variant="light" size="sm">نادٍ آخر</Badge>}
                                            </Group>
                                        </Col>
                                        <Col span={6} >
                                            <Group w={"100%"} noWrap={true}>
                                                <Text color="gray.7" fw={"bold"} size={"sm"}>الفريق :</Text>
                                                <Text color="gray.7" size={"sm"}>
                                                    {recordTeam?.name || ""}
                                                    {recordClubName ? ` — ${recordClubName}` : ""}
                                                </Text>
                                            </Group>
                                        </Col>
                                    </Grid>

                                    {attachable ? (
                                        <Box mt={16}>
                                            <Divider mb={12} />
                                            <Alert variant="light" color="yellow" icon={<InfoCircle size={16} />} mb={12}>
                                                هذا اللاعب مسجّل في المنصّة لكنه غير منضم لأي فريق — اختر الفريق لضمّه إليه.
                                            </Alert>
                                            <Group align="flex-end" noWrap>
                                                <Select
                                                    w="100%"
                                                    withinPortal
                                                    searchable
                                                    label="الفريق"
                                                    placeholder="اختر الفريق"
                                                    data={clubTeams}
                                                    value={teamId}
                                                    onChange={setTeamId}
                                                    nothingFound="لا توجد فرق لهذا النادي"
                                                />
                                                <Button
                                                    color="blue"
                                                    leftIcon={<Check size={16} />}
                                                    loading={attaching}
                                                    disabled={!teamId}
                                                    onClick={handleAttach}
                                                >
                                                    ضمّ اللاعب
                                                </Button>
                                            </Group>
                                        </Box>
                                    ) : inAnotherClub ? (
                                        <Alert variant="light" color="red" icon={<AlertTriangle size={16} />} mt={16}>
                                            <Text size="sm" fw={600} mb={4}>
                                                هذا الشخص مسجَّل في نادٍ آخر: {recordTeam?.name} — {recordClubName}
                                                {statusLabel ? ` (${statusLabel})` : ""}
                                            </Text>
                                            <Text size="xs">
                                                انتبه: أسماء الفرق تتكرر بين الأندية، فقد يكون التسجيل وقع في فريق يحمل نفس
                                                الاسم لكنه يتبع نادياً آخر. ضمّه إلى أحد فرقك يتم بطلب انتقال من صفحة
                                                انتقالات اللاعبين؛ وإن كان تسجيله في النادي الآخر خطأً فيلزم أن يحرّره ذلك
                                                النادي أو يرفض طلبه أولاً.
                                            </Text>
                                        </Alert>
                                    ) : person?.player?.team ? (
                                        <Alert variant="light" color="blue" icon={<InfoCircle size={16} />} mt={16}>
                                            هذا اللاعب منضم بالفعل إلى {person?.player?.team?.name} — النقل يتم من صفحة انتقالات اللاعبين.
                                        </Alert>
                                    ) : null}
                                </Box>
                            </Col>
                            : <Col span={12} >
                                {!active ? (
                                    <Text size="sm" color="gray.5" ta="center" py="md">
                                        يبحث في الجمعية العمومية لناديك وفي اللاعبين والجهاز الفني والأعضاء.
                                    </Text>
                                ) : searching && !people.length && !members.length ? (
                                    <Center py="lg"><Loader size="sm" color="cyan" /></Center>
                                ) : searched && !people.length && !members.length ? (
                                    <Text size="sm" color="gray.6" ta="center" py="lg">لا توجد نتائج مطابقة لـ«{debounced}»</Text>
                                ) : (
                                    <Stack spacing={12}>
                                        {members.length > 0 && (
                                            <ClubMemberResults
                                                members={members}
                                                onAttached={() => refetchMembers?.()}
                                            />
                                        )}
                                        {members.length > 0 && people.length > 0 && (
                                            <Divider label="أشخاص في النظام" labelPosition="center" />
                                        )}
                                        {people.length > 0 && (
                                            <ScrollArea.Autosize mah={320}>
                                                <Stack spacing={8}>
                                                    {people.map((p: any) => (
                                                        <Box
                                                            key={p.id}
                                                            role="button"
                                                            onClick={() => openPerson(p)}
                                                            sx={({ colors, radius }) => ({
                                                                borderRadius: radius.md,
                                                                cursor: "pointer",
                                                                padding: "10px 12px",
                                                                border: "1px solid " + colors.gray[2],
                                                                "&:hover": { borderColor: colors.cyan[4], background: colors.cyan[0] },
                                                            })}
                                                        >
                                                            <Group position="apart" noWrap>
                                                                <Box>
                                                                    <Text size="sm" weight={600} color="gray.8" lineClamp={1}>{fullNameOf(p)}</Text>
                                                                    <Group spacing={8} mt={2}>
                                                                        {p.card_number || p.card_last4 ? <Text size="xs" color="gray.5">الرقم المدني: {p.card_number || `••••${p.card_last4}`}</Text> : null}
                                                                        {personTeam(p) ? <Text size="xs" color="gray.5">· {personTeam(p)}</Text> : null}
                                                                    </Group>
                                                                </Box>
                                                                <Badge color="cyan" variant="light" radius="sm">{personKind(p)}</Badge>
                                                            </Group>
                                                        </Box>
                                                    ))}
                                                </Stack>
                                            </ScrollArea.Autosize>
                                        )}
                                    </Stack>
                                )}
                            </Col>
                        }
                    </Grid>
            </Box>
        </Modal>
    );
};