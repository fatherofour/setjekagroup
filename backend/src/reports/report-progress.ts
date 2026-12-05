/** How far a report has got while it is being generated (5 Dec 2026), so
 * the Generate button can fill up with the real step instead of spinning.
 * Kept in memory for a few minutes: one backend instance serves the API. */
export type OnStep = (phase: string, percent: number) => void;

interface Job {
  userId: string;
  projectId: string;
  phase: string;
  percent: number;
  done: boolean;
  error: string | null;
  at: number;
}

const TTL_MS = 10 * 60 * 1000;
const jobs = new Map<string, Job>();

function sweep() {
  const now = Date.now();
  for (const [id, j] of jobs) if (now - j.at > TTL_MS) jobs.delete(id);
}

export const reportProgress = {
  start(jobId: string, userId: string, projectId: string) {
    sweep();
    // A job id the caller made up can't take over someone else's job.
    const prior = jobs.get(jobId);
    if (prior && prior.userId !== userId) return null;
    jobs.set(jobId, { userId, projectId, phase: 'Starting', percent: 1, done: false, error: null, at: Date.now() });
    const step: OnStep = (phase, percent) => {
      const j = jobs.get(jobId);
      if (j) Object.assign(j, { phase, percent: Math.max(j.percent, Math.min(99, Math.round(percent))), at: Date.now() });
    };
    return step;
  },
  finish(jobId: string, error?: string) {
    const j = jobs.get(jobId);
    if (j) Object.assign(j, error ? { error, phase: 'Stopped', at: Date.now() } : { done: true, percent: 100, phase: 'Ready', at: Date.now() });
  },
  get(jobId: string, userId: string, projectId: string) {
    const j = jobs.get(jobId);
    if (!j || j.userId !== userId || j.projectId !== projectId) return null;
    return { phase: j.phase, percent: j.percent, done: j.done, error: j.error };
  },
};
