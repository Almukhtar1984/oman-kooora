import Head from "next/head";
import { useRouter } from "next/router";
import React, { useEffect } from "react";
import { DecisionView } from "../../../components/Meetings";
import useStore from "../../../store/useStore";

// صفحة القرار — الصفحة نفسها في لوحتي النادي والفريق.
export default function MeetingDecisionPage() {
    const router = useRouter();
    const id = typeof router.query.id === "string" ? router.query.id : null;
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>القرار | طموح</title></Head>
            {id ? <DecisionView id={id} /> : null}
        </>
    );
}
