import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
config({ path: ".env.local" });
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);
(async () => {
  const { data } = await db.from("CronRunLog").select("started_at,status,duration_ms,result,error").eq("job_name", "Funder Page Fit Readings").order("started_at", { ascending: false }).limit(3);
  console.log(JSON.stringify(data, null, 1).slice(0, 1500));
  const { count } = await db.from("grant_ai_intelligence").select("grant_id", { count: "exact", head: true }).not("extracted_criteria->fitReading", "is", null);
  const { count: tried } = await db.from("grant_ai_intelligence").select("grant_id", { count: "exact", head: true }).not("extracted_criteria->fitReadingAttempt", "is", null);
  console.log({ readingsStored: count, attemptsRecorded: tried });
  process.exit(0);
})();
