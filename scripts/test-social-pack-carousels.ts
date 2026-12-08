import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { carouselCaption, carouselGroups, socialGrantDetails, CAROUSEL_SIZE, SOCIAL_EXPORT_LIMIT } from "../lib/deadline-social-bundle";
import { carouselHeadline, createCarouselCover, createCarouselEndSlide, createCarouselGrantSlide } from "../lib/deadline-social-image";
import { createZip } from "../lib/zip-archive";
import { joinStoredZips, readStoredZip } from "../lib/zip-merge";

async function main() {
  // A batch holds whole carousels, so a carousel never spans two requests.
  assert.equal(SOCIAL_EXPORT_LIMIT % CAROUSEL_SIZE, 0);
  assert.deepEqual(carouselGroups([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map(group => group.length), [8, 2]);
  assert.deepEqual(carouselGroups([]), []);

  const grant = (n: number, deadline: string) => socialGrantDetails({ id: `g-${n}`, name: `Smart Grant round ${n}`, funder: "Innovate UK", deadline, applicantMaxAmount: 25000 * n, fundingValueEvidence: `Up to £${(25000 * n).toLocaleString("en-GB")}`, eligibility: "UK registered SMEs.", regions: ["UK"] });
  const rows = [grant(1, "2026-12-09T12:00:00Z"), grant(2, "2026-12-11T12:00:00Z"), grant(3, "2026-12-15T12:00:00Z")];
  const headline = carouselHeadline({ count: 3, uk: true, deadlines: rows.map(row => row.deadline) });
  assert.equal(headline.title, "3 UK grants closing soon");
  assert.equal(headline.dates, "Closing 9 Dec – 15 Dec");
  assert.equal(carouselHeadline({ count: 1, uk: false, deadlines: ["2026-12-09T12:00:00Z"] }).title, "1 grant closing soon");
  assert.equal(carouselHeadline({ count: 1, uk: false, deadlines: ["2026-12-09T12:00:00Z"] }).dates, "Closing 9 Dec");
  const caption = carouselCaption(rows, headline);
  assert.match(caption, /^3 UK grants closing soon · closing 9 dec – 15 dec/);
  assert.match(caption, /1\. Smart Grant round 1 \(Innovate UK\)\n {3}Closes 9 December 2026/);
  assert.match(caption, /https:\/\/www\.grantscopilot\.com\/grants\/g-3/);
  assert.match(caption, /#GrantsCopilot/);

  // ZIPs drawn in separate requests join into one archive the system unzip accepts.
  const one = createZip({ "README.txt": "hello", "captions/a.txt": "caption a" });
  const two = createZip({ "carousels/carousel-01/01-cover.png": Buffer.from([137, 80, 78, 71, 1, 2, 3]), "README.txt": "duplicate dropped" });
  const joined = joinStoredZips([new Uint8Array(one), new Uint8Array(two)]);
  const names = readStoredZip(joined).map(entry => new TextDecoder().decode(entry.name));
  assert.deepEqual(names, ["README.txt", "captions/a.txt", "carousels/carousel-01/01-cover.png"]);
  const dir = mkdtempSync(path.join(tmpdir(), "social-pack-"));
  const zipPath = path.join(dir, "joined.zip");
  writeFileSync(zipPath, joined);
  const check = execFileSync("unzip", ["-t", zipPath]).toString();
  assert.match(check, /No errors detected/);
  assert.equal(execFileSync("unzip", ["-p", zipPath, "README.txt"]).toString(), "hello");

  // Slides draw, at carousel size.
  const out = process.argv[2];
  const slides = [
    await createCarouselCover({ count: 3, uk: true, deadlines: rows.map(row => row.deadline), carousel: 1, carousels: 2 }).arrayBuffer(),
    await createCarouselGrantSlide(rows[0], 1, 3).arrayBuffer(),
    await createCarouselEndSlide().arrayBuffer(),
  ];
  for (const [index, slide] of slides.entries()) {
    const bytes = Buffer.from(slide);
    assert.equal(bytes.readUInt32BE(16), 1080);
    assert.equal(bytes.readUInt32BE(20), 1350);
    if (out) writeFileSync(path.join(out, `slide-${index + 1}.png`), bytes);
  }
  console.log("social pack carousels: ok");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
