import { useMutation, useQuery } from "@apollo/client";
import { MarkMyNotificationsAsRead, MyNotifications } from "../..";

// إشعارات الحساب نفسه — الملف نفسه في اللوحتين.
export const useMyNotifications = (skip = false) =>
    useQuery(MyNotifications, { fetchPolicy: "cache-and-network", skip });

export const useMarkMyNotificationsAsRead = () => useMutation(MarkMyNotificationsAsRead);
