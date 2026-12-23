import { ActivityPage } from "@/components/activity/activity-page";

export default function AdminActivity({ searchParams }: PageProps<"/admin/activity">) {
  return <ActivityPage role="admin" searchParams={searchParams} />;
}
