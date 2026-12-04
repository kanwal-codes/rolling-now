"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Plus, X } from "@phosphor-icons/react";
import { useAccount } from "@/lib/account";
import { collections, useCollections, type Collection } from "@/lib/collections";
import { VISIBILITY, VISIBILITY_NOTE } from "@/lib/social-types";
import type { Visibility } from "@/lib/sync-types";
import { share } from "@/lib/share";
import { setListVisibility, shareListRemote, unshareListRemote } from "@/app/sync-actions";
import { toast } from "@/lib/toast";
import { Sheet } from "./cast-sheet";
import { Segmented } from "./controls";
import { listNote } from "./diary";
import { PosterCard } from "./poster-card";
import { h2, primary, secondary } from "./social";

function Collage({ list }: { list: Collection }) {
  const shots = list.films.filter((f) => f.poster).slice(0, 3);
  return (
    <div className="grid aspect-[4/3] grid-cols-4 grid-rows-2 gap-1 overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10 transition-shadow group-hover:ring-2 group-hover:ring-white">
      {shots.length === 0 && <span className="col-span-4 row-span-2 grid place-items-center text-sm text-white/40">Empty</span>}
      {shots.map((f, i) => (
        <div key={f.id} className={`relative row-span-2 ${shots.length === 1 ? "col-span-4" : "col-span-2"} ${shots.length === 3 && i > 0 ? "!row-span-1" : ""}`}>
          <Image src={f.poster!} alt="" fill sizes="200px" className="object-cover object-top" />
        </div>
      ))}
    </div>
  );
}

function WhoCanSee({ value, onChange }: { value: Visibility; onChange: (v: Visibility) => void }) {
  return (
    <div className="max-w-[440px]">
      <p className="mb-2 text-sm font-light text-white/55">Who can see it</p>
      <Segmented label="Who can see it" value={value} options={VISIBILITY} onChange={onChange} />
      <p className="mt-2 text-[13px] font-light text-white/55">{VISIBILITY_NOTE[value]}</p>
    </div>
  );
}

function NewList({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (id: string) => void }) {
  const signedIn = useAccount().signedIn;
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("private");
  const create = () => {
    const made = collections.create(name, undefined, visibility);
    onClose();
    setName("");
    setVisibility("private");
    if (made) onMade(made);
  };
  return (
    <Sheet open={open} title="New list" label="New list" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) create();
        }}
        className="mx-auto flex max-w-[440px] flex-col gap-5"
      >
        <label className="block text-sm font-light text-white/55">
          Name
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Rainy night" maxLength={40} autoComplete="off" className="mt-2 h-[52px] w-full rounded-full bg-white/10 px-[18px] text-base text-white outline-none ring-1 ring-white/10 placeholder:text-white/40 focus:ring-white/60" />
        </label>
        {signedIn && <WhoCanSee value={visibility} onChange={setVisibility} />}
        <button type="submit" disabled={!name.trim()} className={`${primary} !h-[52px] w-full`}>Create</button>
      </form>
    </Sheet>
  );
}

function Detail({ list, onBack }: { list: Collection; onBack: () => void }) {
  const [name, setName] = useState(list.name);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const signedIn = useAccount().signedIn;
  const visibility = list.visibility ?? "private";
  // Shown at once and taken back if the account did not take it: nobody may be left believing a list is private when it is not.
  const see = async (next: Visibility) => {
    if (next === visibility) return;
    collections.setVisibility(list.id, next);
    if (list.id.length < 36) return; // the account is still making this list: sync-provider sends the choice once it has its id
    if (await setListVisibility(list.id, next).catch(() => false)) return;
    collections.setVisibility(list.id, visibility);
    toast({ key: "visibility", text: "That did not save. Try again", sub: list.name });
  };
  const link = (token: string) => `${location.origin}/list/${token}`;

  // Sharing is turned on in the account, then the link is copied. Anyone with the link can see the list's name and films, nothing else.
  const onShare = async () => {
    setBusy(true);
    const token = list.shareToken ?? (await shareListRemote(list.id));
    setBusy(false);
    if (!token) return toast({ key: "share-fail", text: "Could not share this list yet", sub: "Try again in a moment" });
    collections.setShared(list.id, token);
    await share(link(token), list.name, list.films[0]?.poster);
  };
  const onUnshare = async () => {
    setBusy(true);
    const ok = await unshareListRemote(list.id);
    setBusy(false);
    if (ok) {
      collections.setShared(list.id, null);
      toast({ key: "share-off", text: "Sharing turned off", sub: "The old link no longer opens" });
    }
  };
  return (
    <div>
      <button type="button" onClick={onBack} className="mb-8 flex items-center gap-2 text-[15px] text-white/60 hover:text-white">
        <ArrowLeft size={16} /> All lists
      </button>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <label htmlFor="list-name" className="sr-only">List name</label>
          <input
            id="list-name"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => (name.trim() ? collections.rename(list.id, name) : setName(list.name))}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="w-[min(640px,80vw)] bg-transparent text-5xl font-extralight tracking-tight outline-none"
          />
          <p className="mt-2 text-base font-light text-white/50">
            {list.films.length} {list.films.length === 1 ? "film" : "films"}
            {list.shareToken ? " · Shared by link" : ""}
          </p>
        </div>
        {confirm ? (
          <div className="flex items-center gap-3">
            <span className="text-base font-light text-white/70">Delete this list? The films stay in your library.</span>
            <button type="button" onClick={() => { collections.remove(list.id); onBack(); }} className="rounded-full bg-white px-6 py-2.5 text-[15px] font-medium text-black">Delete</button>
            <button type="button" onClick={() => setConfirm(false)} className="rounded-full px-6 py-2.5 text-[15px] text-white/75 ring-1 ring-white/20 hover:bg-white/10">Keep</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={onShare} className="rounded-full bg-white px-6 py-2.5 text-[15px] font-medium text-black transition-transform active:scale-[0.98] disabled:opacity-50">
              {list.shareToken ? "Copy link" : "Share list"}
            </button>
            {list.shareToken && (
              <button type="button" disabled={busy} onClick={onUnshare} className="rounded-full px-6 py-2.5 text-[15px] text-white/75 ring-1 ring-white/20 hover:bg-white/10 disabled:opacity-50">Stop sharing</button>
            )}
            <button type="button" onClick={() => setConfirm(true)} className="rounded-full px-6 py-2.5 text-[15px] text-white/75 ring-1 ring-white/20 hover:bg-white/10">Delete list</button>
          </div>
        )}
      </div>
      {signedIn && (
        <div className="mt-8">
          <WhoCanSee value={visibility} onChange={see} />
        </div>
      )}
      <Link href="/search" className={`${secondary} mt-6`}>
        <Plus size={16} weight="bold" /> Add films
      </Link>
      {list.films.length === 0 ? (
        <p className="mt-14 max-w-[40ch] text-3xl font-extralight leading-tight text-white/70">Nothing here yet. Open a film and use the list button to add it.</p>
      ) : (
        <div className="mt-12 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
          {list.films.map((f) => (
            <div key={f.id} className="group/remove relative">
              <PosterCard film={f} width={176} />
              <button type="button" aria-label={`Remove ${f.title} from list`} onClick={() => collections.toggle(list.id, f)} className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/70 text-white opacity-0 ring-1 ring-white/20 transition-opacity focus-visible:opacity-100 group-hover/remove:opacity-100">
                <X size={14} weight="bold" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ListsView() {
  const lists = Object.values(useCollections()).sort((a, b) => b.at - a.at);
  const signedIn = useAccount().signedIn;
  const [openId, setOpenId] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const open = lists.find((l) => l.id === openId);
  if (open) return <Detail key={open.id} list={open} onBack={() => setOpenId(null)} />;

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4">
        <h2 className={h2}>Your lists</h2>
        <button type="button" onClick={() => setMaking(true)} className={`${primary} !h-11 !px-5`}>
          <Plus size={16} weight="bold" /> New list
        </button>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-[repeat(auto-fill,minmax(240px,1fr))] md:gap-x-6 md:gap-y-10">
        {lists.map((l) => (
          <button key={l.id} type="button" onClick={() => setOpenId(l.id)} className="group min-w-0 text-left">
            <Collage list={l} />
            <p className="mt-3 truncate text-[15px] text-white/90 md:text-lg">{l.name}</p>
            <p className="text-[13px] font-light text-white/55 md:text-sm">{listNote(l.films.length, signedIn ? (l.visibility ?? "private") : undefined)}</p>
          </button>
        ))}
        <button type="button" onClick={() => setMaking(true)} className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-white/30 text-sm hover:border-white/70">
          <Plus size={24} /> New list
        </button>
      </div>
      <NewList open={making} onClose={() => setMaking(false)} onMade={setOpenId} />
    </div>
  );
}
