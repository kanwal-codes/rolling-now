"use server";

import { getFilmDetail } from "@/lib/detail";

export async function loadFilm(id: string) {
  return getFilmDetail(id);
}

import { parse, run } from "@/lib/ask";
import type { Criteria } from "@/lib/ask-types";

export async function askMessage(message: string, prev: Criteria) {
  return run(parse(message, prev));
}

export async function askCriteria(criteria: Criteria) {
  return run(criteria);
}

import { getProviders } from "@/lib/providers";

export async function loadProviders(region: string) {
  return getProviders(region);
}

import { getNew } from "@/lib/upcoming";

export async function loadNew(region: string, providers: number[]) {
  return getNew(region, providers);
}
