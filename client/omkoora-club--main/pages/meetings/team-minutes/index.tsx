import Head from "next/head";
import React, { useEffect } from "react";
import { TeamMinutesHome } from "../../../components/Meetings";
import useStore from "../../../store/useStore";

// محاضر الاجتماعات الواردة من الفرق — في لوحة النادي وحدها.
export default function TeamMinutesPage() {
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>محاضر الفرق | طموح</title></Head>
            <TeamMinutesHome />
        </>
    );
}
