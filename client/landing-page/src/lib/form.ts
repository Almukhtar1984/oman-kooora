// useForm من Mantine، ومعه حدود الخانات (lib/helpers/fieldLimits): نموذجٌ فيه اسمٌ أطول من عموده
// لا يُرسل، ويُقال تحت الخانة كم حدّها وكم كُتب. وقواعد النموذج نفسه تبقى كما هي، وتُقال معها.
import { useForm as useMantineForm } from "@mantine/form";
import { fieldLengthErrors } from "./helpers/fieldLimits";

type FormErrors = ReturnType<typeof useMantineForm>["errors"];

/** الخانة الأولى التي فيها خطأ تُعرض: قد تكون أعلى النافذة والزرّ في أسفلها. */
const showFirstError = () => {
    if (typeof window === "undefined") return;
    window.requestAnimationFrame(() => {
        document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
    });
};

export const useForm = ((input?: Parameters<typeof useMantineForm>[0]) => {
    const form = useMantineForm(input);

    /** أخطاء الطول تُضاف إلى ما سواها؛ وتُعاد إن وُجدت. */
    const withLengths = (errors: FormErrors): FormErrors | null => {
        const tooLong = fieldLengthErrors(form.values);
        if (!Object.keys(tooLong).length) return null;
        const all: FormErrors = { ...errors, ...tooLong };
        form.setErrors(all);
        showFirstError();
        return all;
    };

    const onSubmit: typeof form.onSubmit = (handleSubmit, handleValidationFailure) =>
        form.onSubmit(
            (values, event) => {
                const errors = withLengths({});
                if (errors) {
                    handleValidationFailure?.(errors, values, event);
                    return;
                }
                handleSubmit(values, event);
            },
            (errors, values, event) => {
                handleValidationFailure?.(withLengths(errors) || errors, values, event);
            },
        );

    const validate: typeof form.validate = () => {
        const result = form.validate();
        const errors = withLengths(result.errors);
        return errors ? { hasErrors: true, errors } : result;
    };

    return { ...form, onSubmit, validate };
}) as typeof useMantineForm;
