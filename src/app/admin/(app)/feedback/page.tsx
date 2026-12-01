import type { Metadata } from "next";
import { Suspense } from "react";
import { FeedbackList } from "@/modules/admin/feedback/FeedbackList";

export const metadata: Metadata = { title: "Feedbacks and issues" };

export default function AdminFeedbackPage() {
  return (
    <Suspense>
      <FeedbackList />
    </Suspense>
  );
}
