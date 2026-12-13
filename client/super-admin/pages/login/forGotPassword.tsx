import Head from 'next/head'
import Link from "next/link";
import {Alert, Button, createStyles, Grid, Input, Stack, Text} from "@mantine/core";
import {IconMail} from "@tabler/icons";
import React, {useEffect, useState} from "react";

import useStore from "../../store/useStore";
import {useForgetPassword} from "../../graphql";
import {useForm} from "react-hook-form";
import {resetErrorMessage} from "../../lib/helpers/passwordReset";

const useStyles = createStyles((theme) => ({
    link: {
        textDecoration: "underline",
        color: theme.colors.gray[6],
        fontSize: theme.fontSizes.sm,
        "&:hover": {
            color: theme.colors.orange[4]
        }
    },
    title: {
        color: theme.colors.gray[7],
        fontSize: theme.fontSizes.lg,
        fontWeight: 600
    }
}));

export default function ForGotPassword() {
    const { classes, theme } = useStyles();
    const [forgetPassword, { loading }] = useForgetPassword();
    const {register, handleSubmit} = useForm();

    const [alert, setAlert] = useState<{ color?: string; msg?: string; }>({});

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: true });
    }, []);

    const onFormSubmit = ({ email }: any) => {
        const address = String(email || "").trim().toLowerCase();
        setAlert({});
        forgetPassword({ variables: { email: address } })
            .then(({ data }) => {
                if (!data?.forgetPassword?.status) {
                    setAlert({ color: "red", msg: resetErrorMessage(null) });
                    return;
                }
                setAlert({
                    color: "teal",
                    msg: `أرسلنا رابط تغيير كلمة المرور إلى ${address}. الرابط صالح ساعة واحدة. إن لم تجد الرسالة فابحث في البريد غير الهام.`
                });
            })
            .catch((err) => setAlert({ color: "red", msg: resetErrorMessage(err) }));
    }

    return (
        <>
            <Head>
                <title>نسيت كلمة المرور | طموح</title>
            </Head>

            <Grid justify="center" align="center" m={0} sx={{height: "100vh"}}>
                <Grid.Col xs={11} sm={10} md={8} lg={6} p={0}>
                    <Grid justify="center" align="center" p={"md"} sx={{width: "100%"}} >
                        <Grid.Col xs={11} sm={10} md={8} lg={6} xl={5} >
                            <form onSubmit={handleSubmit(onFormSubmit)} id="submit_form">
                                <Stack justify="center" align="center" >
                                    <Text className={classes.title} >نسيت كلمة المرور</Text>
                                    <Text size={"sm"} align="center">اكتب بريد حسابك، ونرسل إليه رابطاً لتكتب كلمة مرور جديدة.</Text>

                                    {alert.msg && (
                                        <Alert role="alert" variant="light" color={alert.color} sx={{ width: "100%" }}>
                                            {alert.msg}
                                        </Alert>
                                    )}

                                    <Input
                                        type="email"
                                        aria-label="البريد الإلكتروني"
                                        autoComplete="email"
                                        icon={<IconMail color={theme.colors.gray[5]} />}
                                        placeholder={"البريد الإلكتروني"}
                                        sx={{width: "100%"}}
                                        {...register("email", { required: true })}
                                    />
                                    <Button type={"submit"} fullWidth loading={loading}>إرسال الرابط</Button>
                                    <Link href={"/login"} className={classes.link} >العودة إلى تسجيل الدخول</Link>
                                </Stack>
                            </form>
                        </Grid.Col>
                    </Grid>
                </Grid.Col>
            </Grid>
        </>
    )
}
