import { TracePage } from "@/components/activity/trace-page";

export default function TeamTrace({ params }: PageProps<"/team/activity/[id]">) {
  return <TracePage role="member" params={params} />;
}
