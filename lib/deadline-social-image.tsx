import { ImageResponse } from "next/og";
import { deadlineSocialContent, socialExcerpt, type SocialContentGrant } from "@/lib/deadline-social-content";
export type DeadlinePostGrant = SocialContentGrant;
export function deadlinePostDate(deadline: string | null) {
  if (!deadline || !/^\d{4}-\d{2}-\d{2}/.test(deadline)) throw new Error("A confirmed deadline date is required to create a post.");
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid deadline date.");
  return {
    day: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Europe/London" }).format(date),
    year: new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone: "Europe/London" }).format(date),
  };
}
export function createDeadlinePost(grant: DeadlinePostGrant, format: "square" | "portrait") {
  const date = deadlinePostDate(grant.deadline);
  const portrait = format === "portrait";
  const info = deadlineSocialContent(grant);
  const title = socialExcerpt(grant.name, portrait ? 180 : 120);
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 54, background: "linear-gradient(145deg, #041d38 0%, #0c315b 70%, #134c77 100%)", color: "white", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 38, fontWeight: 700 }}>Grants<span style={{ color: "#73b6ff" }}>Copilot</span></div>
        <div style={{ display: "flex", border: "1px solid #5d8cb9", borderRadius: 40, padding: "10px 20px", fontSize: 22, color: "#b9d8f6" }}>FUNDING OPPORTUNITY</div>
      </div>
      <div style={{ display: "flex", marginTop: 30, fontSize: 33, color: "#80e1bc", fontWeight: 700 }}>Deadline · {date.day} {date.year}</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 24 }}>
        <div style={{ display: "flex", fontSize: title.length > 100 ? 38 : 48, fontWeight: 700, lineHeight: 1.15 }}>{title}</div>
        {grant.funder && <div style={{ display: "flex", marginTop: 12, fontSize: 25, color: "#b9d8f6" }}>{socialExcerpt(grant.funder, 100)}</div>}
      </div>
      <div style={{ display: "flex", marginTop: 24, padding: "17px 22px", border: "1px solid #5d8cb9", borderRadius: 14, fontSize: 27, fontWeight: 700, color: "#80e1bc" }}>{info.award}</div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 22, padding: 24, borderRadius: 14, background: "#153d62" }}>
        <div style={{ display: "flex", fontSize: 22, letterSpacing: 2, color: "#80e1bc", fontWeight: 700 }}>WHO CAN APPLY</div>
        <div style={{ display: "flex", marginTop: 12, fontSize: 26, lineHeight: 1.3 }}>{socialExcerpt(info.whoQualifies, portrait ? 360 : 230)}</div>
      </div>
      {portrait && grant.description && <div style={{ display: "flex", marginTop: 22, fontSize: 26, lineHeight: 1.3, color: "#b9d8f6" }}>{socialExcerpt(grant.description, 200)}</div>}
      <div style={{ display: "flex", flexDirection: "column", marginTop: 24 }}>
        <div style={{ display: "flex", fontSize: 22, fontWeight: 700, color: "#80e1bc" }}>YOUR NEXT STEP, MADE EASIER</div>
        <div style={{ display: "flex", marginTop: 10, fontSize: 26, lineHeight: 1.3 }}>{info.help}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", paddingTop: 24 }}>
        <div style={{ display: "flex", padding: "20px 24px", borderRadius: 14, background: "#2468e8", fontSize: 29, fontWeight: 700 }}>Explore your fit at grantscopilot.com →</div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 21, color: "#b9d8f6" }}>Powered by GrantsCopilot · www.grantscopilot.com</div>
        <div style={{ display: "flex", marginTop: 8, fontSize: 18, color: "#a6c6e9" }}>Verify eligibility, funding terms and the exact closing time with the funder.</div>
      </div>
    </div>,
    { width: 1080, height: portrait ? 1350 : 1080 },
  );
}

/*
 * Carousel slides: one ready-to-post slideshow per group of grants. A cover, one slide per grant,
 * then a closing slide. Portrait 1080 × 1350, the size Instagram, LinkedIn and Facebook all take.
 */
const SLIDE = { width: 1080, height: 1350 } as const;
const SLIDE_BACKGROUND = "linear-gradient(145deg, #041d38 0%, #0c315b 70%, #134c77 100%)";

function shortDay(deadline: string | null): string {
  const date = new Date(String(deadline));
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }).format(date);
}

export type CarouselCover = { count: number; uk: boolean; deadlines: Array<string | null>; carousel: number; carousels: number };

/** "8 UK grants closing 9–15 Dec". */
export function carouselHeadline(cover: Pick<CarouselCover, "count" | "uk" | "deadlines">): { title: string; dates: string } {
  const days = cover.deadlines.map(shortDay).filter(Boolean);
  const first = days[0] ?? "";
  const last = days[days.length - 1] ?? "";
  const dates = !first ? "" : first === last ? `Closing ${first}` : `Closing ${first} – ${last}`;
  return { title: `${cover.count} ${cover.uk ? "UK " : ""}grant${cover.count === 1 ? "" : "s"} closing soon`, dates };
}

export function createCarouselCover(cover: CarouselCover) {
  const { title, dates } = carouselHeadline(cover);
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 72, background: SLIDE_BACKGROUND, color: "white", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 42, fontWeight: 700 }}>Grants<span style={{ color: "#73b6ff" }}>Copilot</span></div>
        {cover.carousels > 1 && <div style={{ display: "flex", border: "1px solid #5d8cb9", borderRadius: 40, padding: "10px 22px", fontSize: 24, color: "#b9d8f6" }}>Part {cover.carousel} of {cover.carousels}</div>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", marginBottom: "auto" }}>
        <div style={{ display: "flex", fontSize: 34, letterSpacing: 3, color: "#80e1bc", fontWeight: 700 }}>DEADLINE WATCH</div>
        <div style={{ display: "flex", marginTop: 26, fontSize: 104, fontWeight: 800, lineHeight: 1.02 }}>{title}</div>
        {dates && <div style={{ display: "flex", marginTop: 34, fontSize: 46, color: "#b9d8f6" }}>{dates}</div>}
        <div style={{ display: "flex", marginTop: 60, fontSize: 34, lineHeight: 1.35, color: "#d8e9fa" }}>Funding your business could apply for, before the window shuts.</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 26, color: "#b9d8f6" }}>www.grantscopilot.com</div>
        <div style={{ display: "flex", padding: "18px 30px", borderRadius: 40, background: "#2468e8", fontSize: 32, fontWeight: 700 }}>Swipe →</div>
      </div>
    </div>,
    SLIDE,
  );
}

export function createCarouselGrantSlide(grant: DeadlinePostGrant, position: number, count: number) {
  const date = deadlinePostDate(grant.deadline);
  const info = deadlineSocialContent(grant);
  const title = socialExcerpt(grant.name, 110);
  const long = title.length > 70;
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 64, background: SLIDE_BACKGROUND, color: "white", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", fontSize: 34, fontWeight: 700 }}>Grants<span style={{ color: "#73b6ff" }}>Copilot</span></div>
        <div style={{ display: "flex", fontSize: 28, color: "#b9d8f6" }}>{position} / {count}</div>
      </div>
      <div style={{ display: "flex", marginTop: 48, alignSelf: "flex-start", padding: "14px 26px", borderRadius: 40, background: "#80e1bc", color: "#041d38", fontSize: 34, fontWeight: 800 }}>Closes {date.day} {date.year}</div>
      <div style={{ display: "flex", flexShrink: 0, marginTop: 36, fontSize: long ? 46 : 62, fontWeight: 800, lineHeight: 1.12 }}>{title}</div>
      {grant.funder && <div style={{ display: "flex", flexShrink: 0, marginTop: 18, fontSize: 30, color: "#b9d8f6" }}>{socialExcerpt(grant.funder, 60)}</div>}
      <div style={{ display: "flex", flexShrink: 0, marginTop: 36, padding: "22px 28px", border: "1px solid #5d8cb9", borderRadius: 16, fontSize: 34, fontWeight: 700, color: "#80e1bc" }}>{info.award}</div>
      <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", marginTop: 30, padding: 30, borderRadius: 16, background: "#153d62" }}>
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 2, color: "#80e1bc", fontWeight: 700 }}>WHO CAN APPLY</div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 31, lineHeight: 1.32 }}>{socialExcerpt(info.whoQualifies, long ? 170 : 240)}</div>
      </div>
      {grant.description && <div style={{ display: "flex", flexDirection: "column", marginTop: 30, overflow: "hidden" }}>
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 2, color: "#80e1bc", fontWeight: 700 }}>ABOUT</div>
        <div style={{ display: "flex", marginTop: 12, fontSize: 29, lineHeight: 1.34, color: "#d8e9fa" }}>{socialExcerpt(grant.description, long ? 120 : 200)}</div>
      </div>}
      <div style={{ display: "flex", flexShrink: 0, flexDirection: "column", marginTop: "auto", paddingTop: 24 }}>
        <div style={{ display: "flex", fontSize: 28, color: "#d8e9fa" }}>Check your fit at grantscopilot.com</div>
        <div style={{ display: "flex", marginTop: 10, fontSize: 20, color: "#a6c6e9" }}>Verify eligibility, terms and the exact closing time with the funder.</div>
      </div>
    </div>,
    SLIDE,
  );
}

export function createCarouselEndSlide() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: 72, background: SLIDE_BACKGROUND, color: "white", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", fontSize: 42, fontWeight: 700 }}>Grants<span style={{ color: "#73b6ff" }}>Copilot</span></div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", marginBottom: "auto" }}>
        <div style={{ display: "flex", fontSize: 84, fontWeight: 800, lineHeight: 1.05 }}>Which of these could your business win?</div>
        <div style={{ display: "flex", marginTop: 40, fontSize: 38, lineHeight: 1.35, color: "#d8e9fa" }}>Add your website and see the grants you fit, what is missing, and what to do next.</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", justifyContent: "center", padding: "28px 32px", borderRadius: 18, background: "#2468e8", fontSize: 40, fontWeight: 800 }}>grantscopilot.com</div>
        <div style={{ display: "flex", marginTop: 20, justifyContent: "center", fontSize: 26, color: "#b9d8f6" }}>Free to check · Powered by GrantsCopilot</div>
      </div>
    </div>,
    SLIDE,
  );
}
