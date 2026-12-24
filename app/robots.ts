import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/", "/privacy", "/terms"], disallow: ["/api/", "/dashboard", "/meetings", "/upload", "/transcripts", "/summaries", "/text-to-speech", "/voices", "/studio", "/tasks", "/settings", "/billing", "/ai-workspace"] }, sitemap: "https://khmermeet-ai.vercel.app/sitemap.xml" };
}
