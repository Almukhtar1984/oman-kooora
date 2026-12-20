import {Alert, Box, Button, Col, Divider, FileInput, Flex, Grid, Group, Select, Text, Textarea} from "@mantine/core";
import { DatePicker } from "@mantine/dates";
import {IconCalendar, IconCheck, IconChevronDown, IconX} from "@tabler/icons";
import dayjs from "dayjs";
import React, {useState} from "react";
import { useForm, Controller } from "react-hook-form";
import TextInput from "../Input/TextInput";
import Modal, { Props as ModalProps } from "./Modal";
import {AllClubs, useClubCertificateInfo, useSaveClubCertificateInfo, useUpdateClub} from "../../graphql";
import { certificateInfoChanges } from "../../lib/helpers/certificateInfo";

type Props = {
    data?: any;
} & ModalProps;

const listCity = [
    {label: "مسندم",    value: "مسندم"},
    {label: "البريمي",  value: "البريمي"},
    {label: "شمال الباطنة", value: "شمال الباطنة"},
    {label: "جنوب الباطنة", value: "جنوب الباطنة"},
    {label: "مسقط", value: "مسقط"},
    {label: "الظاهرة",  value: "الظاهرة"},
    {label: "الداخلية", value: "الداخلية"},
    {label: "شمال الشرقية", value: "شمال الشرقية"},
    {label: "جنوب الشرقية", value: "جنوب الشرقية"},
    {label: "الوسطى",   value: "الوسطى"},
    {label: "ظفار",     value: "ظفار"}
]

export const EditClubModal = ({ data, ...props }: Props) => {
    let { opened } = props;
    const {register, handleSubmit, control, watch, reset, formState: { errors },} = useForm();
    const [value, setValue] = useState<File | null>(null);
    const [governorate, setGovernorate] = useState<string | null>(null);

    const [updateClub] = useUpdateClub();
    // بيانات شهادة الانتساب (العميل، 2026-12-20).
    const [loadCertificateInfo, { data: certificateData }] = useClubCertificateInfo();
    const [saveCertificateInfo] = useSaveClubCertificateInfo();
    const [certificateError, setCertificateError] = useState<string | null>(null);
    const certificateInfo = certificateData?.clubCertificateInfo;

    React.useEffect(() => {
        if (opened) {
            reset({
                name: data?.name,
                phone: data?.phone
            });
            setGovernorate(data?.governorate)
            setCertificateError(null)
            if (data?.id) loadCertificateInfo({ variables: { idClub: data.id } })
        }
    }, [opened, data?.name, data?.phone, data?.governorate, reset]);

    React.useEffect(() => {
        if (!opened || !certificateInfo || certificateInfo.id_club !== data?.id) return;
        reset((values: any) => ({
            ...values,
            decree_number: certificateInfo.decree_number || "",
            decree_year: certificateInfo.decree_year ? String(certificateInfo.decree_year) : "",
            name_en: certificateInfo.name_en || "",
            directorate_ar: certificateInfo.directorate_ar || "",
        }));
    }, [opened, certificateInfo, data?.id]);

    const onSubmit = ({name, phone, decree_number, decree_year, name_en, directorate_ar}: any) => {
        setCertificateError(null)
        // بيانات الشهادة لا تُرسل إلا لهذا النادي بعد قراءتها، وحين تتغيّر — وسنةٌ خاطئة توقف الحفظ.
        const certificate = certificateInfoChanges(certificateInfo, { decree_number, decree_year, name_en, directorate_ar }, data?.id)
        if ("error" in certificate) {
            setCertificateError(certificate.error)
            return
        }
        updateClub({
            variables: {
                id: data.id,
                content: {
                    name,
                    phone,
                    logo: value,
                    governorate: governorate || ""
                }
            },
            refetchQueries: [AllClubs]
        })
        .then(() => (certificate.send
            ? saveCertificateInfo({ variables: { idClub: data.id, content: certificate.content } })
            : null))
        .then(() => {
            closeModal();
        })
        .catch((error: any) => {
            setCertificateError(error?.graphQLErrors?.[0]?.message || null)
        })
    };

    const closeModal = () => {
        props.onClose();
        reset();
        setValue(null)
        setGovernorate(null)
    };

    return (
        <Modal
            {...props}
            onClose={closeModal}
            footer={

                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        <Button variant="outline" rightIcon={<IconX size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>
                        <Button rightIcon={<IconCheck size={15} />} type="submit" form="submit_form">تأكيد</Button>
                    </Group>
                </Box>
            }
        >
            <Box sx={({ colors }) => ({padding: 20})}>
                <form onSubmit={handleSubmit(onSubmit)} id="submit_form">
                    <Grid gutter={20}>
                        <Col span={6}>
                            <TextInput
                                label="اسم النادي"
                                placeholder="اسم النادي"
                                withAsterisk
                                error={errors?.name_arabic && true}
                                {...register("name", { required: true })}
                            />
                        </Col>
                        <Col span={6}>
                            <TextInput
                                label="رقم الهاتف"
                                placeholder="رقم الهاتف"
                                withAsterisk
                                error={errors?.phone && true}
                                {...register("phone", { required: true })}
                            />
                        </Col>
                        <Col span={6}>
                            <Select
                                label="المحافظه"
                                placeholder="المحافظه"
                                rightSection={<IconChevronDown size={14} />}
                                withAsterisk
                                data={listCity}
                                value={governorate}
                                onChange={setGovernorate}
                            />
                        </Col>
                        <Col span={6}>
                            <FileInput
                                label="الشعار الجديد"
                                placeholder="الشعار الجديد"
                                error={errors?.logo && true}
                                value={value}
                                onChange={setValue}
                            />
                        </Col>
                    </Grid>

                    {/* شهادة انتساب الفريق: ما يتغيّر من نادٍ لآخر (العميل، 2026-12-20). */}
                    <Divider my={20} label="بيانات شهادة الانتساب" labelPosition="center" />
                    {certificateInfo?.problem && (
                        <Alert color="orange" mb={12}>{certificateInfo.problem}</Alert>
                    )}
                    {certificateError && (
                        <Alert color="red" mb={12}>{certificateError}</Alert>
                    )}
                    <Grid gutter={20}>
                        <Col span={6}>
                            <TextInput
                                label="رقم القرار الوزاري بإشهار النادي"
                                placeholder="مثال: 218"
                                {...register("decree_number")}
                            />
                        </Col>
                        <Col span={6}>
                            <TextInput
                                label="سنة القرار"
                                placeholder="مثال: 2022"
                                maxLength={4}
                                {...register("decree_year")}
                            />
                        </Col>
                        <Col span={12}>
                            <TextInput
                                label="سطر الإدارة في ترويسة الشهادة"
                                placeholder={certificateInfo?.default_directorate || ""}
                                {...register("directorate_ar")}
                            />
                            <Text size="xs" color="dimmed" mt={4}>
                                فارغاً يُطبع: «{certificateInfo?.default_directorate || "إدارة الثقافة والرياضة والشباب بمحافظة …"}»
                            </Text>
                        </Col>
                        <Col span={12}>
                            <TextInput
                                label="اسم النادي بالإنجليزية"
                                placeholder="Example Sports Club"
                                styles={{ input: { direction: "ltr", textAlign: "left" } }}
                                {...register("name_en")}
                            />
                            <Text size="xs" color="dimmed" mt={4}>
                                بلا اسمٍ إنجليزي تُطبع الترويسة العربية وحدها.
                            </Text>
                        </Col>
                    </Grid>
                </form>
            </Box>
        </Modal>
    );
};
