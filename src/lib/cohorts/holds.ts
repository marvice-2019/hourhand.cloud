import type pg from "pg";

// The times a host's cohort sessions (B31) take on their calendar. Kept free of other imports: the data store reads it.

type Db = Pick<pg.Pool, "query">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sessions of the host's cohorts overlapping [from, to): those of a cohort that is on sale, or that anyone has a paid
 * place in (a host who takes a cohort off sale still runs it for the people who joined). A draft holds nothing.
 */
export async function cohortHolds(db: Db, hostId: string, from: Date, to: Date): Promise<{ start: Date; end: Date }[]> {
  if (!UUID.test(hostId)) return [];
  const { rows } = await db.query(
    `select s.starts_at, s.starts_at + c.duration_minutes * interval '1 minute' as ends_at
       from cohort_sessions s join cohorts c on c.id = s.cohort_id
      where c.host_id = $1
        and (c.active or exists (select 1 from cohort_enrolments e where e.cohort_id = c.id and e.status = 'paid'))
        and s.starts_at < $3 and s.starts_at + c.duration_minutes * interval '1 minute' > $2
      order by s.starts_at`, [hostId, from, to]);
  return rows.map((r) => ({ start: r.starts_at as Date, end: r.ends_at as Date }));
}
