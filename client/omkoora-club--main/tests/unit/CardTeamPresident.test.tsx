// بطاقة الفريق عند النادي (العميل، 2026-12-31): اسم الرئيس من الخادم، وصاحب الحساب فوق بريده
// حين يكون الاسم لغيره — كثيرٌ من حسابات الفرق شخصه مسمّى باسم الفريق.
import React from "react";
import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import "dayjs/locale/ar";

// كما يسجّلها التطبيق عند الإقلاع: البطاقة تكتب «بعد 3 ساعات».
dayjs.extend(relativeTime);

vi.mock("next/router", () => ({ useRouter: () => ({ push: vi.fn(), query: {} }) }));

import CardTeam from "../../components/Card/CardTeam";

const noop = () => {};
const card = (data: Record<string, unknown>) => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <CardTeam
            data={{ id: "t", name: "فريق تجريبي", category: 1, account_status: true, ...data }}
            onEditModal={noop} onDeleteModal={noop} onChangeStatusModal={noop} onChangeStatusAddPlayerModal={noop}
            setOpenAddAdminModal={noop} setOpenEditAdminModal={noop} setOpenAddListPlayersModal={noop}
            setOpenResetPasswordModal={noop} hasPermission={() => true}
        />
    </MantineProvider>,
);
const account = { id: "u", email: "team@x.test", person: { first_name: "فريق", second_name: "تجريبي", third_name: null, tribe: null } };

describe("بطاقة الفريق", () => {
    it("الاسم لصاحب الحساب: سطرٌ واحد فوق البريد", () => {
        card({ president_name: "الرئيس الجديد", president_source: "admin", admin: { ...account, person: { first_name: "الرئيس", second_name: "الجديد" } } });
        expect(screen.getByText("الرئيس الجديد")).toBeInTheDocument();
        expect(screen.queryByText(/^الحساب:/)).toBeNull();
        expect(screen.getByText("team@x.test")).toBeInTheDocument();
    });

    it("الاسم لعضوٍ بلا حساب: صاحب الحساب يُكتب فوق بريده", () => {
        card({ president_name: "رئيس بلا حساب", president_source: "member", admin: account });
        expect(screen.getByText("رئيس بلا حساب")).toBeInTheDocument();
        expect(screen.getByText("الحساب: فريق تجريبي")).toBeInTheDocument();
    });

    it("ولا حساب رأس: «لا يوجد مدير للفريق» كما كان", () => {
        card({ president_name: "الرئيس الأول", president_source: "manager_name", admin: null });
        expect(screen.getByText("لا يوجد مدير للفريق")).toBeInTheDocument();
    });
});
