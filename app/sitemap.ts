import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://khmermeet-ai.vercel.app";
  return ["/", "/login", "/privacy", "/terms"].map((path) => ({ url: `${base}${path}`, changeFrequency: "monthly" as const }));
}
