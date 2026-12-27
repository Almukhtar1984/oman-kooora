import {Alert, Box, Center, Container, Image, Text} from "@mantine/core";
import {Check} from "tabler-icons-react";
import Head from "next/head";

// صفحة العودة العامة (رابط «Redirect URL» في لوحة Paymob لحساب الفريق): بلا رابط دافع.
// كل طلب دفعٍ يحمل رابط عودته هو (/pay/<الرابط>/result) فيرى صاحبه إيصاله هناك، وهذه لمن
// عاد بلا رابط. ومسارٌ ثابت يسبق /pay/[token] في Next، فلا يُقرأ «result» رابطاً.
export default function PayResultFallback() {
    return (
        <Box bg="gray.0" sx={{minHeight: "100vh"}}>
            <Head>
                <title>الدفع الإلكتروني</title>
                <meta name="robots" content="noindex, nofollow"/>
                <meta name="referrer" content="no-referrer"/>
            </Head>
            <Container size={480} py={32}>
                <Center mb="lg"><Image src="/logo.jpg" alt="منصة الطموح" width={72} height={72} radius="md"/></Center>
                <Alert icon={<Check size={18}/>} color="blue" radius="md" title="عدت من صفحة الدفع">
                    <Text size="sm">
                        إن أتممت الدفع فإيصالك في رابط الدفع الذي وصلك من الفريق: افتحه لترى حال دفعتك.
                        لا تدفع ثانيةً قبل أن تتحقق منه.
                    </Text>
                </Alert>
            </Container>
        </Box>
    );
}
