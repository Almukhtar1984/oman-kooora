import {ActionIcon, Divider, Group, Menu, Tooltip, Button} from '@mantine/core';
import {
    IconDotsVertical,
    IconEdit,
    IconTrash,
    IconInfoCircle,
    IconPlus
} from '@tabler/icons-react';
import DataTable, {TableStyles} from 'react-data-table-component';
import dayjs from "dayjs";
import { GiSoccerBall } from "react-icons/gi";
import isInscriptionActive from "../../lib/helpers/isInscriptionActive"
import { openPrint } from "../../lib/helpers/openPrint"
import { LeagueCard } from "../Card/LeagueCard"
import { InvitationAnswer } from "../League/InvitationAnswer"
import { useMediaQuery } from "@mantine/hooks";
const customStyles: TableStyles = {
    headCells: {
        style: {
            fontWeight: 800,
            fontSize: 14,
        },
    },
    table: {
        style: {
            minHeight: 380
        },
    }
};

//data

type Props = {
    setSelectedData: (id: string) => void;
    setOpenShowGroupsModal: (status: boolean) => void;
    setOpenShowMatchsModal: (status: boolean) => void;

    setOpenEditModal: (status: boolean) => void;
    setOpenDeleteModal: (status: boolean) => void;

    setOpenAddParticipatingModal: (status: boolean) => void;
    setOpenEditParticipatingModal: (status: boolean) => void;
    setOpenAddMatchModal: (status: boolean) => void;

    setOpenAddParticipatingPlayersModal: (status: boolean) => void;
    setOpenAddParticipatingTechnicalStaffModal: (status: boolean) => void;
    idTeam: (id: string) => void;
    data?: any;
};

export const LeaguesTabel = ({data, setSelectedData, setOpenShowGroupsModal, setOpenShowMatchsModal, setOpenAddParticipatingPlayersModal, setOpenAddParticipatingTechnicalStaffModal, idTeam}: Props) => {
    const isMobile = useMediaQuery("(max-width: 768px)");
    const columns = [
        {name: 'اسم الدورة', selector: (row: any, index: number) => row.name, width: "120px" },
        {name: 'الوصف', selector: (row: any) => row.description, width: "auto" },
        {name: 'عدد الفرق', selector: (row: any) => row.numberTeams, width: "100px" },
        {
            name: 'اللاعبين المحترفين',
            selector: (row: any) => row.externalplayer ?? 0,
            width: "150px"
          },
        {name: 'عدد المجموعة', selector: (row: any) => row.numberGroups, width: "130px" },
        {
            name: ' نهاية التسجيل',
            selector: (row: any) => {
                const inscriptionExpiryDate = dayjs(row.inscriptionExpiryDate);
                const today = dayjs();
    
                const daysLeft = inscriptionExpiryDate.diff(today, 'day');
                return daysLeft > 0 ? `باقي ${daysLeft} أيام` : "التسجيل مغلق";
            },
            width: "150px"
        },
        {name: 'تاريخ البداية', selector: (row: any) => row.startDate, width: "120px" },
        {name: 'تاريخ النهاية', selector: (row: any) => row.expiryDate, width: "120px" },
        {
            // ردّ الفريق ظاهراً: «مشارك» و«غير مشارك» لدعوةٍ تنتظر، ثم حالته بعد الردّ.
            // ودورةٌ لم يُدعَ إليها الفريق تصل من ناديه (allLeaguesTeam): الدعوة عند النادي.
            name: 'المشاركة',
            cell: (row: any) => <InvitationAnswer league={row} idTeam={idTeam} layout="table" />,
            width: "120px"
        },
        {
            cell: (row: any) => {
                const team = (row.participatingTeams ?? []).find((t: any) => t?.team?.id === idTeam);

                return (
                    <Group style={{gap:'5px',flexWrap:'nowrap'}} >
                        {row.matchs && row.matchs.length > 0
                            ? <Tooltip label={"عرض المباريات"}>
                                <ActionIcon
                                    variant={"transparent"} color={"dark"}
                                    onClick={() => {
                                        setSelectedData(row);
                                        setOpenShowMatchsModal(true);
                                    }}
                                >
                                    <GiSoccerBall size={"1.125rem"} />
                                </ActionIcon>
                            </Tooltip>
                            : null
                        }

                        {row.participatingTeams && row.participatingTeams.length > 0
                            ? <Tooltip label={"عرض المجموعات"}>
                                <ActionIcon
                                    variant={"transparent"} color={"dark"}
                                    onClick={() => {
                                        setSelectedData(row);
                                        setOpenShowGroupsModal(true);
                                    }}
                                >
                                    <IconInfoCircle size={"1.125rem"} />
                                </ActionIcon>
                            </Tooltip>
                            : null
                        }

                        <Menu withinPortal shadow="md" width={180}>
                            <Menu.Target>
                                <ActionIcon variant={"light"} color={"dark"}>
                                    <IconDotsVertical size="1.125rem" />
                                </ActionIcon>
                            </Menu.Target>

                            <Menu.Dropdown>

                                {row.participatingTeams && row.participatingTeams.length > 0
                                    ? <Menu.Item
                                        onClick={() => {
                                            setSelectedData(row);
                                            setOpenShowGroupsModal(true);
                                        }}
                                    >عرض المجموعات</Menu.Item>
                                    : null
                                }

                                {row.matchs && row.matchs.length > 0
                                    ? <Menu.Item
                                        onClick={() => {
                                            setSelectedData(row);
                                            setOpenShowMatchsModal(true);
                                        }}
                                    >عرض المباريات</Menu.Item>
                                    : null
                                }

                                {/* Print this team's players in this competition as a PDF.
                                    Uses the optimized team-cards route (compressed images
                                    + "preparing" screen) so the file is ready fast. */}
                                {row.participatingTeams && row.participatingTeams.length > 0 && team?.id
                                    ? <Menu.Item
                                        onClick={() => { openPrint(`/team-cards/${team.id}/all`); }}
                                    >طباعة لاعبين</Menu.Item>
                                    : null
                                }

                                {team?.status==="accepted" && dayjs(row.inscriptionExpiryDate).diff(dayjs(), "day") > 0 ?  <Divider  /> : ""}

                                {row.participatingTeams && row.participatingTeams.length && team && team.status === "accepted" && dayjs(row.inscriptionExpiryDate).diff(dayjs(), "day") > 0
                                
                                ? <Menu.Item
                                        onClick={() => {
                                            setSelectedData(row);
                                            setOpenAddParticipatingPlayersModal(true);
                                        }}
                                    >اضافة لاعبين</Menu.Item>
                                    : null
                                }

                                {row.participatingTeams && row.participatingTeams.length > 0 && team?.status==="accepted" && dayjs(row.inscriptionExpiryDate).diff(dayjs(), "day") > 0
                                    ? <Menu.Item
                                        onClick={() => {
                                            setSelectedData(row);
                                            setOpenAddParticipatingTechnicalStaffModal(true);
                                        }}
                                    >اضافة جهاز فني</Menu.Item>
                                    : null
                                }
                            </Menu.Dropdown>
                        </Menu>
                    </Group>
                );
            },
            allowOverflow: true,
            button: true,
            width: '100px'
        }
    ];
    
    
    
    if(isMobile ===true){
        return(<div>
            {data?.map((row: any) => (
       
                <>
       
                <LeagueCard
                    key={row.id}
                    idTeam={idTeam}
                    data={row}
                    onEditModal={()=>{}}
                    onDeleteModal={()=>{}}
                    onShowMatchesModal={setOpenShowMatchsModal}
                    onShowGroupsModal={setOpenShowGroupsModal}
                    onAddMatchModal={()=>{}}
                    onAddTeamModal={()=>{}}
                    setSelectedData = {setSelectedData}
                    setOpenGenerateMatchModal={()=>{}}
                    hasPermission={(permission: string) => true /* Adjust permission logic */}
                    setOpenAddParticipatingTechnicalStaffModal={setOpenAddParticipatingTechnicalStaffModal}
                    setOpenAddParticipatingPlayersModal={setOpenAddParticipatingPlayersModal}
                />
                </>
            ))}
        </div>)
    }   
   else{ return (
        <DataTable
            // @ts-ignore
            columns={columns}
            data={data}
            customStyles={customStyles}
            highlightOnHover
            pagination={true}
            paginationComponentOptions={{
                rowsPerPageText: "الاسطر في كل صفحة",
                rangeSeparatorText: "من"
            }}
        />
    );}
};
