"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoadingBlock } from "@/components/ui/misc";
import { WaitingRoom } from "@/components/exam/waiting-room";
import { ExamWorkspace } from "@/components/exam/workspace";
import { ResultScreen } from "@/components/exam/result-screen";
import type { ExamState } from "@/components/exam/types";
import { useApi } from "@/lib/client/hooks";

/**
 * Participant examination page. The participant is identified by the HTTP-only
 * cookie issued at join; all state (status, timer, attempts, points) comes from
 * the server every 2.5 s, so refreshing or reconnecting restores everything.
 */
export default function ExamPage() {
  const router = useRouter();
  const [current, setCurrent] = useState<string | null>(null);
  const { data, error, reload } = useApi<ExamState>(`exam/state${current ? `?current=${current}` : ""}`, { pollMs: 2500 });
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (error?.status === 401) router.replace("/join");
    setOffline(error?.code === "NETWORK_ERROR");
  }, [error, router]);
  useEffect(() => {
    if (!error) setOffline(false);
  }, [data, error]);

  if (!data) return <LoadingBlock />;
  const finished = data.room.status === "ENDED" || data.participant.status === "FINISHED";
  if (finished) return <ResultScreen state={data} />;
  if (data.room.status === "WAITING") return <WaitingRoom state={data} offline={offline} />;
  return <ExamWorkspace state={data} offline={offline} onCurrentChange={setCurrent} refresh={reload} />;
}
