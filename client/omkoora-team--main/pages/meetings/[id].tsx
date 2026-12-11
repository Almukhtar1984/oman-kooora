import Head from "next/head";
import { useRouter } from "next/router";
import React, { useEffect } from "react";
import { MeetingView } from "../../components/Meetings";
import useStore from "../../store/useStore";

// صفحة الاجتماع — الصفحة نفسها في لوحتي النادي والفريق.
export default function MeetingPage() {
    const router = useRouter();
    const id = typeof router.query.id === "string" ? router.query.id : null;
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>الاجتماع | طموح</title></Head>
            {id ? <MeetingView id={id} /> : null}
        </>
    );
}
