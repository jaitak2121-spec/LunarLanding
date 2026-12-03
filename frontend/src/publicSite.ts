import type { SiteModel } from "./publicMoonPhysics";

const sites = new Map<string, SiteModel>();
export async function siteModel(id: string) {
  const cached = sites.get(id);
  if (cached) return cached;
  const response = await fetch(import.meta.env.BASE_URL + "moon-sites/" + encodeURIComponent(id) + ".json");
  if (!response.ok) throw Error("Lunar terrain could not be loaded. Try again.");
  const model: SiteModel = await response.json();
  sites.set(id, model);
  return model;
}

