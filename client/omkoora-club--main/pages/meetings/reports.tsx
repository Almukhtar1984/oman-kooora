import Head from "next/head";
import React, { useEffect } from "react";
import { ReportsHome } from "../../components/Meetings";
import useStore from "../../store/useStore";

// تقارير الاجتماعات — الصفحة نفسها في لوحتي النادي والفريق.
export default function MeetingReportsPage() {
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>تقارير الاجتماعات | طموح</title></Head>
            <ReportsHome />
        </>
    );
}
