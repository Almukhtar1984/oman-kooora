import React, { useEffect, useState } from "react";
import Head from 'next/head'
import {Alert, Grid, createStyles, Text, Stack, PasswordInput, Button} from '@mantine/core';
import {IconLock} from "@tabler/icons";

import useStore from "../../../store/useStore";

import Link from "next/link";
import {useRouter} from "next/router";
import {useChangePassword} from "../../../graphql";
import {useForm} from "react-hook-form";
import {newPasswordProblem, resetErrorMessage} from "../../../lib/helpers/passwordReset";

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

export default function ChangePassword() {
    const { classes, theme } = useStyles();
    const route = useRouter()
    const [changePassword, { loading }] = useChangePassword();
    const {register, handleSubmit} = useForm();

    const [problem, setProblem] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: true });
    }, []);

    const onFormSubmit = ({password, confirmPassword}: any) => {
        const refused = newPasswordProblem(password, confirmPassword);
        setProblem(refused);
        if (refused) return;

        changePassword({
            variables: {
                content: {
                    token: route.query.token as string || "",
                    password,
                    confirmPassword
                }
            }
        })
            .then(({ data }) => {
                if (data?.changePassword?.status) setDone(true);
                else setProblem(resetErrorMessage(null));
            })
            .catch((err) => setProblem(resetErrorMessage(err)));
    };

    return (
        <>
            <Head>
                <title>تغيير كلمة المرور | طموح</title>
            </Head>

            <Grid justify="center" align="center" m={0} sx={{height: "100vh"}}>
                <Grid.Col xs={11} sm={10} md={8} lg={6} p={0}>
                    <Grid justify="center" align="center" p={"md"} sx={{width: "100%"}} >
                        <Grid.Col xs={11} sm={10} md={8} lg={6} xl={5} >
                            {done ? (
                                <Stack justify="center" align="center" >
                                    <Text className={classes.title} >تغيير كلمة المرور</Text>
                                    <Alert role="alert" variant="light" color="teal" sx={{ width: "100%" }}>
                                        تغيّرت كلمة المرور. ادخل الآن بكلمتك الجديدة.
                                    </Alert>
                                    <Button fullWidth onClick={() => route.push("/login")}>تسجيل الدخول</Button>
                                </Stack>
                            ) : (
                                <form onSubmit={handleSubmit(onFormSubmit)} id="submit_form">
                                    <Stack justify="center" align="center" >
                                        <Text className={classes.title} >تغيير كلمة المرور</Text>

                                        {problem && (
                                            <Alert role="alert" variant="light" color="red" sx={{ width: "100%" }}>
                                                {problem}
                                            </Alert>
                                        )}

                                        <PasswordInput
                                            aria-label="كلمة المرور الجديدة"
                                            autoComplete="new-password"
                                            icon={<IconLock color={theme.colors.gray[5]} />}
                                            placeholder={"كلمة المرور الجديدة"}
                                            sx={{width: "100%"}}
                                            {...register("password")}
                                        />
                                        <PasswordInput
                                            aria-label="تأكيد كلمة المرور الجديدة"
                                            autoComplete="new-password"
                                            icon={<IconLock color={theme.colors.gray[5]} />}
                                            placeholder={"تأكيد كلمة المرور الجديدة"}
                                            sx={{width: "100%"}}
                                            {...register("confirmPassword")}
                                        />
                                        <Button type={"submit"} fullWidth loading={loading}>حفظ كلمة المرور</Button>
                                        <Link href={"/login/forGotPassword"} className={classes.link} >طلب رابط جديد</Link>
                                    </Stack>
                                </form>
                            )}
                        </Grid.Col>
                    </Grid>
                </Grid.Col>
            </Grid>
        </>
    )
}
