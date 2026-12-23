import { ActivityPage } from "@/components/activity/activity-page";

export default function TeamActivity({ searchParams }: PageProps<"/team/activity">) {
  return <ActivityPage role="member" searchParams={searchParams} />;
}
