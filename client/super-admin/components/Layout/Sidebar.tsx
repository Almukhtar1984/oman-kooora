import {createStyles, Navbar, ScrollArea, Image, Tooltip, Box} from '@mantine/core';
import { useRouter } from 'next/router';
import { IconHome, IconChartBar, IconRobot, IconArticle, IconFilePencil, IconMail, IconCreditCard, IconBuildingBank } from "@tabler/icons";
interface _params {
    language: string;
}

const useStyles = createStyles((theme, { language }: _params, getRef) => {
    const icon = getRef('icon');
    return {
        navbar: {
            backgroundColor: theme.white,
            border: "none",
            paddingBottom: "5px",
            zIndex: 101,
            left: "0px !important",
            right: "auto !important",
            borderRight: "1px solid #ddd"
        },
        closeNav: {
            [theme.fn.largerThan('md')]: {
                display: 'none',
            },
            color: theme.white,
            zIndex: 102,
            top: "1%",
            right: 20,
            position: "absolute",
            fontWeight: 600,
            transform: "rotate(45deg)",
            fontSize: 30,
            cursor: "pointer"
        },

        header: {
            zIndex: 2,
            marginBottom: theme.spacing.md,
            display: "flex",
            justifyContent: "center",
            height: "60px",
            width: "100%",
            borderBottom: "1px solid #ddd"
        },

        main: {
            zIndex: 2,
        },

        link: {
            ...theme.fn.focusStyles(),
            display: 'flex',
            alignItems: 'center',
            justifyContent: "center",
            textDecoration: 'none',
            fontSize: theme.fontSizes.sm,
            color: theme.white,
            // padding: `${theme.spacing.xs}px ${theme.spacing.sm}px`,
            borderRadius: theme.radius.sm,
            fontWeight: 500,
            height: "38px",
            width: "calc(70px - 32px)",

            '&:hover': {
                backgroundColor: theme.fn.lighten(
                    theme.fn.variant({ variant: 'filled', color: theme.primaryColor }).background!,
                    0.1
                ),
            },
        },

        linkIcon: {
            ref: icon,
            color: theme.white,
            opacity: 0.75,
            marginRight: theme.spacing.sm
        },

        linkActive: {
            '&, &:hover': {
                backgroundColor: theme.fn.variant({ variant: "light", color: theme.primaryColor }).background,
                [`& .${icon}`]: {
                    opacity: 0.9,
                },
            },
        },
    };
});

interface Props  {
    hidden: boolean
    toggleSideBar: () => void
    language?: string;
}

const linksSide: {link: string, label: string }[] = [
    {link: "/", label: "الرئيسية"},
    // {link: "#", label: "الاخبار"},
    // {link: "#", label: "اللاعبين"},
    // {link: "#", label: "البطولات"},
    // {link: "#", label: "المحادثات"},
    // {link: "#", label: "الحجوزات"},
    // {link: "#", label: "انتقالات اللاعبين"},
    // {link: "#", label: "المراسلات"},
    // {link: "#", label: "المالية"},
    // {link: "#", label: "الملاعب الخضراء"}
]

const Sidebar = ({hidden, toggleSideBar, language}: Props) => {
    const router = useRouter()
    const { classes, cx, theme } = useStyles({language: language || "ar"});
    // const langSite:LangInterface = useStore((state: any) => state.langSite);

    const links = linksSide.map((item: any) => (
        <a
            className={cx(classes.link, { [classes.linkActive]: item.link === router.pathname })}
            href={item.link}
            key={item.label}
            onClick={(event) => {
                event.preventDefault()
                router.push(item.link)
                toggleSideBar()
            }}
        >
            <span>{item.label}</span>
        </a>
    ));

    return (
        <Navbar hiddenBreakpoint="md" hidden={hidden} width={{ xs: "100%", sm: "50%", md: 70, lg: 70, xl: 70  }} className={classes.navbar}>
            <span className={classes.closeNav} onClick={toggleSideBar} >+</span>
            <Box className={classes.header} p={5}>
                <Image
                    src={"/logo.jpg"}
                    alt="Tomoh"
                    fit={"contain"}
                    width={"50px"}
                    styles={(theme) => ({
                        image: {
                            width: "50px",
                            height: "50px"
                        }
                    })}
                />
            </Box>

            <Navbar.Section
                grow
                component={ScrollArea}
                className={classes.main}
                p="15px"
                styles={(theme) => ({
                    scrollbar: {
                        '&, &:hover': {
                            background: "transparent",
                        },
                    }
                })}
            >
                {/*<Tooltip*/}
                {/*    withArrow*/}
                {/*    label={"الرئيسية"}*/}
                {/*    position={"left"}*/}
                {/*    zIndex={100}*/}
                {/*    styles={(theme) => ({*/}
                {/*        tooltip: {*/}
                {/*            position: "absolute",*/}
                {/*            // left: "-70px !important"*/}
                {/*        }*/}
                {/*    })}*/}
                {/*>*/}
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/" === router.pathname })}
                        href={"/"}
                        key={"الرئيسية"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/")
                            toggleSideBar()
                        }}
                    >
                        {/*<span>الرئيسية</span>*/}
                        <IconHome color={theme.colors.cyan[5]} />
                    </a>
                {/*</Tooltip>*/}

                <Tooltip withArrow label={"الإحصاء"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/statistics" === router.pathname })}
                        href={"/statistics"}
                        key={"الإحصاء"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/statistics")
                            toggleSideBar()
                        }}
                    >
                        <IconChartBar color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>

                <Tooltip withArrow label={"الدفع الإلكتروني"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/payment-gateway" === router.pathname })}
                        href={"/payment-gateway"}
                        key={"الدفع الإلكتروني"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/payment-gateway")
                            toggleSideBar()
                        }}
                    >
                        <IconCreditCard color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>

                {/* حسابات الأندية والفرق في Paymob (2026-12-27) — يُدفع إليها حين يُفعَّل مفتاح ربطها (2026-12-29). */}
                <Tooltip withArrow label={"حسابات الجهات"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/payment-accounts" === router.pathname })}
                        href={"/payment-accounts"}
                        key={"حسابات الجهات"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/payment-accounts")
                            toggleSideBar()
                        }}
                    >
                        <IconBuildingBank color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>
                {/* ما تحصّل لكل نادٍ من رسومه في حساب المنصة، وما حُوّل إليه (2026-12-25). */}
                <Tooltip withArrow label={"أرصدة الأندية"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/club-balances" === router.pathname })}
                        href={"/club-balances"}
                        key={"أرصدة الأندية"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/club-balances")
                            toggleSideBar()
                        }}
                    >
                        <IconBuildingBank color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>

                <Tooltip withArrow label={"الذكاء الاصطناعي"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/ai" === router.pathname })}
                        href={"/ai"}
                        key={"الذكاء الاصطناعي"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/ai")
                            toggleSideBar()
                        }}
                    >
                        <IconRobot color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>

                <Tooltip withArrow label={"مولّد أخبار المباريات"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/match-news" === router.pathname })}
                        href={"/match-news"}
                        key={"مولّد أخبار المباريات"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/match-news")
                            toggleSideBar()
                        }}
                    >
                        <IconArticle color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>

                <Tooltip withArrow label={"محرّر الأخبار الذكي"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/news-editor" === router.pathname })}
                        href={"/news-editor"}
                        key={"محرّر الأخبار الذكي"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/news-editor")
                            toggleSideBar()
                        }}
                    >
                        <IconFilePencil color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>

                <Tooltip withArrow label={"صياغة الرسائل"} position={"left"} zIndex={100}>
                    <a
                        className={cx(classes.link, { [classes.linkActive]: "/message-draft" === router.pathname })}
                        href={"/message-draft"}
                        key={"صياغة الرسائل"}
                        onClick={(event) => {
                            event.preventDefault()
                            router.push("/message-draft")
                            toggleSideBar()
                        }}
                    >
                        <IconMail color={theme.colors.cyan[5]} />
                    </a>
                </Tooltip>
            </Navbar.Section>
        </Navbar>
    );
};

export default Sidebar;
