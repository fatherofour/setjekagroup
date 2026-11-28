'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ApiError } from '@/lib/api-client';
import { Select } from '@/components/ui/Select';
import {
  CLASSIFICATION_STANDARD_LABEL,
  CONTRACT_FORM_LABEL,
  COUNTRY_CURRENCY,
  COUNTRY_LABEL,
  CURRENCY_LABEL,
  PROJECT_TYPE_LABEL,
  type ClassificationStandard,
  type ContractForm,
  type Country,
  type Currency,
  type ProjectType,
} from '@/lib/projectMeta';
import { DateInput } from '@/components/ui/DateInput';

const inputClass =
  'h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm shadow-sm focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const labelClass = 'mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400';

interface CreatedProject {
  id: string;
}

/** What the form fills in from an approved opportunity (28 Nov 2026). */
interface ProjectDraft {
  id: string;
  name: string;
  description: string | null;
  client: string | null;
  developmentType: string | null;
  location: string | null;
  site: { name: string; address: string | null; latitude: number | null; longitude: number | null; sizeSqm: number | null; zoning: string | null } | null;
  latitude: number | null;
  longitude: number | null;
  estimatedValue: number | null;
  businessCaseCost: number | null;
  currency: Currency | null;
  country: Country;
  appointments: { firm: string; discipline: string | null; role: string }[];
  blockers: string[];
  canConvert: boolean;
}

const NEW_NAME = '__new__';

/** Only Setjeka creates projects (critique H-04); outside parties are added
 * to a project when their firm is appointed. */
export default function NewProjectPage() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.accountType !== 'INTERNAL' && user.role !== 'ADMIN') {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">Projects are created by Setjeka</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Setjeka adds you to a project when your firm is appointed to it.</p>
        <Link href="/projects" className="mt-4 inline-block text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
          Back to your projects
        </Link>
      </div>
    );
  }
  // useSearchParams (the ?opportunity= link) needs a Suspense boundary.
  return (
    <Suspense fallback={null}>
      <NewProjectForm />
    </Suspense>
  );
}

function NewProjectForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { authedFetch } = useAuth();
  // The project name is picked from the approved opportunities (28 Nov 2026):
  // the form fills in from the one chosen, and saving converts it, carrying
  // its consultants, client logins, business cases, land rights, payments
  // and milestones into the project. "A new project" keeps a free name.
  const [approved, setApproved] = useState<{ id: string; name: string; client: { name: string } | null }[] | null>(null);
  const [fromOpportunity, setFromOpportunity] = useState<string>(NEW_NAME);
  const [draft, setDraft] = useState<ProjectDraft | null>(null);

  const [projectCode, setProjectCode] = useState('');
  const [projectCodeTouched, setProjectCodeTouched] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [client, setClient] = useState('');
  const [developer, setDeveloper] = useState('');
  const [currency, setCurrency] = useState<Currency>('ZAR');
  const [country, setCountry] = useState<Country>('ZA');
  const [classificationStandard, setClassificationStandard] = useState<ClassificationStandard>('ASAQS');
  const [projectType, setProjectType] = useState<ProjectType | ''>('');
  const [contractForm, setContractForm] = useState<ContractForm | ''>('');
  const [location, setLocation] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [value, setValue] = useState('');
  const [contingencyPct, setContingencyPct] = useState('25');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authedFetch<{ id: string; name: string; stage: string; client: { name: string } | null }[]>('/opportunities')
      .then((all) => {
        const list = all.filter((o) => o.stage === 'APPROVED');
        setApproved(list);
        const wanted = params.get('opportunity');
        if (wanted && list.some((o) => o.id === wanted)) void pick(wanted);
        else if (list.length) void pick(list[0].id);
      })
      .catch(() => setApproved([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pick(id: string) {
    setFromOpportunity(id);
    setError(null);
    if (id === NEW_NAME) {
      setDraft(null);
      setName('');
      return;
    }
    try {
      const d = await authedFetch<ProjectDraft>(`/opportunities/${id}/project-draft`);
      setDraft(d);
      setName(d.name);
      setDescription(d.description ?? '');
      setClient(d.client ?? '');
      // In a development the client is the developer; change it if not.
      setDeveloper(d.client ?? '');
      setCountry(d.country);
      setCurrency(d.currency ?? COUNTRY_CURRENCY[d.country]);
      setLocation(d.location ?? '');
      setLatitude(d.latitude != null ? String(d.latitude) : '');
      setLongitude(d.longitude != null ? String(d.longitude) : '');
      setValue(d.estimatedValue != null ? String(d.estimatedValue) : d.businessCaseCost != null ? String(Math.round(d.businessCaseCost)) : '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load that opportunity.');
    }
  }

  useEffect(() => {
    authedFetch<{ projectCode: string }>('/projects/next-code')
      .then((res) => {
        if (!projectCodeTouched) setProjectCode(res.projectCode);
      })
      .catch(() => {
        // Non-fatal: the field just stays blank and the server assigns one on create.
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const contingencyAmountLabel = (() => {
    const budget = Number.parseFloat(value);
    const pct = Number.parseFloat(contingencyPct);
    if (!Number.isFinite(budget) || budget <= 0 || !Number.isFinite(pct) || pct < 0) return '';
    const amount = budget * (pct / 100);
    return `${currency} ${amount.toLocaleString('en-GB', { maximumFractionDigits: 0 })}`;
  })();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      if (draft) {
        // From an approved opportunity: converted, so everything carries over.
        const converted = await authedFetch<{ convertedProject: { id: string } | null }>(`/opportunities/${draft.id}/convert-to-project`, {
          method: 'POST',
          body: {
            description: description.trim() || undefined,
            projectCode: projectCodeTouched ? projectCode.trim() || undefined : undefined,
            client: client.trim() || undefined,
            developer: developer.trim() || undefined,
            currency,
            country,
            classificationStandard,
            projectType: projectType || undefined,
            contractForm: contractForm || undefined,
            location: location.trim() || undefined,
            latitude: latitude.trim() ? Number(latitude) : undefined,
            longitude: longitude.trim() ? Number(longitude) : undefined,
            value: value.trim() ? Number(value) : undefined,
            contingencyPct: contingencyPct.trim() ? Number(contingencyPct) : undefined,
            startDate: startDate || undefined,
            endDate: endDate || undefined,
          },
        });
        if (converted.convertedProject) router.push(`/projects/${converted.convertedProject.id}`);
        return;
      }
      const created = await authedFetch<CreatedProject>('/projects', {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim() || undefined,
          projectCode: projectCodeTouched ? projectCode.trim() || undefined : undefined,
          client: client.trim() || undefined,
          developer: developer.trim() || undefined,
          currency,
          country,
          classificationStandard,
          projectType: projectType || undefined,
          contractForm: contractForm || undefined,
          location: location.trim() || undefined,
          latitude: latitude.trim() ? Number(latitude) : undefined,
          longitude: longitude.trim() ? Number(longitude) : undefined,
          value: value.trim() ? Number(value) : undefined,
          contingencyPct: contingencyPct.trim() ? Number(contingencyPct) : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
      });
      router.push(`/projects/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create project.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/projects"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
      >
        <ArrowLeft size={14} />
        Back to projects
      </Link>
      <h1 className="mb-1 text-xl font-semibold text-slate-900 dark:text-slate-100">New project</h1>
      <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">Set up the project record — you can fill in the rest later.</p>

      {error && (
        <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Basics</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="page-project-from" className={labelClass}>Project name *</label>
              <Select
                id="page-project-from"
                aria-label="Project name"
                className={inputClass}
                value={fromOpportunity}
                onChange={(v) => void pick(v)}
                options={[
                  ...(approved ?? []).map((o) => ({ value: o.id, label: `${o.name}${o.client ? ` (${o.client.name})` : ''}` })),
                  { value: NEW_NAME, label: 'A new project, not from an opportunity…' },
                ]}
              />
              {approved && approved.length === 0 && <p className="mt-1 text-xs text-slate-500">No approved opportunities yet: type a name for a new project.</p>}
              {fromOpportunity === NEW_NAME ? (
                <input id="page-project-name" aria-label="New project name" className={`${inputClass} mt-2`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name the project" required />
              ) : (
                <p className="mt-1 text-xs text-slate-500">The project takes the approved opportunity&apos;s name, and the details below are filled in from it.</p>
              )}
            </div>
            {draft && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-slate-700 sm:col-span-2 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-slate-200">
                <p className="font-semibold text-emerald-800 dark:text-emerald-200">From the approved opportunity</p>
                <ul className="mt-1 space-y-0.5">
                  <li>Client and developer: {draft.client ?? 'not captured'}{draft.developmentType ? ` · ${draft.developmentType}` : ''}</li>
                  <li>
                    Selected site: {draft.site ? `${draft.site.name}${draft.site.address ? `, ${draft.site.address}` : ''}${draft.site.sizeSqm ? ` · ${draft.site.sizeSqm.toLocaleString('en-GB')} m²` : ''}${draft.site.zoning ? ` · ${draft.site.zoning}` : ''}` : 'none selected yet'}
                  </li>
                  <li>
                    Budget: {draft.estimatedValue != null ? `estimated value ${draft.currency ?? ''} ${draft.estimatedValue.toLocaleString('en-GB')}` : 'no estimated value'}
                    {draft.businessCaseCost != null && ` · preferred business case cost ${draft.currency ?? ''} ${Math.round(draft.businessCaseCost).toLocaleString('en-GB')}`}
                  </li>
                  <li>
                    Joining the project team:{' '}
                    {draft.appointments.length ? draft.appointments.map((a) => `${a.firm}${a.discipline ? ` (${a.discipline})` : ''}`).join(', ') : 'no consultants or contractors appointed yet'}
                  </li>
                  <li>Also carried across: the client&apos;s portal logins, business cases, land rights, paid invoices and milestones. The project starts at Stage 1 (Inception).</li>
                </ul>
                {!draft.canConvert && <p className="mt-2 font-medium text-amber-700 dark:text-amber-400">Not ready yet: {draft.blockers.join('; ')}.</p>}
              </div>
            )}
            <div>
              <label htmlFor="page-project-code" className={labelClass}>Project code</label>
              <input id="page-project-code"
                className={inputClass}
                value={projectCode}
                onChange={(e) => {
                  setProjectCode(e.target.value);
                  setProjectCodeTouched(true);
                }}
                placeholder="Auto-generated"
              />
            </div>
            <div>
              <label htmlFor="page-client" className={labelClass}>Client</label>
              <input id="page-client" className={inputClass} value={client} onChange={(e) => setClient(e.target.value)} />
            </div>
            <div>
              <label htmlFor="page-developer" className={labelClass}>Developer</label>
              <input id="page-developer" className={inputClass} value={developer} onChange={(e) => setDeveloper(e.target.value)} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="page-description" className={labelClass}>Description</label>
              <textarea id="page-description"
                className={`${inputClass} h-20 resize-none py-2`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Country, classification & currency</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="page-country" className={labelClass}>Country</label>
              <Select id="page-country"
                aria-label="Country"
                className={inputClass}
                value={country}
                onChange={(v) => {
                  // The country's currency comes with it; it can still be changed.
                  setCountry(v as Country);
                  setCurrency(COUNTRY_CURRENCY[v as Country]);
                }}
                options={Object.entries(COUNTRY_LABEL).map(([value_, label]) => ({ value: value_, label }))}
              />
              <p className="mt-1 text-xs text-slate-500">Sets the site&apos;s day, and who incidents are reported to.</p>
            </div>
            <div>
              <label htmlFor="page-currency" className={labelClass}>Currency</label>
              <Select id="page-currency"
                className={inputClass}
                value={currency}
                onChange={(v) => setCurrency(v as Currency)}
                options={Object.entries(CURRENCY_LABEL).map(([value_, label]) => ({ value: value_, label }))}
              />
            </div>
            <div>
              <label htmlFor="page-classification-standard" className={labelClass}>Classification standard</label>
              <Select id="page-classification-standard"
                className={inputClass}
                value={classificationStandard}
                onChange={(v) => setClassificationStandard(v as ClassificationStandard)}
                options={Object.entries(CLASSIFICATION_STANDARD_LABEL).map(([value_, label]) => ({ value: value_, label }))}
              />
            </div>
            <div>
              <label htmlFor="page-project-type" className={labelClass}>Project type</label>
              <Select id="page-project-type"
                className={inputClass}
                value={projectType}
                onChange={(v) => setProjectType(v as ProjectType | '')}
                options={[{ value: '', label: '—' }, ...Object.entries(PROJECT_TYPE_LABEL).map(([value_, label]) => ({ value: value_, label }))]}
              />
            </div>
            <div>
              <label htmlFor="page-contract-form" className={labelClass}>Contract form</label>
              <Select id="page-contract-form"
                className={inputClass}
                value={contractForm}
                onChange={(v) => setContractForm(v as ContractForm | '')}
                options={[{ value: '', label: '—' }, ...Object.entries(CONTRACT_FORM_LABEL).map(([value_, label]) => ({ value: value_, label }))]}
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Location</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <label htmlFor="page-site-address-location" className={labelClass}>Site address / location</label>
              <input id="page-site-address-location" className={inputClass} value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div>
              <label htmlFor="page-latitude-optional" className={labelClass}>Latitude (optional)</label>
              <input id="page-latitude-optional" className={inputClass} type="number" step="any" value={latitude} onChange={(e) => setLatitude(e.target.value)} placeholder="-33.9249" />
            </div>
            <div>
              <label htmlFor="page-longitude-optional" className={labelClass}>Longitude (optional)</label>
              <input id="page-longitude-optional" className={inputClass} type="number" step="any" value={longitude} onChange={(e) => setLongitude(e.target.value)} placeholder="18.4241" />
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">Coordinates power the site map and weather.</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Budget</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="page-budget-estimate" className={labelClass}>Project value agreed with the client ({currency})</label>
              <input id="page-budget-estimate" className={inputClass} type="number" value={value} onChange={(e) => setValue(e.target.value)} />
            </div>
            <div>
              <label htmlFor="page-contingency-of-the-budget" className={labelClass}>Contingency % of the budget</label>
              <input id="page-contingency-of-the-budget"
                className={inputClass}
                type="number"
                min={0}
                max={100}
                value={contingencyPct}
                onChange={(e) => setContingencyPct(e.target.value)}
              />
              {contingencyAmountLabel && (
                <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">≈ {contingencyAmountLabel} held against budget</p>
              )}
            </div>
            <div>
              <label htmlFor="page-start-date" className={labelClass}>Start date</label>
              <DateInput id="page-start-date" className={inputClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="page-end-date" className={labelClass}>End date</label>
              <DateInput id="page-end-date" className={inputClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Creating…' : 'Create project'}
          </button>
          <Link href="/projects" className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
