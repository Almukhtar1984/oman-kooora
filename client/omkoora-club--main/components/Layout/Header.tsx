import { ActionIcon, Box, Button, Container, Flex, MantineTheme, Menu, Text, Tooltip, Divider, Burger, Drawer, Stack, Group, Avatar } from "@mantine/core";
import React, { useEffect, useState } from "react";
import { ChevronDown, Logout, Search, Lock, BellRinging, User, ShieldLock, Activity, Home, BallFootball, Users, Inbox, Send, CalendarEvent, Article, FileText, Gavel } from "tabler-icons-react";
import { useTheme } from "@emotion/react";
import { useDisclosure } from "@mantine/hooks";
import useStore from "../../store/useStore";
import { applyModules, disabledModulesOf } from "../../lib/helpers/clubModules";
import { resolveNav } from "../../lib/helpers/navSections";
import { useRouter } from "next/router";
import { useEntityPaymentAccountsEnabled, useLogout } from "../../graphql";
import { SearchPerson, ChangeMyPasswordModal } from "../Modal";
import useSocket from "../../sockets/useSocket";
import { useAllNotificationClub, useMarkMyNotificationsAsRead, useMarkNotificationsAsRead, useMyNotifications } from "../../graphql"; // Import the hook
import { mergeFeeds } from "../../lib/helpers/notificationFeed";
import { getTimeAgo } from "../../lib/helpers/Time"
import { notifications } from '@mantine/notifications';
import { format } from 'date-fns';
import { getImageUrl } from "../../lib/helpers/image";
import { clearAuth } from "../../lib/helpers/authToken";

type Props = {};

type Notification = {
    __typename: string;
    id: string;
    body: string;
    isRead: boolean;
    createdAt: string;
    deletedAt: string;
    updatedAt: string;
};

const Header = (props: Props) => {
    const theme = useTheme() as MantineTheme;
    const userData = useStore((state: any) => state.userData);
    // مفتاح ربط حساب الجهة (2026-12-29): «ربط حسابات الأندية» أو «الفرق» — مطفأً لا تظهر «الدفع الإلكتروني».
    const linkingEnabled = useEntityPaymentAccountsEnabled();
    const [openprofileOptionMenu, setopenprofileOptionMenu] = useState<boolean>(false);
    const router = useRouter();
    const [logOut, { data }] = useLogout();
    const [openShowModal, setOpenShowModal] = useState<boolean>(false);
    const [openChangePw, setOpenChangePw] = useState<boolean>(false);
    const [notificationsList, setNotifications] = useState<Notification[]>([]);
    const [drawerOpened, { toggle: toggleDrawer, close: closeDrawer }] = useDisclosure(false);
    const { clubManagement } = userData?.person || {};
    const { club } = clubManagement || {};
    const clubId = club?.id;

    const [getNotifications, { loading, error, data: notificationsData }] = useAllNotificationClub();
    const [markAsRead] = useMarkNotificationsAsRead();
    // إشعارات الحساب نفسه (دعوات الاجتماعات): تصل صاحبها وحده، مع إشعارات النادي.
    const { data: myNotifications } = useMyNotifications(!clubId);
    const [markMineAsRead] = useMarkMyNotificationsAsRead();

    const unreadCount = notificationsList.filter(n => !n.isRead).length;

    const onLogout = () => {
        logOut({
            onCompleted: () => {
                clearAuth();
                // Full reload drops Apollo's in-memory cache and any zombie
                // tokens held by other code paths, so the next request truly
                // starts from scratch.
                if (typeof window !== "undefined") {
                    window.location.replace("/login/");
                } else {
                    router.replace("/login/");
                }
            }
        });
    };

    const socket = useSocket();

    useEffect(() => {
        if (socket) {
            socket.on("newNotification", (newNotification: Notification) => {
                const updatedNotification = {
                    ...newNotification,
                    isRead: false,
                    createdAt: format(new Date(), 'dd/MM/yyyy HH:mm:ss'),
                };

                // Play notification sound
                try {
                    // @ts-ignore
                    if (window.__notificationAudio) {
                        // @ts-ignore
                        window.__notificationAudio.currentTime = 0;
                        // @ts-ignore
                        window.__notificationAudio.play().catch(err => console.error(err));
                    } else {
                        const audio = new Audio('/sound/notification.mp3');
                        audio.play().catch(err => console.error("Audio play failed:", err));
                    }
                } catch (error) {
                    console.error("Error initializing audio:", error);
                }

                setNotifications(prevNotifications => {
                    const notificationsWithNew = [updatedNotification, ...prevNotifications];
                    if (notificationsWithNew.length > 10) {
                        notificationsWithNew.pop();
                    }
                    notifications.clean()
                    notifications.show({
                        title: 'اشعار',
                        message: newNotification.body,
                        color: "red",
                    })
                    return notificationsWithNew;
                });
            });

            return () => {
                socket.off("newNotification");
            };
        }
    }, [socket]);

    useEffect(() => {
        if (!clubId) return;
        getNotifications({ variables: { idClub: clubId } }).catch(console.error);
    }, [clubId]);

    useEffect(() => {
        if (notificationsData || myNotifications) {
            setNotifications(mergeFeeds(notificationsData?.allNotificationClub, myNotifications?.allNotificationUser));
        }
    }, [notificationsData, myNotifications]);

    useEffect(() => {
        const handleFirstInteraction = () => {
            try {
                const audio = new Audio('/sound/notification.mp3');
                audio.play().then(() => {
                    audio.pause();
                    audio.currentTime = 0;
                    // @ts-ignore
                    window.__notificationAudio = audio;
                }).catch(() => {});
            } catch (error) {}
        };
        
        
       
    }, []);


    const mobileNavLinks = [
        { path: '/', label: 'الرئيسية', icon: <Home size={18} /> },
        { path: '/team', label: 'الفرق', icon: <BallFootball size={18} /> },
        // الأقسام كما في الشريط: بندٌ واحد وصفحاته تحته.
        {
            path: '/members', label: 'الأعضاء', icon: <Users size={18} />,
            children: [
                { path: '/members', label: 'سجلات الأعضاء' },
                { path: '/membership', label: 'العضوية الموحّدة' },
            ],
        },
        {
            path: '/requests', label: 'الطلبات', icon: <BellRinging size={18} />,
            children: [
                { path: '/requests', label: 'بانتظار قرارك' },
                { path: '/tracking', label: 'مسار الطلبات' },
                { path: '/players_transfer', label: 'الانتقالات' },
                { path: '/players_loan', label: 'الإعارات' },
                { path: '/releases', label: 'إخلاء الطرف' },
                { path: '/payments', label: 'المدفوعات' },
                { path: '/payment_statement', label: 'كشف الدفع الإلكتروني' },
                { path: '/certificates', label: 'شهادات الانتساب' },
                { path: '/fees', label: 'أسعار الرسوم' },
                // وحين يُفعَّل مفتاح ربط حساب الجهة (2026-12-29).
                { path: '/online-payment', label: 'الدفع الإلكتروني', show: clubManagement?.role === "1" && linkingEnabled },
                { path: '/member_requirements', label: 'مرفقات تسجيل العضو' },
            ],
        },
        { path: '/messages', label: 'المراسلات', icon: <Inbox size={18} /> },
        { path: '/meetings', label: 'الاجتماعات', icon: <CalendarEvent size={18} /> },
        { path: '/blog', label: 'الأخبار', icon: <Article size={18} /> },
        { path: '/forms', label: 'الاستمارات', icon: <FileText size={18} /> },
        { path: '/regulations', label: 'اللوائح والأنظمة', icon: <Gavel size={18} /> },
        { path: '/powers', label: 'الصلاحيات', icon: <ShieldLock size={18} /> },
        { path: '/monitor', label: 'المراقبة', icon: <Activity size={18} /> }, 
    ];

    return (
        <Box
            sx={(theme) => ({
                height: "64px",
                width: "100%",
                background: "linear-gradient(to left, #1d4ed8, #2563eb)",
                boxShadow: theme.shadows.md,
                position: 'relative',
                zIndex: 1000
            })}
        >
            <Container size={"xl"} w="100%" h={"100%"}>
                <Flex align={"center"} h="100%" w="100%" justify={"space-between"}>

                    {/* Right Side: Burger (Mobile) + Logo + Name */}
                    <Flex align="center" gap={12}>
                        {/* Mobile Burger Toggle (Hidden on Desktop) */}
                        <Box sx={{
                            display: 'flex',
                            [`@media (min-width: 720px)`]: {
                                display: 'none !important'
                            }
                        }}>
                            <Burger
                                opened={drawerOpened}
                                onClick={toggleDrawer}
                                color="white"
                                size="sm"
                            />
                        </Box>

                        <Box>
                            <Text size="xl" weight={700} color="white">
                                {club?.name || "Team Omkooora"}
                            </Text>
                            <Text size={12} color="white" opacity={0.8} mt={-4} sx={{
                                [`@media (max-width: 600px)`]: {
                                    display: 'none'
                                }
                            }}>
                                نظام إدارة النادي
                            </Text>
                        </Box>
                        {club?.logo ? (
                            <Box w={40} h={40} sx={{ borderRadius: "50%", backgroundColor: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                                <img src={getImageUrl(club.logo)} alt="Club Logo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            </Box>
                        ) : (
                            <Box w={40} h={40} sx={{ borderRadius: "50%", backgroundColor: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                <Text size={20}>⚽</Text>
                            </Box>
                        )}
                    </Flex>



                    {/* Left Side: Actions */}
                    <Flex align={"center"} h="100%" gap={8}>


                        {/* Search */}
                        <Tooltip label={"البحث بالاسم أو الرقم المدني"} position={"bottom"}>
                            <ActionIcon variant="transparent" sx={{ '&:hover': { backgroundColor: 'rgba(255,255,255,0.1)' } }} onClick={() => setOpenShowModal(true)}>
                                <Search size={20} color="white" />
                            </ActionIcon>
                        </Tooltip>

                        {/* Notifications */}
                        <Menu shadow="md" closeOnClickOutside width={250} onOpen={() => {
                            if (unreadCount > 0) {
                                Promise.all([
                                    markAsRead({ variables: { idClub: clubId } }),
                                    markMineAsRead(),
                                ]).then(() => {
                                    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
                                }).catch(console.error);
                            }
                        }}>
                            <Menu.Target>
                                <Tooltip label={"الإشعارات"} position={"bottom"}>
                                    <ActionIcon variant="transparent" sx={{ '&:hover': { backgroundColor: 'rgba(255,255,255,0.1)' } }}>
                                        <BellRinging size={20} color="white" />
                                        {unreadCount > 0 && (
                                            <Box sx={{ 
                                                position: 'absolute', 
                                                top: -4, 
                                                right: -4, 
                                                minWidth: 16, 
                                                height: 16, 
                                                backgroundColor: '#ef4444', 
                                                borderRadius: '50%', 
                                                display: 'flex', 
                                                alignItems: 'center', 
                                                justifyContent: 'center',
                                                border: '2px solid #2563eb',
                                                padding: '0 4px'
                                            }}>
                                                <Text size={10} weight={700} color="white">{unreadCount}</Text>
                                            </Box>
                                        )}
                                    </ActionIcon>
                                </Tooltip>
                            </Menu.Target>

                            <Menu.Dropdown>
                                <Menu.Label>الاشعارات</Menu.Label>
                                {notificationsList.length > 0 ? notificationsList.map((notification, index) => (
                                    <Menu.Item key={index} disabled sx={{ 
                                        backgroundColor: !notification.isRead ? 'rgba(37, 99, 235, 0.05)' : 'transparent',
                                        borderRight: !notification.isRead ? '3px solid #2563eb' : 'none'
                                    }}>
                                        <Text size="sm" weight={!notification.isRead ? 600 : 400} color={!notification.isRead ? "blue.9" : "gray.6"}>{notification.body}</Text>
                                        <Text size="xs" color="gray.4">{getTimeAgo(notification.createdAt)}</Text>
                                    </Menu.Item>
                                )) : (
                                    <Menu.Item disabled><Text size="sm" color="gray.5">لا توجد إشعارات</Text></Menu.Item>
                                )}
                            </Menu.Dropdown>
                        </Menu>

                        <Menu
                            shadow="md"
                            opened={openprofileOptionMenu}
                            onOpen={() => setopenprofileOptionMenu(true)}
                            onClose={() => setopenprofileOptionMenu(false)}
                            closeOnClickOutside
                            width={220}
                        >
                            <Menu.Target>
                                <Button
                                    variant="subtle"
                                    px="xs"
                                    h={40}
                                    sx={{
                                        color: 'white',
                                        '&:hover': { backgroundColor: 'rgba(255,255,255,0.1)' },
                                        display: 'flex',
                                        [`@media (max-width: 720px)`]: {
                                            display: 'none !important'
                                        }
                                    }}
                                >
                                    <Flex align="center" gap={8}>
                                        <Box w={32} h={32} sx={{ borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <User size={20} color="white" />
                                        </Box>
                                        <Text size="sm" weight={500}>
                                            {`${userData?.person?.first_name || ""} ${userData?.person?.second_name || ""}`.trim() || 'مستخدم'}
                                        </Text>
                                        <ChevronDown size={16} opacity={0.8} />
                                    </Flex>
                                </Button>
                            </Menu.Target>

                            <Menu.Dropdown p={0}>
                                <Box p="md" sx={{ borderBottom: '1px solid #E5E7EB' }}>
                                    <Text size="sm" weight={600} color="gray.8">
                                        {`${userData?.person?.first_name || ""} ${userData?.person?.second_name || ""} ${userData?.person?.third_name || ""} ${userData?.person?.tribe || ""}`.trim() || 'مستخدم'}
                                    </Text>
                                    <Text size="xs" color="gray.5">{userData?.email || ""}</Text>
                                </Box>
                                <Box p={4}>
                                    <Menu.Item icon={<Lock size={16} />} onClick={() => setOpenChangePw(true)} sx={{ fontWeight: 500 }}>
                                        تغيير كلمة المرور
                                    </Menu.Item>
                                    <Menu.Item color="red" icon={<Logout size={16} />} onClick={onLogout} sx={{ fontWeight: 500 }}>
                                        تسجيل الخروج
                                    </Menu.Item>
                                </Box>
                            </Menu.Dropdown>
                        </Menu>


                    </Flex>
                </Flex>
            </Container>

            {/* Mobile Navigation Drawer */}
            <Drawer
                opened={drawerOpened}
                onClose={closeDrawer}
                size="70%"
                padding="md"
                position="right"
                withCloseButton={true}
            >
                <Stack spacing="xs" sx={{ direction: 'rtl' }}>
                    <Divider label="التنقل" labelPosition="center" />
                    {resolveNav(applyModules("club", mobileNavLinks, disabledModulesOf(userData))).map((nav: any) => nav.children ? (
                        <Box key={nav.path}>
                            <Group spacing={12} px={16} pt={10} pb={4}>
                                <Box sx={{ color: theme.colors.gray[5], display: 'flex' }}>{nav.icon}</Box>
                                <Text size="sm" weight={700} color="gray.8">{nav.label}</Text>
                            </Group>
                            {nav.children.map((child: any) => (
                                <MobileNavRow
                                    key={child.path}
                                    label={child.label}
                                    active={router.pathname === child.path}
                                    indent
                                    onClick={() => { router.push(child.path); closeDrawer(); }}
                                />
                            ))}
                        </Box>
                    ) : (
                        <MobileNavRow
                            key={nav.path}
                            label={nav.label}
                            icon={nav.icon}
                            active={router.pathname === nav.path}
                            onClick={() => {
                                if (nav.external) {
                                    window.open(nav.path, '_blank');
                                } else {
                                    router.push(nav.path);
                                }
                                closeDrawer();
                            }}
                        />
                    ))}

                    <Box mt="xl">
                        <Divider label="الحساب" labelPosition="center" mb="sm" />
                        <Box p="sm" mb="sm" sx={{ backgroundColor: theme.colors.gray[0], borderRadius: theme.radius.md }}>
                            <Text size="sm" weight={600} color="gray.8">
                                {`${userData?.person?.first_name || ""} ${userData?.person?.second_name || ""} ${userData?.person?.third_name || ""} ${userData?.person?.tribe || ""}`.trim() || 'مستخدم'}
                            </Text>
                            <Text size="xs" color="gray.5">{userData?.email || ""}</Text>
                        </Box>
                        
                        <Box
                            onClick={onLogout}
                            sx={(theme) => ({
                                padding: '12px 16px',
                                borderRadius: theme.radius.sm,
                                cursor: 'pointer',
                                backgroundColor: 'transparent',
                                color: theme.colors.red[7],
                                border: `1px solid ${theme.colors.red[2]}`,
                                '&:hover': {
                                    backgroundColor: theme.colors.red[0],
                                },
                                display: 'flex',
                                alignItems: 'center',
                                gap: '12px',
                                justifyContent: 'flex-start'
                            })}
                        >
                            <Logout size={18} />
                            <Text size="sm" weight={500}>
                                تسجيل الخروج
                            </Text>
                        </Box>
                    </Box>
                </Stack>
            </Drawer>

            <SearchPerson title="بحث بالاسم أو الرقم المدني" opened={openShowModal} data={null} onClose={() => setOpenShowModal(false)} />
            <ChangeMyPasswordModal opened={openChangePw} onClose={() => setOpenChangePw(false)} />
        </Box>
    );
};

// سطرٌ في قائمة الهاتف — والصفحة من قسمٍ تُزاح تحت اسمه.
function MobileNavRow({ label, icon, active, indent = false, onClick }: {
    label: string; icon?: React.ReactNode; active: boolean; indent?: boolean; onClick: () => void;
}) {
    return (
        <Box
            onClick={onClick}
            sx={(theme) => ({
                padding: indent ? '10px 16px 10px 16px' : '12px 16px',
                paddingInlineStart: indent ? 46 : 16,
                borderRadius: theme.radius.sm,
                cursor: 'pointer',
                backgroundColor: active ? theme.colors.blue[0] : 'transparent',
                color: active ? theme.colors.blue[7] : theme.colors.gray[7],
                '&:hover': { backgroundColor: theme.colors.gray[1] },
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                justifyContent: 'flex-start',
            })}
        >
            {icon && (
                <Box sx={(theme) => ({ color: active ? theme.colors.blue[6] : theme.colors.gray[5], display: 'flex' })}>
                    {icon}
                </Box>
            )}
            <Text size="sm" weight={active ? 600 : 500}>{label}</Text>
        </Box>
    );
}

export default Header;
