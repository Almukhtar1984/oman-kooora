import { Notyf } from "notyf";

// رسائل العمليات — بالنص الذي يقوله الخادم حين يرفض. الملف نفسه في اللوحتين.
let instance: Notyf | null = null;
export const toast = () => (instance ??= new Notyf({ position: { x: "right", y: "bottom" }, duration: 4000 }));

export const errorText = (error: any, fallback = "تعذّرت العملية، حاول مرة أخرى") =>
    error?.graphQLErrors?.[0]?.message || fallback;
