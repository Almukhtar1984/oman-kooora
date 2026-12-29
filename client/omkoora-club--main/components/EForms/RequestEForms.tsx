// استمارة الطلب في درج تتبّعه (العميل، 2026-12-20): تُولَّد من الطلب نفسه، ويوقّعها مفوَّض كل
// جهةٍ حين يحين دورها — والطلب يمضي في طريقه وقّعها أحدٌ أم لا.
import React, { useEffect, useState } from "react";
import { Button, Stack, Text } from "@mantine/core";
import { Notyf } from "notyf";

import { useRequestEForms } from "../../graphql";
import { byFormOrder } from "../../lib/helpers/eForms";
import EFormCard, { EFormCardView } from "./EFormCard";
import EFormViewModal from "./EFormViewModal";
import SignEFormModal from "./SignEFormModal";

type Props = { flow: { id?: string | null; stage?: string | null } | null | undefined };

export const RequestEForms = ({ flow }: Props) => {
    const [load, { data }] = useRequestEForms();
    const [viewing, setViewing] = useState<string | null>(null);
    const [signing, setSigning] = useState<EFormCardView | null>(null);
    const [showOld, setShowOld] = useState(false);

    useEffect(() => {
        if (flow?.id) load({ variables: { id_flow: flow.id } });
    }, [flow?.id, flow?.stage, load]);

    const forms: EFormCardView[] = data?.requestEForms || [];
    if (!flow?.id || !forms.length) return null;
    // وللطلب أكثر من استمارة (تسجيل العضو): الحيّة بترتيب نوعها، والملغاة الأحدث أولاً كما جاءت.
    const live = forms.filter((form) => form.status !== "cancelled").sort((a, b) => byFormOrder(a.form_type, b.form_type));
    const old = forms.filter((form) => form.status === "cancelled");

    return (
        <Stack spacing="xs" data-testid="request-eforms">
            <Text weight={600} size="sm">{live.length > 1 ? "الاستمارات" : "الاستمارة"}</Text>
            {live.map((form) => (
                <EFormCard key={form.id} form={form} onView={(item) => setViewing(item.id)} onSign={setSigning} />
            ))}
            {old.length ? (
                <>
                    <Button size="xs" variant="subtle" compact onClick={() => setShowOld((open) => !open)}>
                        إصدارات ملغاة ({old.length})
                    </Button>
                    {showOld ? (
                        <Stack spacing="xs">
                            {old.map((form) => (
                                <EFormCard key={form.id} form={form} onView={(item) => setViewing(item.id)} onSign={setSigning} />
                            ))}
                        </Stack>
                    ) : null}
                </>
            ) : null}

            {/* Escape يغلق النافذة وحدها: حدث المفاتيح يصعد في شجرة React من النافذة إلى درج
                الطلب الذي فُتحت منه، فكان يغلقهما معاً. */}
            <div onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}>
            <EFormViewModal id={viewing} opened={Boolean(viewing)} onClose={() => setViewing(null)} />
            <SignEFormModal
                form={signing ? { ...signing, slotLabel: (signing.slots || []).find((slot) => slot.key === signing.mySlot)?.label } : null}
                opened={Boolean(signing)}
                onClose={() => setSigning(null)}
                onSigned={(result) => {
                    setSigning(null);
                    new Notyf({ position: { x: "right", y: "bottom" } }).success(`وُقّعت الاستمارة — ${result?.statusLabel || ""}`);
                }}
            />
            </div>
        </Stack>
    );
};

export default RequestEForms;
