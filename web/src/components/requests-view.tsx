"use client";

import { useEffect, useState } from "react";
import { answerRequest, loadBlocks, loadPeople, removeFollower, setBlocked } from "@/app/social-actions";
import { setRequestCount } from "@/lib/requests";
import { displayName, type PersonCard } from "@/lib/social-types";
import { toast } from "@/lib/toast";
import type { UserResult } from "@/lib/user-api";
import { useLoad } from "@/lib/use-load";
import { ConfirmDialog } from "./confirm-dialog";
import { Segmented } from "./controls";
import { Failed, h2, Loading, Members, outline, Page, panel, People, PersonLine, primary } from "./social";

const none = (text: string) => <p className={`${panel} p-4 text-[15px] font-light text-white/60`}>{text}</p>;

/** Runs a change and then reloads the lists, or says why it did not happen. */
const after = async (act: Promise<UserResult<unknown>>, reload: () => void) => {
  const res = await act;
  if (!res.ok) toast({ key: "social", text: res.message || "That did not save. Try again" });
  reload();
};

function Requests() {
  const [tab, setTab] = useState<"requests" | "followers">("requests");
  const [removing, setRemoving] = useState<PersonCard | null>(null);
  const requests = useLoad("requests", () => loadPeople("follow-requests"));
  const followers = useLoad("followers", () => loadPeople("followers"));
  const reload = () => {
    requests.reload();
    followers.reload();
  };
  useEffect(() => {
    if (requests.result?.ok) setRequestCount(requests.result.data.length);
  }, [requests.result]);

  const list = (got: typeof requests, empty: string, row: (p: PersonCard) => React.ReactNode) =>
    !got.result ? <Loading /> : !got.result.ok ? <Failed message={got.result.message} retry={got.reload} /> : got.result.data.length === 0 ? none(empty) : <People>{got.result.data.map(row)}</People>;
  const count = (got: typeof requests) => (got.result?.ok && got.result.data.length ? ` ${got.result.data.length}` : "");

  return (
    <>
      <div className="mb-4 max-w-[440px] lg:hidden">
        <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: "requests", label: `Requests${count(requests)}` }, { value: "followers", label: `Followers${count(followers)}` }]} />
      </div>
      <div className="grid gap-12 lg:grid-cols-2">
        <section className={`flex-col gap-4 lg:flex ${tab === "requests" ? "flex" : "hidden"}`}>
          <h2 className={`${h2} max-lg:sr-only`}>Requests</h2>
          {list(requests, "Nobody is waiting.", (p) => (
            <PersonLine key={p.handle} person={p}>
              <button type="button" onClick={() => after(answerRequest(p.handle, true), reload)} className={`${primary} !h-11 !px-5`}>Accept</button>
              <button type="button" onClick={() => after(answerRequest(p.handle, false), reload)} className={outline}>Decline</button>
            </PersonLine>
          ))}
        </section>
        <section className={`flex-col gap-4 lg:flex ${tab === "followers" ? "flex" : "hidden"}`}>
          <h2 className={`${h2} max-lg:sr-only`}>Followers</h2>
          {list(followers, "Nobody follows you yet.", (p) => (
            <PersonLine key={p.handle} person={p}>
              <button type="button" onClick={() => setRemoving(p)} className={outline}>Remove</button>
            </PersonLine>
          ))}
        </section>
      </div>
      <ConfirmDialog
        open={!!removing}
        title="Remove this follower?"
        body={removing ? `${displayName(removing)} stops seeing what only followers can see. They are not told, and can ask again.` : ""}
        confirm="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) void after(removeFollower(removing.handle), reload);
          setRemoving(null);
        }}
      />
    </>
  );
}

function Blocked() {
  const blocks = useLoad("blocks", loadBlocks);
  if (!blocks.result) return <Loading />;
  if (!blocks.result.ok) return <Failed message={blocks.result.message} retry={blocks.reload} />;
  if (!blocks.result.data.length) return <div className="max-w-[640px]">{none("You have not blocked anyone.")}</div>;
  return (
    <div className="max-w-[640px]">
      <People>
        {blocks.result.data.map((p) => (
          <li key={p.handle} className="flex min-h-[72px] items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{displayName(p)}</span>
              <span className="block truncate text-[13px] font-light text-white/55">@{p.handle}</span>
            </span>
            <button type="button" onClick={() => after(setBlocked(p.handle, false), blocks.reload)} className={outline}>Unblock</button>
          </li>
        ))}
      </People>
    </div>
  );
}

export const RequestsView = () => (
  <Page title="Your followers">
    <Members>
      <Requests />
    </Members>
  </Page>
);

export const BlockedView = () => (
  <Page title="Blocked accounts">
    <Members>
      <Blocked />
    </Members>
  </Page>
);
