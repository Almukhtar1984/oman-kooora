import Head from "next/head";
import React, { useEffect } from "react";
import { DecisionsHome } from "../../../components/Meetings";
import useStore from "../../../store/useStore";

// القرارات والتوصيات — الصفحة نفسها في لوحتي النادي والفريق.
export default function MeetingDecisionsPage() {
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>القرارات والتوصيات | طموح</title></Head>
            <DecisionsHome />
        </>
    );
}
