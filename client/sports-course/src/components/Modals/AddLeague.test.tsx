import { MockedProvider } from "@apollo/client/testing";
import { DirectionProvider, MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GraphQLError } from "graphql";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { AddLeague as AddLeagueMutation } from "../../graphql";
import useStore from "../../store/useStore";
import { AddLeague } from "./AddLeague";

const notyfSuccess = vi.fn();
const notyfError = vi.fn();
vi.mock("notyf", () => ({ Notyf: class { success = notyfSuccess; error = notyfError; } }));

beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: (query: string) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }),
    });
});

const CLUB_ID = "club-1";

beforeEach(() => {
    useStore.setState({
        userData: { person: { clubManagement: { club: { id: CLUB_ID } } } },
    } as any);
});

const renderModal = (mocks: any[] = []) =>
    render(
        <MockedProvider mocks={mocks} addTypename={false}>
            <MemoryRouter>
                <DirectionProvider initialDirection="rtl">
                    <MantineProvider>
                        <AddLeague title="إضافة بطولة" opened={true} onClose={() => {}} />
                    </MantineProvider>
                </DirectionProvider>
            </MemoryRouter>
        </MockedProvider>
    );

describe("AddLeague modal", () => {
    test("renders the four date inputs: tournament + inscription windows", () => {
        renderModal();

        // Tournament dates
        expect(screen.getByLabelText(/تاريخ بداية البطولة/)).toBeInTheDocument();
        expect(screen.getByLabelText(/تاريخ نهاية البطولة/)).toBeInTheDocument();
        // Inscription window — this is the fix that surfaces the previously
        // hidden DB columns so registration status can become "مفتوح".
        expect(screen.getByLabelText(/تاريخ بداية التسجيل/)).toBeInTheDocument();
        expect(screen.getByLabelText(/تاريخ نهاية التسجيل/)).toBeInTheDocument();
    });

    test("submits inscription dates alongside tournament dates", async () => {
        let received: any = null;

        const mocks = [
            {
                request: {
                    query: AddLeagueMutation,
                    variables: {
                        content: {
                            name: "دوري الهواء",
                            numberTeams: 8,
                            numberGroups: 2,
                            internalplayer: 0,
                            externalplayer: 0,
                            description: "بطولة تجريبية",
                            startDate: "2026-06-01",
                            expiryDate: "2026-08-01",
                            inscriptionStartDate: "2026-05-20",
                            inscriptionExpiryDate: "2026-05-30",
                            id_club: CLUB_ID,
                            // «دعوة كل فرق النادي» مفعّلة افتراضياً لدورة النادي.
                            inviteClubTeams: true,
                        },
                    },
                },
                result: () => {
                    received = "matched";
                    return { data: { createLeague: { id: "league-new" } } };
                },
            },
        ];

        renderModal(mocks);

        // Text/number inputs
        fireEvent.change(screen.getByLabelText(/اسم الدورة/) as HTMLInputElement, {
            target: { value: "دوري الهواء" },
        });
        fireEvent.change(screen.getByLabelText(/الوصف/) as HTMLInputElement, {
            target: { value: "بطولة تجريبية" },
        });
        fireEvent.change(screen.getByLabelText(/^عدد الفرق$/) as HTMLInputElement, {
            target: { value: "8" },
        });
        fireEvent.change(screen.getByLabelText(/عدد المجموعات/) as HTMLInputElement, {
            target: { value: "2" },
        });

        // Mantine DateInput renders a text input we can type into when valueFormat
        // is set; entering YYYY-MM-DD parses cleanly.
        fireEvent.change(screen.getByLabelText(/تاريخ بداية البطولة/) as HTMLInputElement, {
            target: { value: "2026-06-01" },
        });
        fireEvent.change(screen.getByLabelText(/تاريخ نهاية البطولة/) as HTMLInputElement, {
            target: { value: "2026-08-01" },
        });
        fireEvent.change(screen.getByLabelText(/تاريخ بداية التسجيل/) as HTMLInputElement, {
            target: { value: "2026-05-20" },
        });
        fireEvent.change(screen.getByLabelText(/تاريخ نهاية التسجيل/) as HTMLInputElement, {
            target: { value: "2026-05-30" },
        });

        fireEvent.click(screen.getByRole("button", { name: /تأكيد/ }));

        await waitFor(() => {
            expect(received).toBe("matched");
        });
    });

    // ——— «دعوة كل فرق النادي» والضغط المزدوج (العميل، 2026-12-27) ———

    const fill = () => {
        const set = (label: RegExp, value: string) =>
            fireEvent.change(screen.getByLabelText(label) as HTMLInputElement, { target: { value } });
        set(/اسم الدورة/, "بطولة الشباب");
        set(/الوصف/, "وصف");
        set(/تاريخ بداية البطولة/, "2027-02-01");
        set(/تاريخ نهاية البطولة/, "2027-03-01");
        set(/تاريخ بداية التسجيل/, "2027-01-01");
        set(/تاريخ نهاية التسجيل/, "2027-01-31");
    };
    const createMock = (inviteClubTeams: boolean, result: any, delay = 0) => ({
        request: {
            query: AddLeagueMutation,
            variables: {
                content: {
                    name: "بطولة الشباب", numberTeams: 0, numberGroups: 0, internalplayer: 0, externalplayer: 0,
                    description: "وصف", startDate: "2027-02-01", expiryDate: "2027-03-01",
                    inscriptionStartDate: "2027-01-01", inscriptionExpiryDate: "2027-01-31",
                    id_club: CLUB_ID, inviteClubTeams,
                },
            },
        },
        delay,
        ...result,
    });

    test("«دعوة كل فرق النادي» ظاهرة ومفعّلة افتراضياً لدورة النادي", () => {
        renderModal();
        expect(screen.getByLabelText("دعوة كل فرق النادي")).toBeChecked();
    });

    test("وإلغاؤها يُرسل false", async () => {
        notyfSuccess.mockClear();
        let matched = false;
        renderModal([createMock(false, { result: () => { matched = true; return { data: { createLeague: { id: "l-new" } } }; } })]);
        fill();
        fireEvent.click(screen.getByLabelText("دعوة كل فرق النادي"));
        fireEvent.click(screen.getByRole("button", { name: /تأكيد/ }));
        await waitFor(() => expect(matched).toBe(true));
        await waitFor(() => expect(notyfSuccess).toHaveBeenCalledWith("تم اضافة الدورة"));
    });

    test("ضغطتان على «تأكيد» تُرسلان طلباً واحداً", async () => {
        notyfSuccess.mockClear();
        let calls = 0;
        const answer = { result: () => { calls += 1; return { data: { createLeague: { id: "l-new" } } }; } };
        renderModal([createMock(true, answer, 50), createMock(true, answer, 50)]);
        fill();
        const confirm = screen.getByRole("button", { name: /تأكيد/ });
        fireEvent.click(confirm);
        fireEvent.click(confirm);
        await waitFor(() => expect(notyfSuccess).toHaveBeenCalledWith("تم اضافة الدورة ودعوة فرق النادي"));
        await new Promise((resolve) => setTimeout(resolve, 120));
        expect(calls).toBe(1);
    });

    test("وسبب الخادم يُقال: دورةٌ مكررة", async () => {
        notyfError.mockClear();
        renderModal([createMock(true, { result: { errors: [new GraphQLError("أُنشئت هذه الدورة قبل لحظات بالاسم والتواريخ نفسها — حدّث الصفحة", { extensions: { code: "LEAGUE_DUPLICATE" } })] } })]);
        fill();
        fireEvent.click(screen.getByRole("button", { name: /تأكيد/ }));
        await waitFor(() => expect(notyfError).toHaveBeenCalledWith("أُنشئت هذه الدورة قبل لحظات بالاسم والتواريخ نفسها — حدّث الصفحة"));
    });

    test("ولا خيار دعوة لحسابٍ بلا نادٍ", () => {
        useStore.setState({ userData: { role: "4" } } as any);
        renderModal();
        expect(screen.queryByLabelText("دعوة كل فرق النادي")).not.toBeInTheDocument();
    });
});
