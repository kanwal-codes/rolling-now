"use client";

import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DotsThree, Lock } from "@phosphor-icons/react";
import { loadUser, reportUser, setBlocked } from "@/app/social-actions";
import { displayName, type ProfileList, type ReportReason, type UserProfile } from "@/lib/social-types";
import type { Film } from "@/lib/types";
import { toast } from "@/lib/toast";
import { useLoad } from "@/lib/use-load";
import { Sheet } from "./cast-sheet";
import { Diary, listCell, listNote, ListTile, listRow } from "./diary";
import { PosterCard } from "./poster-card";
import { Avatar } from "./profile-menu";
import { Empty, Failed, FollowButton, h2, Loading, Members, Page, panel, primary } from "./social";

const REASONS: { key: ReportReason; label: string }[] = [
  { key: "spam", label: "Spam" },
  { key: "harassment", label: "Harassment" },
  { key: "offensive", label: "Offensive name, bio or list" },
  { key: "other", label: "Something else" },
];

const choice = "flex h-[52px] w-full items-center justify-center rounded-full text-[15px]";

/** Block or report, in one sheet: choose, then confirm the block or say why. */
function Safety({ person, open, onClose }: { person: UserProfile; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState<"choose" | "block" | "report">("choose");
  const name = displayName(person);
  const close = () => {
    onClose();
    setStep("choose");
  };
  const block = async () => {
    const res = await setBlocked(person.handle, true);
    if (!res.ok) return toast({ key: "safety", text: res.message || "That did not save. Try again" });
    close();
    toast({ key: "safety", text: `${name} is blocked` });
    router.replace("/friends");
  };
  const report = async (reason: ReportReason) => {
    const res = await reportUser(person.handle, reason);
    close();
    toast({ key: "safety", text: res.ok ? "Report sent" : res.message || "That did not send. Try again" });
  };
  return (
    <Sheet open={open} title={step === "report" ? "Report" : step === "block" ? `Block ${name}?` : name} label="Block or report" onClose={close}>
      <div className="mx-auto flex max-w-[440px] flex-col gap-2">
        {step === "choose" && (
          <>
            <button type="button" onClick={() => setStep("block")} className={`${choice} bg-white/10 text-danger`}>Block</button>
            <button type="button" onClick={() => setStep("report")} className={`${choice} bg-white/10`}>Report</button>
            <button type="button" onClick={close} className={`${choice} text-white/60`}>Cancel</button>
          </>
        )}
        {step === "block" && (
          <>
            <p className="mb-3 text-[15px] font-light leading-6 text-white/65">You stop following each other and neither of you can find the other. {name} is not told.</p>
            <button type="button" onClick={block} className={`${choice} bg-danger font-medium text-black`}>Block</button>
            <button type="button" onClick={close} className={`${choice} text-white/60`}>Cancel</button>
          </>
        )}
        {step === "report" && (
          <>
            {REASONS.map((r) => (
              <button key={r.key} type="button" onClick={() => report(r.key)} className={`${choice} bg-white/10`}>{r.label}</button>
            ))}
            <button type="button" onClick={close} className={`${choice} text-white/60`}>Cancel</button>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** What they are watching this minute, ringed in amber. */
function Live({ film }: { film: Film }) {
  const art = film.backdrop ?? film.thumb ?? film.poster;
  return (
    <Link href={`/film/${film.id}`} className="flex min-h-[88px] max-w-[560px] items-center gap-3 rounded-[20px] bg-surface px-4 py-3 ring-1 ring-inset ring-amber/45">
      <span className="relative block h-14 w-[100px] shrink-0 overflow-hidden rounded-[10px] bg-white/[0.06]">
        {art && <Image src={art} alt="" fill sizes="100px" className="object-cover" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] leading-[18px] text-amber">Watching now</span>
        <span className="block truncate text-[17px] leading-6">{film.title}</span>
      </span>
    </Link>
  );
}

/** Their lists in a row; pressing one opens its films underneath. */
function Lists({ lists }: { lists: ProfileList[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = lists.find((l) => l.id === openId);
  return (
    <section className="flex flex-col gap-4">
      <h2 className={h2}>Lists</h2>
      <div className={listRow}>
        {lists.map((l) => (
          <button key={l.id} type="button" aria-expanded={openId === l.id} onClick={() => setOpenId(openId === l.id ? null : l.id)} className={`${listCell} rounded-[14px] ${openId === l.id ? "outline outline-2 outline-offset-2 outline-white" : ""}`}>
            <ListTile name={l.name} films={l.films} note={listNote(l.count)} />
          </button>
        ))}
      </div>
      {open &&
        (open.films.length ? (
          <div className="grid grid-cols-3 gap-x-3 gap-y-6 md:grid-cols-4 lg:grid-cols-6">
            {open.films.map((f) => (
              <PosterCard key={f.id} film={f} width="100%" />
            ))}
          </div>
        ) : (
          <p className="text-[15px] font-light text-white/60">Nothing in {open.name} yet.</p>
        ))}
    </section>
  );
}

function Profile({ handle }: { handle: string }) {
  const router = useRouter();
  const [safety, setSafety] = useState(false);
  const got = useLoad(`user:${handle}`, () => loadUser(handle));
  const person = got.result?.ok ? got.result.data : null;
  const self = person?.relation === "self";
  useEffect(() => {
    if (self) router.replace("/profile");
  }, [self, router]);

  if (!got.result || self) return <Loading />;
  if (!got.result.ok)
    // blocked and mistyped look exactly the same
    return got.result.status === 404 ? (
      <Empty title="We couldn't find that page." text="Check the handle, or search for the person.">
        <Link href="/friends/find" className={primary}>Find friends</Link>
      </Empty>
    ) : (
      <Failed message={got.result.message} retry={got.reload} />
    );
  const p = got.result.data;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-center gap-4 lg:gap-6">
        <Avatar name={displayName(p)} size={88} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[28px] font-extralight leading-[34px] tracking-tight lg:text-[40px] lg:leading-[48px]">{displayName(p)}</h1>
          <p className="text-[15px] font-light text-white/55">@{p.handle}</p>
          {p.followers !== undefined && (
            <p className="mt-1 text-[13px] font-light tabular-nums text-white/55">
              {p.followers} {p.followers === 1 ? "follower" : "followers"}, following {p.following}
            </p>
          )}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <FollowButton key={p.relation} person={p} onChange={got.reload} />
          <button type="button" aria-label="More: block or report" title="More" onClick={() => setSafety(true)} className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/15">
            <DotsThree size={22} weight="bold" />
          </button>
        </div>
        {p.bio && <p className="w-full max-w-[60ch] text-[15px] font-light leading-6 text-white/80">{p.bio}</p>}
      </header>
      {!p.visible && (
        <div className={`${panel} flex max-w-[560px] items-start gap-4 p-5`}>
          <Lock size={22} className="mt-0.5 shrink-0 text-white/60" />
          <p>
            <span className="block text-[17px]">Followers only</span>
            <span className="mt-1 block text-[15px] font-light text-white/60">{p.relation === "requested" ? "Your request is waiting. Their lists and diary appear once they accept." : "Follow to ask. Their lists and diary appear once they accept."}</span>
          </p>
        </div>
      )}
      {p.watching && <Live film={p.watching.film} />}
      {!!p.lists?.length && <Lists lists={p.lists} />}
      {!!p.diary?.length && (
        <section className="flex flex-col gap-4">
          <h2 className={h2}>Diary</h2>
          <Diary entries={p.diary} />
        </section>
      )}
      <Safety person={p} open={safety} onClose={() => setSafety(false)} />
    </div>
  );
}

export function UserProfileView({ handle }: { handle: string }) {
  return (
    <Page>
      <Members>
        <Profile handle={handle} />
      </Members>
    </Page>
  );
}
