import {Accordion, Box, Button, Checkbox, Col, Divider, FileInput, Grid, Group, PasswordInput, Select, Switch,} from "@mantine/core";
import {Calendar, Check, ChevronDown, Plus, X} from "tabler-icons-react";
import React, {useEffect, useState} from "react";
import TextInput from "../Input/TextInput";
import Modal, { Props as ModalProps } from "./Modal";
import {AllTechnicals, useMember, useChangeStatusMember, useUpdateMember, useAdminUpdateMember, useUpdatePermission, useUpdateClubManagement, AllClubManagement, usePermission, useClubManagement} from "../../graphql";
import { MeetingScopeField } from "../Permissions/MeetingScopeField";
import { scopeFromStored, scopeProblem } from "../../lib/helpers/meetingScope";
import useStore from "../../store/useStore";
import {DateInput, DatePicker} from "@mantine/dates";
import { useForm } from '../../lib/form';
import dayjs from "dayjs";
import { Notyf } from "notyf";
import { dateForSave, parseDate } from "../../lib/helpers/date";

type Props = {
    id: string;
} & ModalProps;

const init = {
    // قبل أن يصل السجلّ: فارغ، لا تاريخ اليوم.
    membership_date: null as Date | null,
    membership_date_end: null as Date | null,
    person: {
        first_name: "",
        second_name: "",
        third_name: "",
        tribe: "",
        phone: "",
        card_number: "",
        date_birth: null as Date | null,
    },
    user: {
        email: "",
        password: ""
    },
}

export const UpdatePowerModal = ({id, opened, ...props}: Props) => {
    const userData = useStore((state: any) => state.userData);
    const form = useForm({
        initialValues: init
    });
    const [idPerson, setIdPerson] = useState("");
    const [idPermissions, setIdPermissions] = useState("");
    const [updateAdminMember] = useUpdateClubManagement();
    const [updatePermission] = useUpdatePermission();

    const [teams, setTeams] = useState<string[]>([]);
    const [members, setMembers] = useState<string[]>([]);
    const [technicals, setTechnicals] = useState<string[]>([]);
    const [players, setPlayers] = useState<string[]>([]);
    const [transferPlayers, setTransferPlayers] = useState<string[]>([]);
    const [loanPlayers, setLoanPlayers] = useState<string[]>([]);
    const [assembly, setAssembly] = useState<string[]>([]);
    const [inbox, setInbox] = useState<string[]>([]);
    const [outbox, setOutbox] = useState<string[]>([]);
    const [meeting, setMeeting] = useState<string[]>([]);
    const [meetingScope, setMeetingScope] = useState<string[]>(["all"]);
    const [blogs, setBlogs] = useState<string[]>([]);
    const [forms, setForms] = useState<string[]>([]);
    const [permissions, setPermissions] = useState<string[]>([]);
    const [leagues, setLeagues] = useState<string[]>([]);

    const [getClubManagement, { loading, error, data: dataClubManagement }] = useClubManagement();

    useEffect(() => {
        if (id && id !== "") {
            getClubManagement({
                variables: {id},
                fetchPolicy: "network-only"
            })
        }
    }, [id, opened])

    useEffect(() => {
        if (dataClubManagement && "clubManagement" in dataClubManagement && dataClubManagement.clubManagement !== null) {
            const clubManagement = dataClubManagement.clubManagement
            form.setValues({
                membership_date: parseDate(clubManagement?.membership_date),

                membership_date_end: parseDate(clubManagement?.membership_date_end),
                person: {
                    first_name: clubManagement?.person?.first_name,
                    second_name: clubManagement?.person?.second_name,
                    third_name: clubManagement?.person?.third_name,
                    tribe: clubManagement?.person?.tribe,
                    card_number: clubManagement?.person?.card_number,
                    date_birth: parseDate(clubManagement?.person?.date_birth),
                    phone: clubManagement?.person?.phone
                },
                user: {
                    email: clubManagement?.person?.user?.email,
                    password: ""
                }
            })
            setIdPerson(clubManagement?.person?.id)

            const permission = clubManagement?.person?.user?.permission
            console.log("clubManagement",clubManagement)
            console.log("permission",permission)
            setIdPermissions(permission?.id)

            setTeams(permission?.teams?.split(","))
            setMembers(permission?.members?.split(","))
            setTechnicals(permission?.technicals?.split(","))
            setPlayers(permission?.players?.split(","))
            setTransferPlayers(permission?.transfer_players?.split(","))
            setLoanPlayers(permission?.loan_players?.split(","))
            setAssembly(permission?.assembly?.split(","))
            setInbox(permission?.inbox?.split(","))
            setOutbox(permission?.outbox?.split(","))
            setMeeting(permission?.meeting?.split(","))
            setMeetingScope(scopeFromStored(permission?.meeting_scope))
            setBlogs(permission?.blogs?.split(","))
            setForms(permission?.forms?.split(","))
            setPermissions(permission?.permissions?.split(","))
            setLeagues(permission?.leagues?.split(",") || [])
        }
    }, [dataClubManagement])

    const onSubmit = (data: any) => {
        const {membership_date, membership_date_end, person, user } = data
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        const scopeError = idPermissions !== undefined ? scopeProblem(meetingScope) : null;
        if (scopeError) {
            notyf.open({ message: scopeError, type: "error", duration: 8000 });
            return;
        }

        updateAdminMember({
            variables: {
                id,
                idPerson: idPerson,

                content: {
                    // الفارغ يبقى فارغاً، وما لم يُلمس يبقى كما هو (lib/helpers/date: dateForSave).
                    membership_date: dateForSave(membership_date, dataClubManagement?.clubManagement?.membership_date),
                    membership_date_end: dateForSave(membership_date_end, dataClubManagement?.clubManagement?.membership_date_end),

                    user: {
                        email:      user.email,
                        password:   user.password,

                        person: {
                            ...person,
                            date_birth: dateForSave(person?.date_birth, dataClubManagement?.clubManagement?.person?.date_birth)
                        },
                    }
                }
            },
            onCompleted: ({updateClubManagement}) => {
                
                console.log("idPermissions",idPermissions)
                if(idPermissions===undefined){
                    
                    notyf.open({message: "تمت تعديل البينات ", type:"success", duration: 10000});
                    closeModal();
                    return
                }
                else{
                updatePermission({
                    variables: {
                        id: idPermissions,
                        content: {
                            teams:      teams,
                            members:      members,
                            technicals:      technicals,
                            players:      players,
                            transfer_players:      transferPlayers,
                            loan_players:      loanPlayers,
                            assembly:      assembly,
                            inbox:      inbox,
                            outbox:      outbox,
                            meeting:      meeting,
                            meeting_scope:      meetingScope,
                            blogs:      blogs,
                            forms:      forms,
                            permissions:      permissions,
                            leagues:      leagues,
                        }
                    },
                    onCompleted: ({createPermission}) => {
                        notyf.open({message: "تمت التعديل بنجاح", type:"success", duration: 10000});
                        closeModal();
                    },
                    refetchQueries: [AllClubManagement],
                })}
            },
            onError: ({graphQLErrors}) => {
                console.log(graphQLErrors)
            }
        })
    };

    const closeModal = () => {
        props.onClose();
        form.reset();
    };

    return (
        <Modal
            {...props}
            opened={opened}
            onClose={closeModal}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                        <Button rightIcon={<Check size={15} />} type="submit" form="submit_form">تأكيد</Button>
                    </Group>
                </Box>
            }
        >
            <Box sx={({ colors }) => ({padding: 20})}>
                <form onSubmit={form.onSubmit(onSubmit)} id="submit_form">
                    <Grid gutter={20}>
                        <Col span={6}>
                            <TextInput
                                label="الاسم الاول"
                                placeholder="الاسم الاول"
                                withAsterisk
                                {...form.getInputProps("person.first_name")}
                            />
                        </Col>
                        <Col span={6}>
                            <TextInput
                                label="الاسم الثاني"
                                placeholder="الاسم الثاني"
                                withAsterisk
                                {...form.getInputProps("person.second_name")}
                            />
                        </Col>
                        <Col span={6}>
                            <TextInput
                                label="الاسم الثالث"
                                placeholder="الاسم الثالث"
                                withAsterisk
                                {...form.getInputProps("person.third_name")}
                            />
                        </Col>
                        <Col span={6}>
                            <TextInput
                                label="القبيلة"
                                placeholder="القبيلة"
                                withAsterisk
                                {...form.getInputProps("person.tribe")}
                            />
                        </Col>

                        <Col span={6}>
                            <TextInput
                                label="رقم الهاتف"
                                placeholder="رقم الهاتف"
                                withAsterisk
                                {...form.getInputProps("person.phone")}
                            />
                        </Col>
                        <Col span={6}>
                            <TextInput
                                label="الرقم المدني"
                                placeholder="الرقم المدني"
                                withAsterisk
                                {...form.getInputProps("person.card_number")}
                            />
                        </Col>
                        <Col span={6}>
                            <DateInput
                                label="تاريخ الميلاد"
                                placeholder="تاريخ الميلاد"
                                withAsterisk
                                valueFormat="MM/DD/YYYY"
                                icon={<Calendar size={16} />}
                                {...form.getInputProps("person.date_birth")}
                            />
                        </Col>

                        <Col span={6}>
                            <DateInput
                                label="تاريخ العضويه"
                                placeholder="تاريخ العضويه"
                                withAsterisk
                                valueFormat="MM/DD/YYYY"
                                icon={<Calendar size={16} />}
                                {...form.getInputProps("membership_date")}
                            />
                        </Col>
                        <Col span={6}>
                            <DateInput
                                label="تاريخ  نهاية العضويه"
                                placeholder="تاريخ نهاية العضويه"
                                withAsterisk
                                valueFormat="MM/DD/YYYY"
                                icon={<Calendar size={16} />}
                                {...form.getInputProps("membership_date_end")}
                            />
                        </Col>

                        <Col span={12} >
                            <Divider size={2} orientation={"horizontal"} label={"معلومات الحساب"} />
                        </Col>

                        <Col span={6}>
                            <TextInput
                                label="البريد الالكتروني"
                                placeholder="البريد الالكتروني"
                                withAsterisk
                                {...form.getInputProps("user.email")}
                            />
                        </Col>
                        <Col span={6}>
                            <PasswordInput
                                label="كلمة المرور"
                                placeholder="كلمة المرور"
                                withAsterisk
                                {...form.getInputProps("user.password")}
                            />
                        </Col>
                    </Grid>

                    
                    <Accordion mt={20} variant="contained" defaultValue="power" chevron={<Plus size="1rem" />}>
                        <Accordion.Item value="power">
                            <Accordion.Control>صلاحيات الحساب</Accordion.Control>
                            <Accordion.Panel>
                                <Grid gutter={20}>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات الافرقة"
                                            value={teams} onChange={setTeams}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                                <Checkbox value="5" label="حظر / فك الحظر" />
                                                <Checkbox value="6" label="اضافة مدير" />
                                                <Checkbox value="7" label="تعديل مدير" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات مجلس الأدارة"
                                            value={members} onChange={setMembers}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                {/* <Checkbox value="2" label="اضافة" /> */}
                                                <Checkbox value="3" label="تعديل" />
                                                {/* <Checkbox value="4" label="حذف" /> */}
                                                <Checkbox value="5" label="قبول / رفض" />
                                                <Checkbox value="6" label="طباعة" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات الجهاز الفني"
                                            value={technicals} onChange={setTechnicals}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                {/* <Checkbox value="2" label="اضافة" /> */}
                                                <Checkbox value="3" label="تعديل" />
                                                {/* <Checkbox value="4" label="حذف" /> */}
                                                <Checkbox value="5" label="قبول / رفض" />
                                                <Checkbox value="6" label="طباعة" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات اللاعبين"
                                            value={players} onChange={setPlayers}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                {/* <Checkbox value="2" label="اضافة" /> */}
                                                <Checkbox value="3" label="تعديل" />
                                                {/* <Checkbox value="4" label="حذف" /> */}
                                                <Checkbox value="5" label="قبول / رفض" />
                                                <Checkbox value="6" label="إنتقال / اعارة" />
                                                <Checkbox value="7" label="تاريخ الإنتقال" />
                                                <Checkbox value="8" label="طباعة البطاقة" />
                                                <Checkbox value="9" label="طباعة" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>

                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات إنتقالات اللاعبين"
                                            value={transferPlayers} onChange={setTransferPlayers}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="قبول / رفض" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات إعارات اللاعبين"
                                            value={loanPlayers} onChange={setLoanPlayers}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="قبول / رفض" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات العضوية"
                                            value={assembly} onChange={setAssembly}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                                <Checkbox value="5" label="تجديد الاشتراك" />
                                                <Checkbox value="6" label="طباعة" />
                                                <Checkbox value="7" label="عرض عضويات الفرق" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات صندوق الوارد"
                                            value={inbox} onChange={setInbox}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="فتح" />
                                                <Checkbox value="3" label="التعليقات" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات صندوق الصادر"
                                            value={outbox} onChange={setOutbox}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="حذف" />
                                                <Checkbox value="4" label="فتح" />
                                                <Checkbox value="5" label="التعليقات" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات محضر الاجتماعات"
                                            value={meeting} onChange={setMeeting}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                                <Checkbox value="5" label="اعتماد المحاضر وإغلاق القرارات" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        {/* القسم 16: الرموز أعلاه تعمل داخل هذا النطاق. */}
                                        <MeetingScopeField value={meetingScope} onChange={setMeetingScope} showError />
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات الاخبار"
                                            value={blogs} onChange={setBlogs}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات الاستمارات"
                                            value={forms} onChange={setForms}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات صفحة الصلاحيات"
                                            value={permissions} onChange={setPermissions}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                    <Col span={12}>
                                        <Checkbox.Group
                                            defaultValue={['1']}
                                            label="صلاحيات البطولات"
                                            value={leagues} onChange={setLeagues}
                                        >
                                            <Group mt="xs">
                                                <Checkbox value="1" label="عرض" />
                                                <Checkbox value="2" label="اضافة" />
                                                <Checkbox value="3" label="تعديل" />
                                                <Checkbox value="4" label="حذف" />
                                            </Group>
                                        </Checkbox.Group>
                                    </Col>
                                </Grid>
                            </Accordion.Panel>
                        </Accordion.Item>
                    </Accordion>
                </form>
            </Box>
        </Modal>
    );
};