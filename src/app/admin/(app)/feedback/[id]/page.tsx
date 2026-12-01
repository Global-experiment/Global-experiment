import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FeedbackRecord } from "@/modules/admin/feedback/FeedbackRecord";

export const metadata: Metadata = { title: "Submission" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminFeedbackRecordPage({ params }: PageProps<"/admin/feedback/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  return <FeedbackRecord id={id} />;
}
