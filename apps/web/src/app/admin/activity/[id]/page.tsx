import { TracePage } from "@/components/activity/trace-page";

export default function AdminTrace({ params }: PageProps<"/admin/activity/[id]">) {
  return <TracePage role="admin" params={params} />;
}
