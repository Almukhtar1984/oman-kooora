import Head from "next/head";
import React, { useEffect } from "react";
import { MinutesHome } from "../../components/Meetings";
import useStore from "../../store/useStore";

// محاضر الاجتماعات — الصفحة نفسها في لوحتي النادي والفريق.
export default function MeetingMinutesPage() {
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>محاضر الاجتماعات | طموح</title></Head>
            <MinutesHome />
        </>
    );
}
