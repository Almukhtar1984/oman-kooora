import { Box,Button,Grid,Group,Select } from "@mantine/core";
import { useForm } from "@mantine/form";
import { IconCheck,IconX } from "@tabler/icons-react";
import { Notyf } from "notyf";
import { useEffect,useState } from "react";
import { AllLeagues,useAddParticipatingTeams,useAllTeams } from "../../graphql";
import Modal,{ Props as ModalProps } from "./Modal";
import { fillClubTeams, leagueClubId, optionsFor, TeamOption, TeamScope, teamOptions } from "../../lib/helpers/teamScope";
import { TeamScopeSwitch } from "./TeamScopeSwitch";

const {Col} = Grid

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

const ABC = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"]

export const AddParticipating = ({data, ...props}: Props) => {
    const {getInputProps, reset, onSubmit, values, insertListItem, setFieldValue} = useForm({
        initialValues: {teams: []}
    });
    const [createParticipatingTeams] = useAddParticipatingTeams();
    const [allTeams, setAllTeams] = useState<TeamOption[]>([]);
    // دورة النادي تفتح على فرقه، وفرق الأندية الأخرى في التبويب الثاني.
    const idClub = leagueClubId(data);
    const [scope, setScope] = useState<TeamScope>("internal");

    const [getAllTeams] = useAllTeams();

    useEffect(() => {
        if (data !== null && props.opened) {
            for (let i = 0; i < data.numberTeams; i++) {
                insertListItem("teams", {group: "", id_team: "", id_league: data.id})
            }
        }
    }, [data, insertListItem, props.opened])

    useEffect(() => {
        if (props.opened) {
            getAllTeams({
                fetchPolicy: "cache-and-network",
                onCompleted: ({allTeams}) => setAllTeams(teamOptions(allTeams))
            })
        }
    }, [getAllTeams, props.opened])

    // «تحديد كل فرق النادي»: فرق النادي التي لم تُدعَ تملأ الصفوف الفارغة بمجموعةٍ افتراضية.
    const onPickClubTeams = () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        const filled = fillClubTeams(values.teams as any[], allTeams, idClub, {
            invited: (data?.participatingTeams || []).map((entry: any) => entry?.team?.id).filter(Boolean),
            numberGroups: data?.numberGroups,
            unlimited: !(Number(data?.numberTeams) > 0),
        });
        if (!filled.filled) {
            notyf.error("لا فريق من ناديك بقي بلا دعوة — أو لا صف فارغ")
            return
        }
        setFieldValue("teams", filled.rows as any)
        if (filled.left > 0) notyf.error(`بقي ${filled.left} من فرق النادي بلا صف — زد عدد فرق الدورة من «تعديل دورة»`)
    };

    const onFormSubmit = ({teams}: any) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });

        // Skip the placeholder rows the modal pre-fills up to numberTeams —
        // without this guard the backend bulkCreate would reject the whole
        // batch on the first row with empty id_team/group.
        const cleaned = (teams || []).filter((t: any) => t?.id_team && t?.group && t?.id_league)

        if (cleaned.length === 0) {
            notyf.error("اختر الفريق والمجموعة لصف واحد على الأقل")
            return
        }

        createParticipatingTeams({
            variables: {
                content: cleaned
            },
            refetchQueries: [AllLeagues],
            awaitRefetchQueries: false,
            onCompleted: () => {
                closeModal();
                notyf.success("تم اضافة الفرق")
            },
            onError: (err) => {
                notyf.error(err?.message || "فشل إضافة الفرق")
            }
        })
    };

    const closeModal = () => {
        props.onClose();
        reset();
        setScope("internal");
    };

    return (
        <Modal
            {...props} onClose={closeModal}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group justify={"left"} gap={"xs"}>
                        <Button variant="outline" rightSection={<IconX size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                        <Button rightSection={<IconCheck size={15} />} type="submit" form="submit_form">تأكيد</Button>
                    </Group>
                </Box>
            }
        >
            <Box style={({ colors }) => ({padding: 20})}>
                <TeamScopeSwitch options={allTeams} idClub={idClub} value={scope} onChange={setScope} />
                {idClub && scope === "internal" && (
                    <Group justify="flex-start" mb="md">
                        <Button variant="light" size="xs" onClick={onPickClubTeams}>تحديد كل فرق النادي</Button>
                    </Group>
                )}
                <form onSubmit={onSubmit(onFormSubmit)} id="submit_form">
                    {values.teams.map((item: any, index) => (
                        <Grid key={index} gutter={20}>
                            <Col span={9} >
                                <Select
                                    label={`اسم الفريق ${index+1}`}
                                    placeholder="اختر الفريق"
                                    withAsterisk
                                    searchable
                                    nothingFoundMessage="لا توجد نتائج"
                                    data={optionsFor(allTeams, idClub, scope, item.id_team)}
                                    {...getInputProps(`teams.${index}.id_team`)}
                                />
                            </Col>
                            <Col span={3} >
                                <Select
                                    label="المجموعة"
                                    placeholder="اختر المجموعة"
                                    data={ABC.slice(0, data?.numberGroups)}
                                    withAsterisk
                                    {...getInputProps(`teams.${index}.group`)}
                                />
                            </Col>
                        </Grid>
                    ))}
                </form>
            </Box>
        </Modal>
    );
};
