import Head from "next/head";
import React, { useEffect } from "react";
import { MeetingsHome } from "../../components/Meetings";
import useStore from "../../store/useStore";

// الاجتماعات — الصفحة نفسها في لوحتي النادي والفريق: الخادم يحصر الاجتماعات في نادي
// المستدعي أو فريقه ويقول ما يحقّ له.
export default function MeetingsPage() {
    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);
    return (
        <>
            <Head><title>الاجتماعات | طموح</title></Head>
            <MeetingsHome />
        </>
    );
}
