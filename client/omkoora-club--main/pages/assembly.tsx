import { useTheme } from "@emotion/react";
import {Box, Button, Container, Group, MantineTheme, Menu, Select, Stack, TextInput, Title} from "@mantine/core";
import {Lock, Plus, Search,} from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect } from "react";
import { useState } from "react";
import dayjs from "dayjs";
import { exportToExcel } from "../lib/helpers/export";
import {
    defaultDirection, DIRECTION_LABELS, matchesMember, MEMBER_SORTS, MEMBER_STATES, MemberSort, memberState,
    SortDirection, sortMembers,
} from "../lib/helpers/memberList";
import { DatePickerInput } from "@mantine/dates";
import { Calendar, Filter, Download } from "tabler-icons-react";

import {useAllAssembly, useAddClubPeopleToAssembly} from "../graphql";
import {Notyf} from "notyf";
import useStore from "../store/useStore";
import {AssemblyTable} from "../components/Tables";
import {
    AddAssemblyModal,
    DeleteAssemblyModal,
    RenewAssemblyModal,
    SearchAssemblyModal,
    UpdateAssemblyModal,
    ShowAssemblyTeamModal,
    UploadAssemblyBySheetModal
} from "../components/Modal";

export default function Assembly() {
    const userData = useStore((state: any) => state.userData);
    // states
    const theme = useTheme() as MantineTheme;
    const [openAddModal, setOpenAddModal] = useState<boolean>(false);
    const [openEditModal, setOpenEditModal] = useState<boolean>(false);
    const [openRenewModal, setOpenRenewModal] = useState<boolean>(false);
    const [openSearchModal, setOpenSearchModal] = useState<boolean>(false);
    const [openShowAssemblyTeam, setOpenShowAssemblyTeam] = useState<boolean>(false);
    const [openImportModal, setOpenImportModal] = useState<boolean>(false);

    const [openDeleteModal, setOpenDeleteModal] = useState<boolean>(false);
    const [searchValue, setSearchValue] = useState<string>("");
    const [selectedData, setSelectedData] = useState("");
    const [newStatus, setNewStatus] = useState("");
    const [allAssembly, setAllAssembly] = useState<any[]>([]);
    const [allAssemblySorting, setAllAssemblySorting] = useState<any[]>([]);
    const [statusFilter, setStatusFilter] = useState<string>("all");
    const [sort, setSort] = useState<MemberSort>("number");
    const [direction, setDirection] = useState<SortDirection>("asc");
    const [dateFrom, setDateFrom] = useState<Date | null>(null);
    const [dateTo, setDateTo] = useState<Date | null>(null);
    const [role, setRole] = useState(null);
    const [permissions, setPermissions] = useState([]);

    const [getAllAssembly, { loading, called, error, data: dataAllAssembly }] = useAllAssembly();
    const [addClubPeople, { loading: addingClubPeople }] = useAddClubPeopleToAssembly();

    // One-click: pull the club's players + technical staff + board members into
    // the general assembly (same record "إضافة عضو موجود" makes, in bulk).
    const handleAddClubPeople = async () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        const idClub = userData?.person?.clubManagement?.club?.id;
        if (!idClub) return;
        try {
            const res = await addClubPeople({ variables: { idClub } });
            const r = res?.data?.addClubPeopleToAssembly;
            notyf.success(`تمت إضافة ${r?.added ?? 0} إلى العضوية${r?.skipped ? ` (تخطّي ${r.skipped} مكرّر)` : ""}`);
            getAllAssembly({ variables: { idClub }, fetchPolicy: "no-cache" });
        } catch (e) {
            notyf.error("تعذّرت إضافة أعضاء النادي إلى العضوية");
        }
    };

    useEffect(() => {
        if (userData?.person?.clubManagement?.club?.id) {
            const idClub = userData?.person?.clubManagement?.club?.id;
            getAllAssembly({
                variables: {idClub},
                fetchPolicy: "no-cache"
            })
        }
        if (userData && "person" in userData && userData?.person?.clubManagement?.role !== null) {
            setRole(userData?.person?.clubManagement?.role)
        }

        if (userData && "permission" in userData && userData.permission !== null) {
            const permission = userData?.permission
            setPermissions(permission?.assembly?.split(","))
        }
    }, [userData])

    useEffect(() => {
        if (dataAllAssembly && "allAssemblyClub" in dataAllAssembly) {
            setAllAssembly([...dataAllAssembly.allAssemblyClub])
        }
    }, [dataAllAssembly])

    useEffect(() => {
        let filtered = allAssembly.filter((item: any) => matchesMember(item, searchValue));

        if (statusFilter !== "all") {
            filtered = filtered.filter((item: any) => memberState(item) === statusFilter);
        }

        // تاريخ الاشتراك نصّ «yyyy-MM-dd»، فيُقارَن نصّاً: لا كائن تاريخ لكل عضوٍ من عشرة آلاف.
        const from = dateFrom ? dayjs(dateFrom).format("YYYY-MM-DD") : null;
        const to = dateTo ? dayjs(dateTo).format("YYYY-MM-DD") : null;
        if (from || to) {
            filtered = filtered.filter(({ subscription_date: date }: any) =>
                Boolean(date) && (!from || date >= from) && (!to || date <= to));
        }

        setAllAssemblySorting(sortMembers(filtered, sort, direction, searchValue));
    }, [allAssembly, searchValue, statusFilter, sort, direction, dateFrom, dateTo]);

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);

    const handleSearchChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        setSearchValue(event.currentTarget.value);
    };

    const handleExport = () => {
        exportToExcel(allAssemblySorting, `سجل_العضوية_${dayjs().format('YYYY-MM-DD')}`);
    };

    const hasPermission = (permission: string) => {
        if (role && role === "1") {
            return true
        } else {
            if (permissions && permissions.length > 0) {
                const permissionChacked = permissions.filter((item: string) => item === permission)
                return permissionChacked.length > 0
            } else return false
        }
    }

    if (!hasPermission("1")) {
        return (
            <Box>
                <Head>
                    <title>طموح</title>
                </Head>
                <Container size={"xl"}>
                    <Stack justify={"center"} align={"center"} h={"calc(100vh - 200px)"}>
                        <Lock color={theme.colors.gray[4]} size={100} strokeWidth={1.5} />
                        <Title size={"h5"} color={theme.colors.gray[5]} >ليس لديك الاذن بإكتشاف محتوى الصفحة</Title>
                    </Stack>
                </Container>
            </Box>
        );
    }

    return (
        <Box>
            <Head><title>طموح</title></Head>
            <Container size={"xl"}>
                <Box mb={20} mt={"20px"}>
                    <Stack spacing="md">
                        <Group position={"apart"}>
                            <Group spacing="xs">
                                <TextInput 
                                    value={searchValue} 
                                    icon={<Search color={theme.colors.gray[4]} size={16} />} 
                                    placeholder="البحث بالاسم أو الرقم المدني أو رقم العضوية"
                                    onChange={handleSearchChange}
                                    sx={{ width: 250 }}
                                />
                                
                                <Menu shadow="md" width={300} position="bottom-start" closeOnItemClick={false}>
                                    <Menu.Target>
                                        <Button variant="outline" color="gray" leftIcon={<Filter size={16} />}>
                                            الفلترة والترتيب
                                        </Button>
                                    </Menu.Target>
                                    <Menu.Dropdown p="md">
                                        <Stack spacing="sm">
                                            <Select
                                                label="حالة العضوية"
                                                size="xs"
                                                data={MEMBER_STATES}
                                                value={statusFilter}
                                                onChange={(value) => setStatusFilter(value || "all")}
                                            />

                                            <Menu.Divider />
                                            <Menu.Label>تاريخ الاشتراك</Menu.Label>
                                            <Group grow>
                                                <DatePickerInput
                                                    clearable
                                                    placeholder="من"
                                                    value={dateFrom}
                                                    onChange={setDateFrom}
                                                    icon={<Calendar size={16} />}
                                                    size="xs"
                                                />
                                                <DatePickerInput
                                                    clearable
                                                    placeholder="إلى"
                                                    value={dateTo}
                                                    onChange={setDateTo}
                                                    icon={<Calendar size={16} />}
                                                    size="xs"
                                                />
                                            </Group>

                                            <Menu.Divider />
                                            <Select
                                                label="الترتيب حسب"
                                                size="xs"
                                                data={MEMBER_SORTS}
                                                value={sort}
                                                onChange={(value) => {
                                                    if (!value) return;
                                                    setSort(value as MemberSort);
                                                    setDirection(defaultDirection(value as MemberSort));
                                                }}
                                            />
                                            <Group grow>
                                                {(["asc", "desc"] as SortDirection[]).map((way) => (
                                                    <Button key={way} size="xs" variant={direction === way ? 'filled' : 'outline'} onClick={() => setDirection(way)}>
                                                        {DIRECTION_LABELS[sort][way]}
                                                    </Button>
                                                ))}
                                            </Group>
                                        </Stack>
                                    </Menu.Dropdown>
                                </Menu>
                            </Group>

                            <Group position={"right"}>
                                <Button
                                    leftIcon={<Download size={18} />}
                                    variant="outline"
                                    color="primary"
                                    onClick={handleExport}
                                    disabled={allAssemblySorting.length === 0}
                                >
                                    تصدير إكسل
                                </Button>

                                {hasPermission("7")
                                    ? <Button
                                        rightIcon={<Search size={16} strokeWidth="3" />}
                                        sx={{ fontWeight: 500 }}
                                        onClick={() => setOpenShowAssemblyTeam(true)}
                                        color={"primary"}
                                    >
                                        عرض عضوية فريق
                                    </Button>
                                    : null
                                }

                                {hasPermission("2")
                                    ? <Menu shadow="md" width={200}>
                                        <Menu.Target>
                                            <Button
                                                rightIcon={<Plus size={16} strokeWidth="3" />}
                                                sx={{ fontWeight: 500 }}
                                                color={"primary"}
                                            >
                                                إضافة عضو للعضوية
                                            </Button>
                                        </Menu.Target>
                                        <Menu.Dropdown>
                                            <Menu.Item onClick={() => setOpenAddModal(true)}>إضافة عضو غير موجود</Menu.Item>
                                            <Menu.Item onClick={() => setOpenSearchModal(true)} >إضافة عضو موجود</Menu.Item>
                                            <Menu.Item onClick={() => setOpenImportModal(true)}>استيراد من إكسل</Menu.Item>
                                            <Menu.Divider />
                                            <Menu.Item color="teal" disabled={addingClubPeople} onClick={handleAddClubPeople}>
                                                إضافة اللاعبين والجهاز الفني والمجلس
                                            </Menu.Item>
                                        </Menu.Dropdown>
                                    </Menu>
                                    : null
                                }
                            </Group>
                        </Group>
                    </Stack>
                </Box>

                <AssemblyTable
                    loading={loading || !called}
                    list={allAssemblySorting}
                    search={searchValue}
                    setOpenDeleteModal={setOpenDeleteModal}
                    setOpenEditModal={setOpenEditModal}
                    setOpenRenewModal={setOpenRenewModal}
                    setSelectedRow={setSelectedData}
                    setNewStatus={setNewStatus}

                    hasPermission={hasPermission}
                />
            </Container>

            {/* Portal Components */}
            <SearchAssemblyModal
                title="البحث عن عضو"
                setOpenAddModal={setOpenAddModal}
                setSelectedData={setSelectedData}
                opened={openSearchModal}
                onClose={() => setOpenSearchModal(false)}
            />

            <AddAssemblyModal title="إضافة عضو للعضوية" setSelectedData={setSelectedData} data={selectedData} opened={openAddModal} onClose={() => setOpenAddModal(false)} />
            <UpdateAssemblyModal title="تعديل معلومات العضو" data={selectedData} opened={openEditModal} onClose={() => setOpenEditModal(false)} />
            <DeleteAssemblyModal title="" data={selectedData} opened={openDeleteModal} onClose={() => setOpenDeleteModal(false)} />
            <RenewAssemblyModal title="تجديد اشتراك العضو" data={selectedData} opened={openRenewModal} onClose={() => setOpenRenewModal(false)} />

            <ShowAssemblyTeamModal title="عضوية الفريق" opened={openShowAssemblyTeam} onClose={() => setOpenShowAssemblyTeam(false)} hasPermission={hasPermission} />

            <UploadAssemblyBySheetModal
                title=""
                opened={openImportModal}
                onClose={() => setOpenImportModal(false)}
                onImported={() => {
                    const idClub = userData?.person?.clubManagement?.club?.id;
                    if (idClub) getAllAssembly({ variables: { idClub }, fetchPolicy: "no-cache" });
                }}
            />
        </Box>
    );
}