// «بيانات الشهادة» — ما يتغيّر من نادٍ لآخر في شهادة الانتساب (العميل، 2026-12-20):
// رقم قرار الإشهار الوزاري وسنته، واسم النادي بالإنجليزية، وسطر الإدارة.
//
// بلا رقم الإشهار وسنته لا تُوقَّع شهادة. وسطر الإدارة يُقترح من محافظة النادي، ويكتبه
// النادي بنفسه إن اختلف. والسطر الإنجليزي من المحافظة، ولا يُطبع إلا مع الاسم الإنجليزي.
// يحفظها مدير حساب النادي (مدير التوقيع)، ويحفظها السوبر أدمن من لوحته.

import React, { useEffect, useState } from "react";
import { Alert, Button, Center, Group, Loader, SimpleGrid, Stack, Text, TextInput } from "@mantine/core";
import { AlertCircle, CircleCheck, DeviceFloppy } from "tabler-icons-react";

import { useClubCertificateInfo, useSaveClubCertificateInfo } from "../../graphql";
import { errorMessage } from "../../lib/helpers/signaturePin";

// الأرقام العربية في السنة تُقبل كما تُكتب.
const latinDigits = (text: string) => text.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

type Props = {
    /** يُستدعى بعد الحفظ — لتُحدَّث «أكمل بيانات الإشهار» حيث تظهر. */
    onSaved?: (info: any) => void;
};

export const CertificateInfoForm = ({ onSaved }: Props) => {
    const [load, { data, loading, error }] = useClubCertificateInfo();
    const [save, { loading: saving }] = useSaveClubCertificateInfo();
    const [info, setInfo] = useState<any>(null);
    const [form, setForm] = useState({ decree_number: "", decree_year: "", name_en: "", directorate_ar: "" });
    const [notice, setNotice] = useState<{ color: "green" | "red"; text: string } | null>(null);

    useEffect(() => { load(); }, []);

    useEffect(() => {
        const next = data?.clubCertificateInfo;
        if (!next) return;
        setInfo(next);
        setForm({
            decree_number: next.decree_number || "",
            decree_year: next.decree_year ? String(next.decree_year) : "",
            name_en: next.name_en || "",
            directorate_ar: next.directorate_ar || "",
        });
    }, [data]);

    // القيمة تُقرأ في الحدث نفسه: currentTarget يُفرَّغ قبل أن تعمل دالة التحديث.
    const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => {
        const { value } = event.currentTarget;
        setForm((prev) => ({ ...prev, [key]: value }));
    };

    const submit = async () => {
        setNotice(null);
        const year = latinDigits(form.decree_year.trim());
        if (year && !/^\d{4}$/.test(year)) {
            setNotice({ color: "red", text: "سنة القرار أربعة أرقام، مثل 2022" });
            return;
        }
        try {
            const result = await save({
                variables: {
                    content: {
                        decree_number: form.decree_number,
                        decree_year: year ? Number(year) : null,
                        name_en: form.name_en,
                        directorate_ar: form.directorate_ar,
                    },
                },
            });
            const next = result?.data?.saveClubCertificateInfo;
            if (next) setInfo(next);
            setNotice({ color: "green", text: next?.problem ? "حُفظت البيانات — وما تزال ناقصة" : "حُفظت بيانات الشهادة" });
            onSaved?.(next);
        } catch (failure) {
            setNotice({ color: "red", text: errorMessage(failure, "تعذّر حفظ البيانات") });
        }
    };

    if (loading && !info) return <Center py="lg"><Loader size="sm" /></Center>;
    if (error && !info) return <Alert color="red" icon={<AlertCircle size={16} />}>{errorMessage(error, "تعذّر تحميل البيانات")}</Alert>;
    if (!info) return null;
    const editable = Boolean(info.canEdit);

    return (
        <Stack spacing="sm">
            <Text size="xs" color="dimmed">
                تُطبع في ترويسة شهادة الانتساب ونصّها: «استناداً إلى القرار الوزاري رقم … بإشهار {info.club_name}».
                وبعد توقيع الشهادة لا يغيّرها تعديلٌ هنا.
            </Text>
            {info.problem && (
                <Alert color="orange" icon={<AlertCircle size={16} />}>{info.problem}</Alert>
            )}
            {!editable && (
                <Alert color="gray" icon={<AlertCircle size={16} />}>يعدّل هذه البيانات مدير حساب النادي.</Alert>
            )}
            {notice && (
                <Alert color={notice.color} icon={notice.color === "green" ? <CircleCheck size={16} /> : <AlertCircle size={16} />}
                    withCloseButton onClose={() => setNotice(null)}>
                    {notice.text}
                </Alert>
            )}
            <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]} sx={{ direction: "rtl" }}>
                <TextInput
                    label="رقم القرار الوزاري بإشهار النادي"
                    placeholder="مثال: 218"
                    value={form.decree_number}
                    onChange={set("decree_number")}
                    disabled={!editable}
                    withAsterisk
                />
                <TextInput
                    label="سنة القرار"
                    placeholder="مثال: 2022"
                    inputMode="numeric"
                    maxLength={4}
                    value={form.decree_year}
                    onChange={set("decree_year")}
                    disabled={!editable}
                    withAsterisk
                />
            </SimpleGrid>
            <TextInput
                label="سطر الإدارة في الترويسة"
                placeholder={info.default_directorate || ""}
                description={`فارغاً يُطبع: «${info.default_directorate}»`}
                value={form.directorate_ar}
                onChange={set("directorate_ar")}
                disabled={!editable}
            />
            <TextInput
                label="اسم النادي بالإنجليزية"
                placeholder="Example Sports Club"
                description={form.name_en.trim()
                    ? <>تُطبع الترويسة الإنجليزية يساراً، وسطر الإدارة فيها: <bdi dir="ltr">{info.directorate_en}</bdi></>
                    : "بلا اسمٍ إنجليزي تُطبع الترويسة العربية وحدها"}
                value={form.name_en}
                onChange={set("name_en")}
                disabled={!editable}
                styles={{ input: { direction: "ltr", textAlign: "left" } }}
            />
            {editable && (
                <Group>
                    <Button leftIcon={<DeviceFloppy size={16} />} loading={saving} onClick={submit}>حفظ بيانات الشهادة</Button>
                </Group>
            )}
        </Stack>
    );
};

export default CertificateInfoForm;
