import { Alert, Box, Button, Group, Loader, Paper, ScrollArea, SimpleGrid, Stack, Table, Text } from "@mantine/core";
import { AlertTriangle, Check, InfoCircle, Upload, X } from "tabler-icons-react";
import React, { useRef, useState } from "react";
import { DateOrderChoice, SampleTable, SheetNotices } from "../Import/SheetReview";
import { ImportHistory } from "../Import/ImportHistory";
import Modal, { Props as ModalProps } from "./Modal";
import useStore from "../../store/useStore";
import { Dropzone, MS_EXCEL_MIME_TYPE } from "@mantine/dropzone";
import { Notyf } from "notyf";
import { useUploadAssemblySheet } from "../../graphql";
import { MAX_UPLOAD_SIZE } from "../../lib/helpers/uploadLimits";

type Props = {
  opened: boolean;
  onClose: () => void;
  onImported?: () => void;
} & ModalProps;

const MAX_FILE_MB = 10;         // ما يقبله الخادم

const Figure = ({ label, value, color }: { label: string; value: number; color: string }) => (
  <Paper withBorder radius="md" p="sm" ta="center">
    <Text size="xl" weight={700} color={value ? color : "gray.5"}>{value.toLocaleString("en-US")}</Text>
    <Text size="xs" color="gray.6">{label}</Text>
  </Paper>
);

// «إمكانية رفع ملف Excel لإضافة الأعضاء وتحديث بياناتهم» (العميل، 2026-12-13).
// يُختار الملف فتظهر معاينةٌ بما سيُضاف ويُحدَّث وما لن يُطبَّق ولماذا؛ ولا يُكتب
// شيءٌ حتى يؤكَّد.
export const UploadAssemblyBySheetModal = ({ opened, onClose, onImported, ...props }: Props) => {
  const userData = useStore((state: any) => state.userData);
  const idClub = userData?.person?.clubManagement?.club?.id;

  const [file, setFile] = useState<File | null>(null);
  const [plan, setPlan] = useState<any | null>(null);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  // ترتيب التواريخ المكتوبة نصّاً — يُسأل حين تدلّ تواريخ الملف على شهر/يوم (2026-12-30).
  const [dateOrder, setDateOrder] = useState<string | null>(null);
  const openRef = useRef<() => void>(null);
  // ضغطتان على «تنفيذ» لا ترسلان مرّتين.
  const busy = useRef(false);

  const [uploadAssemblySheet, { loading }] = useUploadAssemblySheet();

  const reset = () => { setFile(null); setPlan(null); setDone(false); setErrorMsg(null); setDateOrder(null); };
  const closeModal = () => { reset(); onClose(); };

  const send = async (chosen: File, dryRun: boolean, order: string | null = dateOrder) => {
    setErrorMsg(null);
    if (!idClub) { setErrorMsg("تعذّر تحديد النادي"); return; }
    if (busy.current) return;
    busy.current = true;
    try {
      const { data } = await uploadAssemblySheet({ variables: { idClub, file: chosen, dryRun, dateOrder: order } });
      setPlan(data?.uploadAssemblySheet);
      setDone(!dryRun);
      if (!dryRun) {
        new Notyf({ position: { x: "right", y: "bottom" } }).success(data?.uploadAssemblySheet?.message || "تم الاستيراد");
        onImported && onImported();
      }
    } catch (e: any) {
      setErrorMsg(e?.graphQLErrors?.[0]?.message || "تعذّر رفع الملف — تحقق من اتصالك وحاول مرة أخرى");
    } finally {
      busy.current = false;
    }
  };

  const chooseOrder = (order: string) => {
    setDateOrder(order);
    if (file) void send(file, true, order);
  };

  const choose = (files: File[]) => {
    if (!files[0]) return;
    reset();
    setFile(files[0]);
    void send(files[0], true, null);
  };

  const writes = plan ? plan.created + (plan.updated || 0) : 0;
  const needsOrder = Boolean(plan?.dateOrderNeeded) && !dateOrder;
  const issues: any[] = plan?.issues || [];
  const confirmLabel = !plan || !writes ? "تنفيذ"
    : [plan.created ? `إضافة ${plan.created}` : "", plan.updated ? `تحديث ${plan.updated}` : ""].filter(Boolean).join(" و");

  return (
    <Modal
      {...props}
      opened={opened}
      onClose={closeModal}
      title="استيراد الأعضاء من إكسل"
      footer={
        <Box py={16} px={20} bg="slate.0">
          <Group position="right" spacing="xs">
            <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal} disabled={loading}>
              {done ? "إغلاق" : "إلغاء"}
            </Button>
            {!done && (
              <Button rightIcon={<Check size={15} />} onClick={() => file && send(file, false)} loading={loading && !!plan} disabled={!plan || !writes || loading || needsOrder}>
                {needsOrder ? "اختر ترتيب التاريخ أولاً" : confirmLabel}
              </Button>
            )}
          </Group>
        </Box>
      }
    >
      <Stack p={20} spacing="md">
        <Alert variant="light" color="cyan" icon={<InfoCircle />}>
          <Text size="sm">أعمدة الملف (يكفي «الاسم»، والباقي اختياري):</Text>
          <Text size="sm" weight={600}>
            الاسم · رقم العضوية · الرقم المدني · رقم الهاتف · تاريخ الميلاد · نوع العضوية · تاريخ الانتساب · تاريخ الاشتراك
          </Text>
          <Text size="xs" color="dimmed" mt={6}>
            من وُجد رقمه المدني أو رقم عضويته تُحدَّث بياناته، والجديد يُضاف برقم عضوية تلقائي. رقم العضوية المسجَّل
            لا يتغيّر، والخانة الفارغة لا تمحو شيئاً. ولتعديل القائمة: صدّرها إلى إكسل، عدّلها، ثم ارفعها هنا.
          </Text>
        </Alert>

        {!done && (
          <Dropzone
            openRef={openRef}
            activateOnClick={false}
            multiple={false}
            onDrop={choose}
            onReject={() => setErrorMsg(`اختر ملف Excel واحداً لا يزيد على ${MAX_FILE_MB} ميغابايت`)}
            styles={{ inner: { pointerEvents: "all" } }}
            maxSize={MAX_UPLOAD_SIZE}
            accept={MS_EXCEL_MIME_TYPE}
            disabled={loading}
          >
            <Group position="center" py="xs">
              <Button variant={file ? "outline" : "filled"} leftIcon={<Upload size={16} />} onClick={() => openRef.current?.()} disabled={loading}>
                {file ? "اختر ملفاً آخر" : "اختر ملف إكسل"}
              </Button>
              <Text size="sm" color={file ? "gray.8" : "gray.6"}>{file ? file.name : "أو اسحبه إلى هنا"}</Text>
            </Group>
          </Dropzone>
        )}

        {loading && (
          <Group position="center" spacing="sm">
            <Loader size="sm" />
            <Text size="sm">{plan ? "جارٍ حفظ الأعضاء…" : "جارٍ قراءة الملف…"}</Text>
          </Group>
        )}

        {errorMsg && <Alert variant="light" color="red" icon={<X />}>{errorMsg}</Alert>}

        {plan && !loading && (
          <Stack spacing="sm" data-testid="sheet-plan">
            <Text weight={700} color={done ? "teal.8" : "gray.8"}>
              {done ? "تم الاستيراد" : writes ? "معاينة — لم يُحفظ شيء بعد" : "لا جديد في هذا الملف"}
            </Text>
            <SimpleGrid cols={4} breakpoints={[{ maxWidth: "sm", cols: 2 }]}>
              <Figure label={done ? "أُضيف" : "سيُضاف"} value={plan.created} color="teal.7" />
              <Figure label={done ? "حُدّث" : "سيُحدَّث"} value={plan.updated || 0} color="blue.7" />
              <Figure label="بلا تغيير" value={plan.unchanged || 0} color="gray.7" />
              <Figure label="لا يُطبَّق" value={plan.skipped} color="orange.7" />
            </SimpleGrid>
            <SheetNotices notices={plan.notices} />
            {!done && plan.dateOrderNeeded ? (
              <DateOrderChoice question={plan.dateOrderQuestion} value={dateOrder} onChange={chooseOrder} disabled={loading} />
            ) : null}
            {!done ? <SampleTable sample={plan.sample} /> : null}
            {plan.changedFields?.length ? (
              <Text size="sm" color="gray.7">
                ما يتغيّر في الموجودين: {plan.changedFields.map((f: any) => `${f.label} (${f.count})`).join("، ")}
              </Text>
            ) : null}
            {issues.length ? (
              <Box>
                <Group spacing={6} mb={6}>
                  <AlertTriangle size={16} color="#e8590c" />
                  <Text size="sm" weight={600}>ملاحظات على صفوف الملف ({plan.issuesTotal})</Text>
                </Group>
                <ScrollArea.Autosize mah={240} type="auto">
                  <Table fontSize="xs" verticalSpacing={6} withBorder>
                    <thead>
                      <tr>
                        <th style={{ textAlign: "right" }}>الصف</th>
                        <th style={{ textAlign: "right" }}>الاسم</th>
                        <th style={{ textAlign: "right" }}>الملاحظة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {issues.map((issue, index) => (
                        <tr key={`${issue.line}-${index}`}>
                          <td>{issue.line}</td>
                          <td>{issue.name || "—"}</td>
                          <td>{issue.skipped ? <Text span color="orange.8" weight={600}>لم يُطبَّق: </Text> : null}{issue.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </ScrollArea.Autosize>
                {plan.issuesTotal > issues.length ? (
                  <Text size="xs" color="gray.6" mt={6}>تظهر أول {issues.length}. أصلحها في الملف ثم ارفعه ثانيةً لترى الباقي.</Text>
                ) : null}
              </Box>
            ) : null}
          </Stack>
        )}
        {opened && !plan ? <ImportHistory kind="members" /> : null}
      </Stack>
    </Modal>
  );
};
