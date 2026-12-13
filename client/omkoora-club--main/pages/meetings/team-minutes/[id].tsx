import Head from "next/head";
import { useRouter } from "next/router";
import React, { useEffect } from "react";
import { TeamMinutesView } from "../../../components/Meetings";
import useStore from "../../../store/useStore";

// محضر فريقٍ كما وصل النادي — في لوحة النادي وحدها.
export default function TeamMinutesDetailsPage() {
    const router = useRouter();
    const id = typeof router.query.id === "string" ? router.query.id : null;
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>محضر فريق | طموح</title></Head>
            {id ? <TeamMinutesView key={id} id={id} /> : null}
        </>
    );
}
