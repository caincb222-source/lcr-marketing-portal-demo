import type { MetadataRoute } from "next";

// Every page already carries noindex/nofollow, but that only helps once a
// crawler has already fetched the page. This keeps well-behaved crawlers out
// of the studio entirely: the portal is an internal tool and should not turn
// up in searches for Leslie Cain Realty.
export default function robots(): MetadataRoute.Robots {
    return {
          rules: {
                  userAgent: "*",
                  disallow: "/",
          },
    };
}
