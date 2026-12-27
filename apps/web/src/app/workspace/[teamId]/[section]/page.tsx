import { notFound, redirect } from "next/navigation";
import { ApiKeys } from "@/app/team/api-keys";
import { Shell } from "@/components/shell";
import { AutoRefresh } from "@/components/auto-refresh";
import { Experiments } from "@/components/workspace/experiments";
import { Settings } from "@/components/workspace/settings";
import { Playground } from "@/components/workspace/playground";
import { Prompts } from "@/components/workspace/prompts";
import { Evaluations } from "@/components/workspace/evaluations";
import { ComparisonReport } from "@/components/workspace/report";
import { RefundAgent } from "@/components/workspace/refunds";
import { findData, getUser } from "@/lib/server-api";
import type { GuideTopic } from "@/lib/guides";
import type { ApiKey, Team } from "@/lib/types";
import type { ExperimentReport, Dataset, Models, Order, Prompt, Report, Run } from "@/lib/workspace";

const sections: Partial<Record<GuideTopic, string>> = {
  settings: "Team settings", playground: "Playground", prompts: "Prompt registry",
  evaluations: "Evaluations", refunds: "Refund agent",
};

async function read<T>(path: string): Promise<T> {
  const data = await findData<T>(path);
  if (!data) notFound();
  return data;
}

export default async function WorkspacePage({ params, searchParams }: PageProps<"/workspace/[teamId]/[section]">) {
  const [{ teamId, section }, query, user] = await Promise.all([params, searchParams, getUser()]);
  if (!user) redirect("/login");
  const admin = user.role === "admin";
  if (!Object.hasOwn(sections, section) || !/^[\da-f-]{36}$/.test(teamId) ||
    (!admin && (user.team_id !== teamId || section === "settings"))) notFound();

  const teamPath = admin ? `/admin/teams/${teamId}` : "/team";
  const team = await read<Team>(teamPath);
  const base = `/workspace/${team.id}`;
  const activity = admin ? "/admin/activity" : "/team/activity";
  const initial = typeof query.prompt === "string" ? query.prompt : undefined;
  let content;
  if (section === "settings") {
    const [keys, models, reports] = await Promise.all([
      read<ApiKey[]>(`${teamPath}/keys`), read<Models>(`${base}/models`), read<ExperimentReport[]>(`${base}/experiments`),
    ]);
    content = <><Settings team={team} /><ApiKeys keys={keys} endpoint={`${teamPath}/keys`} /><Experiments simulated={process.env.OFFLINE_QA === "true"} base={base} activity={activity} models={models} reports={reports} /></>;
  } else if (section === "refunds") {
    const orders = await read<Order[]>(`${base}/refunds`);
    content = <RefundAgent base={base} activity={activity} orders={orders} />;
  } else if (section === "prompts") {
    const prompts = await read<Prompt[]>(`${base}/prompts`);
    content = <Prompts base={base} prompts={prompts} initial={initial} />;
  } else if (section === "playground") {
    const [models, prompts] = await Promise.all([read<Models>(`${base}/models`), read<Prompt[]>(`${base}/prompts`)]);
    content = <Playground base={base} activity={activity} models={models} prompts={prompts} initial={initial} />;
  } else {
    const [models, prompts, datasets, runs] = await Promise.all([
      read<Models>(`${base}/models`), read<Prompt[]>(`${base}/prompts`), read<Dataset[]>(`${base}/datasets`), read<Run[]>(`${base}/runs`),
    ]);
    const current = runs.find((r) => r.id === query.run) ?? runs[0];
    const report = current && await read<Report>(`${base}/runs/${current.id}`);
    content = (
      <>
        {runs.some((r) => r.pending > 0) && <AutoRefresh seconds={2} />}
        <Evaluations base={base} models={models} prompts={prompts} datasets={datasets} runs={runs} initial={initial} selected={current?.id} />
        {report && <ComparisonReport report={report} current={current} base={base} activity={activity} />}
      </>
    );
  }

  return <Shell user={user} teamId={team.id} title={sections[section as GuideTopic]!} guide={section as GuideTopic} subtitle={team.name}>{content}</Shell>;
}
