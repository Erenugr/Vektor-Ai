import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/studio", "/youtube", "/status"],
        disallow: ["/api/", "/auth/callback"],
      },
    ],
  };
}
