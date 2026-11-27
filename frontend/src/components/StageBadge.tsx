'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Check } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useCurrentProject } from '@/lib/current-project-context';
import { PROJECT_STAGES, projectStageInfo, type ProjectStage } from '@/lib/projectStages';

/** The current project's stage in the top bar (27 Nov). Read-only: a stage
 * moves only through the stage gate on the project's overview, with the
 * client's sign-off (document.md 2.57). It used to be a menu that sent the
 * new stage straight to the server, which ignores it, while the badge kept
 * showing (and remembering) the stage picked; so it could say Stage 0 for
 * a Stage 6 project. It now reads the project's real stage from the server. */
export function StageBadge() {
  const { authedFetch } = useAuth();
  const { currentProject, setCurrentProject } = useCurrentProject();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  // The remembered copy can be out of date (a stage moved since, or an old
  // pick from the former menu): take the stage from the server.
  const projectId = currentProject?.id;
  useEffect(() => {
    if (!projectId) return;
    let live = true;
    authedFetch<{ id: string; name: string; status: string; stage: ProjectStage }>(`/projects/${projectId}`)
      .then((p) => {
        if (!live || !p || p.id !== projectId) return;
        if (p.stage !== currentProject?.stage || p.name !== currentProject?.name || p.status !== currentProject?.status) {
          setCurrentProject({ id: p.id, name: p.name, status: p.status, stage: p.stage });
        }
      })
      .catch(() => {
        // no access or gone: the project switcher deals with that
      });
    return () => {
      live = false;
    };
    // Only when the project changes; the stage it brings back is the point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, authedFetch]);

  if (!currentProject) return null;
  const current = projectStageInfo(currentProject.stage);

  return (
    <div className="relative hidden md:block" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Where this project is in Setjeka's stages"
        className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <span className="whitespace-nowrap font-medium">Stage {current.number}</span>
        <span className="hidden whitespace-nowrap text-slate-400 lg:inline dark:text-slate-500">{current.label}</span>
        <ChevronDown size={13} className="shrink-0" />
      </button>

      {open && (
        <div role="dialog" aria-label="Project stages" className="absolute left-0 top-10 z-40 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <ol>
            {PROJECT_STAGES.map((stage) => {
              const here = stage.value === currentProject.stage;
              const done = stage.number < current.number;
              return (
                <li
                  key={stage.value}
                  aria-current={here ? 'step' : undefined}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${here ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : done ? 'text-slate-500 dark:text-slate-400' : 'text-slate-700 dark:text-slate-200'}`}
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center">{(here || done) && <Check size={14} className={here ? '' : 'text-emerald-600'} />}</span>
                  <span className="whitespace-nowrap font-medium">Stage {stage.number}</span>
                  <span className="min-w-0 truncate text-slate-400 dark:text-slate-500" title={stage.label}>{stage.label}</span>
                  {here && <span className="ml-auto shrink-0 text-[11px] font-medium">Now</span>}
                </li>
              );
            })}
          </ol>
          <div className="mt-1 border-t border-slate-100 px-2 pb-1 pt-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            A project moves stage through the stage gate, with the client&apos;s sign-off.{' '}
            <Link href={`/projects/${currentProject.id}`} onClick={() => setOpen(false)} className="font-medium text-emerald-700 hover:underline dark:text-emerald-400">
              Open the stage gate
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
