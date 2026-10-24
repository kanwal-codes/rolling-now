"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowLeft, Plus, X } from "@phosphor-icons/react";
import { collections, useCollections, type Collection } from "@/lib/collections";
import { share } from "@/lib/share";
import { shareListRemote, unshareListRemote } from "@/app/sync-actions";
import { toast } from "@/lib/toast";
import { PosterCard } from "./poster-card";

function Collage({ list }: { list: Collection }) {
  const shots = list.films.filter((f) => f.poster).slice(0, 3);
  return (
    <div className="grid aspect-[4/3] grid-cols-4 grid-rows-2 gap-1 overflow-hidden rounded-[14px] bg-surface ring-1 ring-white/10 transition-shadow group-hover:ring-2 group-hover:ring-white">
      {shots.length === 0 && <span className="col-span-4 grid place-items-center text-sm text-white/40">Empty</span>}
      {shots.map((f, i) => (
        <div key={f.id} className={`relative row-span-2 ${shots.length === 1 ? "col-span-4" : "col-span-2"} ${shots.length === 3 && i > 0 ? "!row-span-1" : ""}`}>
          <Image src={f.poster!} alt="" fill sizes="200px" className="object-cover object-top" />
        </div>
      ))}
    </div>
  );
}

function Detail({ list, onBack }: { list: Collection; onBack: () => void }) {
  const [name, setName] = useState(list.name);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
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
  const [openId, setOpenId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const open = lists.find((l) => l.id === openId);
  if (open) return <Detail key={open.id} list={open} onBack={() => setOpenId(null)} />;

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-6 gap-y-10">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) {
            const made = collections.create(name);
            if (made) {
              setOpenId(made);
              setName("");
            }
          }
        }}
        className="flex aspect-[4/3] flex-col justify-between rounded-[14px] p-6 ring-1 ring-dashed ring-white/25 focus-within:ring-white/70"
      >
        <label htmlFor="lists-new" className="text-xl font-extralight leading-snug text-white/80">Start a list, like Rainy Sunday or With Priya.</label>
        <div className="flex items-center gap-2 rounded-full bg-white/10 py-1.5 pl-5 pr-1.5">
          <input id="lists-new" value={name} onChange={(e) => setName(e.target.value)} placeholder="List name" maxLength={40} autoComplete="off" className="min-w-0 flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-white/45" />
          <button type="submit" aria-label="Create list" disabled={!name.trim()} className="grid size-9 place-items-center rounded-full bg-white text-black disabled:opacity-30">
            <Plus size={16} weight="bold" />
          </button>
        </div>
      </form>
      {lists.map((l) => (
        <button key={l.id} type="button" onClick={() => setOpenId(l.id)} className="group text-left">
          <Collage list={l} />
          <p className="mt-3 truncate text-lg text-white/90">{l.name}</p>
          <p className="text-sm font-light text-white/50">{l.films.length} {l.films.length === 1 ? "film" : "films"}</p>
        </button>
      ))}
    </div>
  );
}
