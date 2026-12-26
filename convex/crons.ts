import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Cheap when nothing is due: it only acts where the local time is 06:00-08:59.
crons.hourly(
  "start morning editions",
  { minuteUTC: 5 },
  internal.jobs.startDue,
  {},
);
crons.interval(
  "refresh weather",
  { hours: 3 },
  internal.weather.refreshAll,
  {},
);
crons.daily(
  "prune caches",
  { hourUTC: 2, minuteUTC: 30 },
  internal.maintenance.prune,
  {},
);

export default crons;
