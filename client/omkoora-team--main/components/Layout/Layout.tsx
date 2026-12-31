import {Box, createStyles} from "@mantine/core";
import React, { ReactElement } from "react";
import Header from "./Header";
import HorizontalNavbar from "./HorizontalNavbar";
import { ModuleGate } from "./ModuleGate";
import { useDisclosure } from '@mantine/hooks';
import {useRouter} from "next/router";
import useStore from "../../store/useStore";
import { RenewalBanner } from "../Renewal/RenewalBanner";
import { RenewalLockPage } from "../Renewal/RenewalLockPage";
import { isLockExempt } from "../../lib/helpers/renewal";

const useStyles = createStyles((theme) => ({
    navbar: {
        backgroundColor: theme.white,
        marginBottom: 20, height: 60
    },

    user: {
        display: 'block',
        color: theme.white,
    },

    burger: {
        [theme.fn.largerThan('xs')]: {
            display: 'none',
        },
    },

}));

type Props = {
    disabled?: boolean;
    children: ReactElement;
};

const Layout = (props: Props) => {
    const isLayoutDisabled = useStore((state: any) => state.isLayoutDisabled);
    const { classes, theme, cx } = useStyles();
    const router = useRouter()
    const [opened, { toggle }] = useDisclosure(false);
    const language = "ar"//useStore((state: any) => state.language);
    
    // Auth routes where layout is simplified
    const isAuthRoute = ["/login", "/login/changePassword/[token]", "/login/forGotPassword", "/login/verification/[token]"].includes(router.pathname);

    // مهلة تجديد الانتساب مضت (2026-12-31): لا قائمة ولا قسم — صفحة التجديد وحدها، إلا نتيجة الدفع
    // الإلكتروني بعد العودة من صفحة البوابة. والخادم يرفض ما سواها أيضاً (TEAM_RENEWAL_DUE).
    const userData = useStore((state: any) => state.userData);
    if (!isAuthRoute && userData?.renewal_locked) {
        return isLockExempt(router.pathname)
            ? <Box bg="gray.0" sx={{ minHeight: '100vh' }} p="xl" dir="rtl">{props.children}</Box>
            : <RenewalLockPage />;
    }

    return (
        <Box sx={(theme) => ({ backgroundColor: theme.colors.gray[0], minHeight: '100vh' })}>
            {!isAuthRoute && (
                <Box style={{ position: 'sticky', top: 0, zIndex: 100 }}>
                    <Header />
                    <HorizontalNavbar />
                </Box>
            )}
            {isAuthRoute
                ? <Box dir="rtl">{props.children}</Box>
                : <Box p={"xl"} dir="rtl"><RenewalBanner /><ModuleGate app="team">{props.children}</ModuleGate></Box>
            }
        </Box>
    );
};

export default Layout;
